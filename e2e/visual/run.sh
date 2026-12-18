#!/usr/bin/env bash
# Local entry point: same container image as CI, so baselines match.
#   e2e/visual/run.sh [--update|lighthouse|<playwright args>]
# Extra docker flags (proxy CA, env) via VISUAL_DOCKER_ARGS.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
image="$(sed -n 's/^ *image: *//p' "$repo/.github/workflows/visual-quality.yml" | head -n1)"
exec docker run --rm --ipc=host --init \
  -v "$repo:/work" -v /work/node_modules -v /work/e2e/visual/node_modules \
  -w /work -e CI="${CI:-}" ${VISUAL_DOCKER_ARGS:-} "$image" bash e2e/visual/check.sh "$@"
