#!/usr/bin/env sh
# Builds every icon from the sources in design/icons: the desktop, web, Android
# and iOS apps, the store pictures, the README logo and the mockup.
#   ./scripts/icons.sh           export everything (needs Chrome)
#   ./scripts/icons.sh --check   only check that the exports match the sources
set -eu
command -v node >/dev/null 2>&1 || { echo "icons.sh needs Node.js" >&2; exit 2; }
exec node "$(dirname -- "$0")/../design/icons/build.mjs" "$@"
