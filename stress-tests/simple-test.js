import http from 'k6/http'
import { check, sleep } from 'k6'

// Simple smoke test to verify everything works
// Usage: k6 run simple-test.js

export const options = {
  vus: 5, // 5 virtual users
  duration: '1m', // 1 minute
}

const BASE_URL =
  __ENV.STRESS_TEST_BASE_URL ||
  'https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app'
const API_URL =
  __ENV.STRESS_TEST_API_URL ||
  'https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app'

export default function () {
  // Test 1: Homepage
  const homeRes = http.get(BASE_URL)
  check(homeRes, {
    'homepage status 200': r => r.status === 200,
    'homepage loads quickly': r => r.timings.duration < 2000,
  })

  sleep(1)

  // Test 2: API Health Check
  const healthRes = http.get(`${API_URL}/health`)
  check(healthRes, {
    'health check status 200 or 404': r => r.status === 200 || r.status === 404,
  })

  sleep(1)

  // Test 3: Sign in page
  const signinRes = http.get(`${BASE_URL}/signin`)
  check(signinRes, {
    'signin page status 200': r => r.status === 200,
  })

  sleep(2)
}

export function handleSummary(data) {
  console.log('\n=== Simple Smoke Test Results ===')
  console.log(`Total Requests: ${data.metrics.http_reqs.values.count}`)
  console.log(`Request Rate: ${data.metrics.http_reqs.values.rate.toFixed(2)} req/s`)
  console.log(`Failed Requests: ${(data.metrics.http_req_failed.values.rate * 100).toFixed(2)}%`)
  console.log(`Average Response Time: ${data.metrics.http_req_duration.values.avg.toFixed(2)}ms`)
  console.log(`p(95) Response Time: ${data.metrics.http_req_duration.values['p(95)'].toFixed(2)}ms`)
  console.log('=================================\n')

  return {
    stdout: '',
  }
}
