#!/usr/bin/env bash
# 本地一键检查。代码未落地时自动跳过对应部分。
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0
run() {
  echo "== $* =="
  "$@" || fail=1
}

if [ -f backend/pyproject.toml ]; then
  cd backend
  run python -m ruff check app tests
  run python -m pytest -q
  if [ -f app/data/validate.py ]; then
    run python -m app.data.validate
  fi
  cd ..
else
  echo "backend not ready; skip"
fi

if [ -f frontend/package.json ]; then
  run pnpm -C frontend exec tsc --noEmit
else
  echo "frontend not ready; skip"
fi

if [ "$fail" -ne 0 ]; then
  echo "CHECK FAILED"
  exit 1
fi
echo "CHECK OK"
