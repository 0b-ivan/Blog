#!/bin/sh
# Hält den Hetzner-Fallback-Container ruhig (docker pause), solange der Tracker
# meldet, dass K3s bereit ist (gleicher Stand, siehe tracker/standby.js), und
# nimmt ihn sofort wieder in Betrieb (docker unpause, ca. 100 ms), sobald das
# nicht mehr gilt. Fällt der Tracker aus oder ist die Antwort unklar, läuft der
# Container. Der Controller setzt nie etwas anderes als pause/unpause.
#
# Während eines Deploys setzt cd.yml (bzw. das Staging-Deploy-Skript)
# /var/tmp/blog-standby.hold.<env>; solange die Datei jünger als 30 Minuten ist,
# bleibt der Container dieser Umgebung in Betrieb. Eine Datei je Umgebung, damit
# ein fertiger Deploy nicht die Sperre eines laufenden anderen aufhebt.
set -u

TRACKER="${TRACKER_URL:-http://127.0.0.1:8405}"
HOLD_PREFIX="${HOLD_PREFIX:-/var/tmp/blog-standby.hold}"
INTERVAL="${INTERVAL:-0.25}"

# env:container
TARGETS="production:kernel-notes-blog staging:kernel-notes-staging-blog"

held() {
  hold="$HOLD_PREFIX.$1"
  [ -f "$hold" ] && [ -z "$(find "$hold" -mmin +30 2>/dev/null)" ]
}

apply() {
  env="$1"; container="$2"
  desired=run
  if ! held "$env"; then
    body="$(curl -fsS --max-time 0.5 "$TRACKER/standby?env=$env" 2>/dev/null || true)"
    case "$body" in *'"desired":"pause"'*) desired=pause ;; esac
  fi
  paused="$(docker inspect -f '{{.State.Paused}}' "$container" 2>/dev/null || echo missing)"
  case "$paused:$desired" in
    false:pause) docker pause "$container" >/dev/null 2>&1 && echo "pause $container" ;;
    true:run) docker unpause "$container" >/dev/null 2>&1 && echo "unpause $container" ;;
  esac
}

echo "blog-standby gestartet"
while :; do
  for target in $TARGETS; do
    apply "${target%%:*}" "${target#*:}"
  done
  sleep "$INTERVAL"
done
