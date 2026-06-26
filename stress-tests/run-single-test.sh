#!/bin/bash

# Quick script to run a single stress test
# Usage: ./run-single-test.sh <test-type> [duration] [vus]
#
# Examples:
#   ./run-single-test.sh auth          # 30min, 100 VUs (default)
#   ./run-single-test.sh auth 5m 10    # 5min, 10 VUs (quick test)
#   ./run-single-test.sh dashboard 1h 200  # 1hour, 200 VUs (heavy load)

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# Defaults
TEST_TYPE=${1:-auth}
DURATION=${2:-30m}
VUS=${3:-100}

# Map test types to files
declare -A TEST_FILES=(
    ["auth"]="api/auth-stress.js"
    ["appointments"]="api/appointments-stress.js"
    ["dashboard"]="api/dashboard-stress.js"
    ["messages"]="realtime/messages-stress.js"
)

# Check if test type is valid
if [ -z "${TEST_FILES[$TEST_TYPE]}" ]; then
    echo -e "${RED}Error: Unknown test type '$TEST_TYPE'${NC}"
    echo ""
    echo "Available test types:"
    for key in "${!TEST_FILES[@]}"; do
        echo "  - $key"
    done
    echo ""
    echo "Usage: $0 <test-type> [duration] [vus]"
    echo "Example: $0 auth 5m 10"
    exit 1
fi

TEST_FILE="${TEST_FILES[$TEST_TYPE]}"

# Check if test file exists
if [ ! -f "$TEST_FILE" ]; then
    echo -e "${RED}Error: Test file '$TEST_FILE' not found${NC}"
    exit 1
fi

# Load environment variables
if [ -f ".env.test" ]; then
    set -a
    source .env.test
    set +a
    echo -e "${GREEN}✓ Environment variables loaded${NC}"
else
    echo -e "${YELLOW}⚠ Warning: .env.test not found${NC}"
    echo "  Using default values"
fi

# Create results directory
mkdir -p results

# Display test info
echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}Starting Stress Test${NC}"
echo -e "${GREEN}========================================${NC}"
echo -e "Test Type: ${YELLOW}$TEST_TYPE${NC}"
echo -e "Test File: ${YELLOW}$TEST_FILE${NC}"
echo -e "Duration:  ${YELLOW}$DURATION${NC}"
echo -e "VUs:       ${YELLOW}$VUS${NC}"
echo -e "Start:     ${YELLOW}$(date '+%Y-%m-%d %H:%M:%S')${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""

# Run the test
k6 run --duration "$DURATION" --vus "$VUS" "$TEST_FILE"

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}✓ Test Complete${NC}"
echo -e "${GREEN}========================================${NC}"
echo -e "End: ${YELLOW}$(date '+%Y-%m-%d %H:%M:%S')${NC}"
echo ""
echo "Results saved to: results/"
echo ""
