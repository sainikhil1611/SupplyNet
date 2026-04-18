#!/usr/bin/env bash
# Use project venv so NumPy/PyTorch versions match requirements.txt (avoids numpy.core.umath errors).
cd "$(dirname "$0")"
if [[ ! -d .venv ]]; then
  echo "Creating .venv — run: python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt"
  python3 -m venv .venv
  . .venv/bin/activate
  pip install -r requirements.txt
else
  . .venv/bin/activate
fi
exec python sentiment_server.py
