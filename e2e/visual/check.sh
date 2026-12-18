#!/usr/bin/env bash
# Runs inside the pinned Playwright container (CI job container or run.sh).
#   check.sh            visual + axe
#   check.sh --update   rewrite visual baselines
#   check.sh lighthouse Lighthouse CI budgets
set -euo pipefail
cd "$(dirname "$0")/../.."

npm ci --no-audit --no-fund >/dev/null
npm ci --prefix e2e/visual --no-audit --no-fund >/dev/null

export VISUAL_ROOT="${VISUAL_ROOT:-/tmp/kernel-notes-visual-root}"
node e2e/visual/prepare-root.js "$VISUAL_ROOT"

cd e2e/visual
case "${1:-}" in
  --update) exec npx playwright test --update-snapshots=changed visual.spec.js ;;
  lighthouse)
    CHROME_PATH="$(node -e "console.log(require('@playwright/test').chromium.executablePath())")"
    export CHROME_PATH
    exec npx lhci autorun --config=./lighthouserc.js ;;
  *) exec npx playwright test "$@" ;;
esac
