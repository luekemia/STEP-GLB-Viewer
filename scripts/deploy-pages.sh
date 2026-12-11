#!/usr/bin/env bash
# 构建并一键发布网页版到 GitHub Pages（gh-pages 分支）
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

npm run build
touch dist/.nojekyll

git worktree add /tmp/step-viewer-pages -B gh-pages origin/gh-pages 2>/dev/null || git worktree add /tmp/step-viewer-pages -b gh-pages
cp -R dist/. /tmp/step-viewer-pages/
touch /tmp/step-viewer-pages/.nojekyll
cd /tmp/step-viewer-pages
git add -f .
git commit -m "deploy: update GitHub Pages build ($(date +%Y-%m-%d\ %H:%M))" || true
git push origin gh-pages
cd "$ROOT_DIR"
git worktree remove --force /tmp/step-viewer-pages
echo "已发布到 https://luekemia.github.io/step-viewer/"
