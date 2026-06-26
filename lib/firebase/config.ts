import { initializeApp, getApps, FirebaseApp } from 'firebase/app'
import { getAuth, Auth, setPersistence, browserLocalPersistence } from 'firebase/auth'
import { getFirestore, Firestore, enableIndexedDbPersistence } from 'firebase/firestore'
import { getStorage, FirebaseStorage } from 'firebase/storage'

// Firebase configuration
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyAa9xVVyayFVLfhkngrS__yvp52-aChnyU',
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'jack-teletherapy-app.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'jack-teletherapy-app',
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'jack-teletherapy-app.firebasestorage.app',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '157513442384',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:157513442384:web:b43e922434015c58b61d55',
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-DNQHNK55F1',
}

// Initialize Firebase
let app: FirebaseApp | undefined
let auth: Auth | undefined
let db: Firestore | undefined
let storage: FirebaseStorage | undefined

// Only initialize on client side
if (typeof window !== 'undefined') {
  try {
    // Initialize app (works on both client and server)
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0]

    // Initialize auth (client-side only)
    auth = getAuth(app)

    // Explicitly set auth persistence to local storage (default, but being explicit)
    setPersistence(auth, browserLocalPersistence).catch(err => {
      console.warn('Failed to set auth persistence:', err)
    })

    // Initialize Firestore with offline persistence
    db = getFirestore(app)

    // Enable offline persistence to cache data locally and prevent offline errors
    enableIndexedDbPersistence(db).catch(err => {
      // Ignore persistence errors (e.g., if multiple tabs are open)
      if (err.code === 'failed-precondition') {
        console.warn('Firestore persistence already enabled in another tab')
      } else if (err.code === 'unimplemented') {
        console.warn('Firestore persistence not available in this browser')
      }
      // Silently ignore other persistence errors
    })

    // Initialize Firebase Storage
    storage = getStorage(app)
  } catch (error) {
    console.error('Firebase initialization error:', error)
  }
}

export { app, auth, db, storage }
