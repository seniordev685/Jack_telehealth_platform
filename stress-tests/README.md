# Stress Testing Guide - February 2, 2026

## 🚀 Quick Start

This directory contains all stress test scripts for the Jack Teletherapy app.

## 📋 Prerequisites

### Install Required Tools

```bash
# Install k6 (Modern load testing tool)
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6

# Install Node.js dependencies for custom scripts
npm install -g artillery
npm install -g lighthouse
npm install -g clinic

# Verify installations
k6 version
artillery version
lighthouse --version
```

## 🗂️ Directory Structure

```
stress-tests/
├── README.md (this file)
├── api/                          # API load tests
│   ├── auth-stress.js           # Authentication endpoints
│   ├── appointments-stress.js   # Appointment endpoints
│   ├── payments-stress.js       # Payment endpoints
│   ├── dashboard-stress.js      # Dashboard endpoints
│   └── sessions-stress.js       # Video session endpoints
├── database/                     # Database tests
│   ├── read-performance.sql     # Read query tests
│   ├── write-performance.sql    # Write query tests
│   └── stress-test.sql          # Full DB stress test
├── video/                        # LiveKit tests
│   ├── single-room.js           # Single room test
│   ├── multi-room.js            # Multiple rooms test
│   └── network-resilience.js    # Network condition tests
├── frontend/                     # Frontend tests
│   ├── lighthouse-test.js       # Performance audits
│   ├── memory-leak-test.js      # Memory leak detection
│   └── browser-stress.js        # Browser stress tests
├── realtime/                     # Real-time feature tests
│   ├── messages-stress.js       # Message delivery
│   ├── notifications-stress.js  # Notification delivery
│   └── presence-stress.js       # Presence/status
├── integration/                  # Third-party integration tests
│   ├── calcom-webhook.js        # Cal.com webhook stress
│   ├── stripe-webhook.js        # Stripe webhook stress
│   └── firebase-stress.js       # Firebase operations
├── concurrent/                   # Concurrent user simulations
│   ├── peak-usage.js            # Peak hour simulation
│   ├── spike-load.js            # Spike load test
│   └── soak-test.js             # 4-hour sustained load
├── utils/                        # Helper utilities
│   ├── test-data-generator.js   # Generate test data
│   ├── report-generator.js      # Generate HTML reports
│   └── monitor.js               # Real-time monitoring
└── results/                      # Test results (gitignored)
    └── .gitkeep
```

## 📅 Today's Schedule (Monday, February 2)

### Morning Tests (8:00 AM - 12:00 PM)

```bash
# 8:00 AM - Authentication API (30 mins)
cd stress-tests
k6 run --duration 30m --vus 100 api/auth-stress.js

# 8:30 AM - Appointments API (45 mins)
k6 run --duration 45m --vus 50 api/appointments-stress.js

# 9:15 AM - Payments API (30 mins)
k6 run --duration 30m --vus 20 api/payments-stress.js

# 9:45 AM - Dashboard API (30 mins)
k6 run --duration 30m --vus 100 api/dashboard-stress.js

# 10:30 AM - Database Read Performance (30 mins)
psql -h localhost -U postgres -d jack_teletherapy -f database/read-performance.sql

# 11:00 AM - Database Write Performance (30 mins)
psql -h localhost -U postgres -d jack_teletherapy -f database/write-performance.sql

# 11:30 AM - Database Full Stress (30 mins)
node database/stress-test.js
```

### Afternoon Tests (1:00 PM - 5:00 PM)

```bash
# 1:00 PM - Single Room Video (30 mins)
node video/single-room.js

# 1:30 PM - Multiple Rooms Video (45 mins)
node video/multi-room.js

# 2:15 PM - Network Resilience (30 mins)
node video/network-resilience.js

# 2:45 PM - Recording Stress (30 mins)
node video/recording-stress.js

# 3:30 PM - Message Delivery (30 mins)
k6 run --duration 30m --vus 100 realtime/messages-stress.js

# 4:00 PM - Notifications (30 mins)
k6 run --duration 30m --vus 100 realtime/notifications-stress.js

# 4:30 PM - Presence/Status (30 mins)
k6 run --duration 30m --vus 200 realtime/presence-stress.js
```

## 📊 Viewing Results

All test results are saved in `results/` directory with timestamps.

```bash
# View latest test results
ls -lth results/ | head -20

# Generate HTML report
node utils/report-generator.js

# Open report in browser
xdg-open results/report-$(date +%Y%m%d).html
```

## 🔍 Real-Time Monitoring

Start the monitoring dashboard before running tests:

```bash
# Terminal 1: Start monitoring
node utils/monitor.js

# Terminal 2: Run tests
k6 run api/auth-stress.js
```

## ⚠️ Important Notes

1. **Environment**: Run all tests against **STAGING** environment
2. **Database**: Use a separate test database or ensure you have backups
3. **Credentials**: Test user credentials are in `.env.test`
4. **Monitoring**: Keep an eye on server resources (CPU, memory, disk)
5. **Results**: Save all results for the final report

## 🎯 Success Criteria

- ✅ API response times < 500ms (p95)
- ✅ Database queries < 100ms (p90)
- ✅ Zero crashes or 500 errors
- ✅ Error rate < 0.1%
- ✅ Video sessions stable
- ✅ Messages delivered within 1 second

## 🆘 Troubleshooting

### High Error Rates

- Check staging server logs
- Verify database connections
- Check network connectivity
- Review rate limiting settings

### Poor Performance

- Check server CPU/memory usage
- Review database connection pool
- Check for slow queries
- Verify caching is working

### Tests Failing to Start

- Verify environment variables are set
- Check API endpoints are accessible
- Ensure test data is seeded
- Verify authentication tokens are valid
