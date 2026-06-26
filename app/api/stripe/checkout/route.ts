import { NextRequest, NextResponse } from 'next/server'
import { getStripe, calculatePlatformFee } from '@/lib/stripe/config'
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

/**
 * Stripe Connect Checkout Session Creation
 * Creates a checkout session for appointment payment
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { appointmentId, amount, providerStripeAccountId, patientEmail, patientId, returnUrl } =
      body

    if (!amount || !appointmentId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    // Guard: reject if appointment is already paid
    if (process.env.DATABASE_URL) {
      try {
        const db = getPool()
        const existing = await db.query(
          `SELECT payment_status FROM appointments WHERE appointment_id = $1 LIMIT 1`,
          [appointmentId]
        )
        if (existing.rows[0]?.payment_status === 'paid') {
          return NextResponse.json(
            { error: 'This appointment has already been paid.' },
            { status: 409 }
          )
        }
      } catch {
        // Non-fatal: continue if DB check fails
      }
    }

    const stripe = getStripe()
    let customerId: string | undefined

    // If patientId is provided, get or create Stripe customer to save payment method
    if (patientId) {
      try {
        const db = getPool()
        const patientProfile = await db.query(
          `SELECT stripe_customer_id FROM patient_profiles WHERE patient_id = $1`,
          [patientId]
        )

        if (patientProfile.rows.length > 0 && patientProfile.rows[0].stripe_customer_id) {
          customerId = patientProfile.rows[0].stripe_customer_id
        } else {
          // Create Stripe customer
          const userResult = await db.query(
            `SELECT email, display_name FROM users WHERE uid = $1`,
            [patientId]
          )
          const email = userResult.rows[0]?.email || patientEmail
          const name = userResult.rows[0]?.display_name

          const customer = await stripe.customers.create({
            email,
            name,
            metadata: {
              patient_id: patientId,
            },
          })

          customerId = customer.id

          // Save customer ID to database
          await db.query(
            `INSERT INTO patient_profiles (patient_id, stripe_customer_id, updated_at)
             VALUES ($1, $2, NOW())
             ON CONFLICT (patient_id) DO UPDATE SET
               stripe_customer_id = $2,
               updated_at = NOW()`,
            [patientId, customerId]
          )
        }
      } catch (error) {
        console.error('Error getting/creating customer:', error)
        // Continue without customer - will use customer_email instead
      }
    }

    // Create checkout session
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: 'Therapy Session',
              description: `Appointment ${appointmentId}`,
            },
            unit_amount: Math.round(amount * 100), // Convert to cents
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url:
        returnUrl ||
        `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/dashboard/patient/appointments/${appointmentId}?success=true`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/dashboard/patient/appointments/${appointmentId}?canceled=true`,
      // Use customer if available (saves payment method), otherwise use customer_email
      ...(customerId ? { customer: customerId } : { customer_email: patientEmail }),
      payment_method_options: {
        card: {
          setup_future_usage: customerId ? 'off_session' : undefined, // Save payment method for future use if customer exists
        },
      },
      metadata: {
        appointmentId,
        providerStripeAccountId: providerStripeAccountId || '',
        patientId: patientId || '',
      },
      // If using Stripe Connect, specify the connected account
      ...(providerStripeAccountId && {
        payment_intent_data: {
          application_fee_amount: calculatePlatformFee(amount),
          on_behalf_of: providerStripeAccountId,
          transfer_data: {
            destination: providerStripeAccountId,
          },
        },
      }),
    })

    if (patientId && process.env.DATABASE_URL) {
      try {
        const db = getPool()
        auditLog(db, {
          userId: patientId,
          action: 'WRITE',
          resourceType: 'stripe_checkout',
          resourceId: appointmentId,
          metadata: { sessionId: session.id, amount },
          req: request,
        })
      } catch {}
    }

    return NextResponse.json({
      sessionId: session.id,
      url: session.url,
    })
  } catch (error) {
    console.error('Stripe checkout error:', error)
    return NextResponse.json({ error: 'Failed to create checkout session' }, { status: 500 })
  }
}
