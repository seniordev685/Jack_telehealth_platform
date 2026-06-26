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
    const { providerId, patientId, subjective, objective, assessment, plan } = body

    if (!providerId || !patientId) {
      return NextResponse.json(
        { error: 'Provider ID and Patient ID are required' },
        { status: 400 }
      )
    }

    if (!subjective || !objective || !assessment || !plan) {
      return NextResponse.json({ error: 'All SOAP sections are required' }, { status: 400 })
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 })
    }

    const db = getPool()

    // Test connection first
    await db.query('SELECT 1')

    // Generate unique note_id
    const noteId = `note_${randomUUID()}`

    // Insert standalone note (no appointment_id)
    const insertNoteQuery = `
      INSERT INTO clinical_notes (
        note_id,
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
      VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW(), NOW(), NOW())
      RETURNING note_id
    `

    const result = await db.query(insertNoteQuery, [
      noteId,
      providerId,
      patientId,
      subjective,
      objective,
      assessment,
      plan,
    ])

    await auditLog(db, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'clinical_note',
      resourceId: result.rows[0].note_id,
      metadata: { patientId, standalone: true },
      req: request,
    })

    return NextResponse.json({
      success: true,
      noteId: result.rows[0].note_id,
      message: 'Note created successfully!',
    })
  } catch (error: unknown) {
    const err =
      error instanceof Error
        ? error
        : { message: 'Unknown error', code: undefined, detail: undefined }
    console.error('Error creating standalone note:', {
      message: err.message,
      code: 'code' in err ? err.code : undefined,
      detail: 'detail' in err ? err.detail : undefined,
    })

    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to create note',
      },
      { status: 500 }
    )
  }
}
