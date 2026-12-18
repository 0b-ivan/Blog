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

## Bewusst nicht umgesetzt: Build-once-promote Staging → Production

Staging und Production bauen Blog-, Search- und PDF-Image weiterhin getrennt. Ein Retag der Staging-Images wäre falsch, weil sie

1. `posts/`, `snippets/` und den Suchindex enthalten, also auch Artikel, die noch nicht veröffentlicht sind, und
2. `BUILD_VERSION=x.y.z-staging.N` fest einbacken.

Voraussetzung für einen sicheren Promote (eigener Folge-PR):

- Content vollständig aus den Software-Images nehmen. Production liefert Content bereits über `kernel-notes-content` per Init-Container aus; Staging und der Search-Index müssen denselben Weg gehen.
- Version und Umgebung zur Laufzeit setzen (Env oder ConfigMap) statt per Build-Arg.
- Danach baut nur noch `cd-staging.yml`. Release-PRs pinnen die in Staging verifizierten Digests, und `cd-k8s-production.yml` schreibt sie nur noch in den GitOps-State. `cd.yml` (Hetzner) übernimmt die K3s-Pins bereits.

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
