#!/usr/bin/env bash
# smoke-test.sh — runs after every deploy to verify the app is healthy.
# Usage: bash scripts/smoke-test.sh <base-url>
# Exit code: 0 = all checks passed, 1 = at least one check failed.

set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
PASS=0
FAIL=0

check() {
  local name="$1"
  local url="$2"
  local expected_body="$3"

  local response
  response=$(curl -sf --max-time 10 "$url" 2>/dev/null || echo "CURL_FAILED")

  if [[ "$response" == "CURL_FAILED" ]]; then
    echo "❌  $name — could not reach $url"
    FAIL=$((FAIL + 1))
    return
  fi

  if echo "$response" | grep -q "$expected_body"; then
    echo "✅  $name"
    PASS=$((PASS + 1))
  else
    echo "❌  $name — unexpected response: $response"
    FAIL=$((FAIL + 1))
  fi
}

echo ""
echo "🔍  Smoke tests against: $BASE_URL"
echo "-------------------------------------------"

check "/healthz liveness"     "$BASE_URL/healthz"  '"status":"ok"'
check "/readyz readiness"     "$BASE_URL/readyz"   '"status":"ok"'
check "/metrics prometheus"   "$BASE_URL/metrics"  'http_requests_total'

echo "-------------------------------------------"
echo "Results: $PASS passed, $FAIL failed"
echo ""

if [[ $FAIL -gt 0 ]]; then
  echo "💥  Smoke tests FAILED — deployment should be rolled back."
  exit 1
fi

echo "🎉  All smoke tests passed!"
exit 0
