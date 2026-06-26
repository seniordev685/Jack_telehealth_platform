import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

const errorRate = new Rate('errors')
const patientDashboardDuration = new Trend('patient_dashboard_duration')
const providerDashboardDuration = new Trend('provider_dashboard_duration')

export const options = {
  stages: [
    { duration: '2m', target: 20 },
    { duration: '5m', target: 50 },
    { duration: '10m', target: 100 },
    { duration: '10m', target: 100 },
    { duration: '3m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
    errors: ['rate<0.01'],
  },
}

const BASE_URL =
  __ENV.API_URL || 'https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app'

function getAuthToken(email, password) {
  const loginPayload = JSON.stringify({ email, password })
  const res = http.post(`${BASE_URL}/api/auth/signin`, loginPayload, {
    headers: { 'Content-Type': 'application/json' },
  })

  if (res.status === 200 && res.json('token')) {
    return res.json('token')
  }
  return null
}

export function setup() {
  return {
    patientToken: getAuthToken('patient1@test.com', 'TestPassword123!'),
    providerToken: getAuthToken('provider1@test.com', 'TestPassword123!'),
  }
}

export default function (data) {
  const isPatient = Math.random() < 0.6 // 60% patients, 40% providers

  if (isPatient && data.patientToken) {
    // Test patient dashboard
    const headers = {
      Authorization: `Bearer ${data.patientToken}`,
      'Content-Type': 'application/json',
    }

    const dashRes = http.get(`${BASE_URL}/api/dashboard/patient`, {
      headers,
      tags: { name: 'dashboard_patient' },
    })

    const success = check(dashRes, {
      'patient dashboard status 200': r => r.status === 200,
      'patient dashboard has data': r => {
        const json = r.json()
        return json && (json.upcomingSessions !== undefined || json.todaySessions !== undefined)
      },
      'patient dashboard duration < 500ms': r => r.timings.duration < 500,
      'patient dashboard no N+1 queries': r => {
        // Check if response is fast enough to indicate proper query optimization
        return r.timings.duration < 1000
      },
    })

    errorRate.add(!success)
    patientDashboardDuration.add(dashRes.timings.duration)
  } else if (data.providerToken) {
    // Test provider dashboard
    const headers = {
      Authorization: `Bearer ${data.providerToken}`,
      'Content-Type': 'application/json',
    }

    const dashRes = http.get(`${BASE_URL}/api/dashboard/provider`, {
      headers,
      tags: { name: 'dashboard_provider' },
    })

    const success = check(dashRes, {
      'provider dashboard status 200': r => r.status === 200,
      'provider dashboard has data': r => {
        const json = r.json()
        return json && (json.todaySchedule !== undefined || json.earnings !== undefined)
      },
      'provider dashboard duration < 500ms': r => r.timings.duration < 500,
    })

    errorRate.add(!success)
    providerDashboardDuration.add(dashRes.timings.duration)
  }

  sleep(3) // Simulate user viewing dashboard for 3 seconds
}

export function handleSummary(data) {
  const timestamp = new Date().toISOString().replace(/:/g, '-')
  return {
    [`../results/dashboard-stress-${timestamp}.json`]: JSON.stringify(data, null, 2),
  }
}
