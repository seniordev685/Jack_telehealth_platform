import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import Stripe from 'stripe'
import { Pool } from 'pg'

// Lazy-init Stripe so builds don't fail when env vars are unavailable at build time.
let stripeInstance: Stripe | null = null

function getStripe(): Stripe {
  if (!stripeInstance) {
    const secretKey = process.env.STRIPE_SECRET_KEY
    if (!secretKey) {
      throw new Error('STRIPE_SECRET_KEY is not configured')
    }
    stripeInstance = new Stripe(secretKey, {
      apiVersion: '2025-02-24.acacia',
    })
  }
  return stripeInstance
}

function getWebhookSecret(): string {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not configured')
  }
  return webhookSecret
}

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

function mapStripePayoutToLedgerStatus(status: string): 'pending' | 'paid_out' | 'cancelled' {
  if (status === 'paid') {
    return 'paid_out'
  }

  if (status === 'failed' || status === 'canceled') {
    return 'cancelled'
  }

  return 'pending'
}

async function resolvePayoutContext(db: Pool, payout: Stripe.Payout, accountId?: string | null) {
  const existingResult = await db.query(
    `SELECT provider_id, ledger_entry_id FROM stripe_payouts WHERE stripe_payout_id = $1 LIMIT 1`,
    [payout.id]
  )

  if (existingResult.rows.length > 0) {
    return existingResult.rows[0] as { provider_id: string; ledger_entry_id: string | null }
  }

  const providerIdFromMetadata = payout.metadata?.provider_id
  if (providerIdFromMetadata) {
    return {
      provider_id: providerIdFromMetadata,
      ledger_entry_id: payout.metadata?.ledger_entry_id || null,
    }
  }

  if (!accountId) {
    return null
  }

  const providerResult = await db.query(
    `SELECT provider_id FROM provider_profiles WHERE stripe_connect_account_id = $1 LIMIT 1`,
    [accountId]
  )

  if (providerResult.rows.length === 0) {
    return null
  }

  return {
    provider_id: providerResult.rows[0].provider_id as string,
    ledger_entry_id: null,
  }
}

async function recordPayoutEvent(db: Pool, event: Stripe.Event, payout: Stripe.Payout) {
  await db.query(
    `INSERT INTO stripe_payout_events (
      stripe_payout_id,
      stripe_event_id,
      event_type,
      status,
      amount,
      currency,
      payload,
      created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW())
    ON CONFLICT (stripe_payout_id, stripe_event_id) DO NOTHING`,
    [
      payout.id,
      event.id,
      event.type,
      payout.status,
      payout.amount / 100,
      payout.currency,
      JSON.stringify({
        destination: payout.destination,
        arrival_date: payout.arrival_date,
        failure_code: payout.failure_code ?? null,
        failure_message: payout.failure_message ?? null,
        metadata: payout.metadata,
      }),
    ]
  )
}

async function recordDisputeEvent(db: Pool, event: Stripe.Event, dispute: Stripe.Dispute) {
  const outcome = dispute.status === 'won' ? 'won' : dispute.status === 'lost' ? 'lost' : null

  await db.query(
    `INSERT INTO stripe_dispute_events (
      stripe_dispute_id,
      stripe_event_id,
      event_type,
      status,
      outcome,
      amount,
      currency,
      payload,
      created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
    ON CONFLICT (stripe_dispute_id, stripe_event_id) DO NOTHING`,
    [
      dispute.id,
      event.id,
      event.type,
      dispute.status,
      outcome,
      dispute.amount / 100,
      dispute.currency,
      JSON.stringify({
        reason: dispute.reason ?? null,
        evidence_due_by: dispute.evidence_details?.due_by ?? null,
        is_charge_refundable: dispute.is_charge_refundable ?? false,
        metadata: dispute.metadata,
      }),
    ]
  )
}

export async function POST(req: NextRequest) {
  try {
    const stripe = getStripe()
    const webhookSecret = getWebhookSecret()

    const body = await req.text()
    const headersList = await headers()
    const signature = headersList.get('stripe-signature')!

    let event: Stripe.Event

    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret)
    } catch (err) {
      console.error('Webhook signature verification failed:', err)
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
    }

    console.log(`[Stripe Webhook] Received event: ${event.type}`)

    const db = getPool()

    switch (event.type) {
      // Payout events - when Stripe sends money to provider's bank account
      case 'payout.paid': {
        const payout = event.data.object as Stripe.Payout
        console.log(`[Stripe Webhook] Payout paid: ${payout.id}`)
        const payoutContext = await resolvePayoutContext(
          db,
          payout,
          typeof event.account === 'string' ? event.account : null
        )

        await db.query(
          `UPDATE provider_ledger
           SET status = 'paid_out',
               payout_date = COALESCE(payout_date, TO_TIMESTAMP($2)),
               updated_at = NOW()
           WHERE payout_id = $1`,
          [payout.id, payout.arrival_date]
        )

        if (payoutContext?.provider_id) {
          await db.query(
            `INSERT INTO stripe_payouts (
              stripe_payout_id,
              provider_id,
              ledger_entry_id,
              amount,
              currency,
              status,
              arrival_date,
              paid_at,
              metadata,
              created_at,
              updated_at
            ) VALUES (
              $1,
              $2,
              $3,
              $4,
              $5,
              'paid',
              TO_TIMESTAMP($6),
              NOW(),
              $7::jsonb,
              NOW(),
              NOW()
            )
            ON CONFLICT (stripe_payout_id) DO UPDATE SET
              provider_id = EXCLUDED.provider_id,
              ledger_entry_id = COALESCE(EXCLUDED.ledger_entry_id, stripe_payouts.ledger_entry_id),
              amount = EXCLUDED.amount,
              currency = EXCLUDED.currency,
              status = 'paid',
              arrival_date = EXCLUDED.arrival_date,
              paid_at = NOW(),
              metadata = EXCLUDED.metadata,
              updated_at = NOW()`,
            [
              payout.id,
              payoutContext.provider_id,
              payoutContext.ledger_entry_id,
              payout.amount / 100,
              payout.currency,
              payout.arrival_date,
              JSON.stringify({ sourceEvent: event.type, metadata: payout.metadata }),
            ]
          )
        }

        await recordPayoutEvent(db, event, payout)

        console.log(`[Stripe Webhook] Payout ${payout.id} marked as completed`)
        break
      }

      case 'payout.failed': {
        const payout = event.data.object as Stripe.Payout
        console.log(`[Stripe Webhook] Payout failed: ${payout.id}`)
        const payoutContext = await resolvePayoutContext(
          db,
          payout,
          typeof event.account === 'string' ? event.account : null
        )

        await db.query(
          `UPDATE provider_ledger
           SET status = 'cancelled',
               updated_at = NOW()
           WHERE payout_id = $1`,
          [payout.id]
        )

        if (payoutContext?.provider_id) {
          await db.query(
            `INSERT INTO stripe_payouts (
              stripe_payout_id,
              provider_id,
              ledger_entry_id,
              amount,
              currency,
              status,
              arrival_date,
              failure_message,
              metadata,
              created_at,
              updated_at
            ) VALUES (
              $1,
              $2,
              $3,
              $4,
              $5,
              'failed',
              TO_TIMESTAMP($6),
              $7,
              $8::jsonb,
              NOW(),
              NOW()
            )
            ON CONFLICT (stripe_payout_id) DO UPDATE SET
              provider_id = EXCLUDED.provider_id,
              ledger_entry_id = COALESCE(EXCLUDED.ledger_entry_id, stripe_payouts.ledger_entry_id),
              amount = EXCLUDED.amount,
              currency = EXCLUDED.currency,
              status = 'failed',
              arrival_date = EXCLUDED.arrival_date,
              failure_message = EXCLUDED.failure_message,
              metadata = EXCLUDED.metadata,
              updated_at = NOW()`,
            [
              payout.id,
              payoutContext.provider_id,
              payoutContext.ledger_entry_id,
              payout.amount / 100,
              payout.currency,
              payout.arrival_date,
              payout.failure_message || 'Unknown error',
              JSON.stringify({ sourceEvent: event.type, metadata: payout.metadata }),
            ]
          )
        }

        await recordPayoutEvent(db, event, payout)

        console.log(`[Stripe Webhook] Payout ${payout.id} marked as failed`)
        break
      }

      case 'payout.updated': {
        const payout = event.data.object as Stripe.Payout
        console.log(`[Stripe Webhook] Payout updated: ${payout.id}`)
        const payoutContext = await resolvePayoutContext(
          db,
          payout,
          typeof event.account === 'string' ? event.account : null
        )

        const ledgerStatus = mapStripePayoutToLedgerStatus(payout.status)

        await db.query(
          `UPDATE provider_ledger
           SET status = $2,
               payout_date = COALESCE(payout_date, TO_TIMESTAMP($3)),
               updated_at = NOW()
           WHERE payout_id = $1`,
          [payout.id, ledgerStatus, payout.arrival_date]
        )

        if (payoutContext?.provider_id) {
          await db.query(
            `INSERT INTO stripe_payouts (
              stripe_payout_id,
              provider_id,
              ledger_entry_id,
              amount,
              currency,
              status,
              arrival_date,
              failure_message,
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
              TO_TIMESTAMP($7),
              $8,
              $9::jsonb,
              NOW(),
              NOW()
            )
            ON CONFLICT (stripe_payout_id) DO UPDATE SET
              provider_id = EXCLUDED.provider_id,
              ledger_entry_id = COALESCE(EXCLUDED.ledger_entry_id, stripe_payouts.ledger_entry_id),
              amount = EXCLUDED.amount,
              currency = EXCLUDED.currency,
              status = EXCLUDED.status,
              arrival_date = EXCLUDED.arrival_date,
              failure_message = EXCLUDED.failure_message,
              metadata = EXCLUDED.metadata,
              updated_at = NOW()`,
            [
              payout.id,
              payoutContext.provider_id,
              payoutContext.ledger_entry_id,
              payout.amount / 100,
              payout.currency,
              payout.status,
              payout.arrival_date,
              payout.failure_message || null,
              JSON.stringify({ sourceEvent: event.type, metadata: payout.metadata }),
            ]
          )
        }
        await recordPayoutEvent(db, event, payout)
        break
      }

      // Payment Intent events - when a patient pays
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object as Stripe.PaymentIntent
        console.log(`[Stripe Webhook] Payment succeeded: ${paymentIntent.id}`)
        const latestChargeId =
          typeof paymentIntent.latest_charge === 'string'
            ? paymentIntent.latest_charge
            : paymentIntent.latest_charge?.id

        // Update appointment payment status
        await db.query(
          `UPDATE appointments 
           SET payment_status = 'paid',
               updated_at = NOW()
           WHERE stripe_payment_intent_id = $1`,
          [paymentIntent.id]
        )

        // Update patient billing status
        await db.query(
          `UPDATE patient_billing 
           SET status = 'paid',
               paid_at = NOW(),
               stripe_charge_id = COALESCE($2, stripe_charge_id),
               failure_code = NULL,
               failure_message = NULL
           WHERE stripe_payment_intent_id = $1`,
          [paymentIntent.id, latestChargeId]
        )

        console.log(`[Stripe Webhook] Payment ${paymentIntent.id} marked as succeeded`)
        break
      }

      case 'payment_intent.payment_failed': {
        const paymentIntent = event.data.object as Stripe.PaymentIntent
        console.log(`[Stripe Webhook] Payment failed: ${paymentIntent.id}`)
        const latestChargeId =
          typeof paymentIntent.latest_charge === 'string'
            ? paymentIntent.latest_charge
            : paymentIntent.latest_charge?.id
        const failureCode = paymentIntent.last_payment_error?.code || null
        const failureMessage = paymentIntent.last_payment_error?.message || null

        // Update appointment payment status
        await db.query(
          `UPDATE appointments 
           SET payment_status = 'failed',
               updated_at = NOW()
           WHERE stripe_payment_intent_id = $1`,
          [paymentIntent.id]
        )

        // Update patient billing status
        await db.query(
          `UPDATE patient_billing 
           SET status = 'failed',
               stripe_charge_id = COALESCE($2, stripe_charge_id),
               failure_code = $3,
               failure_message = $4
           WHERE stripe_payment_intent_id = $1`,
          [paymentIntent.id, latestChargeId, failureCode, failureMessage]
        )

        console.log(`[Stripe Webhook] Payment ${paymentIntent.id} marked as failed`)
        break
      }

      // Checkout Session events - when a patient completes payment via Stripe Checkout
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session
        console.log(`[Stripe Webhook] Checkout session completed: ${session.id}`)

        const appointmentId = session.metadata?.appointmentId
        const _patientId = session.metadata?.patientId

        if (!appointmentId) {
          console.error(`[Stripe Webhook] No appointmentId in session metadata`)
          break
        }

        // Get payment intent ID
        const paymentIntentId =
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id

        // Get appointment details with patient insurance info first
        const appointmentResult = await db.query(
          `SELECT a.id, a.provider_id, a.patient_id, a.copay_amount,
                  pp.stripe_connect_account_id, pp.base_rate,
                  pat.primary_insurance, pat.insurance_tier
           FROM appointments a
           LEFT JOIN provider_profiles pp ON a.provider_id = pp.provider_id
           LEFT JOIN patient_profiles pat ON a.patient_id = pat.patient_id
           WHERE a.appointment_id = $1`,
          [appointmentId]
        )

        if (appointmentResult.rows.length > 0) {
          const appointment = appointmentResult.rows[0]
          const copayAmountPaid = session.amount_total ? session.amount_total / 100 : 0

          // Calculate full session price based on insurance or provider base rate
          let fullSessionPrice = copayAmountPaid // Default to what was paid

          if (appointment.primary_insurance && appointment.primary_insurance !== 'none') {
            try {
              // Import shadow claim calculator
              const { getInsuranceRate } = await import('@/lib/insurance/shadow-claim')
              const insuranceRate = getInsuranceRate(appointment.primary_insurance.toLowerCase())

              if (insuranceRate) {
                // For insurance patients, full session price is the insurance base rate
                fullSessionPrice = insuranceRate.baseRate
                console.log(
                  `[Stripe Webhook] Insurance patient: ${appointment.primary_insurance}, Full price: $${fullSessionPrice}, Copay paid: $${copayAmountPaid}`
                )
              } else {
                // Unknown insurance - use provider's base rate
                fullSessionPrice = parseFloat(appointment.base_rate) || copayAmountPaid
                console.log(
                  `[Stripe Webhook] Unknown insurance, using provider base rate: $${fullSessionPrice}`
                )
              }
            } catch (_error) {
              console.warn(`[Stripe Webhook] Error calculating insurance rate:`, _error)
              fullSessionPrice = parseFloat(appointment.base_rate) || copayAmountPaid
            }
          } else {
            // Non-insurance patient - amount paid is the full session price
            fullSessionPrice = copayAmountPaid
            console.log(`[Stripe Webhook] Non-insurance patient, full price: $${fullSessionPrice}`)
          }

          // Update appointment payment status and copay amount
          await db.query(
            `UPDATE appointments 
             SET payment_status = 'paid',
                 copay_amount = $2,
                 stripe_payment_intent_id = $3,
                 updated_at = NOW()
             WHERE appointment_id = $1`,
            [appointmentId, copayAmountPaid, paymentIntentId]
          )

          console.log(
            `[Stripe Webhook] Appointment ${appointmentId} payment status updated to 'paid', copay: $${copayAmountPaid}`
          )

          // Check if billing record already exists
          const existingBillingResult = await db.query(
            `SELECT id FROM patient_billing WHERE appointment_id = $1`,
            [appointment.id]
          )

          if (existingBillingResult.rows.length > 0) {
            // Update existing billing record
            await db.query(
              `UPDATE patient_billing
               SET amount = $2,
                   copay_amount = $3,
                   insurance_provider = $4,
                   stripe_payment_intent_id = $5,
                   status = 'paid',
                   paid_at = NOW()
               WHERE appointment_id = $1`,
              [
                appointment.id,
                fullSessionPrice,
                copayAmountPaid,
                appointment.primary_insurance || null,
                paymentIntentId,
              ]
            )
            console.log(
              `[Stripe Webhook] Updated existing billing record for appointment ${appointment.id}`
            )
          } else {
            // Create new patient_billing record
            await db.query(
              `INSERT INTO patient_billing (
                billing_id,
                patient_id,
                appointment_id,
                amount,
                copay_amount,
                insurance_provider,
                stripe_payment_intent_id,
                status,
                paid_at,
                created_at
              ) VALUES (
                gen_random_uuid(),
                $1,
                $2,
                $3,
                $4,
                $5,
                $6,
                'paid',
                NOW(),
                NOW()
              )`,
              [
                appointment.patient_id,
                appointment.id,
                fullSessionPrice, // Full session price
                copayAmountPaid, // What patient actually paid
                appointment.primary_insurance || null,
                paymentIntentId,
              ]
            )
            console.log(
              `[Stripe Webhook] Created new billing record for appointment ${appointment.id}`
            )
          }

          // Calculate platform fee from FULL session price (10%)
          const platformFee = Math.round(fullSessionPrice * 0.1 * 100) / 100
          const providerEarnings = fullSessionPrice - platformFee

          console.log(
            `[Stripe Webhook] Payment breakdown - Full: $${fullSessionPrice}, Copay: $${copayAmountPaid}, Platform Fee: $${platformFee}, Provider Earns: $${providerEarnings}`
          )

          // Create provider ledger entry using the integer appointment ID
          await db.query(
            `INSERT INTO provider_ledger (
              ledger_entry_id,
              provider_id,
              appointment_id,
              amount,
              entry_type,
              status,
              created_at,
              updated_at
            )
            SELECT 
              gen_random_uuid(),
              $1,
              $2,
              $3,
              'session',
              'cleared',
              NOW(),
              NOW()
            WHERE NOT EXISTS (
              SELECT 1 FROM provider_ledger 
              WHERE provider_id = $1 
              AND appointment_id = $2
            )`,
            [appointment.provider_id, appointment.id, providerEarnings]
          )

          console.log(`[Stripe Webhook] Billing records created for appointment ${appointmentId}`)
          console.log(
            `[Stripe Webhook] Provider earnings: $${providerEarnings}, Platform fee: $${platformFee} (from full price: $${fullSessionPrice})`
          )
        }

        break
      }

      // Account events - when provider's Connect account is updated
      case 'account.updated': {
        const account = event.data.object as Stripe.Account
        console.log(`[Stripe Webhook] Account updated: ${account.id}`)

        const connectStatus =
          account.charges_enabled && account.payouts_enabled
            ? 'active'
            : account.details_submitted
              ? 'pending'
              : 'restricted'

        await db.query(
          `UPDATE provider_profiles 
           SET stripe_connect_status = $2,
               stripe_onboarding_complete = $3,
               stripe_charges_enabled = $4,
               stripe_payouts_enabled = $5,
               stripe_details_submitted = $6,
               updated_at = NOW()
           WHERE stripe_connect_account_id = $1`,
          [
            account.id,
            connectStatus,
            account.details_submitted,
            account.charges_enabled,
            account.payouts_enabled,
            account.details_submitted,
          ]
        )
        break
      }

      // Transfer events - when platform transfers funds to provider's Connect account
      case 'transfer.created': {
        const transfer = event.data.object as Stripe.Transfer
        console.log(`[Stripe Webhook] Transfer created: ${transfer.id}`)

        // The transfer represents funds moving from platform to provider's Connect account
        // You might want to record this in a transfers table
        break
      }

      case 'charge.dispute.created':
      case 'charge.dispute.updated':
      case 'charge.dispute.closed': {
        const dispute = event.data.object as Stripe.Dispute
        const chargeId = typeof dispute.charge === 'string' ? dispute.charge : dispute.charge?.id
        let paymentIntentId =
          typeof (
            dispute as Stripe.Dispute & {
              payment_intent?: string | Stripe.PaymentIntent | null
            }
          ).payment_intent === 'string'
            ? (
                dispute as Stripe.Dispute & {
                  payment_intent?: string | Stripe.PaymentIntent | null
                }
              ).payment_intent
            : (
                  dispute as Stripe.Dispute & {
                    payment_intent?: string | Stripe.PaymentIntent | null
                  }
                ).payment_intent &&
                typeof (
                  dispute as Stripe.Dispute & {
                    payment_intent?: string | Stripe.PaymentIntent | null
                  }
                ).payment_intent === 'object'
              ? (
                  dispute as Stripe.Dispute & {
                    payment_intent?: Stripe.PaymentIntent | null
                  }
                ).payment_intent?.id
              : null

        if (!paymentIntentId && chargeId) {
          try {
            const charge = await stripe.charges.retrieve(chargeId)
            if (typeof charge.payment_intent === 'string') {
              paymentIntentId = charge.payment_intent
            }
          } catch (chargeLookupError) {
            console.warn(
              '[Stripe Webhook] Failed to resolve dispute charge context:',
              chargeLookupError
            )
          }
        }

        const billingResult = await db.query(
          `
          SELECT
            pb.billing_id,
            pb.appointment_id,
            pb.patient_id,
            a.provider_id
          FROM patient_billing pb
          LEFT JOIN appointments a ON a.id = pb.appointment_id
          WHERE ($1::text IS NOT NULL AND pb.stripe_charge_id = $1)
             OR ($2::text IS NOT NULL AND pb.stripe_payment_intent_id = $2)
          ORDER BY CASE WHEN pb.stripe_charge_id = $1 THEN 0 ELSE 1 END
          LIMIT 1
        `,
          [chargeId ?? null, paymentIntentId ?? null]
        )

        const billing = billingResult.rows[0] as
          | {
              billing_id: string
              appointment_id: number | null
              patient_id: string | null
              provider_id: string | null
            }
          | undefined

        const outcome = dispute.status === 'won' ? 'won' : dispute.status === 'lost' ? 'lost' : null
        const evidenceDueBy = dispute.evidence_details?.due_by
          ? new Date(dispute.evidence_details.due_by * 1000).toISOString()
          : null
        const closedAt = dispute.status === 'won' || dispute.status === 'lost' ? new Date() : null

        await db.query(
          `INSERT INTO stripe_disputes (
            stripe_dispute_id,
            stripe_charge_id,
            stripe_payment_intent_id,
            billing_id,
            appointment_id,
            patient_id,
            provider_id,
            amount,
            currency,
            reason,
            status,
            outcome,
            evidence_due_by,
            is_charge_refundable,
            livemode,
            metadata,
            created_at,
            updated_at,
            closed_at
          ) VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            $6,
            $7,
            $8,
            $9,
            $10,
            $11,
            $12,
            $13,
            $14,
            $15,
            $16::jsonb,
            NOW(),
            NOW(),
            $17
          )
          ON CONFLICT (stripe_dispute_id) DO UPDATE SET
            stripe_charge_id = EXCLUDED.stripe_charge_id,
            stripe_payment_intent_id = EXCLUDED.stripe_payment_intent_id,
            billing_id = COALESCE(EXCLUDED.billing_id, stripe_disputes.billing_id),
            appointment_id = COALESCE(EXCLUDED.appointment_id, stripe_disputes.appointment_id),
            patient_id = COALESCE(EXCLUDED.patient_id, stripe_disputes.patient_id),
            provider_id = COALESCE(EXCLUDED.provider_id, stripe_disputes.provider_id),
            amount = EXCLUDED.amount,
            currency = EXCLUDED.currency,
            reason = EXCLUDED.reason,
            status = EXCLUDED.status,
            outcome = EXCLUDED.outcome,
            evidence_due_by = EXCLUDED.evidence_due_by,
            is_charge_refundable = EXCLUDED.is_charge_refundable,
            livemode = EXCLUDED.livemode,
            metadata = EXCLUDED.metadata,
            updated_at = NOW(),
            closed_at = COALESCE(EXCLUDED.closed_at, stripe_disputes.closed_at)`,
          [
            dispute.id,
            chargeId ?? null,
            paymentIntentId ?? null,
            billing?.billing_id ?? null,
            billing?.appointment_id ?? null,
            billing?.patient_id ?? null,
            billing?.provider_id ?? null,
            dispute.amount / 100,
            dispute.currency,
            dispute.reason || null,
            dispute.status,
            outcome,
            evidenceDueBy,
            dispute.is_charge_refundable ?? false,
            dispute.livemode,
            JSON.stringify({
              sourceEvent: event.type,
              evidence: dispute.evidence,
              evidenceDetails: dispute.evidence_details,
            }),
            closedAt,
          ]
        )

        await recordDisputeEvent(db, event, dispute)

        if (billing?.provider_id && billing?.appointment_id && dispute.status === 'lost') {
          await db.query(
            `INSERT INTO provider_ledger (
              ledger_entry_id,
              provider_id,
              appointment_id,
              amount,
              entry_type,
              status,
              created_at,
              updated_at
            )
            SELECT
              $1,
              $2,
              $3,
              $4,
              'adjustment',
              'cleared',
              NOW(),
              NOW()
            WHERE NOT EXISTS (
              SELECT 1 FROM provider_ledger WHERE ledger_entry_id = $1
            )`,
            [
              `dispute-${dispute.id}`,
              billing.provider_id,
              billing.appointment_id,
              -(dispute.amount / 100),
            ]
          )
        }

        console.log(`[Stripe Webhook] Dispute synced: ${dispute.id} (${dispute.status})`)
        break
      }

      default:
        console.log(`[Stripe Webhook] Unhandled event type: ${event.type}`)
    }

    return NextResponse.json({ received: true })
  } catch (_error) {
    console.error('[Stripe Webhook] Error processing webhook:', _error)
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 })
  }
}
