#!/usr/bin/env sh
# Format all code (same as ./scripts/fmt.sh).
exec "$(dirname -- "$0")/fmt.sh" "$@"
