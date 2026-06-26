// Stress Test Configuration
// Update these values based on your environment

module.exports = {
  // Environment
  environment: process.env.STRESS_TEST_ENV || 'staging',

  // Base URLs
  baseUrl:
    process.env.STRESS_TEST_BASE_URL ||
    'https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app',
  apiUrl:
    process.env.STRESS_TEST_API_URL ||
    'https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app',

  // Database
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'jack_teletherapy_test',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    max: 100, // connection pool size
  },

  // Test Users
  testUsers: {
    patients: [
      { email: 'patient1@test.com', password: 'TestPassword123!' },
      { email: 'patient2@test.com', password: 'TestPassword123!' },
      { email: 'patient3@test.com', password: 'TestPassword123!' },
    ],
    providers: [
      { email: 'provider1@test.com', password: 'TestPassword123!' },
      { email: 'provider2@test.com', password: 'TestPassword123!' },
    ],
  },

  // Load Test Settings
  load: {
    authentication: {
      vus: 100, // virtual users
      duration: '30m',
      rps: 1000, // requests per minute
    },
    appointments: {
      vus: 50,
      duration: '45m',
      rps: 500,
    },
    payments: {
      vus: 20,
      duration: '30m',
      rps: 200,
    },
    dashboard: {
      vus: 100,
      duration: '30m',
      rps: 1000,
    },
    sessions: {
      vus: 50,
      duration: '15m',
      rps: 100,
    },
    messages: {
      vus: 100,
      duration: '30m',
      messagesPerMinute: 1000,
    },
  },

  // Performance Thresholds
  thresholds: {
    api: {
      p95: 500, // ms
      p99: 1000, // ms
      errorRate: 0.01, // 1%
    },
    database: {
      p90: 100, // ms
      p95: 300, // ms
    },
    video: {
      concurrentRooms: 20,
      latency: 300, // ms RTT
    },
    messages: {
      deliveryTime: 1000, // ms
    },
  },

  // Stripe Test Cards
  stripeTestCards: {
    success: '4242424242424242',
    decline: '4000000000000002',
    insufficientFunds: '4000000000009995',
    expired: '4000000000000069',
    processing: '4000000000000341',
  },

  // LiveKit
  livekit: {
    apiUrl: process.env.LIVEKIT_API_URL || 'wss://jack-teletherapy-livekit.livekit.cloud',
    apiKey: process.env.LIVEKIT_API_KEY || '',
    apiSecret: process.env.LIVEKIT_API_SECRET || '',
  },

  // Firebase
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || 'jack-teletherapy',
    apiKey: process.env.FIREBASE_API_KEY || '',
  },

  // Cal.com
  calcom: {
    webhookUrl: `${process.env.STRESS_TEST_BASE_URL}/api/webhooks/cal-com`,
    testUsername: 'test-provider',
  },

  // Results
  results: {
    directory: './results',
    format: 'json', // json, csv, html
    retention: 30, // days
  },

  // Monitoring
  monitoring: {
    enabled: true,
    interval: 5000, // ms
    metrics: ['cpu', 'memory', 'network', 'database'],
  },
}
