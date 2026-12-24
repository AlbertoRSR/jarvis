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

  Paso (T '2/5 Una llave solo para Jarvis' '2/5 A key just for Jarvis')
  # Llave propia de la app y sin frase: se conecta sola, sin nadie delante. No toca las llaves que ya tengas.
  $llave = Join-Path $env:USERPROFILE '.ssh\jarvis_app'
  if (-not (Test-Path $llave)) {
    New-Item -ItemType Directory -Force (Split-Path $llave) | Out-Null
    cmd /c "`"$dir\ssh-keygen.exe`" -q -t ed25519 -N `"`" -C jarvis-app -f `"$llave`""
  }
  if (-not (Test-Path "$llave.pub")) { Fallo (T 'No he podido crear la llave.' 'I could not create the key.'); return }
  $pub = (Get-Content "$llave.pub" -Raw).Trim()
  $con = @('-i', $llave, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', '-o', 'StrictHostKeyChecking=accept-new')
  $poner = "umask 077; mkdir -p ~/.ssh; grep -qxF '$pub' ~/.ssh/authorized_keys 2>/dev/null || echo '$pub' >> ~/.ssh/authorized_keys"
  function Entra { $ErrorActionPreference = 'Continue'; & $ssh @con $destino 'exit 0' 2>$null; $LASTEXITCODE -eq 0 }
  while (-not (Entra)) {
    Write-Host (T "`nEl servidor todavía no conoce esta llave. Copia esta orden entera, pégala en el servidor, dentro de tu usuario ($usuario), y pulsa Intro allí:`n" "`nThe server doesn't know this key yet. Copy this whole command, paste it on the server, signed in as $usuario, and press Enter there:`n")
    Write-Host $poner -ForegroundColor Yellow
    $r = Read-Host (T "`nCuando lo hayas hecho, pulsa Intro aquí. (O escribe c para ponerla yo, si sabes la contraseña o la frase con la que entras; x para salir)" "`nWhen done, press Enter here. (Or type c and I'll add it, if you know the password or passphrase you sign in with; x to quit)")
    if ($r -match '^[xX]') { return }
    if ($r -match '^[cC]') { & $ssh -o StrictHostKeyChecking=accept-new $destino $poner }
  }
  Write-Host 'OK' -ForegroundColor Green

  Paso (T '3/5 Descargar la app de tu servidor' '3/5 Download the app from your server')
  $puertos = (& $ssh @con $destino 'cat ~/.config/jarvis/puertos.env 2>/dev/null') -join "`n"
  $puerto = 8770; if ($puertos -match '(?m)^JARVIS_HUD_PORT=(\d+)') { $puerto = [int]$Matches[1] }
  $zip = Join-Path $env:TEMP 'jarvis-app.zip'
  & "$dir\scp.exe" @con "${destino}:jarvis-hud/jarvis-app.zip" $zip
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
  foreach ($k in @{ host = $servidor; user = $usuario; remoteBridgePort = $puerto; identityFile = $llave }.GetEnumerator()) { $c | Add-Member -NotePropertyName $k.Key -NotePropertyValue $k.Value -Force }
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
