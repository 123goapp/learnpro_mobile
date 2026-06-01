#!/usr/bin/env bash
set -euo pipefail

APP_HEALTH_URL="${APP_HEALTH_URL:-http://127.0.0.1:5000/learn-pro/v1/health/ready}"
APP_METRICS_URL="${APP_METRICS_URL:-http://127.0.0.1:5000/learn-pro/v1/metrics}"
DISCORD_WEBHOOK_URL="${DISCORD_WEBHOOK_URL:-}"
APP_CONTAINER_NAME="${APP_CONTAINER_NAME:-learn-pro}"
STATE_FILE="${STATE_FILE:-/tmp/learn-pro-monitor.state}"
LATENCY_THRESHOLD_SECONDS="${LATENCY_THRESHOLD_SECONDS:-1.2}"
ERROR_RATE_THRESHOLD_PERCENT="${ERROR_RATE_THRESHOLD_PERCENT:-5}"

STRICT_LATENCY_THRESHOLD_SECONDS="${STRICT_LATENCY_THRESHOLD_SECONDS:-0.8}"
STRICT_ERROR_RATE_THRESHOLD_PERCENT="${STRICT_ERROR_RATE_THRESHOLD_PERCENT:-2}"

CHAT_LATENCY_THRESHOLD_SECONDS="${CHAT_LATENCY_THRESHOLD_SECONDS:-3.0}"
CHAT_ERROR_RATE_THRESHOLD_PERCENT="${CHAT_ERROR_RATE_THRESHOLD_PERCENT:-12}"

DASHBOARD_EVERY_MINUTES="${DASHBOARD_EVERY_MINUTES:-15}"
TOP_N="${TOP_N:-5}"
MONITOR_SILENT="${MONITOR_SILENT:-false}"
HOSTNAME_VALUE="$(hostname)"

if [[ -z "$DISCORD_WEBHOOK_URL" ]]; then
  echo "DISCORD_WEBHOOK_URL is required"
  exit 1
fi

send_discord() {
  local message="$1"
  local payload
  payload=$(printf '{"content":"%s"}' "$(printf '%s' "$message" | sed 's/"/\\"/g')")
  if ! curl -sS -X POST "$DISCORD_WEBHOOK_URL" -H 'Content-Type: application/json' -d "$payload" >/dev/null; then
    if [[ "$MONITOR_SILENT" == "true" ]]; then
      return 0
    fi
    return 1
  fi
}

state_get() {
  local key="$1"
  [[ -f "$STATE_FILE" ]] || return 0
  grep -E "^${key}=" "$STATE_FILE" | tail -n1 | cut -d'=' -f2- || true
}

state_set() {
  local key="$1"
  local val="$2"
  touch "$STATE_FILE"
  grep -Ev "^${key}=" "$STATE_FILE" > "${STATE_FILE}.tmp" || true
  printf '%s=%s\n' "$key" "$val" >> "${STATE_FILE}.tmp"
  mv "${STATE_FILE}.tmp" "$STATE_FILE"
}

# ---- Collect health ----
HEALTH_JSON="$(curl -sS --max-time 10 "$APP_HEALTH_URL" || true)"
HEALTH_STATUS="unknown"
DB_STATUS="unknown"
REDIS_STATUS="unknown"
if [[ -z "$HEALTH_JSON" ]]; then
  HEALTH_STATUS="down"
else
  HEALTH_STATUS="$(printf '%s' "$HEALTH_JSON" | grep -o '"status":"[^"]*"' | head -n1 | cut -d':' -f2 | tr -d '"' || true)"
  DB_STATUS="$(printf '%s' "$HEALTH_JSON" | grep -o '"db":"[^"]*"' | head -n1 | cut -d':' -f2 | tr -d '"' || true)"
  REDIS_STATUS="$(printf '%s' "$HEALTH_JSON" | grep -o '"redis":"[^"]*"' | head -n1 | cut -d':' -f2 | tr -d '"' || true)"
  [[ -z "$HEALTH_STATUS" ]] && HEALTH_STATUS="unknown"
fi

PREV_HEALTH="$(state_get health_status)"
if [[ "$HEALTH_STATUS" != "$PREV_HEALTH" ]]; then
  if [[ "$HEALTH_STATUS" != "ok" ]]; then
    send_discord "🚨 [${HOSTNAME_VALUE}] learn-pro health=${HEALTH_STATUS} db=${DB_STATUS} redis=${REDIS_STATUS}"
  else
    send_discord "✅ [${HOSTNAME_VALUE}] learn-pro recovered: health=ok"
  fi
  state_set health_status "$HEALTH_STATUS"
fi

METRICS_RAW="$(curl -sS --max-time 10 "$APP_METRICS_URL" || true)"
[[ -z "$METRICS_RAW" ]] && exit 0

# ---- Build per-route stats ----
ROUTES=$(printf '%s\n' "$METRICS_RAW" | grep 'http_requests_total' || true)
ROUTES=$(printf '%s\n' "$ROUTES" | sed -n 's/.*route="\([^"]*\)".*/\1/p' | sort -u)
[[ -z "$ROUTES" ]] && exit 0

LAT_FILE=$(mktemp)
ERR_FILE=$(mktemp)
VOL_FILE=$(mktemp)
trap 'rm -f "$LAT_FILE" "$ERR_FILE" "$VOL_FILE"' EXIT

LATENCY_ALERTS=""
ERROR_ALERTS=""

while IFS= read -r route; do
  [[ -z "$route" ]] && continue

  total_hist=$(printf '%s\n' "$METRICS_RAW" | grep "http_request_duration_seconds_bucket" | grep "route=\"$route\"" | grep 'le="+Inf"' | awk '{sum+=$2} END {print sum+0}' || true)
  p95="na"
  if [[ "$total_hist" != "0" ]]; then
    threshold=$(( (total_hist * 95 + 99) / 100 ))
    while IFS= read -r bucket; do
      le=$(printf '%s' "$bucket" | sed -n 's/.*le="\([^"]*\)".*/\1/p')
      val=$(printf '%s' "$bucket" | awk '{print $2+0}')
      if [[ "$p95" == "na" && "$val" -ge "$threshold" ]]; then
        p95="$le"
      fi
    done < <(printf '%s\n' "$METRICS_RAW" | grep "http_request_duration_seconds_bucket" | grep "route=\"$route\"")
  fi

  total=$(printf '%s\n' "$METRICS_RAW" | grep 'http_requests_total' | grep "route=\"$route\"" | awk '{sum+=$2} END {print sum+0}' || true)
  err=$(printf '%s\n' "$METRICS_RAW" | grep 'http_requests_total' | grep "route=\"$route\"" | grep 'status_class="5xx"' | awk '{sum+=$2} END {print sum+0}' || true)
  rate="0.00"
  if [[ "$total" != "0" ]]; then
    rate=$(awk -v e="$err" -v t="$total" 'BEGIN { printf "%.2f", (e/t)*100 }')
  fi

  route_latency_threshold="$LATENCY_THRESHOLD_SECONDS"
  route_error_threshold="$ERROR_RATE_THRESHOLD_PERCENT"
  route_profile="normal"

  if printf '%s' "$route" | grep -Eiq 'auth|login|logout|register|payment|coin|wallet|transaction|checkout|order'; then
    route_latency_threshold="$STRICT_LATENCY_THRESHOLD_SECONDS"
    route_error_threshold="$STRICT_ERROR_RATE_THRESHOLD_PERCENT"
    route_profile="strict"
  elif printf '%s' "$route" | grep -Eiq 'chat|livekit|realtime|stream|roleplay|voice|tts|audio|pronunciation'; then
    route_latency_threshold="$CHAT_LATENCY_THRESHOLD_SECONDS"
    route_error_threshold="$CHAT_ERROR_RATE_THRESHOLD_PERCENT"
    route_profile="chat"
  fi

  if [[ "$p95" != "na" && "$p95" != "+Inf" ]]; then
    awk -v p="$p95" -v t="$route_latency_threshold" 'BEGIN{exit !(p+0>t+0)}' && LATENCY_ALERTS+="${route}:p95=${p95}s(th=${route_latency_threshold},${route_profile}); " || true
  fi
  awk -v r="$rate" -v th="$route_error_threshold" 'BEGIN{exit !(r+0>th+0)}' && ERROR_ALERTS+="${route}:5xx=${rate}%(th=${route_error_threshold},${route_profile}); " || true

  route_display="[${route_profile}] ${route}"
  printf '%s|%s\n' "$p95" "$route_display" >> "$LAT_FILE"
  printf '%s|%s|%s/%s\n' "$rate" "$route_display" "$err" "$total" >> "$ERR_FILE"
  printf '%s|%s\n' "$total" "$route_display" >> "$VOL_FILE"

done <<< "$ROUTES"

# ---- Event alert (state change) ----
metrics_state="latency:${LATENCY_ALERTS}|error:${ERROR_ALERTS}"
prev_metrics_state="$(state_get metrics_state)"
if [[ "$metrics_state" != "$prev_metrics_state" ]]; then
  if [[ -n "$LATENCY_ALERTS" || -n "$ERROR_ALERTS" ]]; then
    send_discord "⚠️ [${HOSTNAME_VALUE}] learn-pro metrics alert | latency: ${LATENCY_ALERTS:-ok} | errors: ${ERROR_ALERTS:-ok}"
  fi
  state_set metrics_state "$metrics_state"
fi

# ---- Mini dashboard periodic ----
minute_now=$(date +%M)
interval="$DASHBOARD_EVERY_MINUTES"
if [[ "$interval" -gt 0 ]]; then
  mod=$((10#$minute_now % interval))
else
  mod=1
fi

if [[ "$mod" -eq 0 ]]; then
  last_dashboard_slot="$(state_get dashboard_slot)"
  current_slot="$(date +%Y%m%d%H%M)"
  if [[ "$last_dashboard_slot" != "$current_slot" ]]; then
    top_latency=$(sort -t'|' -k1,1nr "$LAT_FILE" | grep -v '^na|' | head -n "$TOP_N" | awk -F'|' '{printf "- %s: p95=%ss\n", $2, $1}')
    top_errors=$(sort -t'|' -k1,1nr "$ERR_FILE" | head -n "$TOP_N" | awk -F'|' '{printf "- %s: 5xx=%s%% (%s)\n", $2, $1, $3}')
    top_volume=$(sort -t'|' -k1,1nr "$VOL_FILE" | head -n "$TOP_N" | awk -F'|' '{printf "- %s: req=%s\n", $2, $1}')

    [[ -z "$top_latency" ]] && top_latency='- none'
    [[ -z "$top_errors" ]] && top_errors='- none'
    [[ -z "$top_volume" ]] && top_volume='- none'

    dash_message="📊 [${HOSTNAME_VALUE}] learn-pro mini dashboard\nhealth=${HEALTH_STATUS} db=${DB_STATUS} redis=${REDIS_STATUS}\n\nTop latency (p95):\n${top_latency}\nTop error rate (5xx):\n${top_errors}\nTop volume:\n${top_volume}"
    send_discord "$dash_message"
    state_set dashboard_slot "$current_slot"
  fi
fi

# ---- Error log summary (dedup by hash) ----
LOG_LINES="$(docker logs --since 2m "$APP_CONTAINER_NAME" 2>&1 | grep -Ei 'error|exception|fail' | tail -n 20 || true)"
if [[ -n "$LOG_LINES" ]]; then
  LOG_HASH="$(printf '%s' "$LOG_LINES" | md5sum | awk '{print $1}')"
  PREV_HASH="$(state_get log_hash)"
  if [[ "$LOG_HASH" != "$PREV_HASH" ]]; then
    SHORT="$(printf '%s' "$LOG_LINES" | tail -n 5 | tr '\n' ' ' | cut -c1-1200)"
    send_discord "🧯 [${HOSTNAME_VALUE}] learn-pro recent errors: ${SHORT}"
    state_set log_hash "$LOG_HASH"
  fi
fi
