#!/usr/bin/env node

/**
 * Seed Database with Realistic Demo Data
 * Creates professional, realistic demo data for UAT and client presentations
 */

const { Pool } = require('pg')

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})

// Demo data
const demoPatients = [
  {
    email: 'sarah.johnson@example.com',
    firstName: 'Sarah',
    lastName: 'Johnson',
    phone: '555-0101',
  },
  { email: 'michael.chen@example.com', firstName: 'Michael', lastName: 'Chen', phone: '555-0102' },
  {
    email: 'emma.rodriguez@example.com',
    firstName: 'Emma',
    lastName: 'Rodriguez',
    phone: '555-0103',
  },
  {
    email: 'james.williams@example.com',
    firstName: 'James',
    lastName: 'Williams',
    phone: '555-0104',
  },
  { email: 'olivia.brown@example.com', firstName: 'Olivia', lastName: 'Brown', phone: '555-0105' },
  { email: 'noah.davis@example.com', firstName: 'Noah', lastName: 'Davis', phone: '555-0106' },
  {
    email: 'sophia.miller@example.com',
    firstName: 'Sophia',
    lastName: 'Miller',
    phone: '555-0107',
  },
  { email: 'liam.garcia@example.com', firstName: 'Liam', lastName: 'Garcia', phone: '555-0108' },
  { email: 'ava.martinez@example.com', firstName: 'Ava', lastName: 'Martinez', phone: '555-0109' },
  { email: 'ethan.lopez@example.com', firstName: 'Ethan', lastName: 'Lopez', phone: '555-0110' },
]

const demoProviders = [
  {
    email: 'dr.james.wilson@therapycare.com',
    firstName: 'James',
    lastName: 'Wilson',
    specialty: 'Cognitive Behavioral Therapy',
    bio: "Dr. Wilson is a licensed clinical psychologist with over 15 years of experience specializing in CBT, anxiety disorders, and depression. He holds a Ph.D. from Stanford University and is passionate about helping individuals overcome life's challenges through evidence-based therapeutic approaches.",
    hourlyRate: 150,
    npi: '1234567890',
  },
  {
    email: 'dr.emily.patel@mindwellness.com',
    firstName: 'Emily',
    lastName: 'Patel',
    specialty: 'Trauma & PTSD',
    bio: 'Dr. Patel specializes in trauma-informed care and EMDR therapy. With 12 years of clinical experience, she has helped hundreds of patients recover from PTSD, childhood trauma, and complex trauma. She creates a safe, compassionate space for healing.',
    hourlyRate: 175,
    npi: '2345678901',
  },
  {
    email: 'dr.michael.thompson@calmminds.com',
    firstName: 'Michael',
    lastName: 'Thompson',
    specialty: 'Couples & Family Therapy',
    bio: 'Dr. Thompson is a marriage and family therapist with expertise in relationship counseling, communication skills, and conflict resolution. He uses the Gottman Method and has helped countless couples strengthen their relationships over his 10-year career.',
    hourlyRate: 160,
    npi: '3456789012',
  },
  {
    email: 'dr.lisa.chang@hopehealing.com',
    firstName: 'Lisa',
    lastName: 'Chang',
    specialty: 'Child & Adolescent Therapy',
    bio: 'Dr. Chang specializes in working with children, teens, and young adults facing anxiety, depression, ADHD, and behavioral challenges. Her playful yet professional approach helps young people feel comfortable and make real progress.',
    hourlyRate: 140,
    npi: '4567890123',
  },
  {
    email: 'dr.robert.kim@innerpeace.com',
    firstName: 'Robert',
    lastName: 'Kim',
    specialty: 'Mindfulness & Stress Management',
    bio: 'Dr. Kim integrates mindfulness-based stress reduction (MBSR) with traditional therapy. He helps clients manage stress, build resilience, and find balance through meditation, breathing techniques, and cognitive strategies.',
    hourlyRate: 155,
    npi: '5678901234',
  },
]

async function seedDemoData() {
  console.log('🌱 Seeding demo data...\n')

  try {
    // 1. Create demo patients
    console.log('[1/4] Creating demo patients...')
    const patientIds = []

    for (const patient of demoPatients) {
      const userResult = await pool.query(
        `
        INSERT INTO users (email, first_name, last_name, role, phone, email_verified, created_at)
        VALUES ($1, $2, $3, 'patient', $4, true, NOW())
        ON CONFLICT (email) DO UPDATE SET
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name
        RETURNING id
      `,
        [patient.email, patient.firstName, patient.lastName, patient.phone]
      )

      const userId = userResult.rows[0].id
      patientIds.push(userId)

      // Create patient profile
      await pool.query(
        `
        INSERT INTO patient_profiles (user_id, date_of_birth, insurance_provider, created_at)
        VALUES ($1, '1990-01-01', 'Blue Cross Blue Shield', NOW())
        ON CONFLICT (user_id) DO NOTHING
      `,
        [userId]
      )
    }
    console.log(`  ✓ Created ${patientIds.length} patients\n`)

    // 2. Create demo providers
    console.log('[2/4] Creating demo providers...')
    const providerIds = []

    for (const provider of demoProviders) {
      const userResult = await pool.query(
        `
        INSERT INTO users (email, first_name, last_name, role, phone, email_verified, created_at)
        VALUES ($1, $2, $3, 'provider', '555-9999', true, NOW())
        ON CONFLICT (email) DO UPDATE SET
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name
        RETURNING id
      `,
        [provider.email, provider.firstName, provider.lastName]
      )

      const userId = userResult.rows[0].id
      providerIds.push(userId)

      // Create provider profile
      await pool.query(
        `
        INSERT INTO provider_profiles (
          user_id, specialty, bio, hourly_rate, npi_number, 
          license_number, is_verified, created_at
        )
        VALUES ($1, $2, $3, $4, $5, 'LIC' || $5, true, NOW())
        ON CONFLICT (user_id) DO UPDATE SET
          specialty = EXCLUDED.specialty,
          bio = EXCLUDED.bio,
          hourly_rate = EXCLUDED.hourly_rate
      `,
        [userId, provider.specialty, provider.bio, provider.hourlyRate, provider.npi]
      )
    }
    console.log(`  ✓ Created ${providerIds.length} providers\n`)

    // 3. Create realistic upcoming appointments (next 2 weeks)
    console.log('[3/4] Creating demo appointments...')
    let appointmentCount = 0

    // Create appointments for next 14 days
    for (let day = 1; day <= 14; day++) {
      // 1-2 appointments per day
      const aptsPerDay = Math.random() < 0.3 ? 1 : 2

      for (let apt = 0; apt < aptsPerDay; apt++) {
        const patientId = patientIds[Math.floor(Math.random() * patientIds.length)]
        const providerId = providerIds[Math.floor(Math.random() * providerIds.length)]

        // Random time between 9 AM and 5 PM
        const hour = 9 + Math.floor(Math.random() * 8)
        const scheduledAt = new Date()
        scheduledAt.setDate(scheduledAt.getDate() + day)
        scheduledAt.setHours(hour, 0, 0, 0)

        await pool.query(
          `
          INSERT INTO appointments (
            patient_id, provider_id, scheduled_at, 
            duration_minutes, status, copay_amount, created_at
          )
          VALUES ($1, $2, $3, 60, 'booked', 30, NOW())
        `,
          [patientId, providerId, scheduledAt]
        )

        appointmentCount++
      }
    }
    console.log(`  ✓ Created ${appointmentCount} appointments\n`)

    // 4. Create sample messages
    console.log('[4/4] Creating demo messages...')
    const sampleMessages = [
      {
        content: 'Hi, I wanted to confirm our appointment for tomorrow.',
        from: 'patient',
        to: 'provider',
      },
      { content: 'Yes, looking forward to it! See you at 2pm.', from: 'provider', to: 'patient' },
      {
        content: 'I have a question about the homework assignment.',
        from: 'patient',
        to: 'provider',
      },
      { content: 'Of course! What would you like to know?', from: 'provider', to: 'patient' },
      {
        content: 'Thank you for the session today, it was really helpful.',
        from: 'patient',
        to: 'provider',
      },
      {
        content: "I'm glad to hear that! Keep up the great work.",
        from: 'provider',
        to: 'patient',
      },
    ]

    let messageCount = 0

    // Create message threads between patients and providers
    for (let i = 0; i < 8; i++) {
      const patientId = patientIds[Math.floor(Math.random() * patientIds.length)]
      const providerId = providerIds[Math.floor(Math.random() * providerIds.length)]

      // Create 2-4 messages in each thread
      const msgsInThread = 2 + Math.floor(Math.random() * 3)

      for (let m = 0; m < msgsInThread; m++) {
        const msg = sampleMessages[Math.floor(Math.random() * sampleMessages.length)]
        const senderId = msg.from === 'patient' ? patientId : providerId
        const receiverId = msg.from === 'patient' ? providerId : patientId

        await pool.query(
          `
          INSERT INTO messages (sender_id, receiver_id, content, created_at)
          VALUES ($1, $2, $3, NOW() - INTERVAL '${m} hours')
        `,
          [senderId, receiverId, msg.content]
        )

        messageCount++
      }
    }
    console.log(`  ✓ Created ${messageCount} messages\n`)

    // Summary
    console.log('========================================')
    console.log('✨ Demo data seeded successfully!')
    console.log('========================================')
    console.log(`  Patients:     ${patientIds.length}`)
    console.log(`  Providers:    ${providerIds.length}`)
    console.log(`  Appointments: ${appointmentCount}`)
    console.log(`  Messages:     ${messageCount}`)
    console.log('========================================\n')
  } catch (error) {
    console.error('❌ Error seeding demo data:', error)
    throw error
  } finally {
    await pool.end()
  }
}

// Run the seeding
seedDemoData()
  .then(() => {
    console.log('✓ Done!')
    process.exit(0)
  })
  .catch(err => {
    console.error('Failed to seed demo data:', err)
    process.exit(1)
  })
