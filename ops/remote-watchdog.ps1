$ErrorActionPreference = 'SilentlyContinue'
$log = 'C:\ik-deploy\watchdog.log'
function Write-Log($msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -Path $log -Value $line -Encoding UTF8
  if ((Get-Item $log).Length -gt 2MB) { Set-Content -Path $log -Value '' -Encoding UTF8 }
}
function PortOpen($port) {
  return (Test-NetConnection -ComputerName '127.0.0.1' -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue)
}
if (-not (PortOpen 3000)) {
  Write-Log 'One API :3000 down, restarting task'
  schtasks.exe /run /tn ik-oneapi | Out-Null
}
if (-not (PortOpen 8080)) {
  Write-Log 'V免签 :8080 down, restarting task'
  schtasks.exe /run /tn ik-vmq | Out-Null
}
$platformOk = $false
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8787/api/health' -UseBasicParsing -TimeoutSec 5
  $platformOk = ($r.StatusCode -eq 200)
} catch {}
if (-not $platformOk) {
  Write-Log 'Platform :8787 unhealthy, restarting task'
  $p = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($p) { Stop-Process -Id $p.OwningProcess -Force }
  Start-Sleep -Seconds 1
  schtasks.exe /run /tn ik-platform | Out-Null
}
$ts = & 'C:\Program Files\Tailscale\tailscale.exe' status 2>&1 | Out-String
if ($ts -notmatch 'dfzrak') {
  Write-Log 'Tailscale dfzrak not connected, restarting Tailscale service'
  Restart-Service Tailscale -Force
  Start-Sleep -Seconds 5
  & 'C:\Program Files\Tailscale\tailscale.exe' funnel --https=443 --bg --yes 8787 2>&1 | Out-Null
}
