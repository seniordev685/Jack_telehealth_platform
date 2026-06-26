#!/bin/bash

# Jack Teletherapy Stress Testing Suite
# Run this script to execute today's stress tests

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
RESULTS_DIR="./results"
LOG_FILE="$RESULTS_DIR/stress-test-$(date +%Y%m%d).log"

# Create results directory
mkdir -p "$RESULTS_DIR"

# Function to print colored output
print_header() {
    echo -e "\n${BLUE}========================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}========================================${NC}\n"
}

print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

print_error() {
    echo -e "${RED}✗ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check prerequisites
print_header "Checking Prerequisites"

if ! command_exists k6; then
    print_error "k6 is not installed"
    echo "Install with: sudo apt-get install k6"
    exit 1
fi
print_success "k6 is installed"

if ! command_exists node; then
    print_error "Node.js is not installed"
    exit 1
fi
print_success "Node.js is installed"

if ! command_exists psql; then
    print_warning "PostgreSQL client (psql) is not installed - database tests will be skipped"
fi

# Check if .env.test exists
if [ ! -f ".env.test" ]; then
    print_warning ".env.test not found - creating from template"
    cat > .env.test << 'EOF'
# Stress Test Environment Variables
STRESS_TEST_ENV=staging
STRESS_TEST_BASE_URL=http://localhost:3000
STRESS_TEST_API_URL=http://localhost:3000/api

# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=jack_teletherapy_test
DB_USER=postgres
DB_PASSWORD=

# LiveKit
LIVEKIT_API_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=

# Firebase
FIREBASE_PROJECT_ID=jack-teletherapy
FIREBASE_API_KEY=

# Test User Credentials
TEST_PATIENT_EMAIL=patient1@test.com
TEST_PATIENT_PASSWORD=TestPassword123!
TEST_PROVIDER_EMAIL=provider1@test.com
TEST_PROVIDER_PASSWORD=TestPassword123!
EOF
    print_warning "Please update .env.test with your actual values"
    exit 1
fi

# Load environment variables
set -a
source .env.test
set +a

print_success "Environment variables loaded"

# Function to run a test
run_test() {
    local test_name=$1
    local test_command=$2
    local duration=$3
    
    print_header "$test_name (Duration: $duration)"
    echo "Command: $test_command"
    echo "Start time: $(date '+%Y-%m-%d %H:%M:%S')"
    echo ""
    
    # Run the test and capture output
    if eval "$test_command" 2>&1 | tee -a "$LOG_FILE"; then
        print_success "$test_name completed successfully"
    else
        print_error "$test_name failed"
        return 1
    fi
    
    echo "End time: $(date '+%Y-%m-%d %H:%M:%S')"
    echo ""
}

# Main test execution
print_header "Starting Stress Testing Suite - $(date '+%Y-%m-%d')"

# Morning Tests (8:00 AM - 12:00 PM)
print_header "MORNING SESSION: API & Database Tests"

run_test "Authentication API Stress Test" \
    "k6 run --duration 30m --vus 100 api/auth-stress.js" \
    "30 minutes"

run_test "Appointments API Stress Test" \
    "k6 run --duration 45m --vus 50 api/appointments-stress.js" \
    "45 minutes"

run_test "Dashboard API Stress Test" \
    "k6 run --duration 30m --vus 100 api/dashboard-stress.js" \
    "30 minutes"

print_header "Morning Tests Complete - Break Time (10:15 AM - 10:30 AM)"
echo "Review results before continuing with database tests"
read -p "Press Enter to continue with database tests..."

if command_exists psql; then
    print_header "Database Performance Tests"
    
    # Note: You'll need to create these SQL files
    if [ -f "database/read-performance.sql" ]; then
        run_test "Database Read Performance Test" \
            "psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f database/read-performance.sql" \
            "30 minutes"
    else
        print_warning "database/read-performance.sql not found - skipping"
    fi
else
    print_warning "Skipping database tests - psql not available"
fi

print_header "MORNING SESSION COMPLETE"
print_success "Morning tests finished at $(date '+%H:%M:%S')"
echo ""
echo "Results saved to: $RESULTS_DIR/"
echo "Log file: $LOG_FILE"
echo ""

# Lunch break message
print_warning "LUNCH BREAK: 12:00 PM - 1:00 PM"
echo "Review morning results:"
echo "  - Check $RESULTS_DIR/ for detailed reports"
echo "  - Review $LOG_FILE for full logs"
echo "  - Identify any performance bottlenecks"
echo "  - Document critical issues"
echo ""
read -p "Press Enter when ready to start afternoon tests..."

# Afternoon Tests (1:00 PM - 5:00 PM)
print_header "AFTERNOON SESSION: Video & Real-Time Tests"

echo "Starting afternoon tests at $(date '+%H:%M:%S')"
echo ""

print_warning "Note: Video and real-time tests require additional setup"
print_warning "Make sure LiveKit and Firebase are properly configured"
echo ""
read -p "Press Enter to continue or Ctrl+C to abort..."

# Video tests would go here
print_warning "Video stress tests require custom implementation"
print_warning "Please run these manually as documented in README.md"

# Real-time messaging test
if [ -f "realtime/messages-stress.js" ]; then
    run_test "Message Delivery Stress Test" \
        "k6 run --duration 30m --vus 100 realtime/messages-stress.js" \
        "30 minutes"
fi

print_header "AFTERNOON SESSION COMPLETE"
print_success "All tests finished at $(date '+%H:%M:%S')"

# Evening analysis
print_header "Evening Analysis & Fixes (5:00 PM - 7:00 PM)"
echo "Next steps:"
echo "  1. Review all test results in $RESULTS_DIR/"
echo "  2. Identify P0 (critical) performance issues"
echo "  3. Document bottlenecks and recommended fixes"
echo "  4. Begin fixing critical issues"
echo ""
echo "Generate HTML report:"
echo "  node utils/report-generator.js"
echo ""

print_success "Stress testing suite complete!"
echo "Full log available at: $LOG_FILE"
