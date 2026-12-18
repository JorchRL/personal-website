#!/bin/sh
# Copies the watercolor simulator's build into public/apps/watercolor/, served at
# jrlgs.dev/apps/watercolor: the app (index.html) and the essay's panel, demos and
# twin check (essay.html, demo.html, twins.html), built for that path.
# Usage: scripts/watercolor-app.sh <the simulator's checkout>
set -eu
SIM=$1
OUT=$(cd "$(dirname "$0")/.." && pwd)/public/apps/watercolor
BASE=/apps/watercolor/
rm -rf "$OUT" && mkdir -p "$OUT"
(cd "$SIM" && npx vite build --base "$BASE" --outDir "$OUT" --emptyOutDir \
  && npx vite build --config vite.essay.config.ts --base "$BASE" --outDir "$OUT/.essay" --emptyOutDir)
cp -R "$OUT/.essay/assets/." "$OUT/assets/" && cp "$OUT"/.essay/*.html "$OUT/" && rm -rf "$OUT/.essay"
# The page is served at /apps/watercolor, no trailing slash, so its own relative links
# would point one folder up: give them the whole path, and the card its whole address.
sed -i.bak -e "s#href=\"icon#href=\"${BASE}icon#g" \
  -e "s#content=\"card.jpg\"#content=\"https://jrlgs.dev${BASE}card.jpg\"#" "$OUT/index.html"
rm "$OUT/index.html.bak"
# One address for search engines: the app's, for the desk and the play page alike.
for page in index play; do
  sed -i.bak "s#</head>#<link rel=\"canonical\" href=\"https://jrlgs.dev${BASE%/}\"></head>#" "$OUT/$page.html"
  rm "$OUT/$page.html.bak"
done
# On a phone or a tablet the desk doesn't fit: the play page opens instead
# (play.html, the simulator's small client), unless the address asks for ?desk.
if [ -f "$OUT/play.html" ]; then
  sed -i.bak "s#<head>#<head><script>if(matchMedia('(max-width: 820px), (pointer: coarse)').matches\&\&location.search.indexOf('desk')<0)location.replace('${BASE}play')</script>#" "$OUT/index.html"
  rm "$OUT/index.html.bak"
fi
