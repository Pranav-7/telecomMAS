#!/bin/bash

# 🚀 Complete Telecom API Server Test Script
# This script tests all endpoints and validates responses

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

BASE_URL="http://localhost:3000"
PASSED=0
FAILED=0

# Function to print test results
print_test() {
    local test_name="$1"
    local status="$2"
    local response="$3"
    
    if [ "$status" = "PASS" ]; then
        echo -e "${GREEN}✅ PASS${NC} - $test_name"
        ((PASSED++))
    else
        echo -e "${RED}❌ FAIL${NC} - $test_name"
        echo -e "${RED}   Response: $response${NC}"
        ((FAILED++))
    fi
}

# Function to test API endpoint
test_api() {
    local test_name="$1"
    local method="$2"
    local endpoint="$3"
    local data="$4"
    local expected_status="$5"
    local validation_key="$6"
    
    echo -e "${BLUE}Testing:${NC} $test_name"
    
    if [ "$method" = "GET" ]; then
        response=$(curl -s -w "\n%{http_code}" "$BASE_URL$endpoint")
    elif [ "$method" = "POST" ]; then
        response=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL$endpoint" \
            -H "Content-Type: application/json" -d "$data")
    elif [ "$method" = "PUT" ]; then
        response=$(curl -s -w "\n%{http_code}" -X PUT "$BASE_URL$endpoint" \
            -H "Content-Type: application/json" -d "$data")
    fi
    
    # Extract HTTP status code (last line)
    http_code=$(echo "$response" | tail -n1)
    json_response=$(echo "$response" | head -n -1)
    
    # Check HTTP status code
    if [ "$http_code" = "$expected_status" ]; then
        # Additional validation if key is provided
        if [ -n "$validation_key" ]; then
            if echo "$json_response" | grep -q "\"$validation_key\""; then
                print_test "$test_name" "PASS" "$json_response"
            else
                print_test "$test_name" "FAIL" "Missing key: $validation_key"
            fi
        else
            print_test "$test_name" "PASS" "$json_response"
        fi
    else
        print_test "$test_name" "FAIL" "Expected $expected_status, got $http_code"
    fi
    
    echo ""
}

echo "🧪 Starting Complete API Test Suite..."
echo "======================================="
echo ""

# 1. BASIC HEALTH CHECKS
echo -e "${YELLOW}📊 BASIC HEALTH CHECKS${NC}"
echo "========================"

test_api "Health Check" "GET" "/health" "" "200" "status"
test_api "Available Cells" "GET" "/api/v1/cells" "" "200" "total_cells"

# 2. NETWORK FAULT AGENT APIs
echo -e "${YELLOW}🔍 NETWORK FAULT AGENT APIs${NC}"
echo "============================"

test_api "Network Performance - CELL_001" "GET" "/api/v1/network-performance?cell_id=CELL_001" "" "200" "metrics"
test_api "Network Performance - 6h range" "GET" "/api/v1/network-performance?cell_id=CELL_002&time_range=6h" "" "200" "historical_data"
test_api "Network Performance - Missing cell_id" "GET" "/api/v1/network-performance" "" "400" "error"
test_api "Network Performance - Invalid cell" "GET" "/api/v1/network-performance?cell_id=CELL_999" "" "404" "error"

# Create incidents for testing
incident_p1='{"incident_type":"PERFORMANCE_DEGRADATION","severity":"P1","affected_cells":["CELL_001","CELL_002"],"metrics_impacted":["packet_loss","throughput"],"description":"High packet loss detected in urban cluster","detected_by":"Network_Fault_Agent"}'

incident_p2='{"incident_type":"CALL_DROP_RATE_HIGH","severity":"P2","affected_cells":["CELL_003"],"metrics_impacted":["call_drop_rate"],"description":"Call drop rate above threshold","detected_by":"Network_Fault_Agent"}'

test_api "Create P1 Incident" "POST" "/api/v1/incidents" "$incident_p1" "201" "incident_id"
test_api "Create P2 Incident" "POST" "/api/v1/incidents" "$incident_p2" "201" "incident_id"
test_api "Get All Incidents" "GET" "/api/v1/incidents" "" "200" "total_incidents"
test_api "Filter Incidents - Status OPEN" "GET" "/api/v1/incidents?status=OPEN" "" "200" "incidents"
test_api "Filter Incidents - Severity P1" "GET" "/api/v1/incidents?severity=P1" "" "200" "incidents"

# Invalid incident creation
invalid_incident='{"description":"Test incident without required fields"}'
test_api "Create Invalid Incident" "POST" "/api/v1/incidents" "$invalid_incident" "400" "error"

# 3. RAN OPTIMIZATION AGENT APIs
echo -e "${YELLOW}📡 RAN OPTIMIZATION AGENT APIs${NC}"
echo "==============================="

test_api "Radio Parameters - CELL_001" "GET" "/api/v1/radio-parameters?cell_id=CELL_001" "" "200" "current_parameters"
test_api "Radio Parameters - CELL_003" "GET" "/api/v1/radio-parameters?cell_id=CELL_003" "" "200" "neighbor_cells"
test_api "Radio Parameters - Missing cell_id" "GET" "/api/v1/radio-parameters" "" "400" "error"

# Update radio parameters
radio_update='{"transmission_power_dbm":41,"electrical_tilt":6}'
test_api "Update Radio Parameters" "PUT" "/api/v1/radio-parameters/CELL_001" "$radio_update" "200" "updated_parameters"

test_api "Interference Analysis - CELL_001" "GET" "/api/v1/interference-analysis?cell_id=CELL_001" "" "200" "interference_summary"
test_api "Interference Analysis - 4h duration" "GET" "/api/v1/interference-analysis?cell_id=CELL_002&analysis_duration=4h" "" "200" "interference_sources"
test_api "Interference Analysis - Multiple bands" "GET" "/api/v1/interference-analysis?cell_id=CELL_001&frequency_bands=1800,2100,2600" "" "200" "optimization_recommendations"

# 4. SECURITY MONITORING AGENT APIs
echo -e "${YELLOW}🔒 SECURITY MONITORING AGENT APIs${NC}"
echo "=================================="

test_api "Threat Detection - Single cell" "GET" "/api/v1/threat-detection?cell_ids=CELL_001" "" "200" "threat_level"
test_api "Threat Detection - Multiple cells" "GET" "/api/v1/threat-detection?cell_ids=CELL_001,CELL_002&time_window=2h" "" "200" "traffic_analysis"
test_api "Threat Detection - Specific threats" "GET" "/api/v1/threat-detection?cell_ids=CELL_001&threat_types=ddos,signaling_storm" "" "200" "active_threats"

test_api "Traffic Analysis - CELL_001" "GET" "/api/v1/traffic-analysis?cell_id=CELL_001" "" "200" "traffic_statistics"
test_api "Traffic Analysis - Security focused" "GET" "/api/v1/traffic-analysis?cell_id=CELL_002&analysis_type=SECURITY_FOCUSED&time_range=2h" "" "200" "security_assessment"

# 5. ERROR HANDLING TESTS
echo -e "${YELLOW}⚠️  ERROR HANDLING TESTS${NC}"
echo "========================"

test_api "Non-existent endpoint" "GET" "/api/v1/nonexistent" "" "404" "error"
test_api "Wrong HTTP method" "GET" "/api/v1/incidents/DELETE" "" "404" "error"

# 6. PERFORMANCE TESTS (Quick response time check)
echo -e "${YELLOW}⚡ PERFORMANCE TESTS${NC}"
echo "==================="

echo -e "${BLUE}Testing:${NC} Response time for network performance"
start_time=$(date +%s%N)
curl -s "$BASE_URL/api/v1/network-performance?cell_id=CELL_001" > /dev/null
end_time=$(date +%s%N)
response_time=$(( (end_time - start_time) / 1000000 )) # Convert to milliseconds

if [ $response_time -lt 1000 ]; then
    print_test "Response time < 1 second ($response_time ms)" "PASS"
else
    print_test "Response time > 1 second ($response_time ms)" "FAIL"
fi

# 7. DATA VALIDATION TESTS
echo -e "${YELLOW}📊 DATA VALIDATION TESTS${NC}"
echo "========================="

echo -e "${BLUE}Testing:${NC} Data structure validation"

# Test that network performance returns expected metrics
response=$(curl -s "$BASE_URL/api/v1/network-performance?cell_id=CELL_001")

# Check for required fields
if echo "$response" | grep -q '"packet_loss"' && \
   echo "$response" | grep -q '"call_drop_rate"' && \
   echo "$response" | grep -q '"throughput_mbps"' && \
   echo "$response" | grep -q '"latency_ms"'; then
    print_test "Network performance contains all required metrics" "PASS"
else
    print_test "Network performance missing required metrics" "FAIL"
fi

# Test incident creation returns proper structure
incident_test='{"incident_type":"TEST_INCIDENT","severity":"P2","affected_cells":["CELL_001"],"detected_by":"TEST_SCRIPT"}'
response=$(curl -s -X POST "$BASE_URL/api/v1/incidents" -H "Content-Type: application/json" -d "$incident_test")

if echo "$response" | grep -q '"incident_id"' && \
   echo "$response" | grep -q '"status"' && \
   echo "$response" | grep -q '"assigned_agents"'; then
    print_test "Incident creation returns proper structure" "PASS"
else
    print_test "Incident creation missing required fields" "FAIL"
fi

echo ""
echo "======================================="
echo -e "${GREEN}🎉 TEST SUMMARY${NC}"
echo "======================================="
echo -e "${GREEN}✅ Passed: $PASSED tests${NC}"
echo -e "${RED}❌ Failed: $FAILED tests${NC}"
echo -e "📊 Total: $((PASSED + FAILED)) tests"

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 ALL TESTS PASSED! Your API server is working perfectly!${NC}"
    exit 0
else
    echo -e "${RED}⚠️  Some tests failed. Check the output above for details.${NC}"
    exit 1
fi