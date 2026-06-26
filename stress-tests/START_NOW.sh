#!/bin/bash

# Jack Teletherapy - Start Stress Testing NOW
# Quick setup script for Monday, February 2

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}"
echo "========================================="
echo "  Jack Teletherapy Stress Testing"
echo "  Monday, February 2, 2026"
echo "========================================="
echo -e "${NC}"
echo ""

# Step 1: Check if k6 is installed
echo -e "${YELLOW}[1/5] Checking if k6 is installed...${NC}"
if command -v k6 &> /dev/null; then
    echo -e "${GREEN}  ✓ k6 is already installed!${NC}"
    k6 version
else
    echo -e "${YELLOW}  ✗ k6 not found. Installing...${NC}"
    echo ""
    echo "This will:"
    echo "  1. Add k6 repository to your system"
    echo "  2. Install k6 via apt-get"
    echo "  3. Take about 2-3 minutes"
    echo ""
    read -p "Press Enter to install k6, or Ctrl+C to cancel..."
    
    sudo gpg -k
    sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
    echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
    sudo apt-get update
    sudo apt-get install -y k6
    
    echo -e "${GREEN}  ✓ k6 installed successfully!${NC}"
    k6 version
fi
echo ""

# Step 2: Check if .env.test exists
echo -e "${YELLOW}[2/5] Checking configuration...${NC}"
if [ -f ".env.test" ]; then
    echo -e "${GREEN}  ✓ .env.test found!${NC}"
    source .env.test
else
    echo -e "${RED}  ✗ .env.test not found!${NC}"
    echo ""
    echo "Creating .env.test from template..."
    cp .env.test.template .env.test
    echo -e "${YELLOW}  ⚠ IMPORTANT: Edit .env.test with your actual values!${NC}"
    echo ""
    echo "Open .env.test and update:"
    echo "  - STRESS_TEST_BASE_URL (your app URL)"
    echo "  - STRESS_TEST_API_URL (your API URL)"
    echo "  - Database credentials"
    echo ""
    read -p "Press Enter when you've updated .env.test..."
    source .env.test
fi
echo ""

# Step 3: Verify app is accessible
echo -e "${YELLOW}[3/5] Verifying app is accessible...${NC}"
BASE_URL=${STRESS_TEST_BASE_URL:-http://localhost:3000}
echo "  Testing: $BASE_URL"

if curl -s -o /dev/null -w "%{http_code}" "$BASE_URL" | grep -q "200\|301\|302"; then
    echo -e "${GREEN}  ✓ App is accessible!${NC}"
else
    echo -e "${RED}  ✗ Cannot reach app at $BASE_URL${NC}"
    echo ""
    echo "Make sure your app is running:"
    echo "  npm run dev"
    echo ""
    read -p "Press Enter when your app is running..."
fi
echo ""

# Step 4: Run quick smoke test
echo -e "${YELLOW}[4/5] Running 30-second smoke test...${NC}"
echo "  This verifies everything is working correctly."
echo "  Duration: 30 seconds with 2 virtual users"
echo ""

if k6 run --duration 30s --vus 2 simple-test.js; then
    echo ""
    echo -e "${GREEN}  ✓ Smoke test PASSED!${NC}"
    echo -e "${GREEN}  You're ready to start stress testing!${NC}"
else
    echo ""
    echo -e "${RED}  ✗ Smoke test FAILED!${NC}"
    echo ""
    echo "Common issues:"
    echo "  - App not running → Start with: npm run dev"
    echo "  - Wrong URL in .env.test → Check STRESS_TEST_BASE_URL"
    echo "  - Test users don't exist → Create patient1@test.com and provider1@test.com"
    echo ""
    exit 1
fi
echo ""

# Step 5: Show next steps
echo -e "${BLUE}[5/5] Setup complete! Here's what to do next:${NC}"
echo ""
echo -e "${GREEN}=========================================${NC}"
echo -e "${GREEN}Ready to Start Stress Testing!${NC}"
echo -e "${GREEN}=========================================${NC}"
echo ""
echo "📋 Today's Schedule (Monday, February 2):"
echo ""
echo "  8:00 AM - Authentication API Test (30 min)"
echo "  8:30 AM - Appointments API Test (45 min)"
echo "  9:45 AM - Dashboard API Test (30 min)"
echo "  10:30 AM - Database Performance Tests"
echo "  1:00 PM - Real-Time Messaging Test (30 min)"
echo "  1:30 PM - Video Session Tests (manual)"
echo ""
echo "🚀 Start your first test now:"
echo ""
echo -e "${YELLOW}cd /home/vip/Desktop/Projects/jack-teletherapy-app/stress-tests${NC}"
echo -e "${YELLOW}k6 run --duration 30m --vus 100 api/auth-stress.js${NC}"
echo ""
echo "📚 For detailed guidance, read:"
echo "  - MONDAY_FEB_2_EXECUTION_GUIDE.md (full schedule)"
echo "  - TODAY_ACTION_PLAN.md (step-by-step guide)"
echo ""
echo "💡 Pro tip: Open a second terminal to monitor your app:"
echo "  htop  (watch CPU/memory)"
echo "  tail -f logs/app.log  (watch application logs)"
echo ""
echo -e "${GREEN}Good luck! You've got this! 💪${NC}"
echo ""

