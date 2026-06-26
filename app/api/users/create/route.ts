import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/firebase/config'
import { doc, setDoc, getDoc } from 'firebase/firestore'
import { Pool } from 'pg'
import { auditLog } from '@/lib/audit/logger'

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured')
    }
    pool = new Pool({ connectionString })
  }
  return pool
}

/**
 * Create user document in both Firestore (if available) and PostgreSQL
 * This stores user metadata including userType (patient/provider)
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { uid, email, firstName, lastName, displayName, userType, createdAt, phone } = body

    if (!uid || !email || !userType) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const results = {
      firestore: false,
      postgresql: false,
      errors: [] as string[],
    }

    // 1. Create user in Firestore (if available) - non-blocking
    if (db) {
      try {
        const userRef = doc(db, 'users', uid)
        await setDoc(userRef, {
          uid,
          email,
          firstName: firstName || null,
          lastName: lastName || null,
          displayName: displayName || email.split('@')[0],
          userType, // "patient" or "provider"
          createdAt: createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
        results.firestore = true
      } catch (firestoreError: unknown) {
        const err =
          firestoreError instanceof Error
            ? firestoreError
            : { message: 'Unknown error', code: undefined }
        // Firestore errors are non-critical
        if (('code' in err && err.code === 5) || err.message?.includes('NOT_FOUND')) {
          console.warn('Firestore database not found. Skipping Firestore user creation.')
        } else {
          console.warn('Firestore user creation failed (non-critical):', err.message)
          results.errors.push(`Firestore: ${err.message || 'Unknown error'}`)
        }
      }
    } else {
      console.warn('Firestore not initialized - skipping Firestore user creation')
    }

    // 2. Create user in PostgreSQL - CRITICAL for app functionality
    if (process.env.DATABASE_URL) {
      try {
        const pgDb = getPool()

        // Test connection first
        await pgDb.query('SELECT 1')

        // Insert user into PostgreSQL users table
        const insertUserQuery = `
          INSERT INTO users (uid, email, user_type, first_name, last_name, display_name, phone, created_at, updated_at, onboarding_completed, is_active)
          VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW(), false, true)
          ON CONFLICT (uid) DO UPDATE SET
            email = EXCLUDED.email,
            first_name = COALESCE(EXCLUDED.first_name, users.first_name),
            last_name = COALESCE(EXCLUDED.last_name, users.last_name),
            display_name = COALESCE(EXCLUDED.display_name, users.display_name),
            phone = COALESCE(EXCLUDED.phone, users.phone),
            updated_at = NOW()
        `

        await pgDb.query(insertUserQuery, [
          uid,
          email,
          userType, // "patient" or "provider"
          firstName || null,
          lastName || null,
          displayName || email.split('@')[0] || null,
          phone || null,
        ])

        results.postgresql = true
        console.log('User created in PostgreSQL:', { uid, email, userType })

        // If user is a patient, create patient profile entry
        if (userType === 'patient') {
          try {
            const insertPatientQuery = `
              INSERT INTO patient_profiles (patient_id, created_at, updated_at)
              VALUES ($1, NOW(), NOW())
              ON CONFLICT (patient_id) DO NOTHING
            `
            await pgDb.query(insertPatientQuery, [uid])
            console.log('Patient profile created in PostgreSQL:', uid)
          } catch (patientError: unknown) {
            const err = patientError instanceof Error ? patientError : { message: 'Unknown error' }
            // Non-critical - patient profile can be created later
            console.warn('Patient profile creation failed (non-critical):', err.message)
            results.errors.push(`Patient profile: ${err.message || 'Unknown error'}`)
          }
        }

        // If user is a provider, create provider profile entry
        if (userType === 'provider') {
          try {
            const insertProviderQuery = `
              INSERT INTO provider_profiles (provider_id, created_at, updated_at)
              VALUES ($1, NOW(), NOW())
              ON CONFLICT (provider_id) DO NOTHING
            `
            await pgDb.query(insertProviderQuery, [uid])
            console.log('Provider profile created in PostgreSQL:', uid)
          } catch (providerError: unknown) {
            const err =
              providerError instanceof Error ? providerError : { message: 'Unknown error' }
            // Non-critical - provider profile can be created later
            console.warn('Provider profile creation failed (non-critical):', err.message)
            results.errors.push(`Provider profile: ${err.message || 'Unknown error'}`)
          }
        }
      } catch (pgError: unknown) {
        const err =
          pgError instanceof Error
            ? pgError
            : { message: 'Unknown error', code: undefined, detail: undefined, hint: undefined }
        // PostgreSQL errors are CRITICAL - log but don't fail signup
        console.error('PostgreSQL user creation failed:', {
          message: err.message,
          code: 'code' in err ? err.code : undefined,
          detail: 'detail' in err ? err.detail : undefined,
          hint: 'hint' in err ? err.hint : undefined,
        })
        results.errors.push(`PostgreSQL: ${err.message || 'Unknown error'}`)

        // Still return success so signup can continue, but log the error
        return NextResponse.json(
          {
            success: true, // User created in Auth, that's the most important
            uid,
            postgresql: false,
            warning:
              'User created in Firebase Auth but failed to create in PostgreSQL database. Some features may not work until this is fixed.',
            errors: results.errors,
          },
          { status: 200 }
        )
      }
    } else {
      console.warn('DATABASE_URL not configured - skipping PostgreSQL user creation')
      results.errors.push('PostgreSQL: DATABASE_URL not configured')
    }

    // Return success if at least one database was updated
    // PostgreSQL is preferred, but Firestore is acceptable fallback
    const success = results.postgresql || results.firestore

    if (results.postgresql) {
      try {
        const pgDb = getPool()
        auditLog(pgDb, {
          userId: uid,
          action: 'WRITE',
          resourceType: 'user',
          resourceId: uid,
          metadata: { userType },
          req: request,
        })
      } catch {}
    }

    return NextResponse.json({
      success,
      uid,
      postgresql: results.postgresql,
      firestore: results.firestore,
      ...(results.errors.length > 0 && { warnings: results.errors }),
    })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    console.error('User creation error:', err)
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to create user document',
        message: err.message,
      },
      { status: 500 }
    )
  }
}

/**
 * Get user document from Firestore
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const uid = searchParams.get('uid')

    if (!uid) {
      return NextResponse.json({ error: 'Missing uid parameter' }, { status: 400 })
    }

    if (!db) {
      return NextResponse.json({ error: 'Firestore not configured' }, { status: 503 })
    }

    const userRef = doc(db, 'users', uid)
    const userSnap = await getDoc(userRef)

    if (!userSnap.exists()) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    return NextResponse.json(userSnap.data())
  } catch (error) {
    console.error('User fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch user' }, { status: 500 })
  }
}
