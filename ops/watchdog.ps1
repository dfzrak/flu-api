$ErrorActionPreference = 'SilentlyContinue'
$root = 'D:\dsh\ai-platform'
$logDir = Join-Path $root 'ops'
$log = Join-Path $logDir 'watchdog.log'
$ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'

New-Item -ItemType Directory -Path $logDir -Force | Out-Null
if ((Test-Path $log) -and ((Get-Item $log).Length -gt 1048576)) {
  Move-Item -Force $log (Join-Path $logDir 'watchdog.old.log')
}
function Write-Log($msg) {
  Add-Content -Path $log -Value "[$ts] $msg" -Encoding UTF8
}
function Test-Port($port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1)
}
function Start-Bat($bat, $title) {
  & cmd.exe /c "start `"$title`" /min `"$bat`""
}
function Invoke-TailscaleFunnel() {
  $tail = 'C:\Program Files\Tailscale\tailscale.exe'
  if (-not (Test-Path $tail)) { return }
  $status = & $tail funnel status 2>&1 | Out-String
  if ($status -notmatch 'https://[^\s]+ \(Funnel on\)') {
    Write-Log 'Tailscale Funnel 443 not configured, reapplying'
    & $tail funnel --https=443 --bg --yes 8787 2>&1 | Out-Null
  }
  if ($status -notmatch ':8443' -or $status -notmatch 'Funnel on' -or $status -notmatch '127\.0\.0\.1:8787') {
    Write-Log 'Tailscale Funnel not configured for 8787, reapplying'
    & $tail funnel --https=8443 --bg --yes 8787 2>&1 | Out-Null
  }
}

$changed = $false

if (-not (Test-Port 3000)) {
  Write-Log 'One API :3000 is down, starting'
  Start-Bat 'D:\dsh\api-relay\start-relay.bat' 'One API Relay'
  $changed = $true
}

if (-not (Test-Port 8080)) {
  Write-Log 'Vmq :8080 is down, starting'
  Start-Bat 'D:\dsh\payment-vmq\start-vmq.bat' 'Vmq Payment'
  $changed = $true
}

$serverOk = $false
try {
  $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:8787/api/health' -UseBasicParsing -TimeoutSec 5
  if ($resp.StatusCode -eq 200) { $serverOk = $true }
} catch {}

if (-not $serverOk) {
  Write-Log 'Platform :8787 unhealthy or down, restarting'
  $conn = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) { Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
  Start-Bat (Join-Path $root 'start-platform.bat') 'ik API'
  $changed = $true
}

Invoke-TailscaleFunnel
