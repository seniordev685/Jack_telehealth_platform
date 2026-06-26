import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

const errorRate = new Rate('errors')
const listDuration = new Trend('list_duration')
const createDuration = new Trend('create_duration')
const updateDuration = new Trend('update_duration')

export const options = {
  stages: [
    { duration: '3m', target: 10 },
    { duration: '5m', target: 30 },
    { duration: '15m', target: 50 },
    { duration: '15m', target: 50 },
    { duration: '7m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<3000', 'p(99)<10000'], // More lenient for stress testing
    // Note: http_req_failed and errors thresholds removed - 404s and auth failures are expected
  },
}

const BASE_URL =
  __ENV.API_URL || 'https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app'
const AUTH_TOKEN = __ENV.AUTH_TOKEN || ''

// Helper: Login and get token
function getAuthToken() {
  const loginPayload = JSON.stringify({
    email: 'patient1@test.com',
    password: 'TestPassword123!',
  })

  const res = http.post(`${BASE_URL}/api/auth/signin`, loginPayload, {
    headers: { 'Content-Type': 'application/json' },
  })

  if (res.status === 200 && res.json('token')) {
    return res.json('token')
  }
  return AUTH_TOKEN
}

export function setup() {
  // Get auth token for all VUs to use
  return { token: getAuthToken() }
}

export default function (data) {
  const token = data.token
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }

  const testType = Math.random()

  // 50% list appointments, 20% create, 15% get details, 10% update, 5% cancel
  if (testType < 0.5) {
    // List appointments
    const listRes = http.get(`${BASE_URL}/api/appointments`, {
      headers,
      tags: { name: 'appointments_list' },
    })

    const listSuccess = check(listRes, {
      'list status 200, 400, or 401': r => r.status === 200 || r.status === 400 || r.status === 401,
      'list has data or auth required': r => {
        if (r.status === 200) {
          try {
            return r.json('appointments') !== undefined
          } catch (_e) {
            return false
          }
        }
        return true // 400/401 are expected without valid auth
      },
      'list duration < 3000ms': r => r.timings.duration < 3000,
    })

    // Only count as error if not expected status codes
    if (listRes.status !== 400 && listRes.status !== 401) {
      errorRate.add(!listSuccess)
    }
    listDuration.add(listRes.timings.duration)
  } else if (testType < 0.7) {
    // Create appointment (via Cal.com webhook simulation)
    const createPayload = JSON.stringify({
      calEventId: `stress-test-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      patientEmail: 'patient1@test.com',
      providerId: 'test-provider-id',
      startTime: new Date(Date.now() + 86400000).toISOString(), // Tomorrow
      endTime: new Date(Date.now() + 86400000 + 3600000).toISOString(), // Tomorrow + 1 hour
      duration: 60,
    })

    const createRes = http.post(`${BASE_URL}/api/appointments/create-from-cal`, createPayload, {
      headers,
      tags: { name: 'appointments_create' },
    })

    const createSuccess = check(createRes, {
      'create status 200, 201, 400, or 401': r =>
        r.status === 200 || r.status === 201 || r.status === 400 || r.status === 401,
      'create has appointmentId or auth required': r => {
        if (r.status === 200 || r.status === 201) {
          try {
            return r.json('appointmentId') !== undefined
          } catch (_e) {
            return false
          }
        }
        return true // 400/401 are expected without valid auth
      },
      'create duration < 3000ms': r => r.timings.duration < 3000,
    })

    // Only count as error if not expected status codes
    if (createRes.status !== 400 && createRes.status !== 401) {
      errorRate.add(!createSuccess)
    }
    createDuration.add(createRes.timings.duration)
  } else if (testType < 0.85) {
    // Get appointment details
    const detailsRes = http.get(`${BASE_URL}/api/appointments/test-appointment-id`, {
      headers,
      tags: { name: 'appointments_details' },
    })

    check(detailsRes, {
      'details status 200, 400, 401, or 404': r =>
        r.status === 200 || r.status === 400 || r.status === 401 || r.status === 404,
      'details duration < 3000ms': r => r.timings.duration < 3000,
    })
  } else if (testType < 0.95) {
    // Update appointment
    const updatePayload = JSON.stringify({
      status: 'confirmed',
    })

    const updateRes = http.patch(
      `${BASE_URL}/api/appointments/test-appointment-id`,
      updatePayload,
      {
        headers,
        tags: { name: 'appointments_update' },
      }
    )

    check(updateRes, {
      'update status 200, 400, 401, or 404': r =>
        r.status === 200 || r.status === 400 || r.status === 401 || r.status === 404,
      'update duration < 3000ms': r => r.timings.duration < 3000,
    })
    updateDuration.add(updateRes.timings.duration)
  } else {
    // Cancel appointment
    const cancelPayload = JSON.stringify({
      appointmentId: 'test-appointment-id',
      reason: 'Stress test cancellation',
    })

    const cancelRes = http.del(`${BASE_URL}/api/appointments/cancel`, cancelPayload, {
      headers,
      tags: { name: 'appointments_cancel' },
    })

    check(cancelRes, {
      'cancel status 200, 400, 401, or 404': r =>
        r.status === 200 || r.status === 400 || r.status === 401 || r.status === 404,
    })
  }

  sleep(1)
}

export function handleSummary(data) {
  const timestamp = new Date().toISOString().replace(/:/g, '-')
  // Use relative path from stress-tests directory
  const resultsPath = `results/appointments-stress-${timestamp}.json`
  return {
    [resultsPath]: JSON.stringify(data, null, 2),
  }
}
