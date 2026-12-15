#!/bin/bash
# usage: tools/gauntlet/runq.sh <checkout-dir> <out-dir> <WxH> <shots-csv> [smoke]
# Runs (optionally) smoke, then deterministic captures of a checkout. Absolute or cwd-relative paths.
set -u
ROOT=$(cd "$1" && pwd) || exit 1; OUT=$(mkdir -p "$2" && cd "$2" && pwd)
cd "$ROOT"
if [ "${5:-}" = smoke ]; then echo "[$1] smoke: $(timeout 2400 node tools/smoke.mjs 2>&1 | grep -E 'FAIL|passed' | tr '\n' ' ')"; fi
node tools/capture.mjs --out "$OUT" --size "$3" --shots "$4" 2>&1 | tail -1
