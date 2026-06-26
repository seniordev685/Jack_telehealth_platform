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
    console.log('🔄 Running migration 012: Add AI consent flags...')

    const migrationSQL = fs.readFileSync(
      path.join(__dirname, 'migrations/012_add_ai_consent_flags.sql'),
      'utf8'
    )

    await pool.query(migrationSQL)

    console.log('✅ Migration 012 completed successfully!')
    console.log('\n📝 Changes applied:')
    console.log('   - Added ai_consent column to patient_profiles')
    console.log('   - Added ai_consent_at column to patient_profiles')
    console.log('   - Added ai_consent column to provider_profiles')
    console.log('   - Added ai_consent_at column to provider_profiles')
  } catch (error) {
    console.error('❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
