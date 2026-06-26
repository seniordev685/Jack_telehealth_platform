#!/usr/bin/env node

/**
 * Run Migration 009: Add UNIQUE constraint to patient_billing.appointment_id
 *
 * Usage: node scripts/run-migration-009.js
 */

const { Pool } = require('pg')
const fs = require('fs')
const path = require('path')

async function runMigration() {
  const connectionString = process.env.DATABASE_URL

  if (!connectionString) {
    console.error('❌ DATABASE_URL environment variable is not set')
    process.exit(1)
  }

  const pool = new Pool({ connectionString })

  try {
    console.log(
      '🚀 Starting Migration 009: Add UNIQUE constraint to patient_billing.appointment_id'
    )
    console.log('📂 Reading migration file...')

    const migrationPath = path.join(
      __dirname,
      'migrations',
      '009_add_patient_billing_unique_constraint.sql'
    )
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8')

    console.log('🔄 Executing migration...')
    await pool.query(migrationSQL)

    console.log('✅ Migration 009 completed successfully!')
    console.log('✨ patient_billing.appointment_id now has UNIQUE constraint')
  } catch (error) {
    console.error('❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
