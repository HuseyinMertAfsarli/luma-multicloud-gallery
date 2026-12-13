#!/usr/bin/env bash
# Preserve the scanner entry point used by CI and the owner runbook.
set -euo pipefail
exec "${PYTHON:-python3}" "$(dirname "$0")/scan_secrets.py" "$@"
