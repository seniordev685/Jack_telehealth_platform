import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { randomUUID } from 'crypto'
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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      appointmentId,
      providerId,
      patientId,
      subjective,
      objective,
      assessment,
      plan,
      isSigned = false,
    } = body

    console.log('[Notes Save API] Received request:', {
      appointmentId,
      providerId,
      patientId,
      isSigned,
      hasSubjective: !!subjective,
      hasObjective: !!objective,
      hasAssessment: !!assessment,
      hasPlan: !!plan,
    })

    if (!appointmentId || !providerId || !patientId) {
      console.error('[Notes Save API] Missing required fields:', {
        hasAppointmentId: !!appointmentId,
        hasProviderId: !!providerId,
        hasPatientId: !!patientId,
      })
      return NextResponse.json(
        { error: 'Appointment ID, Provider ID, and Patient ID are required' },
        { status: 400 }
      )
    }

    if (isSigned && (!subjective || !objective || !assessment || !plan)) {
      return NextResponse.json(
        { error: 'All SOAP sections are required when signing a note' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Get appointment ID (integer) from appointment_id (string)
    console.log('[Notes Save API] Looking up appointment:', { appointmentId, providerId })
    const appointmentQuery = await db.query(
      `SELECT id FROM appointments WHERE appointment_id = $1 AND provider_id = $2`,
      [appointmentId, providerId]
    )

    console.log('[Notes Save API] Appointment lookup result:', {
      found: appointmentQuery.rows.length > 0,
      rows: appointmentQuery.rows,
    })

    if (appointmentQuery.rows.length === 0) {
      console.error('[Notes Save API] Appointment not found for:', { appointmentId, providerId })
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const appointmentDbId = appointmentQuery.rows[0].id
    console.log('[Notes Save API] Found appointment database ID:', appointmentDbId)

    // Generate unique note_id
    const noteId = `note_${randomUUID()}`

    // Check if note already exists for this appointment
    const existingNoteQuery = await db.query(
      `SELECT id, note_id FROM clinical_notes WHERE appointment_id = $1`,
      [appointmentDbId]
    )

    if (existingNoteQuery.rows.length > 0) {
      // Update existing note
      const updateNoteQuery = `
        UPDATE clinical_notes
        SET
          subjective = $1,
          objective = $2,
          assessment = $3,
          plan = $4,
          is_signed = $5,
          signed_at = CASE WHEN $5 = true AND signed_at IS NULL THEN NOW() ELSE signed_at END,
          updated_at = NOW()
        WHERE appointment_id = $6
        RETURNING note_id
      `

      const result = await db.query(updateNoteQuery, [
        subjective || null,
        objective || null,
        assessment || null,
        plan || null,
        isSigned,
        appointmentDbId,
      ])

      // If note is signed, mark appointment as completed
      if (isSigned) {
        console.log('[Notes Save API] Note is signed (update), marking appointment as completed')
        await db.query(
          `UPDATE appointments 
           SET status = 'completed', updated_at = NOW() 
           WHERE id = $1`,
          [appointmentDbId]
        )
        console.log('[Notes Save API] Appointment marked as completed')
      }

      await auditLog(db, {
        userId: providerId,
        action: 'WRITE',
        resourceType: 'clinical_note',
        resourceId: result.rows[0].note_id,
        metadata: { appointmentId, isSigned },
        req: request,
      })

      return NextResponse.json({
        success: true,
        noteId: result.rows[0].note_id,
        message: isSigned ? 'Note completed successfully!' : 'Draft saved successfully!',
      })
    } else {
      // Insert new note
      console.log('[Notes Save API] Inserting new note with values:', {
        noteId,
        appointmentDbId,
        providerId,
        patientId,
        isSigned,
      })

      const insertNoteQuery = `
        INSERT INTO clinical_notes (
          note_id,
          appointment_id,
          provider_id,
          patient_id,
          subjective,
          objective,
          assessment,
          plan,
          is_signed,
          signed_at,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
        RETURNING note_id
      `

      const result = await db.query(insertNoteQuery, [
        noteId,
        appointmentDbId,
        providerId,
        patientId,
        subjective || null,
        objective || null,
        assessment || null,
        plan || null,
        isSigned,
        isSigned ? new Date() : null,
      ])

      console.log('[Notes Save API] Note inserted successfully:', result.rows[0])

      // If note is signed, mark appointment as completed
      if (isSigned) {
        console.log('[Notes Save API] Note is signed, marking appointment as completed')
        await db.query(
          `UPDATE appointments
           SET status = 'completed', updated_at = NOW()
           WHERE id = $1`,
          [appointmentDbId]
        )
        console.log('[Notes Save API] Appointment marked as completed')
      }

      await auditLog(db, {
        userId: providerId,
        action: 'WRITE',
        resourceType: 'clinical_note',
        resourceId: result.rows[0].note_id,
        metadata: { appointmentId, isSigned },
        req: request,
      })

      return NextResponse.json({
        success: true,
        noteId: result.rows[0].note_id,
        message: isSigned ? 'Note completed successfully!' : 'Draft saved successfully!',
      })
    }
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined }
    console.error('Error saving note:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
    })

    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to save note',
      },
      { status: 500 }
    )
  }
}
