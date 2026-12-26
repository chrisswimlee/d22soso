#!/usr/bin/env bash
# Builds vendor/three/three.classic.min.js: only the Three.js classes the classic site's WebGL
# scenes (js/*.js) use, tree-shaken and minified. Re-run after those files use a new THREE.* export.
set -euo pipefail
cd "$(dirname "$0")/.."
names=$(grep -ohE 'THREE\.[A-Za-z0-9]+' js/*.js | sed 's/THREE\.//' | sort -u | paste -sd, -)
entry=$(mktemp -d)/entry.js
echo "export { ${names} } from \"$PWD/vendor/three/three.module.js\";" > "$entry"
npx --yes esbuild@0.24.0 "$entry" --bundle --minify --format=esm --legal-comments=eof \
  --outfile=vendor/three/three.classic.min.js
