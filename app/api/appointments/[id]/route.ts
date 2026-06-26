import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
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

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: appointmentId } = await params

    if (!appointmentId) {
      return NextResponse.json({ error: 'Missing appointmentId' }, { status: 400 })
    }

    const db = getPool()

    const query = `
      SELECT 
        a.id,
        a.appointment_id,
        a.patient_id,
        a.provider_id,
        a.scheduled_at,
        a.duration_minutes,
        a.status,
        a.payment_status,
        a.copay_amount,
        a.stripe_payment_intent_id,
        a.cal_com_event_id,
        a.created_at,
        a.updated_at,
        u_patient.first_name as patient_first_name,
        u_patient.last_name as patient_last_name,
        u_patient.email as patient_email,
        u_provider.first_name as provider_first_name,
        u_provider.last_name as provider_last_name,
        u_provider.email as provider_email,
        u_provider.avatar_url as provider_avatar_url,
        pp.stripe_connect_account_id as provider_stripe_account_id,
        pp.credentials as provider_credentials,
        pp.cal_com_username as provider_cal_com_username,
        pp.base_rate as provider_base_rate,
        pat.primary_insurance,
        pat.insurance_tier,
        pb.paid_at,
        pb.copay_amount as paid_copay_amount
      FROM appointments a
      LEFT JOIN users u_patient ON a.patient_id = u_patient.uid
      LEFT JOIN users u_provider ON a.provider_id = u_provider.uid
      LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
      LEFT JOIN patient_profiles pat ON a.patient_id = pat.patient_id
      LEFT JOIN patient_billing pb ON a.appointment_id = pb.appointment_id::varchar AND pb.status = 'paid'
      WHERE a.appointment_id = $1
      LIMIT 1
    `

    const result = await db.query(query, [appointmentId])

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointment = result.rows[0]

    await auditLog(db, {
      userId: 'system',
      action: 'READ',
      resourceType: 'appointment',
      resourceId: appointmentId,
      req: request,
    })

    // Calculate copay dynamically based on patient's CURRENT insurance settings
    // For paid appointments, use the historical copay amount
    let copayAmount = null

    if (appointment.payment_status === 'paid' && appointment.paid_copay_amount) {
      // Use historical copay for already paid appointments
      copayAmount = parseFloat(appointment.paid_copay_amount)
      console.log(`[Appointment Detail] Using historical copay: $${copayAmount} (already paid)`)
    } else if (appointment.primary_insurance && appointment.primary_insurance !== 'none') {
      // Calculate copay based on CURRENT insurance tier for unpaid appointments
      try {
        const { calculateShadowClaim } = await import('@/lib/insurance/shadow-claim')
        const providerBaseRate = parseFloat(appointment.provider_base_rate || '0')
        const insuranceTier = appointment.insurance_tier || 'basic'

        copayAmount = calculateShadowClaim(
          appointment.primary_insurance.toLowerCase(),
          providerBaseRate,
          insuranceTier
        )

        console.log(
          `[Appointment Detail] Dynamically calculated copay: $${copayAmount} (${appointment.primary_insurance} ${insuranceTier})`
        )
      } catch (error) {
        console.warn('Error calculating dynamic copay:', error)
        // Fallback to stored copay if calculation fails
        copayAmount = appointment.copay_amount ? parseFloat(appointment.copay_amount) : null
      }
    } else {
      // No insurance or non-insurance patient - use provider base rate or stored copay
      copayAmount = appointment.copay_amount
        ? parseFloat(appointment.copay_amount)
        : parseFloat(appointment.provider_base_rate || '0')
      console.log(`[Appointment Detail] No insurance - using copay: $${copayAmount}`)
    }

    return NextResponse.json({
      appointmentId: appointment.appointment_id,
      scheduledAt: appointment.scheduled_at,
      duration: appointment.duration_minutes,
      status: appointment.status,
      paymentStatus: appointment.payment_status,
      copayAmount: copayAmount,
      paidAt: appointment.paid_at,
      providerStripeAccountId: appointment.provider_stripe_account_id,
      stripePaymentIntentId: appointment.stripe_payment_intent_id,
      calComEventId: appointment.cal_com_event_id,
      createdAt: appointment.created_at,
      updatedAt: appointment.updated_at,
      patient: {
        id: appointment.patient_id,
        firstName: appointment.patient_first_name,
        lastName: appointment.patient_last_name,
        email: appointment.patient_email,
      },
      provider: {
        id: appointment.provider_id,
        displayName:
          `${appointment.provider_first_name || ''} ${appointment.provider_last_name || ''}`.trim() ||
          'Provider',
        firstName: appointment.provider_first_name,
        lastName: appointment.provider_last_name,
        email: appointment.provider_email,
        avatarUrl: appointment.provider_avatar_url || null,
        credentials: appointment.provider_credentials || null,
        calComUsername: appointment.provider_cal_com_username || null,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error fetching appointment:', err)
    return NextResponse.json(
      { error: 'Failed to fetch appointment', details: err.message },
      { status: 500 }
    )
  }
}
