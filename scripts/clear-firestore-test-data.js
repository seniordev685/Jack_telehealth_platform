#!/usr/bin/env node

/**
 * Clear Firestore Test Data
 * Removes all stress test messages and notifications from Firestore
 */

const admin = require('firebase-admin')
const path = require('path')

// Initialize Firebase Admin
try {
  const serviceAccount = require(path.join(__dirname, '../serviceAccountKey.json'))

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: process.env.FIREBASE_PROJECT_ID || 'jack-teletherapy',
  })
} catch {
  console.log('⚠ Using default credentials (may need to set GOOGLE_APPLICATION_CREDENTIALS)')
  admin.initializeApp({
    projectId: process.env.FIREBASE_PROJECT_ID || 'jack-teletherapy',
  })
}

const db = admin.firestore()

async function deleteCollection(collectionRef, batchSize = 500) {
  const query = collectionRef.limit(batchSize)

  return new Promise((resolve, reject) => {
    deleteQueryBatch(db, query, resolve).catch(reject)
  })
}

async function deleteQueryBatch(db, query, resolve) {
  const snapshot = await query.get()

  const batchSize = snapshot.size
  if (batchSize === 0) {
    // No more documents to delete
    resolve()
    return
  }

  // Delete documents in a batch
  const batch = db.batch()
  snapshot.docs.forEach(doc => {
    batch.delete(doc.ref)
  })
  await batch.commit()

  // Recurse on the next process tick
  process.nextTick(() => {
    deleteQueryBatch(db, query, resolve)
  })
}

async function clearTestData() {
  console.log('🧹 Clearing Firestore test data...\n')

  try {
    // 1. Clear test messages (containing "stress test", "Stress test", "test message")
    console.log('[1/3] Clearing test messages...')
    const messagesRef = db.collection('messages')

    // Query for messages with test patterns
    const testPatterns = ['stress test', 'Stress test', 'test message', 'Test message']
    let totalMessagesDeleted = 0

    for (const pattern of testPatterns) {
      const testMessagesQuery = messagesRef
        .where('content', '>=', pattern)
        .where('content', '<', pattern + '\uf8ff')

      const testMessages = await testMessagesQuery.get()

      if (testMessages.size > 0) {
        console.log(`  Found ${testMessages.size} messages with pattern "${pattern}"`)
        const batch = db.batch()
        testMessages.docs.forEach(doc => batch.delete(doc.ref))
        await batch.commit()
        totalMessagesDeleted += testMessages.size
      }
    }

    console.log(`  ✓ Deleted ${totalMessagesDeleted} test messages\n`)

    // 2. Clear test notifications
    console.log('[2/3] Clearing test notifications...')
    const notificationsRef = db.collection('notifications')

    const testNotificationsQuery = notificationsRef.where('type', 'in', [
      'stress_test',
      'test_notification',
    ])

    const testNotifications = await testNotificationsQuery.get()

    if (testNotifications.size > 0) {
      const batch = db.batch()
      testNotifications.docs.forEach(doc => batch.delete(doc.ref))
      await batch.commit()
      console.log(`  ✓ Deleted ${testNotifications.size} test notifications\n`)
    } else {
      console.log(`  ✓ No test notifications found\n`)
    }

    // 3. Clear any other test collections (if they exist)
    console.log('[3/3] Checking for other test collections...')

    const testCollections = ['stress_test_data', 'test_sessions']
    let otherTestData = 0

    for (const collectionName of testCollections) {
      const collectionRef = db.collection(collectionName)
      const snapshot = await collectionRef.limit(1).get()

      if (!snapshot.empty) {
        console.log(`  Found test collection: ${collectionName}`)
        await deleteCollection(collectionRef)
        otherTestData++
      }
    }

    if (otherTestData > 0) {
      console.log(`  ✓ Deleted ${otherTestData} test collections\n`)
    } else {
      console.log(`  ✓ No other test collections found\n`)
    }

    // Summary
    console.log('========================================')
    console.log('✨ Firestore cleanup complete!')
    console.log('========================================')
    console.log(`  Test messages deleted:       ${totalMessagesDeleted}`)
    console.log(`  Test notifications deleted:  ${testNotifications.size}`)
    console.log(`  Test collections deleted:    ${otherTestData}`)
    console.log('========================================\n')

    console.log('✓ Firestore is now clean and ready for UAT!')
  } catch (error) {
    console.error('❌ Error clearing Firestore test data:', error)
    throw error
  }
}

// Run the cleanup
clearTestData()
  .then(() => {
    process.exit(0)
  })
  .catch(err => {
    console.error('Failed to clear Firestore test data:', err)
    process.exit(1)
  })
