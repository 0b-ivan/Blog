# CI/CD-Härtung: Stand und offene Schritte

Ergebnis des Workflow-Reviews vom 2026-12-18. Der erste Teil beschreibt, was im Repo umgesetzt ist. Der zweite Teil enthält Anleitungen für Änderungen, die Einstellungen außerhalb des Repos brauchen und deshalb bewusst nicht automatisch umgesetzt sind.

## Umgesetzt

- **Runner gepinnt.** Alle Jobs laufen auf `ubuntu-24.04` statt `ubuntu-latest`. `ubuntu-latest` zeigt inzwischen auf 26.04 und hat Playwright bereits einmal gebrochen. Ein Upgrade ist jetzt eine bewusste Änderung in einem PR.
- **Polling reduziert.** Production PR Reconciler, Fast-track Unpublish und Sync Main to Staging laufen per Cron nur noch alle sechs Stunden. Ausgelöst werden sie weiterhin sofort über `push` und `workflow_run`; der Cron ist nur das Sicherheitsnetz.
- **PR Checks parallel.** `ci.yml` ist in `classify`, `static`, `semantic` und `integration` aufgeteilt. Der Job `checks` sammelt die Ergebnisse ein und bleibt der Required Check, damit Branch-Protection, Auto-Merge und der Mirror-Job unverändert funktionieren.
- **Pixabay-Cover vor dem Merge.** `resolve-pr-covers.yml` löst fehlende oder geänderte Cover auf PRs nach `staging` auf, committet sie in den PR-Branch und stößt die PR Checks für den neuen Commit an. `cd-staging.yml` verändert den Source-Branch nicht mehr, nur noch den generierten GitOps-Pin. Das automatische Nachziehen von bis zu 20 fehlenden Alt-Covers pro Deploy entfällt; dafür gibt es `backfill-article-covers.yml`.
- **Bausteine statt Kopien.**
  - `.github/actions/verify-pdf-export`: PDF-Smoke für Staging und K3s-Production
  - `.github/actions/setup-cover-tooling`: Node, Ranking-Modell und Pixabay-Cache für alle Cover-Workflows
  - `.github/actions/hetzner-ssh`: Deploy-Key und gepinnte `known_hosts`
- **Pinning auch für Composite Actions.** `action-integrity.yml` prüft jetzt auch `.github/actions/**/action.yml`.

## Build-once-promote Staging → Production

**Stufe 1 (Entkopplung, umgesetzt):** Die Software-Images (`kernel-notes-blog`, `-search`, `-pdf`) enthalten weder Artikel, Snippets, Cover, History noch Archiv. Content ist ein eigenes Artefakt (`kernel-notes-content`, `Dockerfile.content`) und kommt überall auf demselben Weg ins Laufzeitsystem:

- K3s Production und K3s Staging: Init-Container kopiert das Content-Image in ein `emptyDir`, das die Pods read-only mounten (`content-*-patch.yaml`). Staging baut das Content-Image in `cd-staging.yml` aus dem `staging`-Branch.
- Hetzner Production: Content-Volumes, per `cd.yml` synchronisiert (neu: `kernel-notes-blog-covers` inkl. `article-covers.css`, erreichbar über `ARTICLE_COVERS_CSS`). Ein Full-Deploy synchronisiert die Volumes immer mit.
- Hetzner Staging: Service `content` kopiert das Content-Image nach `./content`.

Version, Release-Name und Release-Datum sind Laufzeit-Konfiguration: `/build-info.json` wird aus der im Image eingebackenen Datei plus den Variablen `BLOG_VERSION`, `BLOG_RELEASE_NAME` und `BLOG_RELEASED_AT` zusammengesetzt (`lib/build-info.js`). Staging setzt `BLOG_VERSION=x.y.z-staging.N` über das ConfigMap `blog-build-info` (K3s) bzw. `STAGING_BLOG_VERSION` (Hetzner), nicht mehr per Build-Arg.

**Einmalig auf Hetzner:** `ops/hetzner/staging/deploy-forced-command.sh` nach `/usr/local/sbin/blog-staging-deploy` neu installieren (siehe Kopfkommentar im Skript), bevor die Änderung nach `staging` gemergt wird. Das alte Skript kennt weder Content-Image noch Version und würde den Staging-Fallback zurückrollen.

**Stufe 2 (Promotion, umgesetzt):** Nur `cd-staging.yml` baut Software-Images (Tag = Quell-SHA, ein SHA für Blog, Search, PDF und Status).

1. *Release schneiden* (`release-production.yml`): liest die SHA aus `infra/kubernetes/staging/kustomization.yaml`, verlangt, dass alle vier Images dieselbe SHA tragen, und dass die image-relevanten Dateien (Dockerfiles, `assets` ohne Content, `config`, `lib`, `templates`, `rag`, `status-monitor`, Root-`*.js`/`*.html`, `package*.json`) zwischen dieser SHA und dem Staging-Tip identisch sind. Sonst bricht der Release ab, bis `Deploy Staging` für den neuesten Commit durch ist. Dann schreibt er die SHA in `infra/kubernetes/production/kustomization.yaml` und setzt die Zeile `# promoted-release: vX.Y.Z staging-sha <sha>`.
2. *Deploy* (`cd-k8s-production.yml`): baut nichts. Es prüft, dass jede geänderte Pin eine 40-stellige SHA ist, dass das Image in GHCR existiert und dass der Marker zur `VERSION` passt (ein veralteter Pin in `main` kann Production so nicht zurückrollen). Dann veröffentlicht es die Pins nach `production-gitops` und setzt `BLOG_VERSION`, `BLOG_RELEASE_NAME` und `BLOG_RELEASED_AT` als Env des Blog-Deployments. Eine reine Versionsänderung startet die Pods neu.
3. *Hetzner* (`cd.yml`): übernimmt die Pins und dieselben Env-Werte aus `production-gitops`.

Nur noch der einmalige Content-Bootstrap (`kernel-notes-content`) baut in `cd-k8s-production.yml`. Content wird weiterhin unabhängig über Publications ausgeliefert.

## Anleitung: PAT durch GitHub App ersetzen

`OBSIDIAN_PUBLISHER_GITHUB_TOKEN` ist ein langlebiger, an den Account gebundener Token. Er wird in `auto-merge-unpublish.yml`, `sync-main-to-obsidian.yml` und `deploy-obsidian-publisher.yml` genutzt, Letzterer schreibt ihn zusätzlich in die `.env` des Publishers auf Hetzner.

1. GitHub → Settings → Developer settings → GitHub Apps → New GitHub App. Webhook aus. Repository-Permissions: Contents *Read and write*, Pull requests *Read and write*, Actions *Read and write*, Checks *Read*. Nur auf `0b-ivan/Blog` installieren.
2. Im Environment `production` die App-ID als Variable `PUBLISHER_APP_ID` und den Private Key als Secret `PUBLISHER_APP_PRIVATE_KEY` anlegen.
3. In den Workflows vor dem ersten `gh`-Aufruf einen Token erzeugen und `GH_TOKEN` darauf umstellen:

   ```yaml
   - name: Create GitHub App token
     id: app-token
     uses: actions/create-github-app-token@<40-char-sha> # vX.Y.Z
     with:
       app-id: ${{ vars.PUBLISHER_APP_ID }}
       private-key: ${{ secrets.PUBLISHER_APP_PRIVATE_KEY }}
   # danach: GH_TOKEN: ${{ steps.app-token.outputs.token }}
   ```

   Der Token läuft nach einer Stunde ab und gilt nur für dieses Repo.
4. Der Publisher auf Hetzner läuft dauerhaft und kann keinen Ein-Stunden-Token aus Actions nutzen. Er bekommt entweder selbst App-ID und Key und erzeugt seine Tokens, oder übergangsweise einen Fine-grained PAT, der nur auf dieses Repo beschränkt ist und ein Ablaufdatum hat.
5. Wenn alles grün läuft, den alten PAT in GitHub widerrufen und das Secret löschen.

Merges per App-Token lösen, anders als `GITHUB_TOKEN`, weiterhin Folge-Workflows aus. Das bisherige Verhalten bleibt also erhalten.

## Anleitung: Eingeschränkter SSH-Key für Hetzner

Heute führt der Deploy-Key beliebige Kommandos aus: Die Workflows schicken ganze Bash-Skripte per `ssh … bash -s`. Da der Deploy-User Docker bedienen darf, ist das faktisch root.

1. **Getrennte Keys pro Zweck.** Mindestens Blog-Deploy, Staging-Fallback und Obsidian getrennt, mit je eigenem Secret im passenden Environment. Ein geleakter Staging-Key öffnet dann nicht Production.
2. **Remote-Skripte versionieren.** Die Heredoc-Skripte aus `cd.yml`, `cd-staging.yml` und den Obsidian-Workflows nach `ops/hetzner/bin/` verschieben und auf den Server ausrollen, z. B. nach `/usr/local/lib/blog-deploy/`.
3. **Forced Command.** In `~blog-deploy/.ssh/authorized_keys`:

   ```
   command="/usr/local/lib/blog-deploy/dispatch",restrict ssh-ed25519 AAAA… gha-blog-deploy
   ```

   `dispatch` liest `$SSH_ORIGINAL_COMMAND`, erlaubt nur eine feste Liste (`deploy-blog <image> <image> <image> <version>`, `deploy-staging …`, `upload-content`) und prüft die Argumente, z. B. Images nur aus `ghcr.io/0b-ivan/` mit `@sha256:` oder 40-stelligem Tag.
4. **Docker-Rechte eingrenzen.** Den Deploy-User aus der Gruppe `docker` nehmen und `dispatch` per `sudoers` genau die nötigen `docker compose`-Aufrufe für die festen Compose-Dateien erlauben.
5. **Prüfen.** `ssh -i key blog-deploy@host 'id'` muss abgelehnt werden, `… deploy-blog …` muss funktionieren.

Schritt 1 ist sofort ohne Workflow-Änderung möglich. Die Schritte 2 bis 4 brauchen einen eigenen PR, weil die Workflows danach statt Skripten nur noch Kommandos mit Argumenten senden.
