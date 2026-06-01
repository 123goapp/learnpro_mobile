$ErrorActionPreference = 'Stop'

$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$distPath = Join-Path $workspace 'dist'

if (-not (Test-Path -LiteralPath $distPath)) {
  exit 0
}

$resolvedDist = (Resolve-Path -LiteralPath $distPath).Path
if (-not $resolvedDist.StartsWith($workspace, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Refusing to remove path outside workspace: $resolvedDist"
}

Get-ChildItem -LiteralPath $resolvedDist -Recurse -Force | ForEach-Object {
  $_.Attributes = [System.IO.FileAttributes]::Normal
}

Remove-Item -LiteralPath $resolvedDist -Recurse -Force
