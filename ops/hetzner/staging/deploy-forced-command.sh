#!/usr/bin/env bash
# Erzwungener SSH-Befehl für den Staging-Deploy-Key (Environment hetzner-staging).
# Installation (root): install -o root -g root -m 755 deploy-forced-command.sh /usr/local/sbin/blog-staging-deploy
# authorized_keys von blog-deploy:
#   restrict,command="/usr/local/sbin/blog-staging-deploy" ssh-ed25519 AAAA... hetzner-staging-deploy
#
# Erlaubt ist genau ein Aufruf:  deploy <commit-sha> <erwartete-version>
# stdin: GHCR-Token (github.token des Workflows), wird nur für den Pull genutzt und nicht gespeichert.
# Die Compose-Datei kommt aus dem öffentlichen Repo zum selben Commit, die Images sind SHA-gepinnt.
set -euo pipefail

REPO="0b-ivan/Blog"
REGISTRY="ghcr.io/0b-ivan"
DEPLOY_DIR="/opt/Blog/staging"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.yml"
ENV_FILE="${DEPLOY_DIR}/.env"
HEALTH_URL="http://127.0.0.1:1887"

die() { echo "blog-staging-deploy: $*" >&2; exit 1; }

read -r -a ARGS <<< "${SSH_ORIGINAL_COMMAND:-}"
[ "${#ARGS[@]}" -eq 3 ] && [ "${ARGS[0]}" = deploy ] || die "erlaubt ist nur: deploy <sha> <version>"
SHA="${ARGS[1]}"
EXPECTED_VERSION="${ARGS[2]}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "ungültiger Commit-SHA"
[[ "$EXPECTED_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+-staging\.[0-9]+$ ]] || die "ungültige Version"

IFS= read -r GHCR_TOKEN || true
[ -n "${GHCR_TOKEN:-}" ] || die "GHCR-Token fehlt auf stdin"

BLOG_IMAGE="${REGISTRY}/kernel-notes-blog:${SHA}"
SEARCH_IMAGE="${REGISTRY}/kernel-notes-search:${SHA}"
PDF_IMAGE="${REGISTRY}/kernel-notes-pdf:${SHA}"
CONTENT_IMAGE="${REGISTRY}/kernel-notes-content:${SHA}"

mkdir -p "$DEPLOY_DIR"
TMP="$(mktemp -d)"
# Der Staging-Fallback ruht (docker pause), solange K3s denselben Stand
# ausliefert. Für den Deploy aufwecken und den Standby-Controller anhalten.
HOLD=/var/tmp/blog-standby.hold.staging
touch "$HOLD" || true
trap 'rm -rf "$TMP"; rm -f "$HOLD"' EXIT
docker unpause kernel-notes-staging-blog 2>/dev/null || true

curl -fsS --max-time 30 -o "$TMP/docker-compose.yml" \
  "https://raw.githubusercontent.com/${REPO}/${SHA}/ops/hetzner/staging/docker-compose.yml" \
  || die "Compose-Datei für ${SHA} nicht abrufbar"
grep -q '^name: blog-staging$' "$TMP/docker-compose.yml" || die "Compose-Datei ist kein blog-staging-Projekt"
mv "$TMP/docker-compose.yml" "$COMPOSE_FILE"

PREVIOUS_BLOG_IMAGE="$(docker inspect -f '{{.Config.Image}}' kernel-notes-staging-blog 2>/dev/null || true)"
PREVIOUS_SEARCH_IMAGE="$(docker inspect -f '{{.Config.Image}}' kernel-notes-staging-search 2>/dev/null || true)"
PREVIOUS_PDF_IMAGE="$(docker inspect -f '{{.Config.Image}}' kernel-notes-staging-pdf 2>/dev/null || true)"
PREVIOUS_CONTENT_IMAGE="$(docker inspect -f '{{.Config.Image}}' kernel-notes-staging-content 2>/dev/null || true)"
PREVIOUS_BLOG_VERSION="$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' kernel-notes-staging-blog 2>/dev/null | sed -n 's/^BLOG_VERSION=//p' | head -n1 || true)"

# Argumente: blog search pdf content version. Content und Version gehören zur
# Umgebung, nicht zum Software-Image; beim Rollback bleiben sie beim alten Stand.
write_env() {
  printf 'STAGING_BLOG_IMAGE=%s\nSTAGING_SEARCH_IMAGE=%s\nSTAGING_PDF_IMAGE=%s\nSTAGING_CONTENT_IMAGE=%s\nSTAGING_BLOG_VERSION=%s\n' "$1" "$2" "$3" "$4" "$5" > "$ENV_FILE"
}
compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }

write_env "$BLOG_IMAGE" "$SEARCH_IMAGE" "$PDF_IMAGE" "$CONTENT_IMAGE" "$EXPECTED_VERSION"

# Login nur in einem Wegwerf-Config-Verzeichnis, damit kein Token liegen bleibt.
export DOCKER_CONFIG="$TMP/docker"
mkdir -p "$DOCKER_CONFIG"
printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u github-actions --password-stdin >/dev/null
compose pull --quiet
docker logout ghcr.io >/dev/null || true
unset DOCKER_CONFIG

compose up -d --remove-orphans

for _ in $(seq 1 60); do
  version="$(curl -fsS --max-time 10 "${HEALTH_URL}/build-info.json" 2>/dev/null \
    | python3 -c 'import json,sys; print(json.load(sys.stdin).get("version", ""))' 2>/dev/null || true)"
  if [ "$(curl -fsS --max-time 10 "${HEALTH_URL}/healthz" 2>/dev/null || true)" = ok ] \
    && [ "$version" = "$EXPECTED_VERSION" ]; then
    echo "Hetzner staging fallback serves ${EXPECTED_VERSION}."
    docker image prune -f >/dev/null || true
    exit 0
  fi
  sleep 2
done

echo "Hetzner staging fallback did not become healthy with ${EXPECTED_VERSION}; rolling back." >&2
compose logs --tail=80 blog >&2 || true
if [ -n "$PREVIOUS_BLOG_IMAGE" ]; then
  write_env "$PREVIOUS_BLOG_IMAGE" "${PREVIOUS_SEARCH_IMAGE:-$SEARCH_IMAGE}" "${PREVIOUS_PDF_IMAGE:-$PDF_IMAGE}" "${PREVIOUS_CONTENT_IMAGE:-$CONTENT_IMAGE}" "$PREVIOUS_BLOG_VERSION"
  compose up -d --remove-orphans || true
fi
exit 1
