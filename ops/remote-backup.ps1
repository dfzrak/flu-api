$ErrorActionPreference = 'SilentlyContinue'
$backupRoot = 'C:\ik-deploy\backups'
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dir = Join-Path $backupRoot $stamp
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$files = @(
  'C:\ik-deploy\ai-platform\server\data\platform.db',
  'C:\ik-deploy\api-relay\oneapi\one-api.db',
  'C:\ik-deploy\payment-vmq\data\mq.mv.db'
)
foreach ($f in $files) {
  if (Test-Path $f) {
    try { Copy-Item -LiteralPath $f -Destination (Join-Path $dir ([IO.Path]::GetFileName($f))) -Force } catch {}
  }
}
# keep last 14 backups
Get-ChildItem -Path $backupRoot -Directory | Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Recurse -Force
