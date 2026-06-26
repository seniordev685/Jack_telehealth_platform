#!/usr/bin/env node

/**
 * Create UAT Test Accounts for Beta Testers
 * Run: node scripts/create-uat-accounts.js
 */

const admin = require('firebase-admin')
const { Pool } = require('pg')

// Initialize Firebase Admin
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
  })
}

// Initialize PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})

// Test account data
const PATIENT_ACCOUNTS = [
  { email: 'sarah.johnson@example.com', firstName: 'Sarah', lastName: 'Johnson' },
  { email: 'michael.chen@example.com', firstName: 'Michael', lastName: 'Chen' },
  { email: 'emma.rodriguez@example.com', firstName: 'Emma', lastName: 'Rodriguez' },
  { email: 'david.kim@example.com', firstName: 'David', lastName: 'Kim' },
  { email: 'olivia.taylor@example.com', firstName: 'Olivia', lastName: 'Taylor' },
  { email: 'james.anderson@example.com', firstName: 'James', lastName: 'Anderson' },
  { email: 'sophia.martinez@example.com', firstName: 'Sophia', lastName: 'Martinez' },
  { email: 'william.garcia@example.com', firstName: 'William', lastName: 'Garcia' },
  { email: 'ava.lee@example.com', firstName: 'Ava', lastName: 'Lee' },
  { email: 'ethan.nguyen@example.com', firstName: 'Ethan', lastName: 'Nguyen' },
]

const PROVIDER_ACCOUNTS = [
  {
    email: 'dr.james.wilson@example.com',
    firstName: 'James',
    lastName: 'Wilson',
    specialty: 'Cognitive Behavioral Therapy',
    bio: 'Licensed Clinical Psychologist with 10+ years of experience specializing in CBT for anxiety and depression.',
    credentials: 'PhD, Licensed Clinical Psychologist',
    hourlyRate: 150,
  },
  {
    email: 'dr.maria.garcia@example.com',
    firstName: 'Maria',
    lastName: 'Garcia',
    specialty: 'Family Therapy',
    bio: 'Licensed Marriage and Family Therapist helping families navigate challenges and build stronger relationships.',
    credentials: 'LMFT, MA in Family Therapy',
    hourlyRate: 140,
  },
  {
    email: 'dr.robert.chen@example.com',
    firstName: 'Robert',
    lastName: 'Chen',
    specialty: 'Child Psychology',
    bio: 'Pediatric psychologist specializing in developmental disorders, ADHD, and behavioral issues in children.',
    credentials: 'PsyD, Board Certified in Child Psychology',
    hourlyRate: 160,
  },
  {
    email: 'dr.emily.davis@example.com',
    firstName: 'Emily',
    lastName: 'Davis',
    specialty: 'Trauma Therapy',
    bio: 'Trauma-informed therapist using EMDR and somatic experiencing to help clients heal from trauma.',
    credentials: 'LCSW, EMDR Certified',
    hourlyRate: 155,
  },
  {
    email: 'dr.john.smith@example.com',
    firstName: 'John',
    lastName: 'Smith',
    specialty: 'Couples Therapy',
    bio: 'Certified Gottman therapist helping couples improve communication and strengthen their relationships.',
    credentials: 'PhD, Gottman Certified',
    hourlyRate: 165,
  },
]

const DEFAULT_PASSWORD = '123qwe!@#QWE'

async function createAccount(email, password, firstName, lastName, role) {
  try {
    // Create Firebase Auth user
    const userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: `${firstName} ${lastName}`,
      emailVerified: true, // Pre-verify for testing
    })
    console.log(`✅ Created Firebase user: ${email} (${userRecord.uid})`)

    // Create PostgreSQL user record
    await pool.query(
      `INSERT INTO users (uid, email, first_name, last_name, user_type)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE 
       SET uid = EXCLUDED.uid,
           first_name = EXCLUDED.first_name,
           last_name = EXCLUDED.last_name`,
      [userRecord.uid, email, firstName, lastName, role]
    )

    console.log(`✅ Created PostgreSQL user: ${email} (${userRecord.uid})`)

    return { firebaseUid: userRecord.uid, postgresId: userRecord.uid }
  } catch (error) {
    if (error.code === 'auth/email-already-exists') {
      console.log(`⚠️  User already exists: ${email} - updating...`)

      // Get existing user and update password
      const userRecord = await admin.auth().getUserByEmail(email)
      await admin.auth().updateUser(userRecord.uid, {
        password,
        displayName: `${firstName} ${lastName}`,
        emailVerified: true,
      })

      // Insert/Update PostgreSQL
      await pool.query(
        `INSERT INTO users (uid, email, first_name, last_name, user_type)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO UPDATE 
         SET uid = EXCLUDED.uid,
             first_name = EXCLUDED.first_name,
             last_name = EXCLUDED.last_name`,
        [userRecord.uid, email, firstName, lastName, role]
      )

      console.log(`✅ Updated existing user: ${email}`)
      return { firebaseUid: userRecord.uid, postgresId: userRecord.uid }
    }
    throw error
  }
}

async function createPatientProfile(userId, email) {
  try {
    await pool.query(
      `INSERT INTO patient_profiles (patient_id, user_id, emergency_contact_name, emergency_contact_phone)
       VALUES ($1, $1, 'Emergency Contact', '555-0100')
       ON CONFLICT (patient_id) DO NOTHING`,
      [userId]
    )
    console.log(`✅ Created patient profile for: ${email}`)
  } catch (error) {
    console.error(`❌ Error creating patient profile for ${email}:`, error.message)
  }
}

async function createProviderProfile(userId, provider) {
  try {
    await pool.query(
      `INSERT INTO provider_profiles 
       (provider_id, user_id, bio, credentials, base_rate)
       VALUES ($1, $1, $2, $3, $4)
       ON CONFLICT (provider_id) DO UPDATE
       SET bio = EXCLUDED.bio,
           credentials = EXCLUDED.credentials,
           base_rate = EXCLUDED.base_rate`,
      [userId, provider.bio, provider.credentials, provider.hourlyRate]
    )
    console.log(`✅ Created provider profile for: ${provider.email}`)
  } catch (error) {
    console.error(`❌ Error creating provider profile for ${provider.email}:`, error.message)
  }
}

async function main() {
  console.log('🚀 Creating UAT Test Accounts...\n')
  console.log('='.repeat(60))

  // Create patient accounts
  console.log('\n📋 Creating Patient Accounts...\n')
  for (const patient of PATIENT_ACCOUNTS) {
    try {
      const { postgresId } = await createAccount(
        patient.email,
        DEFAULT_PASSWORD,
        patient.firstName,
        patient.lastName,
        'patient'
      )

      if (postgresId) {
        await createPatientProfile(postgresId, patient.email)
      }
      console.log('')
    } catch (error) {
      console.error(`❌ Error creating patient ${patient.email}:`, error.message)
    }
  }

  // Create provider accounts
  console.log('\n👨‍⚕️ Creating Provider Accounts...\n')
  for (const provider of PROVIDER_ACCOUNTS) {
    try {
      const { postgresId } = await createAccount(
        provider.email,
        DEFAULT_PASSWORD,
        provider.firstName,
        provider.lastName,
        'provider'
      )
      if (postgresId) {
        await createProviderProfile(postgresId, provider)
      }
      console.log('')
    } catch (error) {
      console.error(`❌ Error creating provider ${provider.email}:`, error.message)
    }
  }

  console.log('='.repeat(60))
  console.log('\n✅ UAT Account Creation Complete!\n')
  console.log('📧 Accounts Created:')
  console.log(`   - ${PATIENT_ACCOUNTS.length} patients`)
  console.log(`   - ${PROVIDER_ACCOUNTS.length} providers`)
  console.log(`   - Default password: ${DEFAULT_PASSWORD}`)
  console.log('\n📝 Next Steps:')
  console.log('   1. Verify accounts can login')
  console.log('   2. Send credentials to beta testers')
  console.log('   3. Complete UAT guide with production URL')
  console.log(
    '\n🎯 Production URL: https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app'
  )
}

main()
  .then(() => {
    console.log('\n✅ Done!')
    process.exit(0)
  })
  .catch(error => {
    console.error('\n❌ Error:', error)
    process.exit(1)
  })
