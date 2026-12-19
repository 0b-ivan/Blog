# Heim-Peer für den Hetzner-Failover

Der Heim-Peer ist ein K3s-Knoten zuhause. Er baut die WireGuard-Verbindung zum Hub auf Hetzner auf, damit HAProxy dort den Blog über `10.88.10.2:30888` und Staging über `10.88.10.2:30887` erreicht. Gesamtbild: [failover-hetzner.md](failover-hetzner.md).

Der Heim-Peer verbindet sich nach außen, eine Portfreigabe im Heimrouter ist nicht nötig. `PersistentKeepalive = 25` hält die NAT-Zuordnung des Routers offen, sonst könnte Hetzner nach einer Pause keine Pakete mehr zustellen.

## 1. WireGuard installieren und Schlüssel erzeugen

```bash
sudo apt install wireguard
sudo install -d -m 700 /etc/wireguard
cd /etc/wireguard
sudo sh -c 'umask 077; wg genkey | tee home.key | wg pubkey > home.pub'
sudo cat home.pub   # diesen Schlüssel in /opt/blog-failover/wg-blog.conf auf Hetzner eintragen
```

## 2. Konfiguration

Vorlage `ops/hetzner/failover/wg-blog-home.conf.example` nach `/etc/wireguard/wg-blog.conf` kopieren, `PrivateKey` aus `home.key` und den öffentlichen Schlüssel von Hetzner (`/opt/blog-failover/hetzner.pub`) eintragen:

```ini
[Interface]
Address = 10.88.10.2/32
MTU = 1280
PrivateKey = <home.key>

[Peer]
PublicKey = <hetzner.pub>
Endpoint = 159.69.116.250:51821
AllowedIPs = 10.88.10.1/32
PersistentKeepalive = 25
```

`AllowedIPs` bleibt bei `10.88.10.1/32`: Nur der Hetzner-Hub wird über den Tunnel geroutet, der restliche Verkehr des Knotens nicht.

## 3. Starten

```bash
sudo chmod 600 /etc/wireguard/wg-blog.conf
sudo systemctl enable --now wg-quick@wg-blog
sudo wg show wg-blog        # latest handshake < 2 min
ping -c3 10.88.10.1
```

## 4. NodePort freigeben, aber nur intern

Die Services `blog-failover` kommen mit den Manifesten: NodePort 30888 in `blog-production`, 30887 in `blog-staging`. Prüfen:

```bash
kubectl -n blog-production get svc blog-failover
kubectl -n blog-staging get svc blog-failover
curl -s http://10.88.10.2:30888/healthz
curl -s http://10.88.10.2:30887/healthz
```

Wenn der Knoten eine Host-Firewall hat, 30887–30888/tcp nur aus `wg-blog` und dem LAN zulassen, zum Beispiel mit nftables:

```bash
sudo nft add rule inet filter input iifname "wg-blog" tcp dport 30887-30888 accept
```

## 5. Gegenprobe auf Hetzner

```bash
docker exec blog-failover-wg wg show
curl -sI http://127.0.0.1:1889/ | grep -i x-kernel-notes-origin                                # erwartet: k3s
curl -sI -H 'Host: staging-blog.obivan.org' http://127.0.0.1:1889/ | grep -i x-kernel-notes-origin   # erwartet: k3s
```

## Mehrere Knoten

Zunächst reicht ein Knoten als Heim-Peer, denn NodePort verteilt auf alle Blog-Pods im Cluster. Für Ausfallsicherheit innerhalb des Heimnetzes kann ein zweiter Knoten als `10.88.10.3` dazukommen. Dafür auf Hetzner einen weiteren `[Peer]` und in `haproxy.cfg` je Backend eine zweite Zeile `server k3s-2 10.88.10.3:<NodePort> check` ergänzen.

## Durchsatz-Problem: MTU

Symptom: Ping und Health-Checks gehen, große Antworten (PDF, Bilder) stocken mitten im Transfer, HAProxy kippt `k3s` im Wechsel auf DOWN (`Layer4 timeout`). Ursache ist meist ein Heim-Uplink mit weniger als 1480 Byte Pfad-MTU bei gefiltertem ICMP, sodass kein Path-MTU-Discovery greift. Deshalb setzen beide Seiten `MTU = 1280`. Die Werte müssen auf Hub und Heim-Peer gleich sein. Sofort ohne Neustart:

```bash
sudo ip link set wg-blog mtu 1280                          # Heim-Peer
docker exec blog-failover-wg ip link set wg-blog mtu 1280  # Hub
```

Danach `MTU = 1280` im `[Interface]` der jeweiligen Konfiguration eintragen, damit es einen Neustart überlebt.
