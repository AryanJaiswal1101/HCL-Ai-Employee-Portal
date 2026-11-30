#!/usr/bin/env bash
# One-command local run (macOS / Linux):  ./run-local.sh        (add --rebuild after changing frontend code)
set -e
cd "$(dirname "$0")"
[ -f .env ] || { cp .env.example .env; echo ">> Created .env - add your free API key there (see README) and re-run."; }

cd backend
[ -d .venv ] || python3 -m venv .venv
# shellcheck disable=SC1091
source .venv/bin/activate
pip install -q -r requirements.txt

cd ../frontend
if [ "$1" = "--rebuild" ] || [ ! -f ../backend/static/index.html ]; then
  if command -v npm >/dev/null 2>&1; then
    npm install --no-audit --no-fund && npm run build
    rm -rf ../backend/static && cp -r dist ../backend/static
  else
    echo ">> Node.js not found: starting API only. Install Node 20+ from https://nodejs.org to build the UI."
  fi
fi

cd ../backend
echo ">> Open http://localhost:${PORT:-8001}"
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8001}"
