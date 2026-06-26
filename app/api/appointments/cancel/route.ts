import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import Stripe from 'stripe'
import { auditLog } from '@/lib/audit/logger'

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured')
    }
    pool = new Pool({ connectionString })
  }
  return pool
}

let stripeInstance: Stripe | null = null

function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null
  if (!stripeInstance) {
    stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2025-02-24.acacia',
    })
  }
  return stripeInstance
}

/**
 * Cancel Appointment API
 * Cancels an appointment in the database and optionally in Cal.com
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { appointmentId, reason, calComEventId } = body

    if (!appointmentId) {
      return NextResponse.json({ error: 'Missing appointmentId' }, { status: 400 })
    }

    const db = getPool()

    // Find appointment (include payment fields for refund logic)
    const findQuery = `
      SELECT id, appointment_id, status, payment_status, stripe_payment_intent_id,
             cal_com_event_id, provider_id
      FROM appointments
      WHERE appointment_id = $1
      LIMIT 1
    `
    const findResult = await db.query(findQuery, [appointmentId])

    if (findResult.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = findResult.rows[0]
    const eventId = calComEventId || appointment.cal_com_event_id
    const providerId = appointment.provider_id

    // Get provider's Cal.com API key
    let apiKey: string | null = null
    if (providerId) {
      const providerQuery = `
        SELECT cal_com_api_key
        FROM provider_profiles
        WHERE provider_id = $1
      `
      const providerResult = await db.query(providerQuery, [providerId])
      apiKey = providerResult.rows[0]?.cal_com_api_key || null
    }

    // Cancel in Cal.com if event ID exists and API key is available
    // Use Cal.com v2 API: POST /v2/bookings/{bookingUid}/cancel
    if (eventId && apiKey) {
      try {
        const calComResponse = await fetch(`https://api.cal.com/v2/bookings/${eventId}/cancel`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'cal-api-version': '2024-08-13', // Use current Cal.com API version
          },
          body: JSON.stringify({
            cancellationReason: reason || 'Patient requested cancellation',
            cancelSubsequentBookings: false, // Only cancel this specific booking
          }),
        })

        if (!calComResponse.ok) {
          const errorText = await calComResponse.text()
          console.warn(`Failed to cancel Cal.com booking ${eventId}:`, errorText)
          // Continue with database cancellation even if Cal.com fails
        } else {
          const calComData = await calComResponse.json()
          console.log(`Cancelled Cal.com booking: ${eventId}`, calComData)
        }
      } catch (error) {
        console.warn('Error cancelling Cal.com booking:', error)
        // Continue with database cancellation
      }
    } else if (eventId) {
      console.warn('Cal.com API key not configured - skipping Cal.com cancellation')
    }

    // Auto-refund if the appointment was already paid
    let refundResult: { id: string; status: string } | null = null
    if (appointment.payment_status === 'paid' && appointment.stripe_payment_intent_id) {
      const stripe = getStripe()
      if (stripe) {
        try {
          // Issue full refund of what the patient paid — service was not delivered
          const stripeRefund = await stripe.refunds.create({
            payment_intent: appointment.stripe_payment_intent_id,
            reason: 'requested_by_customer',
            metadata: {
              appointment_id: appointmentId,
              cancelled_reason: reason || 'Appointment cancelled',
            },
          })

          refundResult = { id: stripeRefund.id, status: stripeRefund.status ?? 'succeeded' }
          console.log(
            `[Cancel] Auto-refund processed: ${stripeRefund.id} for appointment ${appointmentId}`
          )

          // Update billing record if one exists
          const billingResult = await db.query(
            `SELECT billing_id, amount FROM patient_billing
             WHERE appointment_id = $1 AND status = 'paid'
             LIMIT 1`,
            [appointment.id]
          )

          if (billingResult.rows.length > 0) {
            const billing = billingResult.rows[0]

            await db.query(
              `UPDATE patient_billing SET status = 'refunded'
               WHERE billing_id = $1`,
              [billing.billing_id]
            )

            // Reverse provider ledger entry
            await db.query(
              `INSERT INTO provider_ledger (
                ledger_entry_id, provider_id, appointment_id, amount,
                entry_type, status, created_at, updated_at
              ) VALUES (
                gen_random_uuid(), $1, $2, -$3, 'refund', 'cleared', NOW(), NOW()
              )`,
              [providerId, appointment.id, billing.amount]
            )
          }
        } catch (refundError) {
          // Log but don't block the cancellation — refund can be processed manually
          console.error('[Cancel] Auto-refund failed:', refundError)
        }
      }
    }

    // Update appointment status to cancelled (and payment_status to refunded if refund succeeded)
    const updateQuery = `
      UPDATE appointments
      SET status = 'cancelled',
          payment_status = CASE WHEN $2 = true THEN 'refunded' ELSE payment_status END,
          updated_at = NOW()
      WHERE id = $1
      RETURNING appointment_id
    `
    const updateResult = await db.query(updateQuery, [appointment.id, refundResult !== null])

    await auditLog(db, {
      userId: 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: appointmentId,
      metadata: { status: 'cancelled', reason: reason || null },
      req: request,
    })

    // Record cancellation
    const cancellationQuery = `
      INSERT INTO appointment_cancellations (
        appointment_id,
        cancelled_by,
        cancellation_reason,
        cancelled_at
      )
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT DO NOTHING
    `
    await db.query(cancellationQuery, [
      appointment.id,
      'patient', // Could be passed from client
      reason || 'No reason provided',
    ])

    // Create notifications for cancellation (non-blocking)
    try {
      const { createServerNotification } = await import('@/lib/notifications/server')

      // Get appointment details for notification
      const appointmentDetailsQuery = `
        SELECT
          a.patient_id,
          a.provider_id,
          a.scheduled_at,
          p.first_name || ' ' || p.last_name as provider_name,
          pt.first_name || ' ' || pt.last_name as patient_name
        FROM appointments a
        LEFT JOIN provider_profiles p ON a.provider_id = p.provider_id
        LEFT JOIN patient_profiles pt ON a.patient_id = pt.patient_id
        WHERE a.id = $1
      `
      const detailsResult = await db.query(appointmentDetailsQuery, [appointment.id])

      if (detailsResult.rows.length > 0) {
        const details = detailsResult.rows[0]
        const scheduledDate = new Date(details.scheduled_at)
        const formattedDate = scheduledDate.toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })

        // Notification for provider
        if (details.provider_id) {
          await createServerNotification(
            details.provider_id,
            'appointment_cancelled',
            'Appointment Cancelled',
            `Appointment with ${details.patient_name || 'patient'} on ${formattedDate} has been cancelled.`,
            `/dashboard/provider/schedule`
          )
        }

        // Notification for patient
        if (details.patient_id) {
          await createServerNotification(
            details.patient_id,
            'appointment_cancelled',
            'Appointment Cancelled',
            `Your appointment with ${details.provider_name || 'provider'} on ${formattedDate} has been cancelled.`,
            `/dashboard/patient/appointments`
          )
        }
      }
    } catch (error) {
      console.error('Error creating cancellation notifications:', error)
      // Don't fail the cancellation if notifications fail
    }

    return NextResponse.json({
      success: true,
      appointment: {
        appointmentId: updateResult.rows[0].appointment_id,
        status: 'cancelled',
        cancelledAt: new Date().toISOString(),
        cancellationReason: reason || 'No reason provided',
      },
      refund: refundResult
        ? { processed: true, stripeRefundId: refundResult.id, status: refundResult.status }
        : null,
      message: refundResult
        ? 'Appointment cancelled and refund processed successfully'
        : 'Appointment cancelled successfully',
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Appointment cancellation error:', err)
    return NextResponse.json(
      { error: 'Failed to cancel appointment', details: err.message },
      { status: 500 }
    )
  }
}
