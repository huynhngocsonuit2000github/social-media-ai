#!/usr/bin/env bash
set -euo pipefail

GATEWAY_URL="${GATEWAY_URL:-http://localhost:5000}"
IDENTITY_URL="${IDENTITY_URL:-http://localhost:5001}"
SOCIAL_URL="${SOCIAL_URL:-http://localhost:5002}"
WEB_URL="${WEB_URL:-http://localhost:4200}"

wait_for_http() {
  local name="$1"
  local url="$2"
  local max_attempts="${3:-30}"
  local attempt=1

  until curl -fsS "$url" >/dev/null 2>&1; do
    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "ERROR: $name did not become ready at $url after $max_attempts attempts." >&2
      return 1
    fi
    attempt=$((attempt + 1))
    sleep 2
  done
  echo "OK: $name is reachable at $url"
}

check_json_contains() {
  local name="$1"
  local url="$2"
  local expected="$3"
  local body

  body="$(curl -fsS "$url")"
  if [[ "$body" != *"$expected"* ]]; then
    echo "ERROR: $name ($url) response did not contain '$expected'. Body: $body" >&2
    return 1
  fi
  echo "OK: $name ($url) contains '$expected'"
}

wait_for_http "Identity Service" "$IDENTITY_URL/health"
wait_for_http "Social Service" "$SOCIAL_URL/health"
wait_for_http "API Gateway" "$GATEWAY_URL/health"
wait_for_http "Web Client" "$WEB_URL"

check_json_contains "Identity Direct Health" "$IDENTITY_URL/api/health" "identity-service"
check_json_contains "Social Direct Health" "$SOCIAL_URL/api/health" "social-service"
check_json_contains "Gateway Health" "$GATEWAY_URL/api/health" "api-gateway"
check_json_contains "Gateway Identity Route" "$GATEWAY_URL/api/identity/status" "identity_db"
check_json_contains "Gateway Social Route" "$GATEWAY_URL/api/social/status" "social_db"
check_json_contains "Gateway Aggregated Status" "$GATEWAY_URL/api/gateway/status" "Healthy"
check_json_contains "Gateway User Search Route" "$GATEWAY_URL/api/users/search?q=smoke" "totalCount"
check_json_contains "Gateway Post Search Route" "$GATEWAY_URL/api/posts/search?q=smoke" "totalCount"
check_json_contains "Web Client Proxy to Gateway" "$WEB_URL/api/health" "api-gateway"

echo "All foundation smoke checks passed."
