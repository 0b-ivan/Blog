#!/usr/bin/env bash
# Gemeinsamer PDF-Smoke für Staging und K3s-Production.
# Erwartet BASE_URL, optional PDF_SMOKE_SLUG und LABEL.
set -euo pipefail

: "${BASE_URL:?BASE_URL is required}"
LABEL="${LABEL:-public}"
DEPLOY_REF="${GITHUB_SHA:-local}"

if [ -z "${PDF_SMOKE_SLUG:-}" ]; then
  PDF_SMOKE_SLUG="$(
    for post in $(find posts -maxdepth 1 -type f -name '*.md' | sort); do
      status="$(sed -n 's/^[[:space:]]*status:[[:space:]]*//p' "$post" | head -n 1 | tr -d "\r\"'" | xargs || true)"
      case "${status,,}" in
        draft|archived) continue ;;
      esac
      basename "$post" .md
      break
    done
  )"
fi

test -n "$PDF_SMOKE_SLUG" || {
  echo "No published article is available for the ${LABEL} PDF smoke test." >&2
  exit 1
}

output="/tmp/${LABEL}-${PDF_SMOKE_SLUG}.pdf"
echo "Using ${PDF_SMOKE_SLUG} for the ${LABEL} PDF smoke test."

json_flag() {
  python3 -c "import json,sys; print(str(json.load(sys.stdin).get('$1', False)).lower())" 2>/dev/null || true
}

echo 'Starting PDF preparation through the public API without holding a long Cloudflare request.'
accepted=false
for attempt in $(seq 1 24); do
  response="$(curl -fsS --max-time 10 -X POST \
    "${BASE_URL}/api/pdf/${PDF_SMOKE_SLUG}/prepare?deploy=${DEPLOY_REF}" 2>/dev/null || true)"
  ready="$(printf '%s' "$response" | json_flag ready)"
  preparing="$(printf '%s' "$response" | json_flag preparing)"

  if [ "$ready" = true ] || [ "$preparing" = true ]; then
    accepted=true
    echo "PDF preparation accepted on attempt ${attempt}."
    break
  fi

  echo "PDF service not ready for preparation yet (attempt ${attempt}/24)."
  sleep 5
done

test "$accepted" = true

echo 'Waiting for the cached PDF to become ready.'
pdf_ready=false
for attempt in $(seq 1 30); do
  state_file="$(mktemp)"
  status_code="$(curl -sS --max-time 10 \
    -o "$state_file" \
    -w '%{http_code}' \
    "${BASE_URL}/api/pdf/${PDF_SMOKE_SLUG}/status?deploy=${DEPLOY_REF}" || true)"
  state="$(cat "$state_file")"
  rm -f "$state_file"

  ready="$(printf '%s' "$state" | json_flag ready)"
  preparing="$(printf '%s' "$state" | json_flag preparing)"

  if [ "$status_code" = 200 ] && [ "$ready" = true ]; then
    pdf_ready=true
    echo "${LABEL} PDF cache is ready after ${attempt} status check(s)."
    break
  fi

  blog_health="$(curl -fsS --max-time 5 "${BASE_URL}/healthz?pdf-status=${DEPLOY_REF}" 2>/dev/null || true)"
  echo "PDF state: http=${status_code:-000}, ready=${ready:-unknown}, preparing=${preparing:-unknown}, blog_health=${blog_health:-unavailable} (attempt ${attempt}/30)"

  if [ "$status_code" = 200 ] && [ "$preparing" = false ]; then
    echo 'PDF renderer is reachable but no render is active; requesting preparation again.'
    curl -fsS --max-time 10 -X POST \
      "${BASE_URL}/api/pdf/${PDF_SMOKE_SLUG}/prepare?retry=${attempt}&deploy=${DEPLOY_REF}" \
      >/dev/null || true
  fi

  sleep 5
done

if [ "$pdf_ready" != true ]; then
  echo "${LABEL} PDF cache did not become ready; final diagnostics:" >&2
  curl -sS --max-time 10 -i "${BASE_URL}/api/pdf/${PDF_SMOKE_SLUG}/status?diagnostic=${DEPLOY_REF}" >&2 || true
  curl -sS --max-time 10 -i "${BASE_URL}/healthz?diagnostic=${DEPLOY_REF}" >&2 || true
  exit 1
fi

curl -fsS --max-time 20 \
  "${BASE_URL}/download/${PDF_SMOKE_SLUG}.pdf?deploy=${DEPLOY_REF}" \
  -o "$output"
test "$(head -c 5 "$output")" = '%PDF-'
test "$(wc -c < "$output")" -gt 10000
echo "${LABEL} LaTeX PDF export is healthy and served from the prepared cache."
