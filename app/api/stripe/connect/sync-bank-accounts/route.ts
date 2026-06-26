import { NextRequest, NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe/config'
import { Pool } from 'pg'
import { auth } from '@/lib/firebase/admin'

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
 * Sync bank accounts from Stripe Connect to database
 * POST /api/stripe/connect/sync-bank-accounts
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const token = authHeader.split('Bearer ')[1]
    const decodedToken = await auth.verifyIdToken(token)
    const providerId = decodedToken.uid

    const db = getPool()

    // Get provider's Stripe account ID
    const providerResult = await db.query(
      `SELECT stripe_account_id FROM provider_profiles WHERE provider_id = $1`,
      [providerId]
    )

    if (providerResult.rows.length === 0 || !providerResult.rows[0].stripe_account_id) {
      return NextResponse.json({ error: 'Stripe Connect account not found' }, { status: 404 })
    }

    const stripeAccountId = providerResult.rows[0].stripe_account_id
    const stripe = getStripe()

    // Retrieve external accounts (bank accounts) from Stripe Connect account
    const externalAccounts = await stripe.accounts.listExternalAccounts(stripeAccountId, {
      object: 'bank_account',
      limit: 100,
    })

    interface StripeBankAccount {
      id: string
      object: string
      bank_name?: string
      account_type?: string
      routing_number?: string
      last4?: string
      status?: string
      default_for_currency?: boolean
      [key: string]: unknown
    }
    const bankAccounts = externalAccounts.data
      .filter(account => account.object === 'bank_account')
      .map(account => account as unknown as StripeBankAccount)

    if (bankAccounts.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No bank accounts found',
        synced: 0,
      })
    }

    let syncedCount = 0

    // Save each bank account to database
    for (const bankAccount of bankAccounts) {
      try {
        // Check if bank account already exists
        const existing = await db.query(
          `SELECT id FROM provider_payout_accounts 
           WHERE stripe_bank_account_id = $1 AND provider_id = $2`,
          [bankAccount.id, providerId]
        )

        if (existing.rows.length > 0) {
          // Update existing record
          await db.query(
            `UPDATE provider_payout_accounts 
             SET bank_name = $1,
                 account_type = $2,
                 last4 = $3,
                 routing_number = $4,
                 is_verified = $5,
                 updated_at = NOW()
             WHERE stripe_bank_account_id = $6 AND provider_id = $7`,
            [
              bankAccount.bank_name || 'Unknown Bank',
              bankAccount.account_type || 'checking',
              bankAccount.last4 || '0000',
              bankAccount.routing_number || null,
              bankAccount.status === 'verified',
              bankAccount.id,
              providerId,
            ]
          )
        } else {
          // Insert new record
          // Check if this should be default (first account or if it's the default in Stripe)
          const isDefault = syncedCount === 0 || bankAccount.default_for_currency === true

          // If setting as default, unset other defaults
          if (isDefault) {
            await db.query(
              `UPDATE provider_payout_accounts SET is_default = false WHERE provider_id = $1`,
              [providerId]
            )
          }

          await db.query(
            `INSERT INTO provider_payout_accounts (
              provider_id,
              bank_name,
              account_type,
              last4,
              routing_number,
              is_verified,
              is_default,
              stripe_bank_account_id,
              created_at,
              updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
            ON CONFLICT (provider_id, last4, routing_number) 
            DO UPDATE SET
              stripe_bank_account_id = EXCLUDED.stripe_bank_account_id,
              bank_name = EXCLUDED.bank_name,
              account_type = EXCLUDED.account_type,
              is_verified = EXCLUDED.is_verified,
              is_default = EXCLUDED.is_default,
              updated_at = NOW()`,
            [
              providerId,
              bankAccount.bank_name || 'Unknown Bank',
              bankAccount.account_type || 'checking',
              bankAccount.last4 || '0000',
              bankAccount.routing_number || null,
              bankAccount.status === 'verified',
              isDefault,
              bankAccount.id,
            ]
          )
        }

        syncedCount++
      } catch (error: unknown) {
        const err = error instanceof Error ? error : { message: 'Unknown error' }
        console.error(`Error syncing bank account ${bankAccount.id}:`, err)
        // Continue with other accounts
      }
    }

    return NextResponse.json({
      success: true,
      message: `Synced ${syncedCount} bank account(s)`,
      synced: syncedCount,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error syncing bank accounts:', err)
    return NextResponse.json(
      { error: err.message || 'Failed to sync bank accounts' },
      { status: 500 }
    )
  }
}
