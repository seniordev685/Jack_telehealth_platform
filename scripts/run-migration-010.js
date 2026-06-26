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
    console.log('🔄 Running migration 010: Add Cal.com OAuth tokens...')

    const migrationSQL = fs.readFileSync(
      path.join(__dirname, 'migrations/010_add_calcom_oauth_tokens.sql'),
      'utf8'
    )

    await pool.query(migrationSQL)

    console.log('✅ Migration 010 completed successfully!')
    console.log('\n📝 Changes applied:')
    console.log('   - Added cal_com_access_token column to provider_profiles')
    console.log('   - Added cal_com_refresh_token column to provider_profiles')
    console.log('   - Added cal_com_token_expires_at column to provider_profiles')
    console.log('   - Added cal_com_user_id column to provider_profiles')
    console.log('   - Added cal_com_connected_at column to provider_profiles')
    console.log('   - Created index on cal_com_user_id')
  } catch (error) {
    console.error('❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
