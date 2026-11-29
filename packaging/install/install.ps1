# Install the OpenDirectory Admin Center on Windows.
#
#   irm https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.ps1 | iex
#
# With options:
#   & ([scriptblock]::Create((irm https://github.com/Lin8x/OpenDirectory/releases/latest/download/install.ps1))) -Format exe -Version v0.13.0
#
#   -Format msi|exe   Windows Installer package (default) or the setup .exe
#   -Version vX.Y.Z   a specific release (default: latest)
#   -DryRun           download and verify, but don't run the installer
#   -Uninstall        remove the Admin Center (your settings are kept)
#
# Running it again updates an existing install to the latest release.
#
# The download is checked against the release's SHA256SUMS. The installer runs
# with a progress bar and no prompts; Windows asks for administrator approval
# when the installer needs it (run this as your usual user, not as admin).
param(
  [ValidateSet('msi', 'exe')] [string] $Format = 'msi',
  [string] $Version = 'latest',
  [switch] $DryRun,
  [switch] $Uninstall
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # Invoke-WebRequest is much faster without it

if ($Uninstall) {
  $keys = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
          'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
          'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
  $apps = Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq 'OpenDirectory Admin Center' }
  if (-not $apps) { Write-Host 'The OpenDirectory Admin Center is not installed.'; return }
  foreach ($a in $apps) {
    if ($a.PSChildName -match '^\{[0-9A-Fa-f-]+\}$') {
      Start-Process msiexec.exe -ArgumentList '/x', $a.PSChildName, '/passive', '/norestart' -Wait
    } else {
      $cmd = ($a.QuietUninstallString, $a.UninstallString | Where-Object { $_ } | Select-Object -First 1)
      $exe = if ($cmd -match '^"([^"]+)"') { $Matches[1] } else { ($cmd -split ' ')[0] }
      Start-Process $exe -ArgumentList '/S' -Wait
    }
  }
  Write-Host 'Removed the OpenDirectory Admin Center.'
  Write-Host "Your settings are still in $env:APPDATA\dev.opendirectory.admincenter. Delete that folder to remove them too."
  return
}

$repo = 'Lin8x/OpenDirectory'
$base = $env:OD_RELEASE_BASE
if (-not $base) {
  if ($Version -eq 'latest') { $base = "https://github.com/$repo/releases/latest/download" }
  else { $base = "https://github.com/$repo/releases/download/v$($Version.TrimStart('v'))" }
}

if (-not [Environment]::Is64BitOperatingSystem) { throw 'The Admin Center needs 64-bit Windows.' }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$asset = if ($Format -eq 'msi') { 'OpenDirectory-AdminCenter-windows-x64.msi' } else { 'OpenDirectory-AdminCenter-windows-x64-setup.exe' }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("opendirectory-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
$file = Join-Path $tmp $asset

$ReleaseFingerprint = '4B512DE132A9FA7ABE6BCD9143CC60D1FA77EB79'
$ReleaseKey = @'
-----BEGIN PGP PUBLIC KEY BLOCK-----

mDMEawy3LxYJKwYBBAHaRw8BAQdAHUJuXmUT+oDqJ14dzqfnjB+efyv83SpZcM5p
Tww/b0C0N09wZW5EaXJlY3RvcnkgUmVsZWFzZXMgKExpbjh4KSA8bGluOHguZ2l0
aHViQGdtYWlsLmNvbT6IkAQTFgoAOBYhBEtRLeEyqfp6vmvNkUPMYNH6d+t5BQJr
DLcvAhsDBQsJCAcCBhUKCQgLAgQWAgMBAh4BAheAAAoJEEPMYNH6d+t5bmcBAMvi
7EmsIal5Zjh7KG9/6kYWnw41LyIUUmInH/PL8ZFWAP9CPU/jdlKmuSqaHIX7+kKZ
sSL8fLSColRITukHxo1cCQ==
=9QoD
-----END PGP PUBLIC KEY BLOCK-----
'@

try {
  Write-Host "Downloading $asset from $base"
  Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset" -OutFile $file

  $sums = $null
  try { $sums = (Invoke-WebRequest -UseBasicParsing -Uri "$base/SHA256SUMS").Content } catch { }
  if ($sums) {
    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
    $line = ($sums -split "`n") | Where-Object { ($_ -split '\s+')[1] -in @($asset, "*$asset") } | Select-Object -First 1
    if (-not $line) { throw "$asset isn't listed in SHA256SUMS" }
    $want = ($line -split '\s+')[0].ToLowerInvariant()
    $got = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
    if ($want -ne $got) { throw "Checksum mismatch for $asset (expected $want, got $got)" }
    Write-Host 'Checksum verified.'
    # Check SHA256SUMS against the official release key when gpg is available
    # (Gpg4win or Git for Windows ship it).
    $gpg = Get-Command gpg -ErrorAction SilentlyContinue
    $sigFile = Join-Path $tmp 'SHA256SUMS.asc'
    $hasSig = $true
    try { Invoke-WebRequest -UseBasicParsing -Uri "$base/SHA256SUMS.asc" -OutFile $sigFile } catch { $hasSig = $false }
    if (-not $hasSig) {
      Write-Host 'No SHA256SUMS.asc for this release (releases before v0.14.0 are not signed); skipping the signature check.'
    } elseif (-not $gpg) {
      Write-Host 'gpg is not installed, so the release signature was not checked (the checksum was). See docs/verify.md.'
    } else {
      $sumsFile = Join-Path $tmp 'SHA256SUMS'
      [IO.File]::WriteAllText($sumsFile, $sums)
      $home2 = Join-Path $tmp 'gnupg'; New-Item -ItemType Directory -Force -Path $home2 | Out-Null
      $keyFile = Join-Path $tmp 'release-key.asc'
      [IO.File]::WriteAllText($keyFile, $ReleaseKey)
      & gpg --homedir $home2 --batch --quiet --import $keyFile 2>$null | Out-Null
      $status = & gpg --homedir $home2 --batch --status-fd 1 --verify $sigFile $sumsFile 2>$null
      if (-not ($status -match "^\[GNUPG:\] VALIDSIG $ReleaseFingerprint ")) {
        throw "SHA256SUMS.asc is not signed by the official OpenDirectory release key ($ReleaseFingerprint). Do not install this download."
      }
      Write-Host 'Signature verified: matches the official OpenDirectory release key.'
    }
  } else {
    Write-Host 'No SHA256SUMS for this release; skipping checksum verification.'
  }

  if ($Format -eq 'msi') {
    $exe = 'msiexec.exe'
    $argList = @('/i', "`"$file`"", '/passive', '/norestart')
  } else {
    $exe = $file
    $argList = @('/P') # passive mode: progress bar, no prompts
  }
  if ($DryRun) {
    Write-Host "+ $exe $($argList -join ' ')"
    return
  }
  $p = Start-Process -FilePath $exe -ArgumentList $argList -Wait -PassThru
  if ($p.ExitCode -notin 0, 3010) { throw "The installer exited with code $($p.ExitCode)." }
  Write-Host 'OpenDirectory Admin Center is installed. Open it from the Start menu; it updates itself from GitHub Releases.'
} finally {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $tmp
}
