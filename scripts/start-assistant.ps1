# Starts the LMS (port 3011) and the WhatsApp assistant loop on this PC, and keeps them running.
# Windows runs it at sign-in (Task Scheduler task "Al Midrar LMS assistant", made by scripts/install-autostart.ps1).
# It prints only status lines to logs\assistant.log, never keys.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force -Path (Join-Path $root 'logs') | Out-Null
$log = Join-Path $root 'logs\assistant.log'
function Write-Log($m) { "$(Get-Date -Format s) $m" | Out-File -FilePath $log -Append -Encoding utf8 }

function Test-Lms {
  try { (Invoke-WebRequest -Uri 'http://localhost:3011/login' -UseBasicParsing -TimeoutSec 10).StatusCode -eq 200 } catch { $false }
}

Write-Log 'starting'
while ($true) {
  if (-not (Test-Lms)) {
    Write-Log 'LMS is not running: starting it'
    Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'start', '--', '-p', '3011' -WorkingDirectory $root -WindowStyle Hidden `
      -RedirectStandardOutput (Join-Path $root 'logs\lms.out.log') -RedirectStandardError (Join-Path $root 'logs\lms.err.log')
    for ($i = 0; $i -lt 60 -and -not (Test-Lms); $i++) { Start-Sleep -Seconds 2 }
  }
  Write-Log 'assistant loop running'
  # The loop runs until it stops (e.g. the LMS went down); then this checks the LMS again and restarts it.
  & node scripts/whatsapp-loop.mjs http://localhost:3011 *>> (Join-Path $root 'logs\loop.log')
  Write-Log "assistant loop stopped (code $LASTEXITCODE): restarting in 30 s"
  Start-Sleep -Seconds 30
}
