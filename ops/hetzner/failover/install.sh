#!/bin/sh
# Installiert den Failover-Stack (WireGuard-Hub + HAProxy) nach /opt/blog-failover.
# Idempotent. Aufruf als root:
#   sh install.sh <commit-sha> [<public-key-heim-peer>]
# Der Heim-Peer-Key wird nur gebraucht, solange /opt/blog-failover/wg-blog.conf fehlt.
# Siehe docs/failover-hetzner.md.
set -eu

PIN="${1:-}"
HOME_PUBKEY="${2:-}"
BASE=/opt/blog-failover
SVC=blog-failover

case "$PIN" in
  *[!0-9a-f]*|'') echo "Commit-SHA (40 Hex-Zeichen) angeben" >&2; exit 1 ;;
esac
[ "${#PIN}" -eq 40 ] || { echo "Commit-SHA muss 40 Zeichen haben" >&2; exit 1; }

# 1. Service-User: ohne Login-Shell, nur Gruppe docker (faktisch root, aber getrennt)
if ! id "$SVC" >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$BASE" --no-create-home --shell /usr/sbin/nologin "$SVC"
fi
usermod -aG docker "$SVC"

# 2. Verzeichnisse. Release-Dateien sind lesbar für alle: HAProxy läuft im
#    Container als eigener User und muss haproxy.cfg lesen. Geheim sind nur die Schlüssel.
install -d -o root -g root -m 755 "$BASE" "$BASE/releases"
install -d -o "$SVC" -g "$SVC" -m 700 "$BASE/.docker"

# 3. Schlüssel und WireGuard-Konfiguration (root 600, der Docker-Daemon mountet sie)
if [ ! -f "$BASE/hetzner.key" ]; then
  (umask 077; docker run --rm alpine:3.22 sh -c 'apk add -q wireguard-tools >/dev/null && wg genkey' > "$BASE/hetzner.key")
fi
docker run --rm -i alpine:3.22 sh -c 'apk add -q wireguard-tools >/dev/null && wg pubkey' \
  < "$BASE/hetzner.key" > "$BASE/hetzner.pub"
if [ ! -f "$BASE/wg-blog.conf" ]; then
  [ -n "$HOME_PUBKEY" ] || { echo "wg-blog.conf fehlt: Public Key des Heim-Peers als 2. Argument angeben" >&2; exit 1; }
  (umask 077; printf '[Interface]\nAddress = 10.88.10.1/24\nListenPort = 51821\nPrivateKey = %s\n\n[Peer]\n# Heim-Peer (K3s)\nPublicKey = %s\nAllowedIPs = 10.88.10.2/32\n' \
    "$(cat "$BASE/hetzner.key")" "$HOME_PUBKEY" > "$BASE/wg-blog.conf")
fi
chown root:root "$BASE/hetzner.key" "$BASE/hetzner.pub" "$BASE/wg-blog.conf"
chmod 600 "$BASE/hetzner.key" "$BASE/wg-blog.conf"
chmod 644 "$BASE/hetzner.pub"

# 4. Fester Stand: nur ops/hetzner/failover aus dem gepinnten Commit
REL="$BASE/releases/$PIN"
if [ ! -f "$REL/docker-compose.yml" ]; then
  TMP=$(mktemp -d)
  curl -fsSL "https://codeload.github.com/0b-ivan/Blog/tar.gz/$PIN" \
    | tar -xz -C "$TMP" --strip-components=4 "Blog-$PIN/ops/hetzner/failover"
  install -d -o root -g root -m 755 "$REL"
  cp -a "$TMP"/. "$REL"/
  rm -rf "$TMP"
fi
chown -R root:root "$REL"
chmod -R a+rX,go-w "$REL"
ln -sfn "$REL" "$BASE/current"

# 5. systemd-Unit: Compose läuft als Service-User
cat > /etc/systemd/system/blog-failover.service <<UNIT
[Unit]
Description=Blog-Failover (WireGuard-Hub + HAProxy)
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
User=$SVC
Group=$SVC
SupplementaryGroups=docker
WorkingDirectory=$BASE/current
Environment=DOCKER_CONFIG=$BASE/.docker
Environment=WG_CONFIG=$BASE/wg-blog.conf
ExecStart=/usr/bin/docker compose -p blog-failover up -d --build --remove-orphans
ExecStop=/usr/bin/docker compose -p blog-failover down
ExecReload=/usr/bin/docker compose -p blog-failover up -d --build --remove-orphans
TimeoutStartSec=300

[Install]
WantedBy=multi-user.target
UNIT

# 5b. Standby-Controller: pausiert den Hetzner-Fallback, solange K3s denselben
#     Stand ausliefert, und nimmt ihn bei Abweichung oder Ausfall sofort wieder auf.
cat > /etc/systemd/system/blog-standby.service <<UNIT
[Unit]
Description=Blog-Standby (Hetzner-Fallback pausieren/fortsetzen)
Requires=docker.service
After=docker.service blog-failover.service

[Service]
User=$SVC
Group=$SVC
SupplementaryGroups=docker
ExecStart=/bin/sh $BASE/current/standby-controller.sh
# Bei Stopp den Fallback sicher in Betrieb lassen.
ExecStopPost=-/bin/sh -c 'docker unpause kernel-notes-blog kernel-notes-staging-blog 2>/dev/null || true'
Restart=always
RestartSec=1

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable blog-failover.service blog-standby.service >/dev/null
systemctl restart blog-failover.service
systemctl restart blog-standby.service

# 6. Prüfen
sleep 10
docker exec blog-failover-wg wg show wg-blog
[ "$(docker exec blog-failover-wg wg show wg-blog public-key)" = "$(cat "$BASE/hetzner.pub")" ] \
  || { echo "WireGuard läuft nicht mit dem erwarteten Schlüssel" >&2; exit 1; }
[ "$(docker inspect -f '{{.State.Status}}' blog-failover-haproxy)" = running ] \
  || { echo "HAProxy läuft nicht" >&2; docker logs --tail 20 blog-failover-haproxy >&2; exit 1; }
curl -fsS -o /dev/null -H 'Host: blog.obivan.org' http://127.0.0.1:1889/healthz \
  || { echo "HAProxy liefert kein 200 für blog.obivan.org" >&2; exit 1; }
echo "ok: blog-failover läuft aus $REL, Hetzner-Public-Key $(cat "$BASE/hetzner.pub")"
