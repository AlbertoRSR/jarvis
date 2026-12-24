// Nivel 1 del PC: órdenes directas de Jarvis en el Windows de Tony (sin mirar la pantalla).
// Lista cerrada de acciones; nada de comandos libres. Lo de Windows lo hace un script de PowerShell fijo
// (se escribe en la carpeta temporal al arrancar, porque desde dentro del paquete .asar no se puede ejecutar).
'use strict'
const { shell, clipboard, app } = require('electron')
const { execFile } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const PS1 = String.raw`param([string]$accion, [string]$a64 = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
function Desc([string]$b) { if ($b) { [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) } else { '' } }
if (-not ('JarvisK' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class JarvisK {
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static void Down(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); }
  public static void Up(byte vk) { keybd_event(vk, 0, 2, UIntPtr.Zero); }
}
'@
}
if (-not ('JarvisW' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class JarvisW {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
}
# 0.9.18.6: poner una ventana delante SIN pulsar Alt sola (en Opera, Alt abre el menú y se comía el Ctrl+L y lo escrito).
# Primero AttachThreadInput (sin teclas); si Windows no deja, Alt + F24 (con otra tecla en medio Alt no activa menús).
if (-not ('JarvisD' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class JarvisD {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static bool Delante(IntPtr h) {
    IntPtr fg = GetForegroundWindow(); if (fg == h) return true;
    uint t1 = GetWindowThreadProcessId(fg, IntPtr.Zero), t2 = GetCurrentThreadId();
    bool unido = t1 != 0 && t1 != t2 && AttachThreadInput(t2, t1, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (unido) AttachThreadInput(t2, t1, false);
    if (GetForegroundWindow() != h) {
      keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 2, UIntPtr.Zero);
      SetForegroundWindow(h); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    }
    return GetForegroundWindow() == h;
  }
}
'@
}
# 1.6.1: gestos de JUEGO. Los juegos leen el teclado «físico» (scan codes) y el ratón relativo: keybd_event con scan 0
# (lo de Teclas) no les llega, y no había forma de MANTENER una tecla o un botón. SendInput con KEYEVENTF_SCANCODE.
if (-not ('JarvisG' -as [type])) {
try {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading; using System.Collections.Generic;
public static class JarvisG {
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MI mi; [FieldOffset(0)] public KI ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public U u; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  static void Send(INPUT i) { SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  static void Key(ushort vk, bool down) {
    INPUT i = new INPUT(); i.type = 1; i.u.ki.scan = (ushort)MapVirtualKey(vk, 0);
    bool ext = (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E;
    i.u.ki.flags = 0x0008u | (down ? 0u : 0x0002u) | (ext ? 0x0001u : 0u); Send(i);
  }
  static void Move(int dx, int dy) { INPUT i = new INPUT(); i.type = 0; i.u.mi.dx = dx; i.u.mi.dy = dy; i.u.mi.flags = 0x0001; Send(i); }
  static void Button(bool left, bool down) { INPUT i = new INPUT(); i.type = 0; i.u.mi.flags = left ? (down ? 0x0002u : 0x0004u) : (down ? 0x0008u : 0x0010u); Send(i); }
  static void Glide(int dx, int dy, int n) { int sx = 0, sy = 0; for (int k = 1; k <= n; k++) { int tx = dx * k / n, ty = dy * k / n; Move(tx - sx, ty - sy); sx = tx; sy = ty; Thread.Sleep(20); } }
  // spec: gestos separados por ';'.  C|L o R|vk+vk|ms|dx|dy (botón Y teclas a la vez)  K|vk+vk|ms (mantener teclas)  M|dx|dy|pasos (mover el ratón)  B|L o R|ms|dx|dy (mantener botón, moviendo)  W|ms (esperar)
  public static void Run(string spec) {
    List<ushort> held = new List<ushort>(); bool l = false, r = false;
    try {
      foreach (string g in spec.Split(';')) {
        string[] p = g.Split('|'); if (p.Length < 2) continue;
        if (p[0] == "K") {
          int ms = int.Parse(p[2]);
          foreach (string v in p[1].Split('+')) { ushort k = ushort.Parse(v); Key(k, true); held.Add(k); Thread.Sleep(15); }
          Thread.Sleep(ms);
          for (int j = held.Count - 1; j >= 0; j--) Key(held[j], false);
          held.Clear();
        } else if (p[0] == "M") { Glide(int.Parse(p[1]), int.Parse(p[2]), Math.Max(1, int.Parse(p[3]))); }
        else if (p[0] == "B") {
          bool left = p[1] == "L"; int ms = int.Parse(p[2]), dx = int.Parse(p[3]), dy = int.Parse(p[4]);
          Button(left, true); if (left) l = true; else r = true;
          if (dx != 0 || dy != 0) Glide(dx, dy, Math.Max(1, ms / 20)); else Thread.Sleep(ms);
          Button(left, false); if (left) l = false; else r = false;
        } else if (p[0] == "C") {
          bool left = p[1] == "L"; int ms = int.Parse(p[3]), dx = int.Parse(p[4]), dy = int.Parse(p[5]);
          Button(left, true); if (left) l = true; else r = true;
          Thread.Sleep(40);
          foreach (string v in p[2].Split('+')) { ushort k = ushort.Parse(v); Key(k, true); held.Add(k); Thread.Sleep(15); }
          if (dx != 0 || dy != 0) Glide(dx, dy, Math.Max(1, ms / 20)); else Thread.Sleep(ms);
          for (int j = held.Count - 1; j >= 0; j--) Key(held[j], false);
          held.Clear();
          Button(left, false); if (left) l = false; else r = false;
        } else if (p[0] == "W") { Thread.Sleep(int.Parse(p[1])); }
        Thread.Sleep(30);
      }
    } finally { foreach (ushort k in held) Key(k, false); if (l) Button(true, false); if (r) Button(false, false); }
  }
}
'@ -ErrorAction Stop
} catch { $global:JarvisGError = $_.Exception.Message }
}
function Teclas([int[]]$vks) {
  foreach ($k in $vks) { [JarvisK]::Down([byte]$k); Start-Sleep -Milliseconds 20 }
  for ($i = $vks.Length - 1; $i -ge 0; $i--) { [JarvisK]::Up([byte]$vks[$i]); Start-Sleep -Milliseconds 20 }
}
function Hacer([string]$accion, [string]$arg) {
switch ($accion) {
  'apps'     { @(Get-StartApps | Select-Object Name, AppID) | ConvertTo-Json -Compress }
  'abrir'    { Start-Process 'explorer.exe' ('shell:AppsFolder\' + $arg); '{"ok":true}' }
  'ventanas' { @(Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object Id, ProcessName, MainWindowTitle) | ConvertTo-Json -Compress }
  'enfocar'  { # $arg = Id del proceso. Restaura si está minimizada y la trae al frente.
    $p = Get-Process -Id ([int]$arg); $h = $p.MainWindowHandle
    if ($h -eq [IntPtr]::Zero) { '{"ok":false,"sin_ventana":true}'; break }
    if ([JarvisW]::IsIconic($h)) { [JarvisW]::ShowWindow($h, 9) | Out-Null } else { [JarvisW]::ShowWindow($h, 5) | Out-Null }
    # Windows solo deja cambiar el primer plano a quien recibió la última tecla: se mantiene Alt pulsado un instante.
    $ok = [JarvisD]::Delante($h)
    [JarvisW]::BringWindowToTop($h) | Out-Null; Start-Sleep -Milliseconds 150
    @{ ok = ([bool]$ok -or ([JarvisW]::GetForegroundWindow() -eq $h)) } | ConvertTo-Json -Compress }
  'maximizar' { # $arg = Id del proceso: maximizada (SW_MAXIMIZE = 3) y al frente
    $p = Get-Process -Id ([int]$arg); $h = $p.MainWindowHandle
    if ($h -eq [IntPtr]::Zero) { '{"ok":false,"sin_ventana":true}'; break }
    [JarvisW]::ShowWindow($h, 3) | Out-Null
    $ok = [JarvisD]::Delante($h)
    [JarvisW]::BringWindowToTop($h) | Out-Null
    @{ ok = $true; al_frente = ([bool]$ok -or ([JarvisW]::GetForegroundWindow() -eq $h)) } | ConvertTo-Json -Compress }
  'teclas'   { Teclas ([int[]]($arg -split ',')); '{"ok":true}' }
  'gestos'   { if ('JarvisG' -as [type]) { [JarvisG]::Run($arg); '{"ok":true}' } else { @{ ok = $false; error = ('gestos de juego no disponibles: ' + $global:JarvisGError) } | ConvertTo-Json -Compress } }
  'repetir'  { $p = $arg -split ':'; for ($i = 0; $i -lt [int]$p[1]; $i++) { Teclas @([int]$p[0]); Start-Sleep -Milliseconds 40 }; '{"ok":true}' }
  'cerrar'   { # 0.9.18.2: primero por las buenas (como pulsar la X); si a los 3 s sigue vivo (Spotify se esconde junto al reloj), a la fuerza
    $ps = @(Get-Process -Name $arg -ErrorAction SilentlyContinue)
    if (-not $ps.Count) { '{"ok":false,"detalle":"no está abierto"}'; break }
    foreach ($p in $ps) { try { [void]$p.CloseMainWindow() } catch {} }
    $fin = (Get-Date).AddSeconds(3)
    while ((Get-Date) -lt $fin -and @(Get-Process -Name $arg -ErrorAction SilentlyContinue).Count) { Start-Sleep -Milliseconds 200 }
    $quedan = @(Get-Process -Name $arg -ErrorAction SilentlyContinue)
    $forzado = $false
    if ($quedan.Count) { $quedan | Stop-Process -Force -ErrorAction SilentlyContinue; $forzado = $true; Start-Sleep -Milliseconds 400 }
    @{ ok = (-not @(Get-Process -Name $arg -ErrorAction SilentlyContinue).Count); forzado = $forzado } | ConvertTo-Json -Compress }
  'dispositivos' { # 0.9.18.2: nombres de los dispositivos de audio presentes (para «si están los Arctis conectados»)
    @(Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object { $_.PNPClass -in @('AudioEndpoint','MEDIA') -and $_.Status -eq 'OK' } | Select-Object -ExpandProperty Name) | ConvertTo-Json -Compress }
  'procesos' { # 0.9.18.2: programas con su ruta (para saber si se abre un juego)
    @(Get-Process | Where-Object { $_.Path } | Select-Object Id, ProcessName, Path, MainWindowTitle) | ConvertTo-Json -Compress }
  'ventana_modo' { # $arg = "Id|n": 6 = minimizar, 9 = restaurar (tamaño normal), 3 = maximizar
    $d = $arg -split '\|'; $p = Get-Process -Id ([int]$d[0]); $h = $p.MainWindowHandle
    if ($h -eq [IntPtr]::Zero) { '{"ok":false,"sin_ventana":true}'; break }
    [JarvisW]::ShowWindow($h, [int]$d[1]) | Out-Null
    if ([int]$d[1] -ne 6) { [void][JarvisD]::Delante($h) }
    '{"ok":true}' }
  'estado_pc' { # 0.9.20: cómo va el PC (para «¿por qué va lento?»)
    $os = Get-CimInstance Win32_OperatingSystem; $cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
    $discos = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { @{ unidad = $_.DeviceID; libre_gb = [math]::Round($_.FreeSpace/1GB,1); total_gb = [math]::Round($_.Size/1GB,1) } })
    $n = (Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors
    $top = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -notin @('_Total','Idle') } | Sort-Object PercentProcessorTime -Descending | Select-Object -First 6 | ForEach-Object { @{ programa = $_.Name; cpu = [math]::Round($_.PercentProcessorTime / $n, 1); ram_mb = [math]::Round($_.WorkingSetPrivate/1MB) } })
    $ram = @(Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 | ForEach-Object { @{ programa = $_.ProcessName; ram_mb = [math]::Round($_.WorkingSet64/1MB) } })
    $gpu = $null; $smi = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
    if (Test-Path $smi) { $g = (& $smi --query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits) -split ',\s*'; $gpu = @{ nombre = $g[0]; uso = [int]$g[1]; temp_c = [int]$g[2]; mem_mb = [int]$g[3]; mem_total_mb = [int]$g[4] } }
    @{ cpu = $cpu; ram_usada_gb = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory)/1MB,1); ram_total_gb = [math]::Round($os.TotalVisibleMemorySize/1MB,1)
       encendido_h = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours,1); discos = $discos; mas_cpu = $top; mas_ram = $ram; gpu = $gpu } | ConvertTo-Json -Compress -Depth 4 }
  'buscar_archivo' { # 0.9.20: Everything (es.exe): $arg = texto
    $es = @("$env:ProgramFiles\Everything\es.exe", "$env:USERPROFILE\.local\bin\es.exe", (Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Everything\es.exe')) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $es) { '{"ok":false,"falta":"everything"}'; break }
    $r = @(& $es -n 15 -sort date-modified-descending $arg 2>$null)
    @{ ok = $true; archivos = $r } | ConvertTo-Json -Compress }
  'volumen_app' { # 0.9.20: SoundVolumeCommandLine (NirSoft svcl.exe): $arg = "programa.exe|orden|valor"
    $d = $arg -split '\|'; $svcl = @("$env:USERPROFILE\.local\bin\svcl.exe", "$env:LOCALAPPDATA\JarvisHUD\svcl.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $svcl) { '{"ok":false,"falta":"svcl"}'; break }
    & $svcl ('/' + $d[1]) $d[0] $d[2] | Out-Null; '{"ok":true}' }
  'titulo'   { # $arg = Id: título actual de su ventana principal y si está delante
    $p = Get-Process -Id ([int]$arg); @{ titulo = $p.MainWindowTitle; delante = ([JarvisW]::GetForegroundWindow() -eq $p.MainWindowHandle) } | ConvertTo-Json -Compress }
  'teclas_en' { # $arg = "Id|vk,vk": pulsa las teclas SOLO si esa ventana está de verdad delante (si no, no pulsa nada)
    $d = $arg -split '\|'; $p = Get-Process -Id ([int]$d[0]); $h = $p.MainWindowHandle
    if ([JarvisW]::IsIconic($h)) { [JarvisW]::ShowWindow($h, 9) | Out-Null }
    [void][JarvisD]::Delante($h); Start-Sleep -Milliseconds 120
    if ([JarvisW]::GetForegroundWindow() -ne $h) { '{"ok":false,"detalle":"Windows no me dejó ponerla delante"}'; break }
    Teclas ([int[]]($d[1] -split ',')); '{"ok":true}' }
  'bloquear' { & rundll32.exe user32.dll,LockWorkStation; '{"ok":true}' }
  'biblioteca' { # 1.1: juegos instalados de Steam, Epic, Ubisoft, EA y Xbox, leyendo la lista de cada tienda (no abre nada)
    $j = New-Object System.Collections.ArrayList
    try { # Steam: bibliotecas de libraryfolders.vdf y una ficha appmanifest_*.acf por juego
      $sp = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction Stop).SteamPath -replace '/', '\'
      $libs = @($sp); $vdf = Join-Path $sp 'steamapps\libraryfolders.vdf'
      if (Test-Path $vdf) { foreach ($m in [regex]::Matches((Get-Content $vdf -Raw), '"path"\s+"([^"]+)"')) { $libs += ($m.Groups[1].Value -replace '\\\\', '\') } }
      foreach ($l in @($libs | Select-Object -Unique)) {
        foreach ($f in @(Get-ChildItem (Join-Path $l 'steamapps') -Filter 'appmanifest_*.acf' -ErrorAction SilentlyContinue)) {
          $t = Get-Content $f.FullName -Raw
          $id = [regex]::Match($t, '"appid"\s+"(\d+)"').Groups[1].Value
          if ($id -eq '228980') { continue } # Steamworks Common Redistributables
          $st = [int]('0' + [regex]::Match($t, '"StateFlags"\s+"(\d+)"').Groups[1].Value)
          $dir = [regex]::Match($t, '"installdir"\s+"([^"]+)"').Groups[1].Value
          [void]$j.Add(@{ tienda = 'steam'; nombre = [regex]::Match($t, '"name"\s+"([^"]+)"').Groups[1].Value; id = $id
            lanzar = ('steam://rungameid/' + $id); carpeta = (Join-Path $l ('steamapps\common\' + $dir)); actualizar = (($st -band 2) -ne 0) })
        }
      }
    } catch {}
    try { # Epic: una ficha .item por juego (se saltan complementos y programas que no son juegos)
      foreach ($f in @(Get-ChildItem (Join-Path $env:ProgramData 'Epic\EpicGamesLauncher\Data\Manifests') -Filter '*.item' -ErrorAction SilentlyContinue)) {
        try {
          $d = Get-Content $f.FullName -Raw | ConvertFrom-Json
          if ($d.bIsApplication -eq $false) { continue }
          if ($d.AppCategories -and (@($d.AppCategories) -notcontains 'games')) { continue }
          $u = 'com.epicgames.launcher://apps/' + [uri]::EscapeDataString($d.CatalogNamespace + ':' + $d.CatalogItemId + ':' + $d.AppName) + '?action=launch&silent=true'
          [void]$j.Add(@{ tienda = 'epic'; nombre = $d.DisplayName; id = $d.AppName; lanzar = $u; carpeta = $d.InstallLocation })
        } catch {}
      }
    } catch {}
    try { # Ubisoft Connect: registro Launcher\Installs\<id>; el nombre bonito, de su desinstalador
      foreach ($k in @(Get-ChildItem 'HKLM:\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs' -ErrorAction SilentlyContinue)) {
        $dir = (Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue).InstallDir
        if (-not $dir -or -not (Test-Path $dir)) { continue }
        $un = Get-ItemProperty ('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Uplay Install ' + $k.PSChildName) -ErrorAction SilentlyContinue
        $nom = if ($un -and $un.DisplayName) { $un.DisplayName } else { Split-Path ($dir.TrimEnd('/', '\')) -Leaf }
        [void]$j.Add(@{ tienda = 'ubisoft'; nombre = $nom; id = $k.PSChildName; lanzar = ('uplay://launch/' + $k.PSChildName + '/0'); carpeta = ($dir -replace '/', '\') })
      }
    } catch {}
    try { # EA app: juegos con «Install Dir» en el registro de Electronic Arts / EA Games; se abren desde el menú Inicio
      $vistos = @{}
      foreach ($raiz in @('HKLM:\SOFTWARE\WOW6432Node\Electronic Arts', 'HKLM:\SOFTWARE\Electronic Arts', 'HKLM:\SOFTWARE\WOW6432Node\EA Games', 'HKLM:\SOFTWARE\EA Games')) {
        foreach ($k in @(Get-ChildItem $raiz -ErrorAction SilentlyContinue)) {
          $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
          $dir = $p.'Install Dir'; if (-not $dir) { $dir = $p.InstallDir }
          if (-not $dir -or -not (Test-Path $dir) -or $vistos[$dir]) { continue }
          if ($k.PSChildName -match '^(EA Desktop|EA Core|Origin|EA app)$') { continue }
          $vistos[$dir] = 1
          [void]$j.Add(@{ tienda = 'ea'; nombre = $k.PSChildName; id = $k.PSChildName; lanzar = ('app:' + $k.PSChildName); carpeta = $dir })
        }
      }
    } catch {}
    try { # Xbox / Game Pass: carpetas XboxGames de cada disco con su MicrosoftGame.config; se abren como app de la tienda
      foreach ($dr in @(Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue)) {
        $xg = Join-Path $dr.Root 'XboxGames'; if (-not (Test-Path $xg)) { continue }
        foreach ($g in @(Get-ChildItem $xg -Directory -ErrorAction SilentlyContinue)) {
          try {
            $cf = Join-Path $g.FullName 'Content\MicrosoftGame.config'; if (-not (Test-Path $cf)) { continue }
            [xml]$x = Get-Content $cf -Raw
            $idn = $x.Game.Identity.Name; $exe = @($x.Game.ExecutableList.Executable)[0].Id
            $pk = Get-AppxPackage -Name $idn -ErrorAction SilentlyContinue | Select-Object -First 1
            if (-not $pk -or -not $exe) { continue }
            [void]$j.Add(@{ tienda = 'xbox'; nombre = $g.Name; id = $idn; lanzar = ('aumid:' + $pk.PackageFamilyName + '!' + $exe); carpeta = $g.FullName })
          } catch {}
        }
      }
    } catch {}
    @{ ok = $true; juegos = @($j) } | ConvertTo-Json -Compress -Depth 4 }
  'lanzar_uri' { # 1.1/1.2: abrir, instalar o desinstalar con las direcciones oficiales de Steam, Epic y Ubisoft (solo esas)
    if ($arg -notmatch '^(steam://(rungameid|install|uninstall)/\d+|com\.epicgames\.launcher://apps/[^ ]+|uplay://(launch/\d+/0|install/\d+|uninstall/\d+))$') { '{"ok":false,"detalle":"dirección no permitida"}'; break }
    Start-Process $arg; '{"ok":true}' }
  'epic_propios' { # 1.2: juegos que Tony TIENE en Epic (instalados o no), del catálogo que guarda el propio lanzador
    $f = Join-Path $env:LOCALAPPDATA 'EpicGamesLauncher\Saved\Data\Catalog\catcache.bin'
    if (-not (Test-Path $f)) { '{"ok":false,"falta":"catalogo"}'; break }
    $d = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((Get-Content $f -Raw).Trim())) | ConvertFrom-Json
    $r = @(foreach ($i in @($d)) {
      if ($i.mainGameItem) { continue }                                           # complementos (DLC)
      if (-not (@($i.categories) | Where-Object { $_.path -eq 'games' })) { continue }
      $app = @($i.releaseInfo)[0].appId; if (-not $app) { continue }
      @{ nombre = $i.title; instalar = ('com.epicgames.launcher://apps/' + [uri]::EscapeDataString($i.namespace + ':' + $i.id + ':' + $app) + '?action=install') }
    })
    @{ ok = $true; juegos = $r } | ConvertTo-Json -Compress -Depth 3 }
  'quitar_xbox' { # 1.2: desinstala un juego de Xbox / Game Pass (paquete de la tienda). Tarda: se hace aparte y se contesta ya.
    if ($arg -notmatch '^[A-Za-z0-9.\-]+$') { '{"ok":false,"detalle":"nombre de paquete no válido"}'; break }
    $pk = Get-AppxPackage -Name $arg -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $pk) { '{"ok":false,"detalle":"no está instalado"}'; break }
    Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Command', ('Remove-AppxPackage -Package ''' + $pk.PackageFullName + ''''))
    '{"ok":true}' }
  'sensores' { # 1.3: lo que mide MSI Afterburner (y RivaTuner, para los FPS), leído de su memoria compartida
    if (-not ('JarvisMAHM' -as [type])) {
Add-Type -ReferencedAssemblies System.Core -TypeDefinition @'
using System; using System.IO.MemoryMappedFiles; using System.Text; using System.Globalization;
public static class JarvisMAHM {
  static string Limpio(byte[] b) { return Encoding.ASCII.GetString(b).Split('\0')[0].Replace("\\", "").Replace("\"", ""); }
  public static string Leer() {
    try {
      using (var m = MemoryMappedFile.OpenExisting("MAHMSharedMemory", MemoryMappedFileRights.Read))
      using (var v = m.CreateViewAccessor(0, 0, MemoryMappedFileAccess.Read)) {
        if (v.ReadUInt32(0) != 0x4D41484D) return "";
        uint hs = v.ReadUInt32(8), n = v.ReadUInt32(12), es = v.ReadUInt32(16);
        var sb = new StringBuilder("[");
        for (uint i = 0; i < n && i < 512; i++) {
          long o = hs + (long)i * es;
          var nb = new byte[260]; v.ReadArray(o, nb, 0, 260);
          var ub = new byte[260]; v.ReadArray(o + 260, ub, 0, 260);
          float d = v.ReadSingle(o + 1300);
          if (float.IsNaN(d) || float.IsInfinity(d) || d >= 3.0e38f) continue;
          if (sb.Length > 1) sb.Append(",");
          sb.Append("{\"n\":\"").Append(Limpio(nb)).Append("\",\"u\":\"").Append(Limpio(ub)).Append("\",\"v\":").Append(d.ToString("0.##", CultureInfo.InvariantCulture)).Append("}");
        }
        return sb.Append("]").ToString();
      }
    } catch { return ""; }
  }
}
'@
    }
    $r = [JarvisMAHM]::Leer()
    if (-not $r) { '{"ok":false,"falta":"afterburner"}' } else { '{"ok":true,"datos":' + $r + '}' } }
  'ping' { # 1.3: milisegundos hasta internet (1.1.1.1) y si se pierden paquetes
    $p = @(Test-Connection -ComputerName 1.1.1.1 -Count 2 -ErrorAction SilentlyContinue)
    if (-not $p.Count) { '{"ok":true,"perdido":true}' } else { @{ ok = $true; ms = [int](($p | Measure-Object -Property ResponseTime -Average).Average); perdidos = (2 - $p.Count) } | ConvertTo-Json -Compress } }
  'steamid' { # 1.3: la cuenta de Steam con la que entra (solo su número público, para leer su lista de deseados)
    try {
      $sp = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction Stop).SteamPath -replace '/', '\'
      $t = Get-Content (Join-Path $sp 'config\loginusers.vdf') -Raw
      $ids = [regex]::Matches($t, '"(\d{17})"\s*\{([^}]*)\}')
      $id = ''; foreach ($m in $ids) { if ($m.Groups[2].Value -match '"MostRecent"\s+"1"') { $id = $m.Groups[1].Value } }
      if (-not $id -and $ids.Count) { $id = $ids[0].Groups[1].Value }
      @{ ok = [bool]$id; steamid = $id } | ConvertTo-Json -Compress
    } catch { '{"ok":false}' } }
  'pantalla_completa' { # 1.4: ¿hay algo a pantalla completa delante? (estado de Windows: 2 = app a pantalla completa,
    # 3 = juego Direct3D en exclusiva, 4 = modo presentación) + la ventana de delante (programa y tamaño)
    if (-not ('JarvisFS' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class JarvisFS {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int s);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
}
'@
    }
    $st = 0; [void][JarvisFS]::SHQueryUserNotificationState([ref]$st)
    $h = [JarvisFS]::GetForegroundWindow(); $idp = [uint32]0; [void][JarvisFS]::GetWindowThreadProcessId($h, [ref]$idp)
    $r = New-Object JarvisFS+RECT; [void][JarvisFS]::GetWindowRect($h, [ref]$r)
    $pn = ''; try { $pn = (Get-Process -Id $idp -ErrorAction Stop).ProcessName } catch {}
    @{ estado = $st; proceso = $pn; x = $r.L; y = $r.T; w = ($r.R - $r.L); h = ($r.B - $r.T) } | ConvertTo-Json -Compress }
  'osd' { # 1.4: escribe (o borra, si va vacío) un mensaje de Jarvis DENTRO del juego con la capa de RivaTuner (RTSS)
    if (-not ('JarvisOSD' -as [type])) {
Add-Type -ReferencedAssemblies System.Core -TypeDefinition @'
using System; using System.IO.MemoryMappedFiles; using System.Text;
public static class JarvisOSD {
  public static string Escribir(string texto) {
    try {
      using (var m = MemoryMappedFile.OpenExisting("RTSSSharedMemoryV2", MemoryMappedFileRights.ReadWrite))
      using (var v = m.CreateViewAccessor(0, 0, MemoryMappedFileAccess.ReadWrite)) {
        if (v.ReadUInt32(0) != 0x52545353) return "sin_rtss";
        uint ver = v.ReadUInt32(4), es = v.ReadUInt32(20), off = v.ReadUInt32(24), n = v.ReadUInt32(28);
        var enc = Encoding.GetEncoding(1252);
        for (int pass = 0; pass < 2; pass++)
          for (uint i = 1; i < n; i++) {
            long o = off + (long)i * es;
            var ob = new byte[256]; v.ReadArray(o + 256, ob, 0, 256);
            string own = Encoding.ASCII.GetString(ob).Split('\0')[0];
            if (!((pass == 0 && own == "JarvisHUD") || (pass == 1 && own.Length == 0))) continue;
            if (pass == 1 && texto.Length == 0) return "ok";
            var nb = new byte[256]; if (texto.Length > 0) { var ow = Encoding.ASCII.GetBytes("JarvisHUD"); Array.Copy(ow, nb, ow.Length); }
            v.WriteArray(o + 256, nb, 0, 256);
            int cap = ver >= 0x00020007 ? 4096 : 256; long dst = ver >= 0x00020007 ? o + 512 : o;
            var tb = new byte[cap]; var src = enc.GetBytes(texto); Array.Copy(src, tb, Math.Min(src.Length, cap - 1));
            v.WriteArray(dst, tb, 0, cap);
            v.Write(32, v.ReadUInt32(32) + 1);
            return "ok";
          }
        return "lleno";
      }
    } catch (Exception e) { return "error: " + e.Message; }
  }
}
'@
    }
    $r = [JarvisOSD]::Escribir($arg); @{ ok = ($r -eq 'ok'); detalle = $r } | ConvertTo-Json -Compress }
  'lanzar_tarea' { # 1.4: abre Afterburner o RivaTuner con su tarea de Windows con permisos (\Jarvis\...), sin avisos de UAC
    if ($arg -notin @('Afterburner', 'RTSS')) { '{"ok":false,"detalle":"tarea no permitida"}'; break }
    $tn = '\Jarvis\' + $arg
    $hay = $true; try { $null = schtasks /query /tn $tn 2>&1 } catch { $hay = $false }
    if (-not $hay -or $LASTEXITCODE -ne 0) { '{"ok":false,"falta":"tarea"}'; break }
    $fue = $true; try { $null = schtasks /run /tn $tn 2>&1 } catch { $fue = $false }
    @{ ok = ($fue -and $LASTEXITCODE -eq 0) } | ConvertTo-Json -Compress }
  'discos' { # 1.2: espacio libre (para saber si cabe un juego)
    @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{ unidad = $_.DeviceID; libre_gb = [math]::Round($_.FreeSpace / 1GB, 1); total_gb = [math]::Round($_.Size / 1GB, 1) } }) | ConvertTo-Json -Compress }
  'prioridad' { # 1.1: $arg = "pid:Clase,pid:Clase" (Normal, AboveNormal, High). Nunca RealTime.
    $hechos = @()
    foreach ($par in ($arg -split ',')) {
      $d = $par -split ':'
      if ($d.Count -ne 2 -or $d[1] -notin @('Normal', 'AboveNormal', 'High', 'BelowNormal')) { continue }
      try { $p = Get-Process -Id ([int]$d[0]) -ErrorAction Stop; $p.PriorityClass = $d[1]; $hechos += $p.ProcessName } catch {}
    }
    @{ ok = $true; cambiados = $hechos } | ConvertTo-Json -Compress }
  'energia' { # 1.1: plan de energía. $arg = 'alto' (pone Máximo/Alto rendimiento y dice cuál había) o el GUID que había (lo devuelve)
    $act = [regex]::Match((powercfg /getactivescheme | Out-String), '[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}').Value
    if ($arg -eq 'alto') {
      $planes = powercfg /list | Out-String; $g = ''
      foreach ($cand in @('e9a42b02-d5df-448d-aa00-03f14749eb61', '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c')) { if ($planes -match $cand) { $g = $cand; break } }
      if (-not $g) { @{ ok = $false; antes = $act; detalle = 'no hay plan de alto rendimiento' } | ConvertTo-Json -Compress; break }
      powercfg /setactive $g | Out-Null; @{ ok = $true; antes = $act; ahora = $g } | ConvertTo-Json -Compress
    } elseif ($arg -match '^[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}$') { powercfg /setactive $arg | Out-Null; @{ ok = $true; ahora = $arg } | ConvertTo-Json -Compress }
    else { @{ ok = $true; ahora = $act } | ConvertTo-Json -Compress } }
  'afterburner' { # 1.1: perfil N de MSI Afterburner por una tarea programada con permisos (así no salta el aviso de Windows)
    $tn = '\Jarvis\Afterburner perfil ' + [int]$arg
    $hay = $true; try { $null = schtasks /query /tn $tn 2>&1 } catch { $hay = $false }
    if (-not $hay -or $LASTEXITCODE -ne 0) { '{"ok":false,"falta":"tarea"}'; break }
    $fue = $true; try { $null = schtasks /run /tn $tn 2>&1 } catch { $fue = $false }
    @{ ok = ($fue -and $LASTEXITCODE -eq 0) } | ConvertTo-Json -Compress }
  default    { throw ('acción desconocida: ' + $accion) }
}
}
# 0.9.17: modo servidor. Un solo PowerShell abierto todo el rato: lee órdenes (una línea JSON por orden) y contesta
# otra línea JSON. Arrancar PowerShell cuesta ~1 s; así solo se paga una vez.
if ($accion -eq 'servidor') {
  while ($true) {
    $l = [Console]::In.ReadLine(); if ($null -eq $l) { break }
    $id = ''
    try { $q = $l | ConvertFrom-Json; $id = $q.id; $o = (Hacer $q.accion (Desc $q.a64) | Out-String).Trim(); $r = @{ id = $id; ok = $true; out = $o } }
    catch { $r = @{ id = $id; ok = $false; error = $_.Exception.Message } }
    [Console]::Out.WriteLine(($r | ConvertTo-Json -Compress)); [Console]::Out.Flush()
  }
} else { Hacer $accion (Desc $a64) }
`
let ps1Path = null
function script() {
  if (ps1Path && fs.existsSync(ps1Path)) return ps1Path
  const dir = path.join(os.tmpdir(), 'jarvis-hud'); fs.mkdirSync(dir, { recursive: true })
  ps1Path = path.join(dir, 'jarvis-pc.ps1')
  fs.writeFileSync(ps1Path, '﻿' + PS1, 'utf8') // con BOM: PowerShell 5 lee bien las tildes
  return ps1Path
}
// 0.9.17: PowerShell persistente. Si se cae o se atasca, se mata y la orden se repite con un PowerShell de un solo uso.
let srv = null, srvN = 0, arranques = []
function servidor() {
  if (srv && !srv.muerto) return srv
  const ya = Date.now(); arranques = arranques.filter(t => ya - t < 120000)
  if (arranques.length >= 4) throw new Error('PowerShell se cierra una y otra vez en este ordenador; lo dejo descansar 2 minutos')   // sin tope, un PC lento se quedaba arrancando PowerShell sin parar
  arranques.push(ya)
  const { spawn } = require('node:child_process')
  // cwd en la carpeta temporal: si se quedara vivo, no bloquearía la carpeta de la app (el 6/12 impidió instalar la 0.9.18.3)
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script(), 'servidor'], { windowsHide: true, cwd: os.tmpdir() })
  const s = { p, pend: new Map(), buf: '', muerto: false }
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', d => {
    s.buf += d; let i
    while ((i = s.buf.indexOf('\n')) >= 0) {
      const l = s.buf.slice(0, i).trim(); s.buf = s.buf.slice(i + 1)
      if (!l) continue
      let m; try { m = JSON.parse(l) } catch { continue }
      const w = s.pend.get(m.id); if (!w) continue
      s.pend.delete(m.id); clearTimeout(w.t)
      if (!m.ok) { w.rej(new Error(String(m.error || 'error de PowerShell').slice(0, 300))); continue }
      const t = String(m.out || '').trim()
      try { w.res(t ? JSON.parse(t) : {}) } catch { w.res({ texto: t }) }
    }
  })
  const morir = () => { if (s.muerto) return; s.muerto = true; for (const w of s.pend.values()) { clearTimeout(w.t); w.rej(Object.assign(new Error('PowerShell cerrado'), { reintentar: true })) } s.pend.clear() }
  p.on('exit', morir); p.on('error', morir); p.stdin.on('error', morir)
  srv = s; return s
}
function psServidor(accion, arg, timeout) {
  return new Promise((res, rej) => {
    timeout = Math.max(timeout, arranques.length && Date.now() - arranques[arranques.length - 1] < 60000 ? 45000 : 0)   // recién abierto, compila sus piezas: en un PC lento tarda
    const s = servidor(); const id = String(++srvN)
    const t = setTimeout(() => { s.pend.delete(id); try { s.p.kill() } catch { /* ya muerto */ } rej(new Error(`PowerShell no contestó en ${Math.round(timeout / 1000)} s`)) }, timeout)
    s.pend.set(id, { res, rej, t })
    const a64 = arg ? Buffer.from(String(arg), 'utf8').toString('base64') : ''
    s.p.stdin.write(JSON.stringify({ id, accion, a64 }) + '\n')
  })
}
async function ps(accion, arg = '', timeout = 20000) {
  if (process.platform !== 'win32') throw new Error('solo funciona en Windows')
  try { return await psServidor(accion, arg, timeout) } catch (e) { if (!e.reintentar) throw e }
  return psUnaVez(accion, arg, timeout)
}
function parar() { // al cerrar la app (y antes de actualizarse): el PowerShell persistente se cierra con ella
  try { if (srv && !srv.muerto) { srv.p.stdin.end(); srv.p.kill() } } catch { /* ya estaba cerrado */ }
}
function calentar() { // al arrancar la app: PowerShell listo y la lista de apps en memoria, para que la primera orden ya vaya rápida
  if (process.platform !== 'win32') return
  try { servidor() } catch { /* se reintentará con la primera orden */ }
  listarApps().catch(() => {})
}
function psUnaVez(accion, arg = '', timeout = 20000) {
  if (process.platform !== 'win32') return Promise.reject(new Error('solo funciona en Windows'))
  const a64 = arg ? Buffer.from(String(arg), 'utf8').toString('base64') : ''
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script(), accion, a64],
      { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out, errOut) => {
        if (err) return reject(new Error((errOut || err.message || '').toString().trim().split('\n').slice(-2).join(' ').slice(0, 300)))
        const t = String(out || '').trim()
        try { resolve(t ? JSON.parse(t) : {}) } catch { resolve({ texto: t }) }
      })
  })
}
const lista = x => x == null ? [] : Array.isArray(x) ? x : [x]
const NAVEGADORES = ['opera', 'chrome', 'msedge', 'edge', 'firefox', 'brave', 'vivaldi', 'arc', 'iexplore', 'navegador']
const esNavegador = pn => NAVEGADORES.some(n => String(pn || '').toLowerCase().includes(n))
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------- aplicaciones instaladas (las del menú Inicio)
let apps = null, appsT = 0
let psImpl = ps // las pruebas lo sustituyen por uno falso
async function listarApps() {
  if (!apps || Date.now() - appsT > 10 * 60000) { apps = lista(await psImpl('apps', '', 30000)).filter(a => a && a.Name && a.AppID); appsT = Date.now() }
  return apps
}
function puntuar(nombre, q) {
  const n = norm(nombre), w = n.split(' ')
  if (n === q) return 100
  if (n.startsWith(q + ' ') || n.startsWith(q)) return 85
  if (w.includes(q)) return 75
  if (q.split(' ').every(p => w.some(x => x.startsWith(p)))) return 65
  if (n.includes(q)) return 55
  return 0
}
async function buscarApp(q) {
  const qq = norm(q); if (!qq) return []
  return (await listarApps()).map(a => ({ a, s: puntuar(a.Name, qq) })).filter(x => x.s > 0).sort((x, y) => y.s - x.s || x.a.Name.length - y.a.Name.length)
}

// ---------------------------------------------------------------- teclas
const VK = { ctrl: 0x11, control: 0x11, shift: 0x10, mayus: 0x10, mayusculas: 0x10, alt: 0x12, win: 0x5B, windows: 0x5B,
  enter: 0x0D, intro: 0x0D, esc: 0x1B, escape: 0x1B, tab: 0x09, tabulador: 0x09, espacio: 0x20, space: 0x20, retroceso: 0x08, backspace: 0x08,
  supr: 0x2E, suprimir: 0x2E, delete: 0x2E, insert: 0x2D, arriba: 0x26, up: 0x26, abajo: 0x28, down: 0x28, izquierda: 0x25, left: 0x25,
  derecha: 0x27, right: 0x27, inicio: 0x24, home: 0x24, fin: 0x23, end: 0x23, repag: 0x21, pageup: 0x21, avpag: 0x22, pagedown: 0x22,
  imprpant: 0x2C, printscreen: 0x2C }
for (let i = 1; i <= 12; i++) VK['f' + i] = 0x6F + i
function teclasDe(combo) {
  const partes = norm(String(combo).replace(/\+/g, ' ')).split(' ').filter(Boolean)
  if (!partes.length || partes.length > 4) throw new Error('atajo no válido')
  return partes.map(p => {
    if (VK[p] != null) return VK[p]
    if (/^[a-z0-9]$/.test(p)) return p.toUpperCase().charCodeAt(0)
    throw new Error(`no conozco la tecla «${p}»`)
  })
}
// 1.6.4 «piloto»: mirar la pantalla en pequeño y comparar una zona entre dos momentos (sin IA: lo hace el PC al instante)
async function marcoPequeno() {
  const { desktopCapturer, screen } = require('electron')
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const fuentes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 640, height: Math.round(640 * d.size.height / d.size.width) } })
  const f = fuentes.find(x => String(x.display_id) === String(d.id)) || fuentes[0]
  if (!f || f.thumbnail.isEmpty()) return null
  const tam = f.thumbnail.getSize()
  return { jpg: f.thumbnail.toJPEG(62).toString('base64'), bitmap: f.thumbnail.toBitmap(), ancho: tam.width, alto: tam.height }
}
function hastaDe(h) { // {zona: [x0, y0, x1, y1] en fracciones 0-1 de la pantalla, estado: 'quieta' | 'cambia', umbral, veces}
  if (!h || typeof h !== 'object') return null
  const z = Array.isArray(h.zona) && h.zona.length === 4 ? h.zona.map(Number) : [0, 0, 1, 1]
  if (z.some(v => !Number.isFinite(v) || v < 0 || v > 1) || z[2] <= z[0] || z[3] <= z[1]) throw new Error('hasta.zona: [x0, y0, x1, y1] en fracciones de la pantalla (0 a 1)')
  const estado = /^c/i.test(String(h.estado || 'quieta')) ? 'cambia' : 'quieta'
  return { zona: z, estado, umbral: Math.max(0.0005, Math.min(0.5, Number(h.umbral) || (estado === 'quieta' ? 0.004 : 0.02))), veces: Math.max(1, Math.min(5, h.veces | 0 || (estado === 'quieta' ? 2 : 1))) }
}
function zonaDe(m, z) { // brillo medio en una rejilla de hasta 24×24 celdas de la zona (los 4 bytes por punto son BGRA)
  const x0 = Math.floor(z[0] * m.ancho), y0 = Math.floor(z[1] * m.alto), x1 = Math.max(x0 + 1, Math.ceil(z[2] * m.ancho)), y1 = Math.max(y0 + 1, Math.ceil(z[3] * m.alto))
  const nx = Math.min(24, x1 - x0), ny = Math.min(24, y1 - y0), out = new Float32Array(nx * ny), b = m.bitmap
  for (let cy = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++) {
    const ax = x0 + Math.floor(cx * (x1 - x0) / nx), bx = Math.max(ax + 1, x0 + Math.floor((cx + 1) * (x1 - x0) / nx))
    const ay = y0 + Math.floor(cy * (y1 - y0) / ny), by = Math.max(ay + 1, y0 + Math.floor((cy + 1) * (y1 - y0) / ny))
    let q = 0, k = 0
    for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) { const i = (y * m.ancho + x) * 4; q += b[i] * 0.114 + b[i + 1] * 0.587 + b[i + 2] * 0.299; k++ }
    out[cy * nx + cx] = k ? q / k : 0
  }
  return out
}
function diferenciaDe(a, b) { // 0 = iguales … 1 = del todo distintas
  if (!a || !b || a.length !== b.length) return 1
  let q = 0; for (let i = 0; i < a.length; i++) q += Math.abs(a[i] - b[i])
  return q / a.length / 255
}
// 1.6.1: gestos de juego → texto para JarvisG.Run. Cada gesto: {boton, tecla|teclas, ms, raton} (a la vez) · {tecla|teclas, ms} · {raton:[dx,dy], pasos} · {boton:'izq'|'der', ms, raton:[dx,dy]} · {espera: ms}
function gestosDe(g) {
  if (typeof g === 'string') { try { g = JSON.parse(g) } catch { throw new Error('gestos no válidos') } }
  if (!Array.isArray(g) || !g.length || g.length > 40) throw new Error('gestos: una lista de 1 a 40 gestos')
  const ent = (v, min, max) => { const x = Math.round(Number(v)); if (!Number.isFinite(x)) throw new Error('número no válido en un gesto'); return Math.max(min, Math.min(max, x)) }
  let ms = 0; const out = []
  for (const x of g) {
    if (x && x.boton && (x.tecla || x.teclas)) { // 1.6.5: botón y teclas A LA VEZ (andar barriendo): antes no se podía
      const vks = [].concat(x.teclas || x.tecla).slice(0, 4).map(t => teclasDe(String(t))[0])
      if (vks.some(v => v === 0x5B || v === 0x12)) throw new Error('en gestos de juego no se usan Win ni Alt')
      const d = ent(x.ms ?? 500, 20, 10000), r = x.raton || [0, 0]; ms += d + 160
      out.push(`C|${/^d/i.test(String(x.boton)) ? 'R' : 'L'}|${vks.join('+')}|${d}|${ent(r[0] || 0, -4000, 4000)}|${ent(r[1] || 0, -4000, 4000)}`)
    } else if (x && (x.tecla || x.teclas)) {
      const vks = [].concat(x.teclas || x.tecla).slice(0, 4).map(t => teclasDe(String(t))[0])
      if (vks.some(v => v === 0x5B || v === 0x12)) throw new Error('en gestos de juego no se usan Win ni Alt')
      const d = ent(x.ms ?? 80, 20, 10000); ms += d + 60; out.push(`K|${vks.join('+')}|${d}`)
    } else if (x && x.boton) {
      const d = ent(x.ms ?? 80, 20, 10000), r = x.raton || [0, 0]; ms += d + 60
      out.push(`B|${/^d/i.test(String(x.boton)) ? 'R' : 'L'}|${d}|${ent(r[0] || 0, -4000, 4000)}|${ent(r[1] || 0, -4000, 4000)}`)
    } else if (x && x.raton) {
      const pasos = ent(x.pasos ?? 10, 1, 100); ms += pasos * 20 + 30
      out.push(`M|${ent(x.raton[0] || 0, -4000, 4000)}|${ent(x.raton[1] || 0, -4000, 4000)}|${pasos}`)
    } else if (x && x.espera != null) { const d = ent(x.espera, 20, 5000); ms += d + 30; out.push(`W|${d}`) }
    else throw new Error('gesto no reconocido: usa tecla/teclas+ms, raton+pasos, boton+ms(+raton) o espera')
  }
  if (ms > 20000) throw new Error('la tanda de gestos pasa de 20 s: pártela en varias o usa repetir')
  return { spec: out.join(';'), ms, n: out.length }
}
const MEDIA = { subir: 0xAF, bajar: 0xAE, silenciar: 0xAD, pausa: 0xB3, reproducir: 0xB3, siguiente: 0xB0, anterior: 0xB1, parar: 0xB2 }

// ---------------------------------------------------------------- carpetas conocidas
const CARPETAS = { descargas: 'downloads', documentos: 'documents', escritorio: 'desktop', imagenes: 'pictures', fotos: 'pictures', musica: 'music', videos: 'videos', personal: 'home', usuario: 'home' }

// ---------------------------------------------------------------- acciones
async function ejecutar(c, log) {
  const a = c.args || {}
  switch (c.accion) {
    case 'abrir_app': {
      const r = await buscarApp(a.nombre)
      if (!r.length) return { ok: false, detalle: `No encuentro ninguna aplicación que se llame «${a.nombre}» en el menú Inicio.` }
      // Se abre si el nombre encaja claramente (exacto, o empieza igual y no hay otra igual de buena); si no, se pregunta.
      const mejor = r[0], segunda = r.find(x => norm(x.a.Name) !== norm(mejor.a.Name))
      const claro = mejor.s === 100 || !segunda || (mejor.s >= 65 && mejor.s - segunda.s >= 15)
      if (!claro) return { ok: false, detalle: '¿Cuál de estas?', datos: { opciones: r.slice(0, 8).map(x => x.a.Name) } }
      await psImpl('abrir', mejor.a.AppID); log?.(`pc: abro ${mejor.a.Name}`)
      return { ok: true, detalle: `Abierto: ${mejor.a.Name}` }
    }
    case 'abrir_web': {
      let url = String(a.url || '').trim()
      if (!url && a.busqueda) url = 'https://www.google.com/search?q=' + encodeURIComponent(String(a.busqueda))
      if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(url)) url = 'https://' + url
      if (!/^https?:\/\/\S+$/.test(url)) return { ok: false, detalle: 'Dirección web no válida' }
      await shell.openExternal(url); return { ok: true, detalle: 'Abierto en el navegador: ' + url }
    }
    case 'abrir_carpeta': {
      const q = norm(a.carpeta)
      const p = CARPETAS[q] ? app.getPath(CARPETAS[q]) : String(a.carpeta || '')
      let es = false; try { es = fs.statSync(p).isDirectory() } catch { /* no existe */ }
      if (!es) return { ok: false, detalle: `No encuentro la carpeta «${a.carpeta}». Conocidas: ${Object.keys(CARPETAS).join(', ')}, o una ruta completa.` }
      const err = await shell.openPath(p); return err ? { ok: false, detalle: err } : { ok: true, detalle: 'Abierta: ' + p }
    }
    case 'escribir': { // por el portapapeles (respeta tildes y eñes) y Ctrl+V; luego se deja el portapapeles como estaba
      const texto = String(a.texto || ''); if (!texto || texto.length > 5000) return { ok: false, detalle: 'Texto vacío o demasiado largo' }
      const antes = clipboard.readText()
      clipboard.writeText(texto); await psImpl('teclas', [VK.ctrl, 0x56].join(','))
      setTimeout(() => clipboard.writeText(antes), 1200)
      return { ok: true, detalle: `Escrito (${texto.length} letras) donde estaba el cursor` }
    }
    case 'atajo': { await psImpl('teclas', teclasDe(a.teclas).join(',')); return { ok: true, detalle: 'Pulsado: ' + a.teclas } }
    case 'gestos_juego': { // 1.6.1: mantener teclas, mover el ratón «de verdad» y mantener botones (juegos). Lista cerrada.
      // 1.6.4 «piloto»: la tanda se puede REPETIR hasta que pase algo en la pantalla (una zona deja de cambiar o cambia), mirando
      // tras cada vuelta sin esperar a Jarvis, y se sacan FOTOS intermedias para que vea qué pasó durante la acción y no solo al final.
      const { spec, ms, n } = gestosDe(a.gestos)
      const rep = Math.max(1, Math.min(80, a.repetir | 0 || 1)), fotos = Math.max(0, Math.min(6, a.fotos | 0))
      const hasta = hastaDe(a.hasta), tMax = Math.max(2, Math.min(60, Number(a.max_s) || 60)) * 1000
      if (!hasta && rep * ms > 60000) return { ok: false, detalle: 'repetir × la tanda pasa de 60 s: baja las repeticiones o pon una condición «hasta»' }
      const t0 = Date.now(), marcos = [], cambios = []
      let vueltas = 0, motivo = 'tanda terminada', previa = null, seguidas = 0, timer = null
      const foto = async () => { const m = await marcoPequeno(); if (m) marcos.push({ t: Date.now() - t0, jpg: m.jpg }); return m }
      if (fotos) {
        const cada = Math.max(600, Math.min(rep * ms, tMax) / (fotos + 1))
        timer = setInterval(() => { if (marcos.length < fotos) foto().catch(() => {}) }, cada)
      }
      try {
        while (vueltas < rep) {
          const r = await psImpl('gestos', spec, ms + 10000)
          if (r && /"ok"\s*:\s*false/.test(typeof r === 'string' ? r : JSON.stringify(r))) return { ok: false, detalle: String(typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 400) }
          vueltas++
          if (hasta) {
            const m = await marcoPequeno()
            const z = m ? zonaDe(m, hasta.zona) : null
            if (z && previa) {
              const dif = diferenciaDe(previa, z); cambios.push(+dif.toFixed(4))
              const cumple = hasta.estado === 'quieta' ? dif < hasta.umbral : dif > hasta.umbral
              seguidas = cumple ? seguidas + 1 : 0
              if (seguidas >= hasta.veces) { motivo = hasta.estado === 'quieta' ? 'la zona ha dejado de cambiar' : 'la zona ha cambiado'; break }
            }
            if (z) previa = z
          }
          if (Date.now() - t0 > tMax) { motivo = 'tiempo máximo'; break }
        }
      } finally { clearInterval(timer) }
      if (fotos || hasta) await foto().catch(() => {})
      const seg = ((Date.now() - t0) / 1000).toFixed(1)
      return { ok: true, detalle: `Hechos ${n} gestos × ${vueltas} ${vueltas === 1 ? 'vuelta' : 'vueltas'} en ${seg} s (${motivo}).` + (marcos.length ? ` Te mando ${marcos.length} fotos de lo que pasó.` : ' Mira la pantalla para ver el efecto.'),
        datos: { vueltas, motivo, segundos: +seg, ...(cambios.length ? { cambio_de_la_zona_por_vuelta: cambios.slice(-40) } : {}), ...(marcos.length ? { fotos_en_segundos: marcos.map(m => +(m.t / 1000).toFixed(1)) } : {}) },
        ...(marcos.length ? { imagenes_jpg_b64: marcos.map(m => m.jpg) } : {}) }
    }
    case 'volumen':
    case 'musica': {
      const vk = MEDIA[norm(a.accion)]; if (!vk) return { ok: false, detalle: 'Acción no válida' }
      const veces = c.accion === 'volumen' && a.accion !== 'silenciar' ? Math.max(1, Math.min(25, a.pasos | 0 || 5)) : 1
      await psImpl('repetir', `${vk}:${veces}`)
      return { ok: true, detalle: c.accion === 'volumen' && a.accion !== 'silenciar' ? `Volumen ${a.accion === 'subir' ? '+' : '−'}${veces * 2} %` : 'Hecho: ' + a.accion }
    }
    case 'ventanas': {
      const v = lista(await psImpl('ventanas')).map(x => ({ programa: x.ProcessName, titulo: x.MainWindowTitle }))
      return { ok: true, detalle: `${v.length} ventanas abiertas`, datos: { ventanas: v.slice(0, 60) } }
    }
    case 'apps': {
      const r = a.nombre ? (await buscarApp(a.nombre)).map(x => x.a.Name) : (await listarApps()).map(x => x.Name)
      return { ok: true, detalle: `${r.length} aplicaciones`, datos: { apps: r.slice(0, 200) } }
    }
    case 'enfocar': { // por programa o por cualquier parte del título
      const q = norm(a.ventana || a.nombre)
      if (!q) return { ok: false, detalle: 'Falta qué ventana' }
      const v = lista(await psImpl('ventanas'))
      const cand = v.map(x => ({ x, s: norm(x.ProcessName) === q ? 3 : norm(x.ProcessName).includes(q) ? 2 : norm(x.MainWindowTitle).includes(q) ? 1 : 0 }))
        .filter(c => c.s > 0).sort((p, r) => r.s - p.s)
      for (const { x } of cand.slice(0, 3)) {
        const r = await psImpl('enfocar', String(x.Id))
        if (r.ok) { log?.(`pc: al frente ${x.ProcessName}`); return { ok: true, detalle: `Al frente: ${x.MainWindowTitle}` } }
      }
      // Sin ninguna ventana visible (p. ej. escondida junto al reloj): se vuelve a abrir la app; las de una sola copia
      // (Discord, Spotify…) simplemente salen al frente. NUNCA un navegador ni algo que ya tiene ventana (0.9.17: se
      // relanzaba Opera para «traerla al frente»).
      const apps = cand.length || NAVEGADORES.some(n => q.includes(n)) ? [] : await buscarApp(a.ventana || a.nombre)
      if (apps.length) { await psImpl('abrir', apps[0].a.AppID); return { ok: true, detalle: `${apps[0].a.Name}: la he vuelto a abrir para traerla al frente` } }
      return { ok: false, detalle: cand.length ? 'Windows no me ha dejado traerla al frente' : `No veo abierta ninguna ventana de «${a.ventana}» (mira «ventanas»)` }
    }
    case 'maximizar': {
      const q = norm(a.ventana || a.nombre)
      const v = lista(await psImpl('ventanas'))
      const cand = v.map(x => ({ x, s: norm(x.ProcessName) === q ? 3 : norm(x.ProcessName).includes(q) ? 2 : norm(x.MainWindowTitle).includes(q) ? 1 : 0 }))
        .filter(c => c.s > 0).sort((p, r) => r.s - p.s)
      if (!cand.length) return { ok: false, detalle: `No veo abierta ninguna ventana de «${a.ventana || a.nombre}» (mira «ventanas»)` }
      const r = await psImpl('maximizar', String(cand[0].x.Id))
      return r.ok ? { ok: true, detalle: `Maximizada: ${cand[0].x.MainWindowTitle}` + (r.al_frente ? '' : ' (Windows no me dejó ponerla delante)') } : { ok: false, detalle: 'No pude maximizarla' }
    }
    case 'minimizar': case 'restaurar': case 'colocar': { // 0.9.18.3: tamaño normal, minimizar y ponerla a un lado
      const q = norm(a.ventana || a.nombre)
      const v = lista(await psImpl('ventanas'))
      const cand = v.map(x => ({ x, s: norm(x.ProcessName) === q ? 3 : norm(x.ProcessName).includes(q) ? 2 : norm(x.MainWindowTitle).includes(q) ? 1 : 0 }))
        .filter(c => c.s > 0).sort((p, r) => r.s - p.s)
      if (!cand.length) return { ok: false, detalle: `No veo abierta ninguna ventana de «${a.ventana || a.nombre}»` }
      const w = cand[0].x
      if (c.accion === 'minimizar') { await psImpl('ventana_modo', `${w.Id}|6`); return { ok: true, detalle: `Minimizada: ${w.MainWindowTitle}` } }
      await psImpl('ventana_modo', `${w.Id}|9`)
      if (c.accion === 'restaurar') return { ok: true, detalle: `Tamaño normal (sin maximizar): ${w.MainWindowTitle}` }
      const lado = norm(a.lado || 'izquierda'), tecla = { izquierda: 0x25, derecha: 0x27, arriba: 0x26, abajo: 0x28 }[lado]
      if (!tecla) return { ok: false, detalle: 'lado = izquierda, derecha, arriba o abajo' }
      const r = await psImpl('teclas_en', `${w.Id}|${[VK.win, tecla].join(',')}`) // Win+flecha: la mitad de la pantalla
      return r.ok ? { ok: true, detalle: `Puesta a la ${lado}: ${w.MainWindowTitle}` } : { ok: false, detalle: r.detalle || 'No pude ponerla delante' }
    }
    case 'navegar': { // 0.9.18.3: ir a una dirección EN LA PESTAÑA de una web que ya tiene abierta (si no, en una nueva)
      let url = String(a.url || '').trim()
      if (!/^https?:\/\/\S+$/.test(url)) return { ok: false, detalle: 'Dirección web no válida' }
      if (a.ventana) {
        const r = await ejecutar({ accion: 'ir_a_pestana', args: { ventana: a.ventana } }, log)
        if (r.ok) {
          const w = lista(await psImpl('ventanas')).find(x => esNavegador(x.ProcessName) && norm(x.MainWindowTitle).includes(norm(a.ventana)))
          if (w) {
            const antes = clipboard.readText(); clipboard.writeText(url)
            const k = await psImpl('teclas_en', `${w.Id}|${[VK.ctrl, 0x4C].join(',')}`) // Ctrl+L: barra de direcciones
            if (k.ok) {
              await psImpl('teclas_en', `${w.Id}|${[VK.ctrl, 0x56].join(',')}`); await psImpl('teclas_en', `${w.Id}|${VK.enter}`)
              setTimeout(() => clipboard.writeText(antes), 1200)
              return { ok: true, detalle: `Abierto en la misma pestaña: ${url}` }
            }
            setTimeout(() => clipboard.writeText(antes), 200)
          }
        }
      }
      await shell.openExternal(url); return { ok: true, detalle: 'Abierto en una pestaña nueva: ' + url }
    }
    case 'cerrar_pestana': { // SOLO la pestaña: se pone delante la ventana del navegador cuyo título la contiene y Ctrl+W
      const q = norm(a.ventana || a.nombre)
      const v = lista(await psImpl('ventanas')).filter(x => esNavegador(x.ProcessName) && norm(x.MainWindowTitle).includes(q))
      if (!v.length) return { ok: false, detalle: `No veo ninguna pestaña activa con «${a.ventana || a.nombre}» en el título (el navegador solo enseña la pestaña que está a la vista).` }
      if (v.length > 1) return { ok: false, detalle: '¿Cuál de estas?', datos: { opciones: v.map(x => x.MainWindowTitle) } }
      const antes = v[0].MainWindowTitle
      for (let intento = 1; intento <= 2; intento++) {
        const r = await psImpl('teclas_en', `${v[0].Id}|${[VK.ctrl, 0x57].join(',')}`)
        if (!r.ok) return { ok: false, detalle: (r.detalle || 'No pude ponerla delante') + '; no he cerrado nada por si acaso.' }
        await new Promise(z => setTimeout(z, 350))
        const t = await psImpl('titulo', String(v[0].Id)).catch(() => ({ titulo: '' }))
        if (t.titulo !== antes) { log?.(`pc: cerrada la pestaña ${antes}`); return { ok: true, detalle: `Cerrada la pestaña «${antes}» (el navegador sigue abierto; ahora delante: «${t.titulo || '—'}»)` } }
      }
      return { ok: false, detalle: `He pulsado Ctrl+W dos veces pero la pestaña «${antes}» sigue ahí; no insisto.` }
    }
    case 'ir_a_pestana': { // 0.9.18.2: recorre las pestañas (Ctrl+Tab) de cada ventana de navegador leyendo el título hasta dar con la buscada
      const q = norm(a.ventana || a.nombre)
      if (!q) return { ok: false, detalle: 'Falta qué pestaña' }
      const navs = lista(await psImpl('ventanas')).filter(x => esNavegador(x.ProcessName))
      if (!navs.length) return { ok: false, detalle: 'No hay ningún navegador abierto' }
      for (const w of navs) {
        if (norm(w.MainWindowTitle).includes(q)) { await psImpl('enfocar', String(w.Id)); return { ok: true, detalle: `Ya estaba: «${w.MainWindowTitle}»` } }
        const vistos = new Set([w.MainWindowTitle])
        for (let i = 0; i < 40; i++) {
          const r = await psImpl('teclas_en', `${w.Id}|${[VK.ctrl, 0x09].join(',')}`)
          if (!r.ok) break
          await new Promise(z => setTimeout(z, 160))
          const t = (await psImpl('titulo', String(w.Id)).catch(() => ({}))).titulo || ''
          if (norm(t).includes(q)) return { ok: true, detalle: `Delante la pestaña «${t}»` }
          if (vistos.has(t) && i > 0 && t === w.MainWindowTitle) break // vuelta completa
          vistos.add(t)
        }
      }
      return { ok: false, detalle: `No hay ninguna pestaña abierta con «${a.ventana || a.nombre}» en el título`, datos: { no_encontrada: true } }
    }
    case 'cerrar_app': { // 0.9.17: SOLO por nombre de programa. Nunca se cierra un navegador porque una pestaña se llame parecido.
      const q = norm(a.nombre)
      const todas = lista(await psImpl('ventanas'))
      const v = todas.filter(x => { const pn = norm(x.ProcessName); return pn === q || pn.includes(q) || q.split(' ')[0] === pn })
      if (!v.length) {
        const porTitulo = todas.filter(x => norm(x.MainWindowTitle).includes(q))
        const nav = porTitulo.find(x => esNavegador(x.ProcessName))
        if (nav) return { ok: false, detalle: `«${a.nombre}» es una pestaña de ${nav.ProcessName}, no un programa. No cierro el navegador: para cerrar solo esa pestaña usa cerrar_pestana.` }
        if (porTitulo.length) return { ok: false, detalle: `Ningún programa se llama «${a.nombre}»; solo coincide el título de estas ventanas. ¿Cuál?`, datos: { opciones: porTitulo.map(x => `${x.ProcessName}: ${x.MainWindowTitle}`) } }
      }
      const procesos = [...new Set(v.map(x => x.ProcessName))]
      if (!procesos.length) return { ok: false, detalle: `No veo abierta ninguna ventana de «${a.nombre}».` }
      if (procesos.length > 1) return { ok: false, detalle: '¿Cuál de estas?', datos: { opciones: procesos } }
      const r = await psImpl('cerrar', procesos[0]); log?.(`pc: cierro ${procesos[0]}${r.forzado ? ' (a la fuerza)' : ''}`)
      return { ok: !!r.ok, detalle: r.ok ? (r.forzado ? `Cerrado: ${procesos[0]} (no obedecía al cerrarlo por las buenas, así que lo he cerrado a la fuerza)` : `Cerrado: ${procesos[0]}`) : (r.detalle || 'No se pudo cerrar') }
    }
    case 'ver_pantalla': { // 0.9.18: captura de la pantalla donde está el ratón (JPEG ≤1920 px); el servidor la guarda 24 h
      const { desktopCapturer, screen } = require('electron')
      const pt = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(pt)
      const ancho = Math.min(1920, Math.round(d.size.width * (d.scaleFactor || 1)))
      const alto = Math.round(ancho * d.size.height / d.size.width)
      const fuentes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: ancho, height: alto } })
      const f = fuentes.find(x => String(x.display_id) === String(d.id)) || fuentes[0]
      if (!f || f.thumbnail.isEmpty()) return { ok: false, detalle: 'Windows no me ha dejado hacer la captura' }
      const jpg = f.thumbnail.toJPEG(72); const tam = f.thumbnail.getSize()
      log?.(`pc: captura de pantalla ${tam.width}x${tam.height} (${Math.round(jpg.length / 1024)} KB)`)
      return { ok: true, detalle: `Captura de la pantalla ${fuentes.length > 1 ? `donde está el ratón (de ${fuentes.length})` : ''} ${tam.width}x${tam.height}`.replace(/\s+/g, ' '), imagen_jpg_b64: jpg.toString('base64') }
    }
    case 'estado_pc': {
      const e = await psImpl('estado_pc', '', 30000)
      const g = e.gpu ? `; gráfica ${e.gpu.nombre} al ${e.gpu.uso} % y ${e.gpu.temp_c} °C` : ''
      return { ok: true, detalle: `Procesador al ${e.cpu} %, memoria ${e.ram_usada_gb} de ${e.ram_total_gb} GB${g}; encendido hace ${e.encendido_h} h`, datos: e }
    }
    case 'buscar_archivo': {
      const q = String(a.busqueda || a.nombre || '').trim(); if (!q) return { ok: false, detalle: 'Falta qué buscar' }
      const r = await psImpl('buscar_archivo', q, 20000)
      if (r.falta) return { ok: false, detalle: 'Falta instalar Everything (voidtools.com) con su programa es.exe para buscar archivos al instante' }
      const l = lista(r.archivos).filter(Boolean)
      return { ok: true, detalle: l.length ? `${l.length} archivos (los más recientes primero)` : 'No he encontrado ningún archivo con eso', datos: { archivos: l } }
    }
    case 'abrir_archivo': {
      const p = String(a.ruta || '').trim(); let ok = false; try { ok = fs.statSync(p).isFile() || fs.statSync(p).isDirectory() } catch { /* no existe */ }
      if (!ok) return { ok: false, detalle: 'No existe: ' + p }
      const err = await shell.openPath(p); return err ? { ok: false, detalle: err } : { ok: true, detalle: 'Abierto: ' + p }
    }
    case 'volumen_app': { // nivel 0-100, o subir/bajar «pasos» %, o silenciar/activar
      const prog = String(a.programa || a.nombre || '').trim().replace(/\.exe$/i, '') + '.exe'
      if (prog === '.exe') return { ok: false, detalle: 'Falta el programa (Spotify, Discord, el juego…)' }
      let orden, valor = ''
      if (a.nivel != null) { orden = 'SetVolume'; valor = String(Math.max(0, Math.min(100, Number(a.nivel)))) }
      else if ((a.subaccion || a.accion) === 'silenciar') orden = 'Mute'
      else if ((a.subaccion || a.accion) === 'activar') orden = 'Unmute'
      else { orden = 'ChangeVolume'; valor = String(((a.subaccion || a.accion) === 'bajar' ? -1 : 1) * Math.max(1, Math.min(100, Number(a.pasos) || 20))) }
      const r = await psImpl('volumen_app', `${prog}|${orden}|${valor}`)
      if (r.falta) return { ok: false, detalle: 'Falta svcl.exe (SoundVolumeCommandLine de NirSoft) en %USERPROFILE%\\.local\\bin' }
      return { ok: true, detalle: `Volumen de ${prog}: ${orden === 'SetVolume' ? valor + ' %' : orden === 'Mute' ? 'silenciado' : orden === 'Unmute' ? 'activado' : (Number(valor) > 0 ? '+' : '') + valor + ' %'}` }
    }
    case 'clip': { // 0.9.20: Medal guarda un clip con su atajo (por defecto F8; se puede pasar otro en «teclas»)
      await psImpl('teclas', teclasDe(a.teclas || 'f8').join(',')); return { ok: true, detalle: `Clip: pulsado ${a.teclas || 'F8'} (atajo de Medal)` }
    }
    case 'dispositivos': {
      const d = lista(await psImpl('dispositivos')).filter(Boolean)
      return { ok: true, detalle: `${d.length} dispositivos de audio`, datos: { dispositivos: d } }
    }
    case 'bloquear': { await psImpl('bloquear'); return { ok: true, detalle: 'PC bloqueado' } }
    case 'juegos': { // 1.1: biblioteca de las 5 tiendas
      const b = await biblioteca(!!a.forzar)
      const porTienda = {}; for (const j of b) porTienda[j.tienda] = (porTienda[j.tienda] || 0) + 1
      return { ok: true, detalle: `${b.length} juegos instalados (${Object.entries(porTienda).map(([t, n]) => `${TIENDAS[t] || t} ${n}`).join(', ')})`,
        datos: { juegos: b.map(j => ({ nombre: j.nombre, tienda: TIENDAS[j.tienda] || j.tienda, ...(j.actualizar ? { actualizacion_pendiente: true } : {}) })) } }
    }
    case 'abrir_juego': {
      const q = norm(a.nombre); if (!q) return { ok: false, detalle: 'Falta el nombre del juego' }
      let r = await buscarJuego(q)
      if (!r.length) { r = await buscarJuego(q, true) } // quizá se ha instalado hace poco: se vuelve a leer la lista
      if (!r.length) return { ok: false, detalle: `No tengo «${a.nombre}» entre tus juegos instalados de Steam, Epic, Ubisoft, EA y Xbox.` }
      const mejor = r[0], segunda = r.find(x => norm(x.j.nombre) !== norm(mejor.j.nombre))
      if (!(mejor.s === 100 || !segunda || (mejor.s >= 65 && mejor.s - segunda.s >= 15))) return { ok: false, detalle: '¿Cuál de estos?', datos: { opciones: r.slice(0, 8).map(x => `${x.j.nombre} (${TIENDAS[x.j.tienda]})`) } }
      const j = mejor.j
      if (j.lanzar.startsWith('aumid:')) await psImpl('abrir', j.lanzar.slice(6))
      else if (j.lanzar.startsWith('app:')) { // EA: por el menú Inicio
        const ap = await buscarApp(j.lanzar.slice(4))
        if (!ap.length) return { ok: false, detalle: `${j.nombre} está instalado, pero no lo encuentro en el menú Inicio para abrirlo. Ábrelo desde la app de EA.` }
        await psImpl('abrir', ap[0].a.AppID)
      } else { const x = await psImpl('lanzar_uri', j.lanzar); if (!x.ok) return { ok: false, detalle: x.detalle || 'No se pudo abrir' } }
      log?.(`pc: abro el juego ${j.nombre} (${j.tienda})`)
      return { ok: true, detalle: `Abriendo ${j.nombre} (${TIENDAS[j.tienda]}). Tarda un poco en salir.` }
    }
    case 'instalar_juego': { // 1.2: Epic (lo comprado) y Steam por su dirección oficial; Ubisoft, Xbox y EA con las manos
      const q = limpiaQ(a.nombre); if (!q) return { ok: false, detalle: 'Falta el nombre del juego' }
      const t = String(a.tienda || '').toLowerCase()
      const ya = elegir(await biblioteca(true), j => j.nombre, q)
      if (ya.uno && (!t || ya.uno.tienda === t)) return { ok: false, detalle: `${ya.uno.nombre} ya está instalado (${TIENDAS[ya.uno.tienda]}). Para jugar: abrir_juego.` }
      // 1) qué juego y de qué tienda (sin instalar nada todavía)
      let plan = null
      if (!t || t === 'epic') {
        const r = await psImpl('epic_propios', '', 40000).catch(() => ({}))
        const e = elegir(lista(r.juegos).filter(Boolean), j => j.nombre, q)
        if (e.opciones) return { ok: false, detalle: '¿Cuál de estos (Epic)?', datos: { opciones: e.opciones.map(j => j.nombre) } }
        if (e.uno) plan = { tienda: 'epic', nombre: e.uno.nombre, uri: e.uno.instalar }
        else if (t === 'epic') return { ok: false, detalle: `No veo «${a.nombre}» entre los juegos que tiene en Epic.` }
      }
      if (!plan && (!t || t === 'steam')) {
        const e = elegir(lista(a.steam).filter(Boolean), j => j.nombre, q)
        if (e.opciones) return { ok: false, detalle: '¿Cuál de estos (Steam)?', datos: { opciones: e.opciones.map(j => j.nombre) } }
        if (e.uno) plan = { tienda: 'steam', nombre: e.uno.nombre, uri: 'steam://install/' + e.uno.appid }
        else if (t === 'steam') return { ok: false, detalle: `Steam no encuentra «${a.nombre}».` }
      }
      if (!plan && ['ubisoft', 'xbox', 'ea'].includes(t)) plan = { tienda: t, nombre: a.nombre, manos: true }
      if (!plan) return { ok: false, detalle: `No encuentro «${a.nombre}» entre sus juegos de Epic ni en Steam. Pregúntale de qué tienda es (Xbox, Ubisoft o EA) y repite con tienda.` }
      // 2) ¿en qué disco? (1.2.1, Tony). Sin disco no se instala nada: se devuelve el espacio de cada uno para preguntárselo.
      const discos = lista(await psImpl('discos').catch(() => [])).filter(Boolean)
      const espacio = discos.map(d => `${d.unidad} ${d.libre_gb} GB libres`).join(', ')
      const disco = String(a.disco || '').trim().toUpperCase().replace(/[:\\/ ]+$/, '').slice(0, 1)
      if (!disco) return { ok: false, preguntar_disco: true, detalle: `Encontrado: ${plan.nombre} (${TIENDAS[plan.tienda]}). Antes de instalar, pregúntale si lo instala y en qué disco: ${espacio}. Luego vuelve a llamar con disco (la letra) y confirmado=true.`, datos: { discos } }
      const dd = discos.find(d => String(d.unidad).toUpperCase().startsWith(disco))
      if (!dd) return { ok: false, detalle: `No tiene disco ${disco}:. Discos: ${espacio}.` }
      // 3) instalar
      bibCache = null; log?.(`pc: instalar ${plan.nombre} (${plan.tienda}) en ${disco}:`)
      const elegirDisco = `En la ventana de instalación que se abre, elige el disco ${disco}: (${dd.libre_gb} GB libres) con tus manos (herramientas mcp__windows__, skill usar-el-pc-como-una-persona)`
      if (plan.manos) {
        if (!(await abrirLanzador(plan.tienda))) return { ok: false, detalle: `No encuentro la app de ${TIENDAS[plan.tienda]} en el menú Inicio.` }
        return { ok: true, manos: true, detalle: `He abierto ${LANZADORES[plan.tienda]}. ${MANOS}busca «${plan.nombre}» en su biblioteca, pulsa Instalar y, donde pregunte dónde, elige el disco ${disco}: (${dd.libre_gb} GB libres).` }
      }
      await psImpl('lanzar_uri', plan.uri)
      if (plan.tienda === 'epic') return { ok: true, manos: true, detalle: `Epic abre la instalación de ${plan.nombre}. ${elegirDisco}: en «Ubicación de instalación» pulsa «Examinar» y pon una carpeta de ese disco (p. ej. ${disco}:\\Epic Games), y pulsa Instalar.` }
      return { ok: true, manos: true, detalle: `Steam abre la ventana de instalación de ${plan.nombre} (si no lo tiene comprado, abre su página de la tienda: díselo y no sigas). ${elegirDisco}: en el desplegable «Elegir ubicación de instalación» escoge la biblioteca de ${disco}: (si no hay, «Añadir nueva unidad…» o «Crear nueva carpeta de biblioteca» en ${disco}:), y pulsa Instalar.` }
    }
    case 'desinstalar_juego': { // 1.2: Steam y Ubisoft por su dirección oficial (piden confirmar en su ventana), Xbox desde Windows, Epic y EA con las manos
      const e = elegir(await biblioteca(true), j => j.nombre, limpiaQ(a.nombre))
      if (e.opciones) return { ok: false, detalle: '¿Cuál de estos?', datos: { opciones: e.opciones.map(j => `${j.nombre} (${TIENDAS[j.tienda]})`) } }
      if (!e.uno) return { ok: false, detalle: `No tengo «${a.nombre}» instalado.` }
      const j = e.uno
      if ((await juegosAbiertos()).some(x => x.juego === j.nombre)) return { ok: false, detalle: `${j.nombre} está abierto: hay que cerrarlo antes de desinstalarlo.` }
      if (!j.id && ['steam', 'ubisoft', 'xbox'].includes(j.tienda)) return { ok: false, detalle: `No sé el número de ${j.nombre} en ${TIENDAS[j.tienda]}: ${MANOS}desinstálalo desde su tienda.` }
      bibCache = null; log?.(`pc: desinstalar ${j.nombre} (${j.tienda})`)
      if (j.tienda === 'steam') { await psImpl('lanzar_uri', 'steam://uninstall/' + j.id); return { ok: true, detalle: `Steam pide confirmar la desinstalación de ${j.nombre} en su ventana.` } }
      if (j.tienda === 'ubisoft') { await psImpl('lanzar_uri', 'uplay://uninstall/' + j.id); return { ok: true, detalle: `Ubisoft Connect pide confirmar la desinstalación de ${j.nombre}. Si no sale su ventana: ${MANOS}en Ubisoft Connect, el juego → Propiedades → Desinstalar.` } }
      if (j.tienda === 'xbox') { const r = await psImpl('quitar_xbox', j.id); return r.ok ? { ok: true, detalle: `Desinstalando ${j.nombre} (Xbox). Tarda un par de minutos y no necesita nada más.` } : { ok: false, detalle: r.detalle || 'No se pudo desinstalar' } }
      if (!(await abrirLanzador(j.tienda))) return { ok: false, detalle: `No encuentro la app de ${TIENDAS[j.tienda]}.` }
      return { ok: true, manos: true, detalle: `He abierto ${LANZADORES[j.tienda]}. ${MANOS}en su biblioteca, ${j.nombre} → los tres puntos (…) → Desinstalar, y confirma.` }
    }
    case 'rendimiento': { // 1.3: ¿a cuántos FPS voy?, temperaturas, uso y ping, ahora mismo
      const [s, p] = await Promise.all([sensores(), ping()])
      if (!s) return { ok: false, detalle: 'No puedo leer las mediciones: hace falta MSI Afterburner abierto (y RivaTuner Statistics Server para los FPS).', datos: { ping: p } }
      const k = Object.assign({}, s, { ping_ms: p.perdido ? null : p.ms, ping_perdido: !!p.perdido })
      const f = (v, u) => v == null ? null : `${Math.round(v)}${u}`
      const txt = [k.fps != null && `${f(k.fps, '')} FPS`, k.gpu_c != null && `gráfica a ${f(k.gpu_c, ' °C')}${k.gpu_uso != null ? ' y al ' + f(k.gpu_uso, ' %') : ''}`, k.cpu_c != null && `procesador a ${f(k.cpu_c, ' °C')}`, k.cpu_uso != null && `procesador al ${f(k.cpu_uso, ' %')}`, p.perdido ? 'sin conexión a internet' : p.ms != null && `ping ${p.ms} ms`].filter(Boolean).join(', ')
      return { ok: true, detalle: txt || 'Afterburner no da datos todavía', datos: k }
    }
    case 'cerrar_juego': { // cierra el juego abierto (o el que se nombre, si hay varios); primero por las buenas
      const js = await juegosAbiertos()
      if (!js.length) return { ok: false, detalle: 'No veo ningún juego abierto' }
      const q = norm(a.nombre)
      const cand = q ? js.filter(x => [x.juego, x.nombre, x.titulo].some(t => norm(t).includes(q))) : js
      const nombres = [...new Set(cand.map(x => x.nombre))]
      if (!nombres.length) return { ok: false, detalle: '¿Cuál de estos?', datos: { opciones: js.map(x => x.juego || x.nombre) } }
      if (nombres.length > 1) return { ok: false, detalle: '¿Cuál de estos?', datos: { opciones: [...new Set(cand.map(x => x.juego || x.nombre))] } }
      const r = await psImpl('cerrar', nombres[0]); log?.(`pc: cierro el juego ${nombres[0]}${r.forzado ? ' (a la fuerza)' : ''}`)
      return { ok: !!r.ok, detalle: r.ok ? `Cerrado: ${cand[0].juego || nombres[0]}${r.forzado ? ' (a la fuerza: no respondía)' : ''}` : (r.detalle || 'No se pudo cerrar') }
    }
    default: return { ok: false, detalle: 'Acción desconocida: ' + c.accion }
  }
}
// 0.9.18.2: ¿qué juegos hay abiertos? (por la carpeta donde están instalados)
const RUTAS_JUEGO = [/\\XboxGames\\/i, /\\Epic Games\\/i, /\\EA Games\\/i, /\\Electronic Arts\\/i, /\\Origin Games\\/i,
  /\\steamapps\\common\\/i, /\\Riot Games\\/i, /\\Ubisoft Game Launcher\\games\\/i, /\\GOG Galaxy\\Games\\/i, /\\Battle\.net\\(?!Battle)/i]
// 1.6.8: fuera también las capas y servicios que acompañan a las tiendas y arrancan solos (EOSOverlayRenderer de Epic contaba como «partida»
// y dejaba el PC siempre en modo juego). Un juego es el programa que se juega, no lo que lo rodea.
const NO_JUEGO = /(launcher|crashreport|crashhandler|easyanticheat|eac_|unitycrash|helper|update|install|redist|vc_redist|dxsetup|overlay|webhelper|bootstrap|service|socialclub|uplay|ubisoftconnect|eadesktop|origin$|steam$|galaxy|battle\.net)/i
// 1.1: también cuenta como juego lo que se ejecuta desde la carpeta de un juego de la biblioteca (instalados en otra ruta),
// y se le pone el nombre bonito de la tienda («Forza Horizon 5», no «ForzaHorizon5»).
async function juegosAbiertos() {
  const p = lista(await psImpl('procesos'))
  let bib = []; try { bib = await biblioteca() } catch { /* sin biblioteca: solo por las rutas conocidas */ }
  const deBib = ruta => bib.find(j => j.carpeta && ruta.toLowerCase().startsWith(String(j.carpeta).toLowerCase().replace(/[\\/]+$/, '') + '\\'))
  return p.filter(x => x && x.Path && !NO_JUEGO.test(x.ProcessName || '') && (RUTAS_JUEGO.some(r => r.test(x.Path)) || deBib(x.Path)))
    .map(x => { const j = deBib(x.Path); return { pid: x.Id, nombre: x.ProcessName, titulo: x.MainWindowTitle || '', ruta: x.Path, juego: j ? j.nombre : '', tienda: j ? j.tienda : '' } })
}

// ---------------------------------------------------------------- 1.1: biblioteca de juegos (Steam, Epic, Ubisoft, EA, Xbox)
const TIENDAS = { steam: 'Steam', epic: 'Epic', ubisoft: 'Ubisoft', ea: 'EA', xbox: 'Xbox' }
let bibCache = null, bibT = 0, bibProm = null
async function biblioteca(forzar = false) {
  if (!forzar && bibCache && Date.now() - bibT < 15 * 60000) return bibCache
  if (!bibProm) bibProm = psImpl('biblioteca', '', 60000).then(r => {
    bibCache = lista(r.juegos).filter(j => j && j.nombre && j.lanzar)
      .filter((j, i, t) => t.findIndex(k => k.tienda === j.tienda && norm(k.nombre) === norm(j.nombre)) === i)
    bibT = Date.now(); return bibCache
  }).finally(() => { bibProm = null })
  return bibProm
}
function limpiaQ(q) {
  q = norm(q).replace(/^(el|la|los|las|un|una|al|del|a|juego|juego de) /, '').trim() // «abre el gta», «ponme la fifa»
  return APODOS[q] || q.replace(/^(\S+)/, w => APODOS[w] || w)                      // «r6», «el cod», «la fifa»
}
function puntJuego(nombre, q) { // q ya limpia (limpiaQ)
  const qs = romanos(q).replace(/ /g, ''), sg = siglas(nombre)
  return Math.max(puntuar(nombre, q), puntuar(romanos(nombre), romanos(q)), sg === qs ? 70 : 0, qs.length >= 3 && sg.startsWith(qs) ? 60 : 0)
}
function elegir(lst, nombreDe, q) { // → { uno } si está claro, { opciones } si hay varios parecidos, {} si nada
  const r = lst.map(x => ({ x, s: puntJuego(nombreDe(x), q) })).filter(y => y.s >= 55).sort((y, z) => z.s - y.s || nombreDe(y.x).length - nombreDe(z.x).length)
  if (!r.length) return {}
  const seg = r.find(y => norm(nombreDe(y.x)) !== norm(nombreDe(r[0].x)))
  if (r[0].s === 100 || !seg || (r[0].s >= 65 && r[0].s - seg.s >= 15)) return { uno: r[0].x }
  return { opciones: r.slice(0, 8).map(y => y.x) }
}
const LANZADORES = { steam: 'Steam', epic: 'Epic Games Launcher', ubisoft: 'Ubisoft Connect', ea: 'EA', xbox: 'Xbox' }
const NOMBRES_LANZADOR = { steam: ['steam'], epic: ['epic games launcher', 'epic games'], ubisoft: ['ubisoft connect', 'uplay'], ea: ['ea', 'ea app', 'ea desktop'], xbox: ['xbox'] }
async function abrirLanzador(tienda) { // solo con el nombre EXACTO de la tienda (buscar «EA» no debe abrir «EA SPORTS FC»)
  const ap = (await listarApps()).find(x => NOMBRES_LANZADOR[tienda].includes(norm(x.Name)))
  if (!ap) return false
  await psImpl('abrir', ap.AppID); return true
}
const MANOS = 'Sigue tú con tus manos (herramientas mcp__windows__, skill usar-el-pc-como-una-persona): '
async function buscarJuego(q, forzar = false) {
  q = limpiaQ(q)
  return (await biblioteca(forzar)).map(j => ({ j, s: puntJuego(j.nombre, q) }))
    .filter(x => x.s > 0).sort((x, y) => y.s - x.s || x.j.nombre.length - y.j.nombre.length)
}
// 1.1: MODO JUEGO. Al empezar: el juego con prioridad alta, la app de Jarvis y Discord un punto por encima de lo normal
// (para que la voz y las llamadas no se corten), plan de energía de alto rendimiento y, si existen, el perfil de juego de
// MSI Afterburner (perfiles que crea Tony; Jarvis solo cambia de uno a otro). Al acabar, todo como estaba.
// Devuelve lo que hay que recordar para deshacerlo (se guarda en disco por si la app se cierra a mitad de partida).
const VOZ = /^(discord|jarvis hud)$/i
async function modoJuego(activar, juegos = [], estado = {}, perfiles = {}) {
  const procs = lista(await psImpl('procesos')).filter(Boolean)
  const res = { ...estado, hecho: [] }
  if (activar) {
    const pares = juegos.map(j => `${j.pid}:High`).concat(procs.filter(p => VOZ.test(p.ProcessName)).map(p => `${p.Id}:AboveNormal`))
    if (pares.length) { const r = await psImpl('prioridad', pares.join(',')).catch(() => ({})); res.hecho.push(`prioridad (${lista(r.cambiados).length})`) }
    if (!res.plan) {
      const e = await psImpl('energia', 'alto').catch(() => ({}))
      if (e.ok) { res.plan = e.antes; res.hecho.push('alto rendimiento') }
    }
    if (perfiles.juego) { const r = await psImpl('afterburner', String(perfiles.juego)).catch(() => ({})); res.hecho.push(r.ok ? `Afterburner perfil ${perfiles.juego}` : 'Afterburner sin preparar') }
  } else {
    const pares = procs.filter(p => VOZ.test(p.ProcessName)).map(p => `${p.Id}:Normal`)
    if (pares.length) await psImpl('prioridad', pares.join(',')).catch(() => {})
    if (res.plan) { await psImpl('energia', res.plan).catch(() => {}); res.hecho.push('plan de energía de antes'); res.plan = null }
    if (perfiles.normal) { const r = await psImpl('afterburner', String(perfiles.normal)).catch(() => ({})); if (r.ok) res.hecho.push(`Afterburner perfil ${perfiles.normal}`) }
  }
  return res
}
// 1.3: lecturas de Afterburner con nombres fijos (cada versión los llama algo distinto: se buscan por patrón)
const SENSORES = { gpu_c: /^GPU\d* temperature$/i, gpu_uso: /^GPU\d* usage$/i, cpu_c: /^CPU temperature$/i, cpu_uso: /^CPU usage$/i,
  fps: /^Framerate$/i, frametime: /^Frametime$/i, vram_mb: /^Memory usage$/i, gpu_w: /^(GPU\d* )?Power$/i, ram_mb: /^RAM usage$/i }
async function sensores() {
  const r = await psImpl('sensores', '', 15000).catch(() => ({}))
  if (!r || !r.ok) return null
  const out = {}
  for (const d of lista(r.datos)) for (const [k, re] of Object.entries(SENSORES)) if (out[k] == null && re.test(String(d.n || '').trim())) out[k] = Number(d.v)
  return out
}
const ping = () => psImpl('ping', '', 15000).catch(() => ({}))
const lanzarTarea = n => psImpl('lanzar_tarea', n, 15000).catch(e => ({ ok: false, detalle: e.message }))   // 1.4
const pantallaCompleta = () => psImpl('pantalla_completa', '', 8000).catch(() => ({}))   // 1.4
const osd = texto => psImpl('osd', String(texto || '').slice(0, 900), 8000).catch(e => ({ ok: false, detalle: e.message }))
const steamId = () => psImpl('steamid', '', 15000).then(r => (r && r.steamid) || '').catch(() => '')
async function prioridadAlta(pids) { if (pids.length) await psImpl('prioridad', pids.map(p => `${p}:High`).join(',')).catch(() => {}) }
// «Grand Theft Auto V» → gta5 (los números romanos cuentan como números), «Forza Horizon 5» → fh5
const ROMANOS = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' }
const romanos = t => norm(t).split(' ').map(w => ROMANOS[w] || w).join(' ')
const siglas = n => romanos(n).split(' ').filter(Boolean).map(w => /^\d+$/.test(w) ? w : w[0]).join('')
// Apodos de siempre (se cambia lo que dice Tony por un trozo del nombre de verdad)
const APODOS = { r6: 'rainbow six', cod: 'call of duty', lol: 'league of legends', cs: 'counter strike', cs2: 'counter strike 2', csgo: 'counter strike',
  fifa: 'fc', fc: 'fc', rl: 'rocket league', fh5: 'forza horizon 5', fh4: 'forza horizon 4', rdr2: 'red dead redemption 2', ac: 'assassin s creed', bf: 'battlefield', apex: 'apex legends', wz: 'warzone' }

module.exports = { ejecutar, calentar, parar, juegosAbiertos, biblioteca, modoJuego, prioridadAlta, sensores, ping, steamId, pantallaCompleta, osd, lanzarTarea, _teclasDe: teclasDe, _gestosDe: gestosDe, _hastaDe: hastaDe, _zonaDe: zonaDe, _diferenciaDe: diferenciaDe, _psFalso: f => { psImpl = f }, _puntuar: puntuar, _norm: norm, PS1, _setPs: f => { psImpl = f; apps = null; bibCache = null } }
