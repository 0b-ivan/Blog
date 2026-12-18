# Failover über Hetzner

Production läuft auf K3s zuhause. Fällt das Heimnetz aus, war der Blog bisher weg, weil `blog.obivan.org` direkt auf den Cloudflare-Tunnel `k3s-blog-01` im Cluster zeigte. Der Hetzner-Server hält ohnehin einen Standby aus `main` (`.github/workflows/cd.yml`, Docker Compose unter `/opt/Blog`, Container `kernel-notes-blog` auf `127.0.0.1:1888`).

Mit dem Failover ist Hetzner der ständige Eingang, und HAProxy entscheidet per Healthcheck, wer antwortet.

```mermaid
flowchart LR
  CF[Cloudflare Edge] -->|Tunnel Hetzner| CFD[cloudflared auf dem Host]
  CFD -->|127.0.0.1:1889| HA[HAProxy]
  HA -->|primär, WireGuard 10.88.10.2:30888| K3S[K3s zuhause]
  HA -.->|backup| LOCAL[kernel-notes-blog auf Hetzner]
```

## Bausteine

| Teil | Ort | Zweck |
| --- | --- | --- |
| `ops/hetzner/failover/docker-compose.yml` | Hetzner | Compose-Projekt `blog-failover` mit `wg` und `haproxy` |
| `ops/hetzner/failover/wireguard/` | Hetzner | kleines Alpine-Image, bringt `wg-blog` hoch |
| `ops/hetzner/failover/haproxy.cfg` | Hetzner | Frontend `:8080`, Backend mit `k3s` primär und `hetzner` als `backup` |
| `ops/hetzner/failover/wg-blog.conf.example` | Hetzner | Vorlage Hub (`10.88.10.1/24`, UDP 51821) |
| `ops/hetzner/failover/wg-blog-home.conf.example` | zuhause | Vorlage Heim-Peer (`10.88.10.2`, `PersistentKeepalive = 25`) |
| `infra/kubernetes/production/blog-failover-nodeport.yaml` | K3s | Service `blog-failover`, NodePort 30888 auf die Blog-Pods |

HAProxy teilt sich den Netzwerk-Namespace mit dem WireGuard-Container (`network_mode: service:wg`). Dadurch braucht weder der Host noch HAProxy ein eigenes WireGuard-Interface, und der bestehende Tunnel `guc-tunnel` (UDP 51820) bleibt unberührt. Der `wg`-Container hängt zusätzlich im Netz `blog_default`, so erreicht HAProxy den Standby unter `kernel-notes-blog:8080`.

## Verhalten

- Healthcheck: `GET /healthz` mit `Host: blog.obivan.org`, alle 5 s, nach 3 Fehlschlägen down, nach 2 Erfolgen wieder up.
- Fällt der Heim-Peer weg (kein Handshake, Timeout), schaltet HAProxy nach etwa 15 s auf `hetzner` um. Kommt K3s zurück, geht der Verkehr nach etwa 10 s wieder nach Hause.
- Die Antwort trägt `X-Kernel-Notes-Origin: k3s` oder `hetzner`.
- Statistik: `curl http://127.0.0.1:8404/` auf dem Hetzner-Host.

## Client-IP

cloudflared setzt `CF-Connecting-IP` mit der echten Besucher-IP. HAProxy übernimmt sie in `X-Forwarded-For` und `X-Real-IP` und lässt `CF-Connecting-IP` unverändert. Beide Origins sehen damit dieselben Header wie beim bisherigen direkten Tunnel nach K3s. Die Quell-IP auf Paketebene (Hetzner bzw. Knoten nach NodePort-SNAT) ist bewusst egal.

## Einrichtung auf Hetzner

1. Heim-Peer nach [failover-home-peer.md](failover-home-peer.md) vorbereiten, dessen öffentlichen Schlüssel notieren.
2. Schlüssel für den Hub erzeugen und Konfiguration ablegen (außerhalb von Git):

   ```bash
   sudo install -d -m 700 /opt/blog-failover
   cd /opt/blog-failover
   umask 077
   wg genkey | tee hetzner.key | wg pubkey > hetzner.pub
   cp <repo>/ops/hetzner/failover/wg-blog.conf.example wg-blog.conf
   # PrivateKey = Inhalt von hetzner.key, PublicKey = Schlüssel des Heim-Peers
   ```

   Ohne `wireguard-tools` auf dem Host geht `docker run --rm alpine sh -c 'apk add -q wireguard-tools && wg genkey'`.
3. UDP 51821 in der Hetzner-Cloud-Firewall freigeben (Docker-Ports umgehen `ufw`, die Cloud-Firewall nicht).
4. Starten und prüfen:

   ```bash
   cd <repo>/ops/hetzner/failover
   docker compose up -d --build
   docker exec blog-failover-wg wg show          # latest handshake muss frisch sein
   curl -sI http://127.0.0.1:1889/healthz        # X-Kernel-Notes-Origin zeigt den Origin
   ```

5. Im Cloudflare-Tunnel `Hetzner` den Public Hostname `blog.obivan.org` auf `http://localhost:1889` stellen (bisher `http://localhost:1888`). Der DNS-Eintrag `blog.obivan.org` zeigt bereits seit dem Ausfall am 18.12.2026 auf diesen Tunnel.

## Rückweg

- HAProxy stört: Tunnel-Ingress von `blog.obivan.org` zurück auf `http://localhost:1888` (nur Standby).
- Zurück zum alten Zustand ohne Hetzner: CNAME `blog.obivan.org` wieder auf `d9d449c8-fc29-4b09-b05c-4b85b9ed3ec3.cfargotunnel.com` (Tunnel `k3s-blog-01`).
- `staging-blog.obivan.org` bleibt in jedem Fall auf `k3s-blog-01`.

## Grenzen

- Der Standby wird aus `main` gebaut. Inhalte, die nur in K3s veröffentlicht wurden, fehlen dort bis zum nächsten Hetzner-Deploy.
- Hetzner ist jetzt ein Single Point of Failure für den Eingang. Fällt Hetzner aus, hilft nur das Umstellen des CNAME auf `k3s-blog-01`.
- NodePort 30888 ist auf allen Knoten-Interfaces offen. Zuhause sollte er nur aus `wg-blog` und dem LAN erreichbar sein (siehe Heim-Peer-Anleitung).
