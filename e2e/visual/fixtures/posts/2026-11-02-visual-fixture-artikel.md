---
id: 2026-11-02-visual-fixture-artikel
version: 2
title: 'Visual Fixture: Ein Artikel mit allem, was kaputtgehen kann'
status: publish
date: 2026-11-02T00:00:00.000Z
created_at: 2026-11-02T00:00:00.000Z
updated_at: 2026-11-05T00:00:00.000Z
author: obivan
reviewed_by: pending
category: DevOps
excerpt: >-
  Fester Testartikel für visuelle Regressionstests: Mermaid, Code, Tabellen,
  Admonitions, Fußnoten, Emojis, Fotos und Glossar-Begriffe.
tags:
  - Kubernetes
  - Homelab
  - Testing
cover_image: /assets/covers/2026-11-02-visual-fixture-artikel.jpg
cover_alt: Synthetisches Testbild mit konzentrischen Ringen
cover_focus: center
cover_credit: Testfixture
snippets:
  - file: 01-healthcheck.sh
    title: Healthcheck gegen den Blog
    description: Prüft den Health-Endpunkt und bricht bei Fehlern ab.
    type: Shellskript
    language: bash
---

Dieser Artikel existiert nur für die visuelle Regression. Er enthält jedes Markdown-Feature, das der Blog rendert, damit ein kaputtes Stylesheet sofort auffällt. Ein Backup ist kein Deployment. 🚀 ✅ ⚠️

## Diagramm

```mermaid
flowchart LR
  A[Markdown] --> B[Parser]
  B --> C[HTML]
  C --> D[Browser]
```

## Code

```bash
#!/usr/bin/env bash
set -euo pipefail
curl -fsS http://127.0.0.1:8080/healthz && echo "ok"
```

Inline-Code wie `kubectl get pods -A` muss in beiden Themes lesbar bleiben.

## Tabelle

| Topologie | Ingress | Zustand |
|-----------|---------|---------|
| Hetzner   | Caddy   | aktiv   |
| K3s       | Tunnel  | Staging |

## Hinweise

::: note Kontext
Admonitions tragen ihren Typ über Form, nicht nur über Farbe.
:::

::: warning Achtung
Destruktive Befehle immer markieren.
:::

> Ein Zitat, damit Blockquotes mitgetestet werden.

## Foto

![Synthetisches Testfoto mit Ringen](/assets/posts/visual-fixture/foto.jpg)

## Listen

- Erster Punkt mit [[Visual Fixture Kurz|Wiki-Link]]
- Zweiter Punkt mit Fußnote[^fixture]
  - Verschachtelt

1. Nummeriert
2. Auch nummeriert

[^fixture]: Fußnoten landen am Artikelende.
