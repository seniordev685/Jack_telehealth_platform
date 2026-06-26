#!/bin/bash

# Setup Test Environment Script
# This script helps set up everything needed for testing

set -e

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BLUE}╔════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║  Test Environment Setup                ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════╝${NC}"
echo ""

# Check if DATABASE_URL is set
if [ -z "$DATABASE_URL" ]; then
    echo -e "${RED}✗ DATABASE_URL not set${NC}"
    echo -e "${YELLOW}Please set DATABASE_URL environment variable${NC}"
    exit 1
fi

echo -e "${GREEN}✓ DATABASE_URL configured${NC}\n"

# Function to run SQL file
run_sql() {
    local file=$1
    local description=$2
    
    echo -e "${BLUE}→${NC} $description"
    
    if psql "$DATABASE_URL" -f "$file" > /tmp/sql-output.log 2>&1; then
        echo -e "${GREEN}✓${NC} Success"
        # Show any NOTICE messages
        if grep -q "NOTICE:" /tmp/sql-output.log; then
            grep "NOTICE:" /tmp/sql-output.log | sed 's/NOTICE:  /  /'
        fi
    else
        echo -e "${RED}✗${NC} Failed"
        cat /tmp/sql-output.log
        return 1
    fi
    echo ""
}

# Main menu
echo "What would you like to do?"
echo ""
echo "1) Setup test data (users and appointments)"
echo "2) Clean up test data"
echo "3) View test appointments"
echo "4) Create specific test appointment"
echo "5) Check environment variables"
echo "6) Exit"
echo ""
read -p "Select option (1-6): " option

case $option in
    1)
        echo ""
        echo -e "${YELLOW}Creating test data...${NC}\n"
        run_sql "scripts/setup-test-data.sql" "Creating test users and appointments"
        
        echo -e "${GREEN}✓ Test data created${NC}\n"
        echo "Next steps:"
        echo "  1. Create Firebase Auth accounts:"
        echo "     - patient@test.com (UID: test-patient-001)"
        echo "     - provider@test.com (UID: test-provider-001)"
        echo "  2. Run: npm run dev"
        echo "  3. Sign in with test accounts"
        echo "  4. Follow TESTING_QUICK_START.md"
        ;;
        
    2)
        echo ""
        read -p "Are you sure you want to delete all test data? (yes/no): " confirm
        if [ "$confirm" = "yes" ]; then
            echo -e "${YELLOW}Cleaning up test data...${NC}\n"
            psql "$DATABASE_URL" <<EOF
DELETE FROM session_chat_messages WHERE appointment_id IN (SELECT appointment_id FROM appointments WHERE appointment_id LIKE 'test-%');
DELETE FROM clinical_notes WHERE appointment_id IN (SELECT appointment_id FROM appointments WHERE appointment_id LIKE 'test-%');
DELETE FROM notifications WHERE user_id LIKE 'test-%';
DELETE FROM session_recordings WHERE appointment_id IN (SELECT appointment_id FROM appointments WHERE appointment_id LIKE 'test-%');
DELETE FROM appointments WHERE appointment_id LIKE 'test-%';
DELETE FROM provider_profiles WHERE user_id LIKE 'test-%';
DELETE FROM users WHERE user_id LIKE 'test-%';

SELECT 'Deleted ' || COUNT(*) || ' test users' FROM users WHERE user_id LIKE 'test-%';
SELECT 'Deleted ' || COUNT(*) || ' test appointments' FROM appointments WHERE appointment_id LIKE 'test-%';
EOF
            echo -e "${GREEN}✓ Test data cleaned up${NC}"
        else
            echo "Cancelled"
        fi
        ;;
        
    3)
        echo ""
        echo -e "${BLUE}Test Appointments:${NC}\n"
        psql "$DATABASE_URL" <<EOF
\x
SELECT 
    appointment_id,
    scheduled_at,
    CASE 
        WHEN scheduled_at > NOW() THEN 'In ' || EXTRACT(EPOCH FROM (scheduled_at - NOW()))/60 || ' minutes'
        WHEN scheduled_at < NOW() THEN EXTRACT(EPOCH FROM (NOW() - scheduled_at))/60 || ' minutes ago'
        ELSE 'Now'
    END as relative_time,
    duration_minutes,
    status,
    notes
FROM appointments
WHERE appointment_id LIKE 'test-%'
ORDER BY scheduled_at;
EOF
        ;;
        
    4)
        echo ""
        echo "Create appointment at:"
        echo "1) Right now"
        echo "2) In 5 minutes"
        echo "3) In 30 minutes"
        echo "4) In 1 hour"
        read -p "Select (1-4): " time_option
        
        case $time_option in
            1) offset="0 minutes" ;;
            2) offset="5 minutes" ;;
            3) offset="30 minutes" ;;
            4) offset="1 hour" ;;
            *) echo "Invalid option"; exit 1 ;;
        esac
        
        appt_id="test-appt-$(date +%s)"
        
        psql "$DATABASE_URL" <<EOF
INSERT INTO appointments (
    appointment_id,
    patient_id,
    provider_id,
    scheduled_at,
    duration_minutes,
    status,
    appointment_type,
    notes,
    created_at,
    updated_at
) VALUES (
    '$appt_id',
    'test-patient-001',
    'test-provider-001',
    NOW() + INTERVAL '$offset',
    60,
    'scheduled',
    'video',
    'Ad-hoc test appointment',
    NOW(),
    NOW()
);

SELECT 
    appointment_id,
    scheduled_at,
    status,
    notes
FROM appointments
WHERE appointment_id = '$appt_id';
EOF
        echo -e "\n${GREEN}✓ Appointment created: $appt_id${NC}"
        ;;
        
    5)
        echo ""
        echo -e "${BLUE}Environment Variables:${NC}\n"
        
        check_env() {
            if [ -z "${!1}" ]; then
                echo -e "${RED}✗${NC} $1: Not set"
            else
                # Show first 20 chars only for security
                value="${!1}"
                if [ ${#value} -gt 20 ]; then
                    echo -e "${GREEN}✓${NC} $1: ${value:0:20}... (${#value} chars)"
                else
                    echo -e "${GREEN}✓${NC} $1: Set"
                fi
            fi
        }
        
        check_env "DATABASE_URL"
        check_env "LIVEKIT_API_KEY"
        check_env "LIVEKIT_API_SECRET"
        check_env "NEXT_PUBLIC_LIVEKIT_URL"
        check_env "FIREBASE_SERVICE_ACCOUNT_KEY"
        check_env "NEXT_PUBLIC_FIREBASE_API_KEY"
        check_env "NEXT_PUBLIC_FIREBASE_PROJECT_ID"
        
        echo ""
        ;;
        
    6)
        echo "Goodbye!"
        exit 0
        ;;
        
    *)
        echo -e "${RED}Invalid option${NC}"
        exit 1
        ;;
esac

echo ""
echo -e "${BLUE}════════════════════════════════════════${NC}"
echo ""

