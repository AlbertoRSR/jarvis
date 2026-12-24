# Instala la app de Jarvis en un PC con Windows 10 u 11 y la conecta con tu servidor. Sin permisos de administrador.
# Installs the Jarvis app on a Windows 10/11 PC and connects it to your server. No administrator rights needed.
#   irm https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/hud/instalar-windows.ps1 | iex
# Antes, en el servidor / first, on the server:  ~/jarvis-hud/construir-app.sh
& {
  $ErrorActionPreference = 'Stop'
  $es = (Get-UICulture).TwoLetterISOLanguageName -eq 'es'
  function T($a, $b) { if ($es) { $a } else { $b } }
  function Paso($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
  function Fallo($t) { Write-Host "`n$t" -ForegroundColor Red }
  $ssh = Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe'; $dir = Split-Path $ssh
  if (-not (Test-Path $ssh)) {
    Fallo (T 'Falta el cliente SSH de Windows. Ve a Configuración > Sistema > Características opcionales, añade «Cliente OpenSSH» y repite.' 'The Windows SSH client is missing. Go to Settings > System > Optional features, add "OpenSSH Client" and try again.'); return
  }
  Paso (T '1/5 Tu servidor' '1/5 Your server')
  $servidor = (Read-Host (T 'Nombre o dirección del servidor (p. ej. mi-servidor o 192.168.1.20)' 'Server name or address (e.g. my-server or 192.168.1.20)')).Trim()
  $usuario = (Read-Host (T 'Tu usuario en el servidor' 'Your user on the server')).Trim()
  if ($servidor -notmatch '^[A-Za-z0-9][A-Za-z0-9._:-]*$' -or $usuario -notmatch '^[a-z_][a-z0-9_.-]*$') { Fallo (T 'Ese nombre no vale.' 'That name is not valid.'); return }
  $destino = "$usuario@$servidor"

  Paso (T '2/5 Llave para entrar sin contraseña' '2/5 Key to sign in without a password')
  $llave = Join-Path $env:USERPROFILE '.ssh\id_ed25519'
  if (-not (Test-Path $llave)) {
    New-Item -ItemType Directory -Force (Split-Path $llave) | Out-Null
    cmd /c "`"$dir\ssh-keygen.exe`" -q -t ed25519 -N `"`" -f `"$llave`""
  }
  & $ssh -o BatchMode=yes -o ConnectTimeout=12 -o StrictHostKeyChecking=accept-new $destino 'exit 0' 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Host (T 'Te va a pedir la contraseña de tu usuario del servidor, solo esta vez (no se ve al escribirla).' "It will ask for your server user's password, just this once (you won't see it as you type).")
    Write-Host (T 'Si en vez de pedirla sale «Permission denied (publickey)», tu servidor solo deja entrar con llave: pásale esta línea a quien lo administra para que la añada a tu usuario, y repite:' 'If instead you see "Permission denied (publickey)", your server only accepts keys: give this line to its administrator to add to your user, and try again:')
    $pub = (Get-Content "$llave.pub" -Raw).Trim()
    Write-Host "  $pub" -ForegroundColor Yellow
    & $ssh -o StrictHostKeyChecking=accept-new $destino "umask 077; mkdir -p ~/.ssh; grep -qxF '$pub' ~/.ssh/authorized_keys 2>/dev/null || echo '$pub' >> ~/.ssh/authorized_keys"
    & $ssh -o BatchMode=yes -o ConnectTimeout=12 $destino 'exit 0' 2>$null
    if ($LASTEXITCODE -ne 0) { Fallo (T "No puedo entrar en $destino. Mira que esté encendido, que tenga SSH y que el usuario sea ese." "I can't sign in to $destino. Check that it's on, that it has SSH and that the user is right."); return }
  }
  Write-Host 'OK' -ForegroundColor Green

  Paso (T '3/5 Descargar la app de tu servidor' '3/5 Download the app from your server')
  $puertos = (& $ssh -o BatchMode=yes $destino 'cat ~/.config/jarvis/puertos.env 2>/dev/null') -join "`n"
  $puerto = 8770; if ($puertos -match '(?m)^JARVIS_HUD_PORT=(\d+)') { $puerto = [int]$Matches[1] }
  $zip = Join-Path $env:TEMP 'jarvis-app.zip'
  & "$dir\scp.exe" -o BatchMode=yes "${destino}:jarvis-hud/jarvis-app.zip" $zip
  if ($LASTEXITCODE -ne 0) { Fallo (T 'La app no está preparada en el servidor. Allí, ejecuta:  ~/jarvis-hud/construir-app.sh  y repite.' 'The app is not ready on the server. There, run:  ~/jarvis-hud/construir-app.sh  and try again.'); return }

  Paso (T '4/5 Instalar' '4/5 Install')
  $app = Join-Path $env:LOCALAPPDATA 'Programs\Jarvis HUD'
  Get-Process 'Jarvis HUD' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
  $nueva = "$app.nueva"; if (Test-Path $nueva) { Remove-Item $nueva -Recurse -Force }
  Expand-Archive $zip $nueva -Force; Remove-Item $zip
  if (Test-Path $app) { Remove-Item $app -Recurse -Force }
  Move-Item $nueva $app
  $exe = Join-Path $app 'Jarvis HUD.exe'
  $datos = Join-Path $env:APPDATA 'Jarvis HUD'; New-Item -ItemType Directory -Force $datos | Out-Null
  $cfg = Join-Path $datos 'config.json'; $c = [pscustomobject]@{}
  if (Test-Path $cfg) { Copy-Item $cfg "$cfg.bak" -Force; $c = Get-Content $cfg -Raw | ConvertFrom-Json }
  foreach ($k in @{ host = $servidor; user = $usuario; remoteBridgePort = $puerto }.GetEnumerator()) { $c | Add-Member -NotePropertyName $k.Key -NotePropertyValue $k.Value -Force }
  [IO.File]::WriteAllText($cfg, ($c | ConvertTo-Json -Depth 8))   # UTF-8 sin BOM
  $w = New-Object -ComObject WScript.Shell
  foreach ($d in [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) { $l = $w.CreateShortcut((Join-Path $d 'Jarvis.lnk')); $l.TargetPath = $exe; $l.WorkingDirectory = $app; $l.Save() }

  Paso (T '5/5 Que Jarvis pueda usar cualquier programa (opcional)' '5/5 Let Jarvis use any program (optional)')
  Write-Host (T 'Abrir programas y webs ya funciona. Para que además pulse botones y escriba en cualquier ventana hace falta Windows-MCP. Verás un aviso en pantalla antes de cada acción.' 'Opening programs and websites already works. To also click buttons and type in any window, Jarvis needs Windows-MCP. You will see an on-screen notice before each action.')
  if ((Read-Host (T '¿Lo instalo? (s/n)' 'Install it? (y/n)')) -match '^[sSyY]') {
    if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { winget install --id astral-sh.uv -e --accept-source-agreements --accept-package-agreements }
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path
    uv tool install windows-mcp==0.9.1
  }
  Start-Process $exe
  Write-Host ("`n" + (T 'Listo. Jarvis se está abriendo; tienes un acceso directo en el escritorio. Windows puede avisar de que no conoce el programa: «Más información» > «Ejecutar de todas formas».' 'Done. Jarvis is opening; there is a shortcut on your desktop. Windows may say it does not know the program: "More info" > "Run anyway".')) -ForegroundColor Green
}
