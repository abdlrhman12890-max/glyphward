#!/usr/bin/env bash
# Glyphward - one-file start for macOS and Linux.
# Creates a private Python environment, installs Django, prepares the database,
# starts the server and opens the browser.
set -u
cd "$(dirname "$0")"

PY="${PYTHON:-python3}"
if ! command -v "$PY" >/dev/null 2>&1; then
  echo "Python 3 is not installed. Get it from https://www.python.org/downloads/ and run this again."
  exit 1
fi

if [ ! -x .venv/bin/python ]; then
  echo "First run: creating a private Python environment. This takes about a minute."
  "$PY" -m venv .venv || { echo "Could not create .venv in this folder."; exit 1; }
fi

if ! .venv/bin/python -c "import django" >/dev/null 2>&1; then
  echo "Installing the one dependency: Django..."
  .venv/bin/python -m pip install --disable-pip-version-check --quiet -r game/requirements.txt \
    || { echo "Could not install Django. Check your internet connection and run this again."; exit 1; }
fi

exec .venv/bin/python launcher.py
