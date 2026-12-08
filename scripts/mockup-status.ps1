# Lists every UI mockup in mockups/ and whether it's current or stale. Read-only.
#
#   ./scripts/mockup-status.ps1           table plus one summary line
#   ./scripts/mockup-status.ps1 -Json     the same as JSON
#
# Same rules as scripts/mockup-status.sh. Exits with 1 if any approved mockup is stale.
param([switch]$Json)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$maxDays = if ($env:MOCKUP_MAX_DAYS) { [int]$env:MOCKUP_MAX_DAYS } else { 90 }
$maxReleases = if ($env:MOCKUP_MAX_RELEASES) { [int]$env:MOCKUP_MAX_RELEASES } else { 3 }

function Get-Minor([string]$v) {
    if ($v -match '^v?(\d+)\.(\d+)') { return [int]$Matches[1] * 100000 + [int]$Matches[2] }
    return $null
}
$tags = @(git tag --list "v*" 2>$null | ForEach-Object { Get-Minor $_ } | Where-Object { $_ -ne $null } | Sort-Object -Unique)

$rows = @()
foreach ($file in Get-ChildItem -Path mockups -Filter mockup.json -Recurse -Depth 1 -ErrorAction SilentlyContinue | Sort-Object FullName) {
    $name = $file.Directory.Name
    try { $m = Get-Content $file.FullName -Raw | ConvertFrom-Json } catch {
        $rows += [pscustomobject]@{ name = $name; state = "broken"; detail = "can't read mockup.json"; artifact = ""; changes = @() }
        continue
    }
    $status = if ($m.status) { $m.status } else { "draft" }
    $sources = @($m.sources)
    $r = [ordered]@{ name = $name; status = $status; artifact = "$($m.artifact)"; approved_at = $m.approved_at
        approved_version = $m.approved_version; approved_commit = $m.approved_commit; changes = @(); state = ""; detail = "" }
    if ($status -eq "superseded") { $r.state = "superseded"; $r.detail = "replaced by $($m.superseded_by)" }
    elseif (-not $r.artifact -or $sources.Count -eq 0) { $r.state = "missing link"; $r.detail = if (-not $r.artifact) { "not published" } else { "no source files listed" } }
    elseif ($status -ne "approved") { $r.state = "draft"; $r.detail = "waiting for approval" }
    else {
        $reasons = @()
        if ($r.approved_commit) {
            $r.changes = @(git log --format="%h %s" "$($r.approved_commit)..HEAD" -- @sources 2>$null | Where-Object { $_ })
            if ($r.changes.Count) { $reasons += "$($r.changes.Count) commit(s) changed its source files" }
        } else { $reasons += "no approval commit recorded" }
        if ($r.approved_at) {
            $age = ((Get-Date).Date - [datetime]::Parse($r.approved_at.Substring(0, 10))).Days
            if ($age -gt $maxDays) { $reasons += "approved $age days ago" }
        }
        $base = Get-Minor "$($r.approved_version)"
        if ($base) {
            $newer = @($tags | Where-Object { $_ -gt $base }).Count
            if ($newer -ge $maxReleases) { $reasons += "$newer minor releases since $($r.approved_version)" }
        }
        $r.state = if ($reasons.Count) { "stale" } else { "current" }
        $r.detail = if ($reasons.Count) { $reasons -join "; " } else { "approved $($r.approved_at) at $($r.approved_version) ($($r.approved_commit))" }
    }
    $rows += [pscustomobject]$r
}

$parts = foreach ($s in "current", "stale", "draft", "missing link", "superseded", "broken") {
    $n = @($rows | Where-Object { $_.state -eq $s }).Count
    if ($n) { "$n $s" }
}
$summary = "Mockups: $($rows.Count) total" + $(if ($parts) { " (" + ($parts -join ", ") + ")" } else { "" })
$stale = [bool]@($rows | Where-Object { $_.state -eq "stale" -and $_.status -eq "approved" }).Count

if ($Json) {
    [ordered]@{ mockups = $rows; summary = $summary; stale = $stale } | ConvertTo-Json -Depth 5
} else {
    if (-not $rows.Count) { "No mockups yet (mockups/*/mockup.json)." }
    foreach ($r in $rows) {
        "{0,-22} {1,-13} {2}" -f $r.name, $r.state, $r.detail
        if ($r.artifact) { "{0,-22} {1}" -f "", $r.artifact }
        foreach ($c in @($r.changes | Select-Object -First 10)) { "{0,-22}   {1}" -f "", $c }
    }
    $summary
}
exit $(if ($stale) { 1 } else { 0 })
