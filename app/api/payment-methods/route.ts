import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

interface PaymentMethodRow {
  id: number
  payment_method_id: string
  type: string
  last4: string
  expiry_month: number
  expiry_year: number
  cardholderName?: string
  is_default: boolean
  created_at: Date | string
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

/**
 * GET - Fetch payment methods for a patient
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const uid = url.searchParams.get('uid')

  if (!uid) {
    return NextResponse.json({ error: 'Missing uid parameter' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ paymentMethods: [] }, { status: 200 })
  }

  try {
    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    const result = await db.query(
      `
      SELECT 
        id,
        payment_method_id,
        card_type as type,
        last4,
        expiry_month,
        expiry_year,
        cardholder_name as cardholderName,
        is_default as "isDefault",
        created_at
      FROM patient_payment_methods
      WHERE patient_id = $1
      ORDER BY is_default DESC, created_at DESC
      `,
      [uid]
    )

    // Format expiry as MM/YY
    const paymentMethods = result.rows.map((row: PaymentMethodRow) => ({
      id: row.id,
      paymentMethodId: row.payment_method_id,
      type: row.type,
      last4: row.last4,
      expiry: `${String(row.expiry_month).padStart(2, '0')}/${String(row.expiry_year).slice(-2)}`,
      cardholderName: row.cardholderName || '',
      isDefault: row.is_default || false,
      createdAt: row.created_at,
    }))

    return NextResponse.json({ paymentMethods }, { status: 200 })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string }
    console.error('Error fetching payment methods:', {
      message: err?.message,
      code: err?.code,
      detail: err?.detail,
    })
    return NextResponse.json(
      { paymentMethods: [], _error: err.message || 'Unknown error' },
      { status: 200 }
    )
  }
}

/**
 * POST - Create a new payment method
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { uid, email, type, last4, expiry, cardholderName, isDefault } = body

    if (!uid || !type || !last4 || !expiry) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    // Parse expiry (MM/YY format)
    const [expiryMonth, expiryYear] = expiry.split('/').map(Number)
    const fullYear = expiryYear < 50 ? 2000 + expiryYear : 1900 + expiryYear

    if (!expiryMonth || !expiryYear || expiryMonth < 1 || expiryMonth > 12) {
      return NextResponse.json({ error: 'Invalid expiry date format. Use MM/YY' }, { status: 400 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // CRITICAL: Check if user exists in users table before inserting payment method
    // If not, create the user record to satisfy foreign key constraint
    const userCheck = await db.query(`SELECT uid FROM users WHERE uid = $1`, [uid])

    if (userCheck.rows.length === 0) {
      // User doesn't exist - create them automatically
      // This handles cases where user signed up before PostgreSQL insert was fixed
      const userEmail = email || `${uid}@temp.user` // Use provided email or temp email

      try {
        await db.query(
          `
          INSERT INTO users (uid, email, user_type, created_at, updated_at, onboarding_completed, is_active)
          VALUES ($1, $2, 'patient', NOW(), NOW(), false, true)
          ON CONFLICT (uid) DO UPDATE SET
            email = COALESCE(EXCLUDED.email, users.email),
            updated_at = NOW()
          `,
          [uid, userEmail]
        )

        // Also create patient profile if it doesn't exist
        await db.query(
          `
          INSERT INTO patient_profiles (patient_id, created_at, updated_at)
          VALUES ($1, NOW(), NOW())
          ON CONFLICT (patient_id) DO NOTHING
          `,
          [uid]
        )

        console.log(`Auto-created user record for ${uid} before adding payment method`)
      } catch (userCreateError: unknown) {
        console.error('Failed to auto-create user record:', userCreateError)
        return NextResponse.json(
          {
            success: false,
            error: `User account not found. Please complete your profile setup first. Details: ${userCreateError instanceof Error ? userCreateError.message : 'Unknown error'}`,
          },
          { status: 400 }
        )
      }
    }

    // Generate unique payment method ID
    const paymentMethodId = `pm_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    // If this is set as default, unset other defaults
    if (isDefault) {
      await db.query(
        `UPDATE patient_payment_methods SET is_default = false WHERE patient_id = $1`,
        [uid]
      )
    }

    // Insert new payment method
    const result = await db.query(
      `
      INSERT INTO patient_payment_methods (
        payment_method_id,
        patient_id,
        card_type,
        last4,
        expiry_month,
        expiry_year,
        cardholder_name,
        is_default,
        created_at,
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
      RETURNING id, payment_method_id, card_type, last4, expiry_month, expiry_year, cardholder_name, is_default
      `,
      [
        paymentMethodId,
        uid,
        type,
        last4,
        expiryMonth,
        fullYear,
        cardholderName || null,
        isDefault || false,
      ]
    )

    const row = result.rows[0]
    const paymentMethod = {
      id: row.id,
      paymentMethodId: row.payment_method_id,
      type: row.card_type,
      last4: row.last4,
      expiry: `${String(row.expiry_month).padStart(2, '0')}/${String(row.expiry_year).slice(-2)}`,
      cardholderName: row.cardholder_name || '',
      isDefault: row.is_default || false,
    }

    return NextResponse.json({ success: true, paymentMethod }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string; hint?: string }
    console.error('Error creating payment method:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to create payment method',
      },
      { status: 500 }
    )
  }
}

/**
 * PUT - Update a payment method
 */
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { id, uid, expiry, cardholderName, isDefault } = body

    if (!id || !uid) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    const updateFields: string[] = []
    const updateValues: (string | number | boolean | null)[] = []
    let paramIndex = 1

    if (expiry) {
      const [expiryMonth, expiryYear] = expiry.split('/').map(Number)
      const fullYear = expiryYear < 50 ? 2000 + expiryYear : 1900 + expiryYear

      if (!expiryMonth || !expiryYear || expiryMonth < 1 || expiryMonth > 12) {
        return NextResponse.json(
          { error: 'Invalid expiry date format. Use MM/YY' },
          { status: 400 }
        )
      }

      updateFields.push(`expiry_month = $${paramIndex}`)
      updateValues.push(expiryMonth)
      paramIndex++

      updateFields.push(`expiry_year = $${paramIndex}`)
      updateValues.push(fullYear)
      paramIndex++
    }

    if (cardholderName !== undefined) {
      updateFields.push(`cardholder_name = $${paramIndex}`)
      updateValues.push(cardholderName || null)
      paramIndex++
    }

    if (isDefault !== undefined) {
      // If setting as default, unset other defaults
      if (isDefault) {
        await db.query(
          `UPDATE patient_payment_methods SET is_default = false WHERE patient_id = $1 AND id != $2`,
          [uid, id]
        )
      }
      updateFields.push(`is_default = $${paramIndex}`)
      updateValues.push(isDefault)
      paramIndex++
    }

    if (updateFields.length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 })
    }

    updateFields.push(`updated_at = NOW()`)
    updateValues.push(id, uid)

    const result = await db.query(
      `
      UPDATE patient_payment_methods
      SET ${updateFields.join(', ')}
      WHERE id = $${paramIndex} AND patient_id = $${paramIndex + 1}
      RETURNING id, payment_method_id, card_type, last4, expiry_month, expiry_year, cardholder_name, is_default
      `,
      updateValues
    )

    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Payment method not found' }, { status: 404 })
    }

    const row = result.rows[0]
    const paymentMethod = {
      id: row.id,
      paymentMethodId: row.payment_method_id,
      type: row.card_type,
      last4: row.last4,
      expiry: `${String(row.expiry_month).padStart(2, '0')}/${String(row.expiry_year).slice(-2)}`,
      cardholderName: row.cardholder_name || '',
      isDefault: row.is_default || false,
    }

    return NextResponse.json({ success: true, paymentMethod }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string }
    console.error('Error updating payment method:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to update payment method',
      },
      { status: 500 }
    )
  }
}

/**
 * DELETE - Delete a payment method
 */
export async function DELETE(request: NextRequest) {
  try {
    const url = new URL(request.url)
    const id = url.searchParams.get('id')
    const uid = url.searchParams.get('uid')

    if (!id || !uid) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Check if this is the default payment method
    const checkResult = await db.query(
      `SELECT is_default FROM patient_payment_methods WHERE id = $1 AND patient_id = $2`,
      [id, uid]
    )

    if (checkResult.rows.length === 0) {
      return NextResponse.json({ error: 'Payment method not found' }, { status: 404 })
    }

    const wasDefault = checkResult.rows[0].is_default

    // Delete the payment method
    await db.query(`DELETE FROM patient_payment_methods WHERE id = $1 AND patient_id = $2`, [
      id,
      uid,
    ])

    // If it was default, set the first remaining payment method as default
    if (wasDefault) {
      const remainingResult = await db.query(
        `SELECT id FROM patient_payment_methods WHERE patient_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [uid]
      )
      if (remainingResult.rows.length > 0) {
        await db.query(`UPDATE patient_payment_methods SET is_default = true WHERE id = $1`, [
          remainingResult.rows[0].id,
        ])
      }
    }

    return NextResponse.json({ success: true }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    const pgError = error as { code?: string; detail?: string }
    console.error('Error deleting payment method:', {
      message: err.message,
      code: pgError?.code,
      detail: pgError?.detail,
    })
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to delete payment method',
      },
      { status: 500 }
    )
  }
}
