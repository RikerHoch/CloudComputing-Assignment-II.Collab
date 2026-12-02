<#
.SYNOPSIS
  Prepare a clean Azure App Service ZIP for THIS PrintPortal repository.
.DESCRIPTION
  Uses the repository-root package.json and ProjectImplementationPrintPortal/ layout.
  Runs tests, generates Azure public URL configuration, and packages only app files.
  It does NOT deploy, provision a database, or use Azure credentials.
.EXAMPLE
  .\Prepare-PrintPortal-AzureZip.ps1 -AzureSiteUrl 'https://your-app.azurewebsites.net'
#>
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^https://')]
  [string] $AzureSiteUrl
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$configFile = Join-Path $root 'ProjectImplementationPrintPortal\Frontend\Public\Assets\JSON\public-config.json'
$defaultFile = Join-Path $root 'ProjectImplementationPrintPortal\Frontend\Public\Assets\JSON\public-config.defaults.json'
if (!(Test-Path -LiteralPath (Join-Path $root 'package.json')) -or
    !(Test-Path -LiteralPath $defaultFile)) {
  throw 'Place this script beside the root package.json inside the extracted PrintPortal folder.'
}

$originalConfig = if (Test-Path -LiteralPath $configFile) {
  [IO.File]::ReadAllBytes($configFile)
} else { $null }
$previousMode = [Environment]::GetEnvironmentVariable('PUBLIC_DEPLOYMENT_MODE', 'Process')
$previousAzure = [Environment]::GetEnvironmentVariable('PUBLIC_AZURE_SITE_URL', 'Process')

Push-Location -LiteralPath $root
try {
  Write-Host '== Checking Node.js =='
  node --version
  if ($LASTEXITCODE -ne 0) { throw 'Node.js is not installed or is missing from PATH.' }
  if (-not ((node --version) -match '^v24\.')) {
    Write-Warning 'Node 24 LTS is recommended for the submitted Azure build.'
  }

  Write-Host '== Installing dependencies and running the existing tests =='
  npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
  npm.cmd test
  if ($LASTEXITCODE -ne 0) { throw 'Tests failed; ZIP not created.' }
  npm.cmd run 'build:assets'
  if ($LASTEXITCODE -ne 0) { throw 'Optimised assets build failed.' }

  # The checked-in public-config.json must not become Azure's accidental default.
  $env:PUBLIC_DEPLOYMENT_MODE = 'azure'
  $env:PUBLIC_AZURE_SITE_URL = $AzureSiteUrl
  Write-Host '== Generating browser-safe Azure host configuration =='
  npm.cmd run 'config:ci'
  if ($LASTEXITCODE -ne 0) { throw 'Public config generation failed.' }

  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $artifactDir = Join-Path $root 'artifacts'
  $staging = Join-Path $artifactDir ('azure-staging-' + $stamp)
  $packageDir = Join-Path $staging 'ProjectImplementationPrintPortal'
  $apiTarget = Join-Path $packageDir 'API'
  $zipPath = Join-Path $artifactDir ('PrintPortal-Azure-' + $stamp + '.zip')
  New-Item -ItemType Directory -Path $apiTarget -Force | Out-Null

  # Exact layout expected by the root package.json start script.
  Copy-Item -LiteralPath (Join-Path $root 'package.json') -Destination $staging
  Copy-Item -LiteralPath (Join-Path $root 'package-lock.json') -Destination $staging
  Copy-Item -LiteralPath (Join-Path $root 'scripts') -Destination $staging -Recurse
  Copy-Item -LiteralPath (Join-Path $root 'ProjectImplementationPrintPortal\Frontend') -Destination $packageDir -Recurse
  Copy-Item -LiteralPath (Join-Path $root 'ProjectImplementationPrintPortal\API\server.js') -Destination $apiTarget
  foreach ($folder in @('SRC', 'Scripts', 'certs')) {
    $source = Join-Path $root ('ProjectImplementationPrintPortal\API\' + $folder)
    if (!(Test-Path -LiteralPath $source)) { throw "Missing required folder: $source" }
    Copy-Item -LiteralPath $source -Destination $apiTarget -Recurse
  }

  # Reject stale compressed artifacts from an older working copy.
  $legacyCompressed = Get-ChildItem -Path (Join-Path $packageDir 'Frontend\Public') -Recurse -File |
    Where-Object { $_.Extension -in @('.br', '.gz') }
  if ($legacyCompressed) { throw 'Stale .br/.gz files found in staging. Run npm run build:assets before packaging.' }

  if (!(Test-Path -LiteralPath (Join-Path $apiTarget 'SRC\app.js')) -or
      !(Test-Path -LiteralPath (Join-Path $packageDir 'Frontend\Public\index.html'))) {
    throw 'Staging verification failed: API or homepage is missing.'
  }

  # Package the contents of staging, not the staging directory itself.
  Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $zipPath -CompressionLevel Optimal -Force
  if (!(Test-Path -LiteralPath $zipPath)) { throw 'ZIP creation failed.' }
  Write-Host '== Verify the archive contains package.json at the ZIP ROOT =='
  tar.exe -tf $zipPath | Select-Object -First 25
  Write-Host '== Azure ZIP location =='
  Write-Host $zipPath
  Write-Host '== SHA256 for assessment evidence =='
  (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
  Write-Host 'NOTE: This is only a package. Deployment, PostgreSQL, sign-in, and Azure OIDC require separate configuration.'
} finally {
  # Revert the public JSON and environment so the local site stays Local by default.
  if ($null -eq $originalConfig) {
    Remove-Item -LiteralPath $configFile -Force -ErrorAction SilentlyContinue
  } else {
    [IO.File]::WriteAllBytes($configFile, $originalConfig)
  }
  [Environment]::SetEnvironmentVariable('PUBLIC_DEPLOYMENT_MODE', $previousMode, 'Process')
  [Environment]::SetEnvironmentVariable('PUBLIC_AZURE_SITE_URL', $previousAzure, 'Process')
  Pop-Location
}
