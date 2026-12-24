#!/bin/sh
# Puts the game on its web page: what is in public/, plus the Android app if it
# has been built, goes to the gh-pages branch, which GitHub Pages serves.
set -e
cd "$(dirname "$0")"
D=$(mktemp -d); export GIT_INDEX_FILE="$D.index"
trap 'rm -rf "$D" "$D.index"' EXIT
cp -r public/. "$D"
if [ -f last-feather.apk ]; then
  cp last-feather.apk "$D"
  sed -i.bak "s#^window.LF_ENV = {#&\n  apk: 'last-feather.apk',#" "$D/js/env.js" && rm "$D/js/env.js.bak"
fi
git --work-tree="$D" add -A -f .
TREE=$(git write-tree)
git fetch -q origin gh-pages 2>/dev/null && PARENT="-p FETCH_HEAD" || PARENT=
COMMIT=$(git commit-tree "$TREE" $PARENT -m "Update the page to $(git rev-parse --short HEAD)")
git push origin "$COMMIT:refs/heads/gh-pages"
