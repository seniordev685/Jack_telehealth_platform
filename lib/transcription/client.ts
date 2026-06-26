/**
 * Google Cloud Speech-to-Text Client (V2)
 * Reuses FIREBASE_SERVICE_ACCOUNT_KEY for authentication
 */

import { v2 } from '@google-cloud/speech'

let speechClient: v2.SpeechClient | null = null
let projectId: string | null = null

/**
 * Returns a singleton Google Cloud Speech-to-Text V2 client.
 * Uses the same service account as Firebase Admin (FIREBASE_SERVICE_ACCOUNT_KEY).
 */
export function getSpeechClient(): v2.SpeechClient {
  if (speechClient) return speechClient

  const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  if (!serviceAccountKey) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT_KEY is required for Speech-to-Text. ' +
        'Ensure the service account has the Cloud Speech-to-Text API User role.'
    )
  }

  const credentials = JSON.parse(serviceAccountKey)
  projectId = credentials.project_id

  speechClient = new v2.SpeechClient({
    credentials: {
      client_email: credentials.client_email,
      private_key: credentials.private_key,
    },
    projectId: credentials.project_id,
  })

  return speechClient
}

/**
 * Returns the GCP project ID from the service account credentials.
 */
export function getProjectId(): string {
  if (projectId) return projectId

  const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
  if (!serviceAccountKey) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY is required')
  }

  const credentials = JSON.parse(serviceAccountKey)
  projectId = credentials.project_id
  return projectId!
}
