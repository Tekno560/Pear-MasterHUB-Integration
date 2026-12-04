# Run manually from the extracted repository. Requires Git and GitHub CLI.
# Use -Public only after reviewing the source and license for public release.
param([switch]$Public)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Check-Exit { if ($LASTEXITCODE -ne 0) { throw "Command failed (exit $LASTEXITCODE). No further publishing steps run." } }
if (Test-Path .git) { throw 'Already a Git repository. Use your normal Git workflow instead.' }
$owner = gh api user --jq .login; Check-Exit
if ($owner -ne 'Tekno560') { throw "Sign in to GitHub CLI as Tekno560 first. Current account: $owner" }
$visibility = if ($Public) { '--public' } else { '--private' }
$repo = "$owner/Pear-MasterHUB-Integration"
$zip = & (Join-Path $PSScriptRoot 'package-release.ps1')
git init -b main; Check-Exit
git add .; Check-Exit
git commit -m 'Initial public-version release: Pear MasterHUB Integration 1.0.0'; Check-Exit
gh repo create $repo $visibility --source . --remote origin --push --description 'Native HubDeck integration for Pear Desktop on Cooler Master MasterHUB'; Check-Exit
gh release create v1.0.0 $zip --repo $repo --target main --title 'Pear MasterHUB Integration v1.0.0' --notes-file CHANGELOG.md; Check-Exit
Write-Host "Published: https://github.com/$repo/releases/tag/v1.0.0"
