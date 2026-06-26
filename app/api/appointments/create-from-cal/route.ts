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

/**
 * Create appointment from Cal.com booking
 * Called when a patient books through Cal.com embed
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { providerId, calComEventId, startTime, endTime, durationMinutes, patientEmail } = body

    if (!providerId || !calComEventId || !startTime) {
      console.error('Missing required fields:', { providerId, calComEventId, startTime })
      return NextResponse.json(
        { error: 'Missing required fields: providerId, calComEventId, startTime' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      console.error('DATABASE_URL not configured')
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Get patient ID from email (or from auth if available)
    let patientId: string | null = null
    interface PatientQueryRow {
      uid: string
      first_name?: string
      last_name?: string
    }
    interface ProviderQueryRow {
      uid: string
      first_name?: string
      last_name?: string
      base_rate?: string
    }
    let patientResult: { rows: PatientQueryRow[] } | null = null

    if (patientEmail) {
      const patientQuery = `
        SELECT uid, email, user_type, first_name, last_name
        FROM users
        WHERE LOWER(email) = LOWER($1)
        AND user_type = 'patient'
        LIMIT 1
      `
      patientResult = await db.query<PatientQueryRow>(patientQuery, [patientEmail])

      if (patientResult.rows.length > 0) {
        patientId = patientResult.rows[0].uid
      } else {
        console.error('Patient not found for email:', patientEmail)
        return NextResponse.json(
          {
            error: 'Patient not found',
            message: `No patient account found for email: ${patientEmail}. Patient must sign up first.`,
          },
          { status: 404 }
        )
      }
    } else {
      return NextResponse.json({ error: 'Patient email is required' }, { status: 400 })
    }

    // Verify provider exists and get base rate
    const providerQuery = `
      SELECT pp.provider_id, pp.base_rate, u.uid, u.first_name, u.last_name
      FROM provider_profiles pp
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE pp.provider_id = $1
      AND u.user_type = 'provider'
      AND u.is_active = TRUE
      LIMIT 1
    `
    const providerResult = await db.query<ProviderQueryRow>(providerQuery, [providerId])

    if (providerResult.rows.length === 0) {
      console.error('Provider not found:', providerId)
      return NextResponse.json({ error: 'Provider not found', providerId }, { status: 404 })
    }

    const baseRate = parseFloat(providerResult.rows[0].base_rate || '0')

    // Check if appointment already exists (by cal_com_event_id)
    // Use advisory lock to prevent race conditions when multiple requests arrive simultaneously
    const lockKey = `appt_${calComEventId}`.substring(0, 20) // PostgreSQL advisory lock key (max 20 chars)
    try {
      const lockResult = await db.query(
        `SELECT pg_try_advisory_xact_lock(hashtext($1)) as locked`,
        [lockKey]
      )

      if (!lockResult.rows[0]?.locked) {
        // Couldn't acquire lock, another request is processing - wait and check if it exists
        await new Promise(resolve => setTimeout(resolve, 100))
        const existingResult = await db.query(
          `SELECT id, appointment_id FROM appointments WHERE cal_com_event_id = $1 LIMIT 1`,
          [calComEventId.toString()]
        )
        if (existingResult.rows.length > 0) {
          console.log(`Appointment already exists (lock check): ${calComEventId}`)
          return NextResponse.json({
            success: true,
            message: 'Appointment already exists',
            appointmentId: existingResult.rows[0].appointment_id,
            id: existingResult.rows[0].id,
          })
        }
      }
    } catch (error) {
      // Advisory lock not critical, continue with normal check
      console.warn('Could not acquire advisory lock:', error)
    }

    const existingAppointmentQuery = `
      SELECT id, appointment_id
      FROM appointments
      WHERE cal_com_event_id = $1
      LIMIT 1
    `
    const existingResult = await db.query(existingAppointmentQuery, [calComEventId.toString()])

    if (existingResult.rows.length > 0) {
      console.log(`Appointment already exists for Cal.com event: ${calComEventId}`)
      let requiresCard = true
      if (patientId) {
        const cardCheck = await db.query(
          `SELECT 1 FROM patient_payment_methods WHERE patient_id = $1 AND is_default = true LIMIT 1`,
          [patientId]
        )
        requiresCard = cardCheck.rows.length === 0
      }
      return NextResponse.json({
        success: true,
        message: 'Appointment already exists',
        appointmentId: existingResult.rows[0].appointment_id,
        id: existingResult.rows[0].id,
        requiresCard,
      })
    }

    // Calculate copay and full session price (if patient has insurance profile)
    let copayAmount: number | null = null
    let fullSessionPrice: number = baseRate // Default to provider's base rate for non-insurance patients

    try {
      const patientProfileQuery = `
        SELECT primary_insurance, insurance_tier
        FROM patient_profiles
        WHERE patient_id = $1
        LIMIT 1
      `
      const profileResult = await db.query(patientProfileQuery, [patientId])

      if (profileResult.rows.length > 0 && profileResult.rows[0].primary_insurance) {
        const insurance = profileResult.rows[0].primary_insurance.toLowerCase()
        const insuranceTier = profileResult.rows[0].insurance_tier || 'basic'

        // Import shadow claim calculator
        const { calculateShadowClaim, getInsuranceRate } =
          await import('@/lib/insurance/shadow-claim')

        // Get insurance base rate (what insurance "pays" for the session)
        const insuranceRate = getInsuranceRate(insurance)

        if (insuranceRate) {
          // Use insurance base rate as full session price
          fullSessionPrice = insuranceRate.baseRate // e.g., $180 for Aetna
          // Calculate copay based on patient's tier
          copayAmount = calculateShadowClaim(insurance, baseRate, insuranceTier) // e.g., $35 for basic

          console.log(
            `Insurance pricing - Provider: ${insurance}, Tier: ${insuranceTier}, Full: $${fullSessionPrice}, Copay: $${copayAmount}`
          )
        } else {
          // Fallback for unknown insurance - use 20% copay
          copayAmount = Math.round(baseRate * 0.2 * 100) / 100
          console.log(`Unknown insurance ${insurance} - using 20% copay: $${copayAmount}`)
        }
      } else {
        // No insurance - patient pays full provider base rate
        copayAmount = fullSessionPrice
        console.log(`No insurance - full price: $${fullSessionPrice}`)
      }
    } catch (error) {
      console.warn('Error calculating copay:', error)
      // Fallback: no insurance pricing
      copayAmount = fullSessionPrice
    }

    // Calculate duration if not provided
    let duration = durationMinutes || 50
    if (!durationMinutes && endTime) {
      const start = new Date(startTime)
      const end = new Date(endTime)
      duration = Math.round((end.getTime() - start.getTime()) / (1000 * 60))
    }

    // Generate unique appointment ID
    const appointmentId = `appt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    // Insert appointment into database
    // Note: If cal_com_event_id has a unique constraint, ON CONFLICT will handle duplicates
    // Otherwise, the existing check above will prevent duplicates
    const insertQuery = `
      INSERT INTO appointments (
        appointment_id,
        patient_id,
        provider_id,
        scheduled_at,
        duration_minutes,
        status,
        cal_com_event_id,
        copay_amount,
        payment_status,
        hold_expires_at,
        created_at,
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
      ON CONFLICT (cal_com_event_id) 
      WHERE cal_com_event_id IS NOT NULL
      DO UPDATE SET updated_at = NOW()
      RETURNING id, appointment_id, scheduled_at
    `

    // Parse and ensure time is in UTC
    // Cal.com sends times in ISO 8601 format which may include timezone
    const scheduledAt = new Date(startTime)
    // Ensure we store as UTC in the database
    const scheduledAtUTC = new Date(
      Date.UTC(
        scheduledAt.getUTCFullYear(),
        scheduledAt.getUTCMonth(),
        scheduledAt.getUTCDate(),
        scheduledAt.getUTCHours(),
        scheduledAt.getUTCMinutes(),
        scheduledAt.getUTCSeconds(),
        scheduledAt.getUTCMilliseconds()
      )
    )

    const now = new Date()
    const holdExpiresAt =
      scheduledAtUTC > now
        ? new Date(now.getTime() + 10 * 60 * 1000) // 10 minutes from now
        : null

    const insertResult = await db.query(insertQuery, [
      appointmentId,
      patientId,
      providerId,
      scheduledAtUTC.toISOString(), // Store as UTC ISO string
      duration,
      'booked',
      calComEventId.toString(),
      copayAmount,
      'pending',
      holdExpiresAt ? holdExpiresAt.toISOString() : null,
    ])

    await auditLog(db, {
      userId: patientId ?? 'system',
      action: 'WRITE',
      resourceType: 'appointment',
      resourceId: insertResult.rows[0]?.appointment_id,
      metadata: { providerId, calComEventId: calComEventId.toString() },
      req: request,
    })

    // If no rows returned, it means the appointment already exists (ON CONFLICT DO NOTHING)
    if (insertResult.rows.length === 0) {
      // Fetch the existing appointment
      const existingResult = await db.query(existingAppointmentQuery.replace('FOR UPDATE', ''), [
        calComEventId.toString(),
      ])
      if (existingResult.rows.length > 0) {
        let requiresCard = true
        if (patientId) {
          const cardCheck = await db.query(
            `SELECT 1 FROM patient_payment_methods WHERE patient_id = $1 AND is_default = true LIMIT 1`,
            [patientId]
          )
          requiresCard = cardCheck.rows.length === 0
        }
        return NextResponse.json({
          success: true,
          message: 'Appointment already exists',
          appointmentId: existingResult.rows[0].appointment_id,
          id: existingResult.rows[0].id,
          requiresCard,
        })
      }
    }

    // Create notifications for both patient and provider (non-blocking)
    if (patientId) {
      try {
        const { createServerNotification } = await import('@/lib/notifications/server')

        // Get provider name
        const providerName =
          providerResult.rows[0]?.first_name && providerResult.rows[0]?.last_name
            ? `${providerResult.rows[0].first_name} ${providerResult.rows[0].last_name}`
            : 'Provider'

        // Get patient name
        const patientName =
          patientResult.rows[0]?.first_name && patientResult.rows[0]?.last_name
            ? `${patientResult.rows[0].first_name} ${patientResult.rows[0].last_name}`
            : 'Patient'

        const scheduledDate = new Date(scheduledAt)
        const formattedDate = scheduledDate.toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })

        // Notification for provider
        await createServerNotification(
          providerId,
          'appointment',
          'New Appointment Booked',
          `${patientName} booked an appointment for ${formattedDate}`,
          `/dashboard/provider/schedule`
        )

        // Notification for patient
        await createServerNotification(
          patientId,
          'appointment',
          'Appointment Confirmed',
          `Your appointment with ${providerName} is scheduled for ${formattedDate}`,
          `/dashboard/patient/appointments`
        )
      } catch (error) {
        console.error('Error creating appointment notifications:', error)
        // Don't fail the appointment creation if notifications fail
      }
    }

    // Check if patient has a saved card on file for automatic post-session capture
    let requiresCard = true
    if (patientId) {
      const cardCheck = await db.query(
        `SELECT 1 FROM patient_payment_methods WHERE patient_id = $1 AND is_default = true LIMIT 1`,
        [patientId]
      )
      requiresCard = cardCheck.rows.length === 0
    }

    return NextResponse.json({
      success: true,
      message: 'Appointment created successfully',
      appointmentId: insertResult.rows[0]?.appointment_id,
      id: insertResult.rows[0]?.id,
      requiresCard,
    })
  } catch (error: unknown) {
    const err = error as { message?: string; code?: string; detail?: string; hint?: string }
    console.error('Error creating appointment from Cal.com:', {
      error: err.message,
      code: err.code,
      detail: err.detail,
    })
    return NextResponse.json(
      { error: 'Failed to create appointment', details: err.message, code: err.code },
      { status: 500 }
    )
  }
}
