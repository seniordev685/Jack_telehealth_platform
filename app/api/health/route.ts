/**
 * Health Check Endpoint
 *
 * Returns the health status of the application and its dependencies
 */

import { NextResponse } from 'next/server'

interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy'
  timestamp: string
  services: {
    firebase: 'up' | 'down' | 'unknown'
    dataconnect: 'up' | 'down' | 'unknown'
    database: 'up' | 'down' | 'unknown'
  }
  version?: string
}

export async function GET() {
  const health: HealthStatus = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {
      firebase: 'unknown',
      dataconnect: 'unknown',
      database: 'unknown',
    },
  }

  // Check Firebase
  try {
    const firebaseConfig = {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    }

    if (firebaseConfig.apiKey && firebaseConfig.projectId) {
      health.services.firebase = 'up'
    } else {
      health.services.firebase = 'down'
      health.status = 'degraded'
    }
  } catch {
    health.services.firebase = 'down'
    health.status = 'degraded'
  }

  // Check Data Connect configuration
  try {
    const hasDataconnectConfig = !!process.env.DATABASE_URL
    health.services.dataconnect = hasDataconnectConfig ? 'up' : 'down'

    if (!hasDataconnectConfig) {
      health.status = 'degraded'
    }
  } catch {
    health.services.dataconnect = 'down'
    health.status = 'degraded'
  }

  // Check database connection (if DATABASE_URL is set)
  if (process.env.DATABASE_URL) {
    try {
      // In production, you might want to do an actual database ping
      // For now, we just check if the URL is configured
      health.services.database = 'up'
    } catch {
      health.services.database = 'down'
      health.status = 'unhealthy'
    }
  } else {
    health.services.database = 'down'
    if (health.status === 'healthy') {
      health.status = 'degraded'
    }
  }

  // Determine overall status
  const allUp = Object.values(health.services).every(s => s === 'up')
  const anyDown = Object.values(health.services).some(s => s === 'down')

  if (allUp) {
    health.status = 'healthy'
  } else if (anyDown) {
    health.status = 'unhealthy'
  } else {
    health.status = 'degraded'
  }

  const statusCode = health.status === 'healthy' ? 200 : health.status === 'degraded' ? 200 : 503

  return NextResponse.json(health, { status: statusCode })
}
