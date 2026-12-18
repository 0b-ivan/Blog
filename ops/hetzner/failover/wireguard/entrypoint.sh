#!/bin/sh
# Bringt wg-blog im Netzwerk-Namespace dieses Containers hoch. HAProxy teilt
# sich den Namespace (network_mode: service:wg) und erreicht so den Heim-Peer.
set -eu

CONF=/etc/wireguard/wg-blog.conf

if [ ! -r "$CONF" ]; then
  echo "WireGuard-Konfiguration fehlt: $CONF (siehe docs/failover-hetzner.md)" >&2
  exit 1
fi

down() {
  wg-quick down "$CONF" || true
  exit 0
}
trap down TERM INT

wg-quick up "$CONF"
wg show wg-blog

while :; do
  sleep 3600 &
  wait $!
done
