# Crea el acceso directo «Life OS» en el escritorio.
$raiz = Split-Path $PSScriptRoot -Parent
$l = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Life OS.lnk'))
$l.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$l.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$raiz\scripts\abrir.ps1`""
$l.WorkingDirectory = $raiz; $l.IconLocation = "$raiz\scripts\icono.ico"; $l.WindowStyle = 7; $l.Description = 'Life OS'
$l.Save(); $l.FullName
