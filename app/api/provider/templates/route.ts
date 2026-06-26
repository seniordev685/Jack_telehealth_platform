import { NextResponse } from 'next/server'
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

export async function GET(request: Request) {
  const url = new URL(request.url)
  const providerId = url.searchParams.get('providerId')

  if (!providerId) {
    return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - returning empty templates')
    return NextResponse.json(
      { templates: [], _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    // Get custom templates for this provider
    const templatesQuery = `
      SELECT 
        id,
        provider_id,
        name,
        description,
        subjective_template,
        objective_template,
        assessment_template,
        plan_template,
        created_at,
        updated_at
      FROM note_templates
      WHERE provider_id = $1
      ORDER BY created_at DESC
    `

    const result = await db.query(templatesQuery, [providerId])

    interface TemplateRow {
      id: string | number
      provider_id: string
      name: string
      description?: string | null
      subjective_template?: string | null
      objective_template?: string | null
      assessment_template?: string | null
      plan_template?: string | null
      created_at: Date | string
      updated_at: Date | string
    }
    const templates = result.rows.map((row: TemplateRow) => ({
      id: row.id,
      providerId: row.provider_id,
      name: row.name,
      description: row.description,
      subjectiveTemplate: row.subjective_template,
      objectiveTemplate: row.objective_template,
      assessmentTemplate: row.assessment_template,
      planTemplate: row.plan_template,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))

    auditLog(db, {
      userId: providerId,
      action: 'READ',
      resourceType: 'note_templates',
      resourceId: providerId,
      req: request,
    })

    return NextResponse.json({ templates }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error fetching templates:', err)
    return NextResponse.json(
      {
        templates: [],
        _error: err.message || 'Failed to fetch templates',
      },
      { status: 200 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      providerId,
      name,
      description,
      subjectiveTemplate,
      objectiveTemplate,
      assessmentTemplate,
      planTemplate,
    } = body

    if (!providerId || !name) {
      return NextResponse.json(
        { success: false, error: 'Provider ID and name are required' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json(
        { success: false, error: 'Database not configured' },
        { status: 500 }
      )
    }

    const db = getPool()

    const insertQuery = `
      INSERT INTO note_templates (
        provider_id,
        name,
        description,
        subjective_template,
        objective_template,
        assessment_template,
        plan_template,
        created_at,
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
      RETURNING id, name
    `

    const result = await db.query(insertQuery, [
      providerId,
      name,
      description || '',
      subjectiveTemplate || '',
      objectiveTemplate || '',
      assessmentTemplate || '',
      planTemplate || '',
    ])

    const db2 = getPool()
    auditLog(db2, {
      userId: providerId,
      action: 'WRITE',
      resourceType: 'note_template',
      resourceId: String(result.rows[0].id),
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: 'Template created successfully',
      template: {
        id: result.rows[0].id,
        name: result.rows[0].name,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error creating template:', err)
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to create template' },
      { status: 500 }
    )
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json()
    const {
      templateId,
      providerId,
      name,
      description,
      subjectiveTemplate,
      objectiveTemplate,
      assessmentTemplate,
      planTemplate,
    } = body

    if (!templateId || !providerId || !name) {
      return NextResponse.json(
        { success: false, error: 'Template ID, Provider ID, and name are required' },
        { status: 400 }
      )
    }

    if (!process.env.DATABASE_URL) {
      return NextResponse.json(
        { success: false, error: 'Database not configured' },
        { status: 500 }
      )
    }

    const db = getPool()

    // Verify the template belongs to this provider
    const checkQuery = `SELECT id FROM note_templates WHERE id = $1 AND provider_id = $2`
    const checkResult = await db.query(checkQuery, [templateId, providerId])

    if (checkResult.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Template not found or access denied' },
        { status: 404 }
      )
    }

    const updateQuery = `
      UPDATE note_templates
      SET 
        name = $1,
        description = $2,
        subjective_template = $3,
        objective_template = $4,
        assessment_template = $5,
        plan_template = $6,
        updated_at = NOW()
      WHERE id = $7 AND provider_id = $8
      RETURNING id, name
    `

    const result = await db.query(updateQuery, [
      name,
      description || '',
      subjectiveTemplate || '',
      objectiveTemplate || '',
      assessmentTemplate || '',
      planTemplate || '',
      templateId,
      providerId,
    ])

    return NextResponse.json({
      success: true,
      message: 'Template updated successfully',
      template: {
        id: result.rows[0].id,
        name: result.rows[0].name,
      },
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error updating template:', err)
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update template' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  const url = new URL(request.url)
  const templateId = url.searchParams.get('templateId')
  const providerId = url.searchParams.get('providerId')

  if (!templateId || !providerId) {
    return NextResponse.json(
      { success: false, error: 'Template ID and Provider ID are required' },
      { status: 400 }
    )
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ success: false, error: 'Database not configured' }, { status: 500 })
  }

  try {
    const db = getPool()

    // Verify the template belongs to this provider before deleting
    const deleteQuery = `
      DELETE FROM note_templates
      WHERE id = $1 AND provider_id = $2
      RETURNING id, name
    `

    const result = await db.query(deleteQuery, [templateId, providerId])

    if (result.rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Template not found or access denied' },
        { status: 404 }
      )
    }

    const db3 = getPool()
    auditLog(db3, {
      userId: providerId,
      action: 'DELETE',
      resourceType: 'note_template',
      resourceId: templateId,
      req: request,
    })

    return NextResponse.json({
      success: true,
      message: `Template "${result.rows[0].name}" deleted successfully`,
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('Error deleting template:', err)
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to delete template' },
      { status: 500 }
    )
  }
}
