#!/usr/bin/env bash
# Always uses the venv interpreter (avoids system Python + wrong pandas/numpy).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

pick_python() {
  local c
  for c in "$DIR/.venv/bin/python3" "$DIR/.venv/bin/python3.12" "$DIR/.venv/bin/python"; do
    if [[ -e "$c" ]] && "$c" -c "import sys" 2>/dev/null; then
      printf '%s' "$c"
      return 0
    fi
  done
  return 1
}

PY="$(pick_python || true)"
if [[ -z "$PY" ]]; then
  echo "No working Python in .venv (missing or broken — often happens if .venv was copied from another computer)."
  echo "Recreate it on this machine:"
  echo "  cd \"$DIR\""
  echo "  rm -rf .venv"
  echo "  python3 -m venv .venv"
  echo "  .venv/bin/python3 -m pip install -U pip"
  echo "  .venv/bin/python3 -m pip install -r requirements.txt"
  echo "Then: ./run_pipeline.sh --all"
  exit 1
fi
exec "$PY" main.py "$@"
