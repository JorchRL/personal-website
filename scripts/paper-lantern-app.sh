#!/bin/sh
# Copies Paper Lantern's build into public/apps/paper-lantern/, served at
# jrlgs.dev/apps/paper-lantern. Not listed on /apps yet; while it is being tried
# its page asks search engines not to index it.
# Usage: scripts/paper-lantern-app.sh <the game's checkout, with its dependencies installed>
set -eu
GAME=$1
OUT=$(cd "$(dirname "$0")/.." && pwd)/public/apps/paper-lantern
BASE=/apps/paper-lantern/
rm -rf "$OUT" && mkdir -p "$OUT"
(cd "$GAME" && npx vite build --base "$BASE" --outDir "$OUT" --emptyOutDir)
sed -i.bak "s#</head>#<meta name=\"robots\" content=\"noindex\"></head>#" "$OUT/index.html"
rm "$OUT/index.html.bak"
