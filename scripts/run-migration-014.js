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
    console.log('🔄 Running migration 014: Create session_summaries table...')

    const migrationSQL = fs.readFileSync(
      path.join(__dirname, 'migrations/014_create_session_summaries.sql'),
      'utf8'
    )

    await pool.query(migrationSQL)

    console.log('✅ Migration 014 completed successfully!')
    console.log('\n📝 Changes applied:')
    console.log('   - Created session_summaries table')
    console.log('   - Added indexes on provider_id and patient_id')
  } catch (error) {
    console.error('❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
