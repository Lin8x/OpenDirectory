#!/usr/bin/env sh
# Builds the icons in design/icons. While the app icon is still being chosen,
# that's the data the Admin Center mockup shows; platform exports come after.
#   ./scripts/icons.sh           build
#   ./scripts/icons.sh --check   only check that the built file is current
set -eu
command -v node >/dev/null 2>&1 || { echo "icons.sh needs Node.js" >&2; exit 2; }
exec node "$(dirname -- "$0")/../design/icons/build.mjs" "$@"
