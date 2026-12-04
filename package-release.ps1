$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$version = (Get-Content (Join-Path $root 'com.local.pear-dial\manifest.json') -Raw | ConvertFrom-Json).version
$zip = Join-Path $root "Pear_MasterHUB_Integration_v$version.zip"
Compress-Archive -Path (Join-Path $root 'com.local.pear-dial'),(Join-Path $root 'README.md'),(Join-Path $root 'docs'),(Join-Path $root 'LICENSE'),(Join-Path $root 'CHANGELOG.md') -DestinationPath $zip -Force
Write-Output $zip
