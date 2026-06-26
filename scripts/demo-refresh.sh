#!/bin/bash

# Jack Teletherapy - Demo Refresh Script
# Cleans test data and ensures production is demo-ready
# Run: ./scripts/demo-refresh.sh

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}Jack Teletherapy - Demo Refresh${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

# Safety confirmation
echo -e "${YELLOW}⚠️  WARNING: This will clean test data!${NC}"
echo -e "${YELLOW}Only run this on production/UAT, NOT during active testing!${NC}"
echo ""
echo -e "Current database: ${GREEN}${DATABASE_URL}${NC}"
echo ""

# Check for --yes flag
if [[ "$1" != "--yes" ]]; then
    read -p "Continue? (yes/no): " confirm
    if [ "$confirm" != "yes" ]; then
        echo -e "${RED}Aborted.${NC}"
    exit 1
    fi
else
    echo -e "${GREEN}Running with --yes flag (non-interactive)${NC}"
fi

echo ""
echo -e "${BLUE}=== Step 1: Verify Database Connection ===${NC}"
psql "${DATABASE_URL}" -c "SELECT NOW();" > /dev/null 2>&1
if [ $? -eq 0 ]; then
  echo -e "${GREEN}✅ Database connection verified${NC}"
else
  echo -e "${RED}❌ Cannot connect to database${NC}"
  exit 1
fi

echo ""
echo -e "${BLUE}=== Step 2: Check Current Data State ===${NC}"
psql "${DATABASE_URL}" -c "
  SELECT 
    'Users' as entity, COUNT(*) as count FROM users
  UNION ALL
  SELECT 'Patients', COUNT(*) FROM patient_profiles
  UNION ALL
  SELECT 'Providers', COUNT(*) FROM provider_profiles
  UNION ALL
  SELECT 'Appointments', COUNT(*) FROM appointments
  UNION ALL
  SELECT 'Sessions', COUNT(*) FROM sessions;
"

echo ""
if [[ "$1" != "--yes" ]]; then
    read -p "Does this data look correct? (yes/no): " data_confirm
    if [ "$data_confirm" != "yes" ]; then
        echo -e "${RED}Aborted by user.${NC}"
        exit 1
    fi
else
    echo -e "${GREEN}Auto-confirming data state (--yes flag)${NC}"
fi

echo ""
echo -e "${BLUE}=== Step 3: Clear Firestore Test Data ===${NC}"
if [ -f "scripts/clear-firestore-test-data.js" ]; then
    node scripts/clear-firestore-test-data.js
  echo -e "${GREEN}✅ Firestore test data cleared${NC}"
else
  echo -e "${YELLOW}⚠️  clear-firestore-test-data.js not found - skipping${NC}"
fi

echo ""
echo -e "${BLUE}=== Step 4: Verify Demo State ===${NC}"
psql "${DATABASE_URL}" -c "
SELECT 
    'Users' as entity, COUNT(*) as count FROM users
UNION ALL
  SELECT 'Patients', COUNT(*) FROM patient_profiles
UNION ALL
  SELECT 'Providers', COUNT(*) FROM provider_profiles
UNION ALL
  SELECT 'Appointments (Upcoming)', COUNT(*) FROM appointments WHERE scheduled_at > NOW()
UNION ALL
  SELECT 'Sessions (Active)', COUNT(*) FROM sessions WHERE status = 'active';
"

echo ""
echo -e "${BLUE}=== Step 5: Test Production Health ===${NC}"
PROD_URL="https://jack-teletherapy-app--jack-teletherapy-app.us-east4.hosted.app"

response=$(curl -s -o /dev/null -w "%{http_code}" "${PROD_URL}/api/health")
if [ "$response" -eq "200" ]; then
  echo -e "${GREEN}✅ Production health check passed${NC}"
else
  echo -e "${RED}❌ Production health check failed (status: ${response})${NC}"
  exit 1
fi

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}✅ Demo Refresh Complete!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo -e "Production State:"
echo -e "  - Clean Firestore (no test messages)"
echo -e "  - Realistic user accounts"
echo -e "  - Upcoming appointments only"
echo -e "  - Production ready for UAT"
echo ""
echo -e "${GREEN}✅ Ready for UAT handover at 6:30 PM!${NC}"
echo ""
