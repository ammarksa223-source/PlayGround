#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PORT="${PORT:-3000}"
export PORT

/usr/bin/time -p npm install --no-audit --no-fund
/usr/bin/time -p ./node_modules/.bin/esbuild src/main.js --bundle --outfile=dist/bundle.js --format=esm --target=es2020
/usr/bin/time -p cp index.html dist/index.html
/usr/bin/time -p sed -i 's|src="dist/bundle.js"|src="bundle.js"|' dist/index.html
if [[ -d assets ]]; then
  /usr/bin/time -p cp -a assets dist/assets
fi

mkdir -p "${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
/usr/bin/time -p bash -c 'cat > "$OPENCODE_WEB_DIR/deployment-output.json" <<EOF
{"project":"/home/runner/work/PlayGround/PlayGround","directory":"/home/runner/work/PlayGround/PlayGround/dist"}
EOF'

/usr/bin/time -p python3 -m http.server "$PORT" --directory dist --bind 0.0.0.0
