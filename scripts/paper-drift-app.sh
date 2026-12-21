#!/bin/sh
# Copies Paper Drift's build into public/apps/paper-drift/, served at
# jrlgs.dev/apps/paper-drift. Listed on /apps; while it is being tuned
# its page asks search engines not to index it.
# Usage: scripts/paper-drift-app.sh <the game's checkout, with its dependencies installed>
set -eu
GAME=$1
OUT=$(cd "$(dirname "$0")/.." && pwd)/public/apps/paper-drift
BASE=/apps/paper-drift/
rm -rf "$OUT" && mkdir -p "$OUT"
(cd "$GAME" && npx vite build --base "$BASE" --outDir "$OUT" --emptyOutDir)
sed -i.bak "s#</head>#<meta name=\"robots\" content=\"noindex\"></head>#" "$OUT/index.html"
rm "$OUT/index.html.bak"
