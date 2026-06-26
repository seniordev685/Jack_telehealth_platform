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
    console.log('🔄 Running migration 011: Create audit_logs table...')

    const migrationSQL = fs.readFileSync(
      path.join(__dirname, 'migrations/011_create_audit_logs.sql'),
      'utf8'
    )

    await pool.query(migrationSQL)

    console.log('✅ Migration 011 completed successfully!')
    console.log('\n📝 Changes applied:')
    console.log('   - Created audit_logs table for HIPAA-compliant PHI access tracking')
    console.log('   - Created index on user_id')
    console.log('   - Created index on resource_type + resource_id')
    console.log('   - Created index on created_at')
  } catch (error) {
    console.error('❌ Migration failed:', error.message)
    console.error(error)
    process.exit(1)
  } finally {
    await pool.end()
  }
}

runMigration()
