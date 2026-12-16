#!/usr/bin/env sh
# Same as `cargo x trim`. Run `./scripts/x.sh help` for every task.
exec "$(dirname -- "$0")/x.sh" trim "$@"
