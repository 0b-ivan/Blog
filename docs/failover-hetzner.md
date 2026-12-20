# Failover über Hetzner

Production läuft auf K3s zuhause. Fällt das Heimnetz aus, war der Blog bisher weg, weil `blog.obivan.org` direkt auf den Cloudflare-Tunnel `k3s-blog-01` im Cluster zeigte. Der Hetzner-Server hält ohnehin einen Standby aus `main` (`.github/workflows/cd.yml`, Docker Compose unter `/opt/Blog`, Container `kernel-notes-blog` auf `127.0.0.1:1888`).

Mit dem Failover ist Hetzner der ständige Eingang, und HAProxy entscheidet per Healthcheck, wer antwortet.

```mermaid
flowchart LR
  CF[Cloudflare Edge] -->|Tunnel Hetzner| CFD[cloudflared auf dem Host]
  CFD -->|127.0.0.1:1889| HA[HAProxy]
  HA -->|primär, WireGuard 10.88.10.2:30888| K3S[K3s zuhause]
  HA -.->|backup| LOCAL[kernel-notes-blog auf Hetzner]
  HA -->|staging-blog, primär, NodePort 30887| K3S
  HA -.->|staging-blog, backup| SLOCAL[kernel-notes-staging-blog auf Hetzner]
```

`staging-blog.obivan.org` läuft über denselben Eingang. HAProxy unterscheidet am `Host`-Header, die Staging-Instanz auf Hetzner ist vollständig von Prod getrennt (eigenes Compose-Projekt, eigene Container, Port 1887).

## Bausteine

| Teil | Ort | Zweck |
| --- | --- | --- |
| `ops/hetzner/failover/docker-compose.yml` | Hetzner | Compose-Projekt `blog-failover` mit `wg` und `haproxy` |
| `ops/hetzner/failover/wireguard/` | Hetzner | kleines Alpine-Image, bringt `wg-blog` hoch |
| `ops/hetzner/failover/haproxy.cfg` | Hetzner | Frontend `:8080`, Backend mit `k3s` primär und `hetzner` als `backup` |
| `ops/hetzner/failover/wg-blog.conf.example` | Hetzner | Vorlage Hub (`10.88.10.1/24`, UDP 51821) |
| `ops/hetzner/failover/wg-blog-home.conf.example` | zuhause | Vorlage Heim-Peer (`10.88.10.2`, `PersistentKeepalive = 25`) |
| `infra/kubernetes/production/blog-failover-nodeport.yaml` | K3s | Service `blog-failover`, NodePort 30888 auf die Blog-Pods |
| `infra/kubernetes/staging/app/blog-failover-nodeport.yaml` | K3s | Service `blog-failover` in `blog-staging`, NodePort 30887 |
| `ops/hetzner/staging/docker-compose.yml` | Hetzner | Staging-Fallback `blog-staging`: blog (`staging-server.js`), search, pdf |

HAProxy teilt sich den Netzwerk-Namespace mit dem WireGuard-Container (`network_mode: service:wg`). Dadurch braucht weder der Host noch HAProxy ein eigenes WireGuard-Interface, und der bestehende Tunnel `guc-tunnel` (UDP 51820) bleibt unberührt. Der `wg`-Container hängt zusätzlich im Netz `blog_default`, so erreicht HAProxy den Standby unter `kernel-notes-blog:8080`.

## Staging-Fallback

Der Veröffentlichungs-Workflow prüft `https://staging-blog.obivan.org` (`/healthz`, `/build-info.json`). Damit er auch bei Ausfall des Heimnetzes durchläuft, gibt es auf Hetzner eine eigene Staging-Instanz aus dem `staging`-Branch.

- Compose-Projekt `blog-staging` unter `/opt/Blog/staging`, Container `kernel-notes-staging-{blog,search,pdf}`, Blog auf `127.0.0.1:1887`.
- Die staging-Images enthalten die Inhalte, es gibt keine Content-Volumes. Nur das Embedding-Modell teilt sich die Instanz mit Prod (`kernel-notes-search-models`).
- `cd-staging.yml` aktualisiert die Instanz bei jedem Push auf `staging`, der Images baut, mit denselben SHA-Images wie K3s, und zwar vor der Prüfung „Wait for published staging build“. Die Version auf Hetzner ist damit dieselbe wie auf K3s.
- Der Job läuft im Environment `hetzner-staging`, weil `production` nur `main` deployen darf. Er nutzt einen eigenen Deploy-Key für `blog-deploy`, der auf dem Server per `restrict,command="/usr/local/sbin/blog-staging-deploy"` festgelegt ist (`ops/hetzner/staging/deploy-forced-command.sh`). Der Key kann nur `deploy <sha> <version>` auslösen: Compose-Datei aus dem Repo zum selben Commit, SHA-gepinnte Images, GHCR-Token nur über stdin und in einem Wegwerf-Config-Verzeichnis, Rollback bei Fehlschlag. Secrets im Environment: `HETZNER_HOST`, `HETZNER_USER`, `HETZNER_PORT`, `HETZNER_SSH_KEY`, `HETZNER_KNOWN_HOSTS`. Fehlen sie, überspringt der Schritt mit einer Warnung.
- Einschränkung: `blog-deploy` ist in der Gruppe `docker` und damit faktisch root. Der erzwungene Befehl begrenzt, was ein gestohlener Staging-Key auslösen kann, nicht was der Benutzer selbst darf.

Manuell aktualisieren:

```bash
cd /opt/Blog/staging
docker compose pull && docker compose up -d
```

## Verhalten

- Healthcheck: `GET /healthz` mit `Host: blog.obivan.org`, alle 2 s (nach dem ersten Fehler jede Sekunde), nach 2 Fehlschlägen down, nach 2 Erfolgen wieder up. Connect- und Check-Timeout je 2 s.
- Echter Traffic wird mitgezählt (`observe layer4`, `error-limit 1`, `on-error mark-down`): Ein einziger fehlgeschlagener Verbindungsaufbau zu K3s markiert den Server sofort als down. Der Request wird einmal wiederholt (`retries 1`, `retry-on conn-failure empty-response`), und `option redispatch 1` schickt diesen Versuch an `hetzner`.
- Fällt der Heim-Peer weg, schaltet HAProxy daher nach 2 bis 4 s auf `hetzner` um, bei laufendem Traffic schon nach dem ersten Connect-Timeout (2 s). Kommt K3s zurück, geht der Verkehr nach etwa 4 s wieder nach Hause.
- Preis dafür: Ein einzelner verlorener Verbindungsaufbau schickt den Traffic für einige Sekunden nach Hetzner. Bei einem wackligen Heimnetz ist das gewollt.
- Die Antwort trägt `X-Kernel-Notes-Origin: k3s` oder `hetzner`.
- Statistik: `curl http://127.0.0.1:8404/` auf dem Hetzner-Host.

## Statusseite und Failover-Verlauf

Der Dienst `tracker` (`ops/hetzner/failover/tracker`, Port 8405 im WireGuard-Namespace) liest alle 2 s die HAProxy-Stats (`/;csv`), bestimmt den aktiven Origin (`k3s`, `hetzner`, `none`) und schreibt jede Umschaltung mit Zeitpunkt in ein Ereignislog (`failover`, `failback` mit Dauer des Fallbacks, `outage`, `recovery`; max. 50, persistent im Volume `tracker-data`). Prod und Staging haben getrennte Logs (`?env=production|staging`).

- `GET /status`: Payload im Format von `kube-status` plus Block `failover`. Der Standby-Blog auf Hetzner nutzt ihn als `STATUS_SERVICE_URL` (`docker-compose.prod.yml`, `ops/hetzner/staging/docker-compose.yml`). Dadurch zeigt `/status` dort „Fallback aktiv“ statt „Status nicht verfügbar“.
- `GET /failover`: nur der Block. Die K3s-Blogs lesen ihn optional über WireGuard (`FAILOVER_STATUS_URL=http://10.88.10.1:8405/failover`) und ergänzen ihn in `/api/kubernetes-status`. Fehlt die Antwort, entfällt der Block.
- Veröffentlicht werden nur Rollen (`k3s`/`hetzner`), Zustände und Zeitpunkte. `lib/kubernetes-status.js` filtert alles andere heraus.
- Der Port 8405 wird nicht auf dem Host veröffentlicht. Nach dem Ausrollen: `install.sh <SHA>` erneut ausführen, damit das Compose-Projekt den Tracker startet, danach den Standby-Blog neu erzeugen (`docker compose up -d` in `/opt/Blog`).

## Client-IP

cloudflared setzt `CF-Connecting-IP` mit der echten Besucher-IP. HAProxy übernimmt sie in `X-Forwarded-For` und `X-Real-IP` und lässt `CF-Connecting-IP` unverändert. Beide Origins sehen damit dieselben Header wie beim bisherigen direkten Tunnel nach K3s. Die Quell-IP auf Paketebene (Hetzner bzw. Knoten nach NodePort-SNAT) ist bewusst egal.

## Einrichtung auf Hetzner

1. Heim-Peer nach [failover-home-peer.md](failover-home-peer.md) vorbereiten, dessen öffentlichen Schlüssel notieren.
2. UDP 51821 in der Hetzner-Cloud-Firewall freigeben (Docker-Ports umgehen `ufw`, die Cloud-Firewall nicht).
3. Installieren, als root, mit einem festen Commit (z. B. dem letzten Release-Merge auf `main`):

   ```bash
   SHA=<commit-sha>
   curl -fsSLO "https://raw.githubusercontent.com/0b-ivan/Blog/${SHA}/ops/hetzner/failover/install.sh"
   less install.sh                       # vor sudo lesen
   sudo sh install.sh "$SHA" <public-key-heim-peer>
   ```

   `install.sh` ist idempotent und legt an:
   - System-User `blog-failover` ohne Login-Shell, nur in der Gruppe `docker` (faktisch root, aber getrennt von Personen-Accounts)
   - `/opt/blog-failover/hetzner.key`, `hetzner.pub`, `wg-blog.conf` (root, 600; `hetzner.pub` 644)
   - `/opt/blog-failover/releases/<sha>/` mit nur `ops/hetzner/failover` aus diesem Commit, `current` als Symlink. Diese Dateien sind für alle lesbar, weil HAProxy im Container als eigener User `haproxy.cfg` lesen muss
   - systemd-Unit `blog-failover.service`, die Compose als `blog-failover` startet

   Update auf einen neuen Stand: dasselbe mit neuem SHA. Der Heim-Peer-Key ist nur beim ersten Mal nötig.
4. Prüfen:

   ```bash
   systemctl status blog-failover
   docker exec blog-failover-wg wg show          # latest handshake muss frisch sein
   curl -sI http://127.0.0.1:1889/healthz        # X-Kernel-Notes-Origin zeigt den Origin
   curl -s 'http://127.0.0.1:8404/;csv' | cut -d, -f1,2,18
   ```

5. Im Cloudflare-Tunnel `Hetzner` die Public Hostnames `blog.obivan.org` (bisher `http://localhost:1888`) und `staging-blog.obivan.org` (bisher `http://localhost:1887`) auf `http://localhost:1889` stellen. Beide DNS-Einträge zeigen seit dem Ausfall am 18.12.2026 auf diesen Tunnel.

Der Staging-Fallback muss vor HAProxy laufen, weil HAProxy dessen Netz `blog-staging_default` einbindet.

## Rückweg

- HAProxy stört: Tunnel-Ingress von `blog.obivan.org` zurück auf `http://localhost:1888` und von `staging-blog.obivan.org` auf `http://localhost:1887` (nur Hetzner-Instanzen).
- Zurück zum alten Zustand ohne Hetzner: CNAME `blog.obivan.org` und `staging-blog.obivan.org` wieder auf `d9d449c8-fc29-4b09-b05c-4b85b9ed3ec3.cfargotunnel.com` (Tunnel `k3s-blog-01`). Der Tunnel läuft als `cloudflared` im Staging-Cluster weiter und darf nicht abgebaut werden, solange dieser Rückweg gewollt ist.

## Grenzen

- Der Prod-Standby wird aus `main` gebaut. Inhalte, die nur in K3s veröffentlicht wurden, fehlen dort bis zum nächsten Hetzner-Deploy.
- Hetzner ist jetzt ein Single Point of Failure für den Eingang. Fällt Hetzner aus, hilft nur das Umstellen des CNAME auf `k3s-blog-01`.
- NodePort 30888 und 30887 sind auf allen Knoten-Interfaces offen. Zuhause sollten sie nur aus `wg-blog` und dem LAN erreichbar sein (siehe Heim-Peer-Anleitung).

## Versionskopplung und ruhender Fallback

- Der Blog liefert unter `/healthz/fingerprint` einen Fingerprint aus Software-Version und Inhalt aller Beiträge. `/healthz` bleibt unverändert (`ok`).
- Der Tracker (Port 8405) vergleicht K3s und Hetzner alle 250 ms. `/ready?env=production|staging` ist der HAProxy-Check für den K3s-Server: 200 nur, wenn K3s antwortet und denselben Fingerprint wie Hetzner hat. Nach einem Neustart des Heimnetzes bedient Hetzner also weiter, bis Flux nachgezogen hat.
- Hetzner hat keinen Check mehr. Stumm oder kaputt blockiert er K3s nicht (nach 15 s Schonfrist ohne Antwort gilt K3s als bereit), und der Tracker pausiert Hetzner nie, solange K3s nicht bereit ist. So sind nie beide Backends down.
- `blog-standby.service` (Host, `standby-controller.sh`) pausiert den Hetzner-Container (`docker pause`), wenn der Tracker 10 s Gleichstand meldet, und nimmt ihn per `docker unpause` (ca. 100 ms) wieder auf, sobald K3s ausfällt oder abweicht. Fällt der Tracker aus, läuft der Container.
- Deploys (cd.yml, Staging-Forced-Command) setzen `/var/tmp/blog-standby.hold.production` bzw. `.staging` (eine Datei je Umgebung) und rufen `docker unpause` auf. Das Staging-Skript `/usr/local/sbin/blog-staging-deploy` muss auf dem Host neu installiert werden.
- Ausrollen: `install.sh <SHA>` erneut ausführen (legt `blog-standby.service` an).
