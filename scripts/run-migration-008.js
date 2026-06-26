#!/usr/bin/env node

/**
 * Database Migration Script - Create Note Templates Table
 * Run this script to create the note_templates table and seed default templates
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
    console.log('🔄 Connecting to database...')
    await pool.query('SELECT 1')
    console.log('✅ Connected to database successfully')

    // Read the migration file
    const migrationPath = path.join(__dirname, 'migrations', '008_create_note_templates.sql')
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8')

    console.log('\n🔄 Running migration: Create note_templates table...')

    // Split by semicolons and run each statement
    const statements = migrationSQL
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0)

    for (const statement of statements) {
      if (statement.trim()) {
        await pool.query(statement)
      }
    }

    console.log('✅ Migration completed successfully!')
    console.log('\n📋 Summary:')
    console.log('  - Created note_templates table')
    console.log('  - Added index for faster queries')
    console.log('  - Seeded default templates for existing providers')

    // Check how many templates were created
    const result = await pool.query('SELECT COUNT(*) as count FROM note_templates')
    console.log(`  - Total templates in database: ${result.rows[0].count}`)
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
