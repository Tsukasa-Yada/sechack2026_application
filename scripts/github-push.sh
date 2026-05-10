#!/usr/bin/env sh
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! gh auth status >/dev/null 2>&1; then
  echo "GitHub CLI の初回ログインです。表示に従ってブラウザで認証してください。"
  gh auth login --hostname github.com --git-protocol https --web
fi

gh auth setup-git
echo "Pushing to origin main..."
git push -u origin main
echo "Done."
