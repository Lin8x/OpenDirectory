# Same as `cargo x status`. Run `.\scripts\x.ps1 help` for every task.
& "$PSScriptRoot/x.ps1" status @args
exit $LASTEXITCODE
