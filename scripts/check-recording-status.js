#!/usr/bin/env node

/**
 * Check Recording Status in Database
 * Verifies if recordings are being created and their status
 */

const { Pool } = require('pg')
require('dotenv').config({ path: '.env.local' })

async function checkRecordings() {
  const connectionString = process.env.DATABASE_URL

  if (!connectionString) {
    console.error('❌ DATABASE_URL not found in .env.local')
    process.exit(1)
  }

  const pool = new Pool({ connectionString })

  try {
    console.log('\n🔍 Checking recording status in database...\n')

    // Get all recordings
    const result = await pool.query(`
      SELECT 
        sr.recording_id,
        sr.livekit_recording_id,
        sr.recording_url,
        sr.recording_status,
        sr.created_at,
        sr.completed_at,
        a.appointment_id
      FROM session_recordings sr
      JOIN appointments a ON sr.appointment_id = a.id
      ORDER BY sr.created_at DESC
      LIMIT 10
    `)

    if (result.rows.length === 0) {
      console.log('📝 No recordings found in database.\n')
      console.log('💡 Try recording a session first:\n')
      console.log('   1. Start a session')
      console.log('   2. Click Record button')
      console.log('   3. Stop recording after a few seconds\n')
      return
    }

    console.log(`📊 Found ${result.rows.length} recording(s):\n`)

    result.rows.forEach((recording, index) => {
      console.log(`${index + 1}. Recording ID: ${recording.recording_id}`)
      console.log(`   LiveKit ID: ${recording.livekit_recording_id}`)
      console.log(`   Status: ${recording.recording_status}`)
      console.log(`   File path: ${recording.recording_url}`)
      console.log(`   Created: ${recording.created_at}`)
      console.log(`   Completed: ${recording.completed_at || 'Not yet'}`)
      console.log(`   Appointment: ${recording.appointment_id}\n`)
    })

    // Check for processing recordings
    const processing = result.rows.filter(r => r.recording_status === 'processing')
    if (processing.length > 0) {
      console.log(`⏳ ${processing.length} recording(s) still processing...`)
      console.log('   These recordings have been stopped but LiveKit is still encoding.\n')
    }

    // Check for completed recordings
    const completed = result.rows.filter(r => r.recording_status === 'completed')
    if (completed.length > 0) {
      console.log(`✅ ${completed.length} recording(s) completed.`)
      console.log('   These should be available for download.\n')

      // Check if files actually exist in MinIO
      console.log('🔍 Checking if files exist in MinIO...')
      const { S3Client, HeadObjectCommand } = require('@aws-sdk/client-s3')

      const s3Client = new S3Client({
        region: process.env.AWS_REGION || process.env.S3_REGION || 'us-east-1',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY || 'minioadmin',
          secretAccessKey:
            process.env.AWS_SECRET_ACCESS_KEY || process.env.S3_SECRET_KEY || 'minioadmin',
        },
        endpoint: process.env.S3_ENDPOINT,
        forcePathStyle: true,
      })

      for (const rec of completed) {
        try {
          const command = new HeadObjectCommand({
            Bucket: 'livekit-recordings',
            Key: rec.recording_url,
          })
          await s3Client.send(command)
          console.log(`   ✅ ${rec.recording_url} EXISTS in MinIO`)
        } catch (error) {
          console.log(`   ❌ ${rec.recording_url} NOT FOUND in MinIO`)
          console.log(`      Error: ${error.message}`)
        }
      }
      console.log()
    }

    // Check for failed recordings
    const failed = result.rows.filter(r => r.recording_status === 'failed')
    if (failed.length > 0) {
      console.log(`❌ ${failed.length} recording(s) failed.`)
      console.log('   Check LiveKit server logs for errors.\n')
    }
  } catch (error) {
    console.error('❌ Error:', error.message)
  } finally {
    await pool.end()
  }
}

checkRecordings()
