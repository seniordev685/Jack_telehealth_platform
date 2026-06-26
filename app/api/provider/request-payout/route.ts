/**
 * Provider Payout Request API
 * POST /api/provider/request-payout
 * Initiates a payout to provider's Stripe Connect account
 */

import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'
import { auth } from '@/lib/firebase/admin'
import { getStripe } from '@/lib/stripe/config'
import { sendPayoutNotificationEmail } from '@/lib/notifications/email'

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

const MINIMUM_PAYOUT = 2500 // $25.00 in cents

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const authorization = request.headers.get('Authorization')
    const token = authorization?.split('Bearer ')[1]

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    const db = getPool()
    const stripe = getStripe()

    // Get provider's Stripe Connect account
    const providerQuery = `
      SELECT 
        pp.stripe_connect_account_id,
        pp.stripe_connect_status,
        u.email,
        u.display_name
      FROM provider_profiles pp
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE pp.provider_id = $1
    `

    const providerResult = await db.query(providerQuery, [providerId])

    if (providerResult.rows.length === 0) {
      return NextResponse.json({ error: 'Provider profile not found' }, { status: 404 })
    }

    const provider = providerResult.rows[0]

    if (!provider.stripe_connect_account_id) {
      return NextResponse.json(
        { error: 'Stripe account not connected. Please connect your account first.' },
        { status: 400 }
      )
    }

    if (provider.stripe_connect_status !== 'active') {
      return NextResponse.json(
        { error: 'Stripe account is not active. Please complete your account setup.' },
        { status: 400 }
      )
    }

    // Calculate available balance from provider_ledger
    // Available balance = total cleared sessions - total paid out
    const balanceQuery = `
      SELECT 
        COALESCE(SUM(CASE WHEN entry_type = 'session' AND status = 'cleared' THEN amount ELSE 0 END), 0) as total_earned,
        COALESCE(SUM(CASE WHEN entry_type = 'payout' THEN amount ELSE 0 END), 0) as total_paid_out
      FROM provider_ledger
      WHERE provider_id = $1
    `

    const balanceResult = await db.query(balanceQuery, [providerId])

    console.log(`[Payout Request] Balance query result:`, balanceResult.rows[0])

    const { total_earned, total_paid_out } = balanceResult.rows[0]
    const availableBalance = Math.round(
      (parseFloat(total_earned) - parseFloat(total_paid_out)) * 100
    ) // Convert to cents

    console.log(`[Payout Request] Provider ${providerId}:`, {
      earned: `$${total_earned}`,
      paid_out: `$${total_paid_out}`,
      available: `$${availableBalance / 100}`,
      availableInCents: availableBalance,
    })

    // Check minimum balance
    if (availableBalance < MINIMUM_PAYOUT) {
      return NextResponse.json(
        {
          error: `Minimum payout amount is $${MINIMUM_PAYOUT / 100}. Your available balance is $${availableBalance / 100}.`,
          availableBalance: availableBalance / 100,
          minimumPayout: MINIMUM_PAYOUT / 100,
        },
        { status: 400 }
      )
    }

    // Create payout via Stripe API
    // Note: In test mode, payouts appear instantly. In live mode, they take 2-7 business days.
    let stripePayout

    try {
      stripePayout = await stripe.payouts.create(
        {
          amount: availableBalance,
          currency: 'usd',
          metadata: {
            provider_id: providerId,
            provider_email: provider.email,
            provider_name: provider.display_name,
          },
        },
        {
          stripeAccount: provider.stripe_connect_account_id,
        }
      )

      console.log(`[Payout Request] Stripe payout created: ${stripePayout.id}`)
    } catch (stripeError: unknown) {
      const err =
        stripeError instanceof Error ? stripeError : { code: undefined, message: 'Unknown error' }
      console.error('[Payout Request] Stripe payout error:', err)

      return NextResponse.json(
        {
          error: `Stripe payout failed: ${(stripeError as { message?: string }).message || 'Unknown error'}`,
          details: (stripeError as { type?: string }).type || 'unknown',
        },
        { status: 500 }
      )
    }

    // Record payout in provider_ledger
    const expectedArrival = new Date(stripePayout.arrival_date * 1000)

    // Note: appointment_id is required in the schema, but for payouts we don't have one
    // We'll use the first appointment or null if allowed by schema
    const appointmentQuery = `
      SELECT id FROM appointments 
      WHERE provider_id = $1 
      LIMIT 1
    `
    const appointmentResult = await db.query(appointmentQuery, [providerId])
    const dummyAppointmentId =
      appointmentResult.rows.length > 0 ? appointmentResult.rows[0].id : null

    const payoutInsert = `
      INSERT INTO provider_ledger (
        ledger_entry_id,
        provider_id,
        appointment_id,
        amount,
        entry_type,
        status,
        payout_id,
        payout_date,
        created_at,
        updated_at
      ) VALUES (
        'payout-' || gen_random_uuid()::text,
        $1,
        $2,
        $3,
        'payout',
        'pending',
        $4,
        $5,
        NOW(),
        NOW()
      )
      RETURNING id, ledger_entry_id, amount
    `

    const payoutAmount = availableBalance / 100 // Convert back to dollars for database

    console.log(`[Payout Request] Recording payout in database:`, {
      providerId,
      appointmentId: dummyAppointmentId,
      amount: payoutAmount,
      stripePayoutId: stripePayout.id,
      expectedArrival: expectedArrival.toISOString(),
    })

    const payoutRecord = await db.query(payoutInsert, [
      providerId,
      dummyAppointmentId,
      payoutAmount,
      stripePayout.id,
      expectedArrival,
    ])

    await db.query(
      `INSERT INTO stripe_payouts (
        stripe_payout_id,
        provider_id,
        ledger_entry_id,
        amount,
        currency,
        status,
        arrival_date,
        is_simulated,
        metadata,
        created_at,
        updated_at
      ) VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9::jsonb,
        NOW(),
        NOW()
      )
      ON CONFLICT (stripe_payout_id) DO UPDATE SET
        ledger_entry_id = EXCLUDED.ledger_entry_id,
        amount = EXCLUDED.amount,
        currency = EXCLUDED.currency,
        status = EXCLUDED.status,
        arrival_date = EXCLUDED.arrival_date,
        is_simulated = EXCLUDED.is_simulated,
        metadata = EXCLUDED.metadata,
        updated_at = NOW()`,
      [
        stripePayout.id,
        providerId,
        payoutRecord.rows[0].ledger_entry_id,
        payoutAmount,
        stripePayout.currency || 'usd',
        stripePayout.status || 'pending',
        expectedArrival,
        false,
        JSON.stringify({
          requestedBy: providerId,
          providerEmail: provider.email,
          providerName: provider.display_name,
        }),
      ]
    )

    console.log(`[Payout Request] Payout recorded successfully in provider_ledger:`, {
      id: payoutRecord.rows[0].id,
      ledger_entry_id: payoutRecord.rows[0].ledger_entry_id,
      amount: payoutRecord.rows[0].amount,
    })

    if (provider.email) {
      sendPayoutNotificationEmail(
        provider.email,
        provider.display_name || 'Provider',
        availableBalance,
        stripePayout.id,
        expectedArrival.toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      ).catch(err => console.error('[Payout] Notification email error:', err))
    }

    auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'payout_request',
      metadata: {
        amount: availableBalance / 100,
        stripePayoutId: stripePayout.id,
      },
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: `Payout of $${(availableBalance / 100).toFixed(2)} initiated successfully`,
      payout: {
        id: payoutRecord.rows[0].ledger_entry_id,
        amount: availableBalance / 100,
        stripePayoutId: stripePayout.id,
        status: 'pending',
        expectedArrival: expectedArrival.toISOString(),
        method: 'stripe_connect',
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('[Payout Request] Error:', err)
    return NextResponse.json(
      { error: 'Internal server error', details: err.message },
      { status: 500 }
    )
  }
}
