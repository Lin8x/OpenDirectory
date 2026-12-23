# Builds every icon from the sources in design/icons. See scripts/icons.sh.
#   .\scripts\icons.ps1           export everything (needs Chrome)
#   .\scripts\icons.ps1 --check   only check that the exports match the sources
node "$PSScriptRoot/../design/icons/build.mjs" @args
exit $LASTEXITCODE
