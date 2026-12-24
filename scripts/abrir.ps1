# Abre el Life OS: arranca la app si no lo estaba y la enseña en su propia ventana.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$url = 'http://127.0.0.1:4700'
function Probar { try { (Invoke-WebRequest "$url/api/salud" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { $false } }
function Avisar($t) { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($t, 'Life OS') | Out-Null }
# Si se ha actualizado desde que arrancó y no está trabajando, se reinicia sola.
if (Probar) {
  try {
    $e = Invoke-RestMethod "$url/api/salud" -TimeoutSec 5
    if ($e.app -eq 'life-os' -and $e.nueva -and -not $e.ocupada -and $e.pid) { Stop-Process -Id $e.pid -Confirm:$false; for ($i = 0; $i -lt 20 -and (Probar); $i++) { Start-Sleep -Milliseconds 300 } }
  } catch { }
}
if (-not (Probar)) {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { Avisar 'No encuentro Node. Instala Node 24.'; exit 1 }
  $log = Join-Path $raiz '.registros'
  New-Item -ItemType Directory -Force $log | Out-Null
  $claves = Join-Path $raiz '.env'
  $arg = @((Join-Path $raiz 'node_modules\tsx\dist\cli.mjs'))
  if (Test-Path $claves) { $arg += '--env-file=.env' }
  $arg += 'server/index.ts'
  Start-Process $node -ArgumentList $arg -WorkingDirectory $raiz -WindowStyle Hidden -RedirectStandardOutput "$log\servidor.log" -RedirectStandardError "$log\servidor.err.log"
  for ($i = 0; $i -lt 60 -and -not (Probar); $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (Probar)) { Avisar "El Life OS no arranca. Mira $log\servidor.err.log"; exit 1 }
}
if ($args -contains '-SinVentana') { exit 0 }
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($chrome) { Start-Process $chrome "--app=$url" } else { Start-Process $url }
