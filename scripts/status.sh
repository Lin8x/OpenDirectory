#!/usr/bin/env sh
# Same as `cargo x status`. Run `./scripts/x.sh help` for every task.
exec "$(dirname -- "$0")/x.sh" status "$@"
