#!/usr/bin/env bash
# Every test_*.py; any failure fails the run.
set -euo pipefail
cd "$(dirname "$0")"
for t in test_*.py; do echo "- $t"; python3 "$t"; done
