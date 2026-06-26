const { Pool } = require('pg')
const fs = require('fs')
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '../.env.local') })

async function runMigration() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  })

  try {
    console.log('🔄 Running migration 013: Add AI draft columns to clinical_notes...')

    const migrationSQL = fs.readFileSync(
      path.join(__dirname, 'migrations/013_add_ai_draft_to_notes.sql'),
      'utf8'
    )

    await pool.query(migrationSQL)

    console.log('✅ Migration 013 completed successfully!')
    console.log('\n📝 Changes applied:')
    console.log('   - Added ai_generated column to clinical_notes')
    console.log('   - Added ai_draft column to clinical_notes')
    console.log('   - Created index on ai_draft for pending review queries')
  } catch (error) {
    console.error('❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
