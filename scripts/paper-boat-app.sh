#!/bin/sh
# Copies Paper Boat's build into public/apps/paper-boat/, served at
# jrlgs.dev/apps/paper-boat. Unlinked while it is being tuned: no page links to it,
# it is not in the sitemap, and its page asks search engines not to index it.
# Usage: scripts/paper-boat-app.sh <the game's checkout, with its dependencies installed>
set -eu
GAME=$1
OUT=$(cd "$(dirname "$0")/.." && pwd)/public/apps/paper-boat
BASE=/apps/paper-boat/
rm -rf "$OUT" && mkdir -p "$OUT"
(cd "$GAME" && npx vite build --base "$BASE" --outDir "$OUT" --emptyOutDir)
sed -i.bak "s#</head>#<meta name=\"robots\" content=\"noindex\"></head>#" "$OUT/index.html"
rm "$OUT/index.html.bak"
