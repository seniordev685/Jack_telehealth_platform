import { initializeApp, getApps, cert, App } from 'firebase-admin/app'
import { getAuth, Auth } from 'firebase-admin/auth'
import { getStorage } from 'firebase-admin/storage'

let app: App | null = null
let authInstance: Auth | null = null

// Get Firebase project ID from environment or client config
function getFirebaseProjectId(): string | undefined {
  return (
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    'jack-teletherapy-app' // Fallback to default project ID from client config
  )
}

// Initialize Firebase Admin if not already initialized
export function initializeFirebaseAdmin() {
  if (app) {
    return app
  }

  if (getApps().length > 0) {
    app = getApps()[0]
    authInstance = getAuth(app)
    return app
  }

  // Get project ID
  const projectId = getFirebaseProjectId()

  // Check if we have service account credentials
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY

  if (serviceAccount) {
    // Validate that it's not empty or just a single character
    const trimmed = serviceAccount.trim()
    if (trimmed.length < 10 || !trimmed.startsWith('{')) {
      console.warn(
        'FIREBASE_SERVICE_ACCOUNT_KEY appears to be invalid or incomplete. Will try initializing without credentials.'
      )
      // Fall through to initialize without credentials
    } else {
      try {
        const serviceAccountJson = JSON.parse(serviceAccount)
        // Validate that it has required fields
        if (!serviceAccountJson.project_id && !serviceAccountJson.private_key) {
          console.warn(
            'FIREBASE_SERVICE_ACCOUNT_KEY is missing required fields (project_id or private_key). Will try initializing without credentials.'
          )
          // Fall through to initialize without credentials
        } else {
          app = initializeApp({
            credential: cert(serviceAccountJson),
            projectId: projectId,
            storageBucket:
              process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
              'jack-teletherapy-app.firebasestorage.app',
          })
          authInstance = getAuth(app)
          return app
        }
      } catch (error) {
        // Only log as warning if it's a JSON parse error (likely incomplete config)
        if (error instanceof SyntaxError) {
          console.warn(
            'FIREBASE_SERVICE_ACCOUNT_KEY contains invalid JSON. Initializing without credentials. Error:',
            error.message
          )
        } else {
          console.error('Error parsing FIREBASE_SERVICE_ACCOUNT_KEY:', error)
        }
        // Fall through to initialize without credentials
      }
    }
  }

  // Try to initialize with project ID (without credentials, will use Application Default Credentials if available)
  // This runs if no service account OR if service account was invalid
  try {
    app = initializeApp({
      projectId: projectId,
      storageBucket:
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
        'jack-teletherapy-app.firebasestorage.app',
    })
    authInstance = getAuth(app)
    console.log(
      'Firebase Admin initialized without explicit credentials (using Application Default Credentials if available)'
    )
    return app
  } catch (error) {
    console.warn('Firebase Admin not initialized. Some features may not work. Error:', error)
    // Don't throw - allow app to continue without Firebase Admin
    return null
  }
}

// Initialize on module load
try {
  initializeFirebaseAdmin()
} catch (error) {
  console.warn('Failed to initialize Firebase Admin:', error)
}

// Export auth with error handling
export function getAuthInstance(): Auth {
  if (!authInstance) {
    initializeFirebaseAdmin()
    if (!authInstance) {
      throw new Error(
        'Firebase Admin not initialized. Please set FIREBASE_SERVICE_ACCOUNT_KEY environment variable or configure default credentials.'
      )
    }
  }
  return authInstance
}

// Export auth for backward compatibility
export const auth = {
  verifyIdToken: async (token: string) => {
    return getAuthInstance().verifyIdToken(token)
  },
}

// Export storage helper
export function getStorageInstance() {
  const adminApp = initializeFirebaseAdmin()
  if (!adminApp) {
    throw new Error('Firebase Admin not initialized')
  }
  return getStorage(adminApp)
}
