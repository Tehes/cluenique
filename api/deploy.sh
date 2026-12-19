#!/bin/sh
set -eu

# Stage the two unmodified ES modules for cf without a bundler or project dependencies.
cd "$(dirname "$0")"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
output="$stage/.cloudflare/output/v1"
worker="$output/workers/default"
mkdir -p "$worker/bundle/api" "$worker/bundle/js"
echo '{"buildContext":{"isPreview":false}}' > "$output/config.json"
cp worker.config.json "$worker/"
cp main.js "$worker/bundle/api/"
cp ../js/words.js "$worker/bundle/js/"
cd "$stage"
cf deploy --prebuilt "$@"
