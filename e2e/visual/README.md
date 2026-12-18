# Visual Quality

Drei Gates, Workflow `.github/workflows/visual-quality.yml`:

| Gate | Was | Wo |
|------|-----|----|
| Visual Regression | 13 Views × hell/dunkel × Desktop/Mobil = 52 Screenshots | `visual.spec.js`, Baselines in `__screenshots__/` |
| axe | WCAG 2.2 AA, alle Views, beide Themes (Desktop) | `a11y.spec.js` |
| Lighthouse | Perf ≥ 0.8, a11y = 1, CLS ≤ 0.05, LCP ≤ 4.5 s, Kontrast, Bildgrößen | `lighthouserc.js` |

Alles läuft gegen **Fixture-Content** (`fixtures/`), nicht gegen `posts/`. `prepare-root.js` baut eine Kopie der App, in der Posts, Archiv, Snippets und Content-Bilder durch die Fixtures ersetzt sind. Ein neuer Artikel ändert also nie eine Baseline. Upstreams (Suche, Wissensnetz, K8s-Status, Analytics) sind in `views.js` gemockt, die Uhr steht auf `2026-12-01`, Canvas (force-graph) ist maskiert.

## Lokal

Baselines gelten nur für den gepinnten Container (Fonts/Antialiasing). Darum immer über Docker:

```bash
e2e/visual/run.sh                 # Visual + axe
e2e/visual/run.sh --update        # Baselines neu schreiben, danach Diff ansehen und committen
e2e/visual/run.sh lighthouse      # Lighthouse-Budgets
e2e/visual/run.sh -g artikel      # beliebige Playwright-Argumente
```

Ohne Docker: im CI `workflow_dispatch` mit `update_baselines: true`, Artefakt `visual-baselines` herunterladen und nach `e2e/visual/__screenshots__/` kopieren.

## Wenn der Check rot ist

Artefakt `visual-report` enthält den HTML-Report mit Expected/Actual/Diff. Gewollte Änderung: Baselines neu erzeugen und im selben PR committen. Ungewollt: Bug.

## Playwright-Update

Image-Tag + Digest im Workflow und `@playwright/test` in `package.json` gemeinsam anheben (ein vitest-Test erzwingt das), dann Baselines neu erzeugen.
