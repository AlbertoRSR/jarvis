// El actualizador de la app: baja la versión nueva del servidor (comprueba su suma), la descomprime, y deja el cambio a actualizar.ps1, porque la
// app tiene que cerrarse. Todo el rato hay una pantalla con el tanto por ciento, y mientras tanto la app no se puede tocar.
// Los ajustes de la persona (config.json) están en %APPDATA% y no se tocan. Nunca en mitad de una llamada.
'use strict'
const { app, BrowserWindow, Menu, globalShortcut } = require('electron')
const { execFile } = require('node:child_process')
const crypto = require('node:crypto'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path')

// Sin llamadas a .NET ([IO.Path]::…): con el Control inteligente de aplicaciones o en PC de empresa, PowerShell puede ir limitado y no las admite.
const PS1 = String.raw`param([int]$pidViejo, [string]$zip, [string]$dir, [string]$exe, [string]$nombre, [string]$log, [string]$estado, [string]$carga, [string]$hash, [int]$espera = 120)
function L($m) { Add-Content -LiteralPath $log -Value ((Get-Date -Format 's') + ' ' + $m) -Encoding UTF8 }
function F($x) { try { Set-Content -LiteralPath (Join-Path $estado 'fase.txt') -Value $x -Encoding ASCII -ErrorAction Stop } catch { L ('fase: ' + $_) } }
function Cierra { Get-Process -Name $nombre -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 }
# Abre la app y espera a que diga que está en pie (lo escribe ella cuando su ventana ya funciona). Devuelve: bien, cerrada o muda
function Abre {
  $viva = Join-Path $estado 'viva.txt'; Remove-Item -LiteralPath $viva -Force -ErrorAction SilentlyContinue
  $p = $null; try { $p = Start-Process -FilePath (Join-Path $dir $exe) -PassThru -ErrorAction Stop } catch { L ('Windows no deja abrir la app: ' + $_); return 'cerrada' }
  $muerta = 0
  for ($i = 0; $i -lt $espera; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Path -LiteralPath $viva) { return 'bien' }
    if ($p.HasExited) { $muerta++; if ($muerta -gt 6) { return 'cerrada' } }
  }
  if ($p.HasExited) { return 'cerrada' }
  return 'muda'
}
L ('empiezo; PowerShell en modo ' + $ExecutionContext.SessionState.LanguageMode)
F 'cerrando'
if ($carga) { try { Start-Process -FilePath $carga -ErrorAction Stop } catch { L ('sin pantalla de carga: ' + $_) } }
try { Wait-Process -Id $pidViejo -Timeout 40 -ErrorAction SilentlyContinue } catch {}
if (Get-Process -Id $pidViejo -ErrorAction SilentlyContinue) { L 'la app no se cerraba: la cierro a la fuerza'; Stop-Process -Id $pidViejo -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1
if (@(Get-Process -Name $nombre -ErrorAction SilentlyContinue).Count -gt 0) { L 'quedaban procesos de la app: los cierro'; Cierra }
$anterior = $dir + '.anterior'; $tmp = $dir + '.nueva'; $rota = $dir + '.rota'
F 'cambiando'
try {
  if (-not (Test-Path -LiteralPath $tmp)) { Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force }
  $nueva = Get-ChildItem -LiteralPath $tmp -Directory | Select-Object -First 1
  if (-not $nueva -or -not (Test-Path -LiteralPath (Join-Path $nueva.FullName $exe))) { throw 'el paquete no trae la app' }
  if ($hash -and (Get-FileHash -LiteralPath (Join-Path $nueva.FullName $exe) -Algorithm SHA256).Hash -ne $hash) { throw 'el programa no es el que venía en el paquete' }
  if (Test-Path -LiteralPath $anterior) { Remove-Item -LiteralPath $anterior -Recurse -Force -ErrorAction Stop }
  $ok = $false
  for ($i = 0; $i -lt 20 -and -not $ok; $i++) { try { Move-Item -LiteralPath $dir -Destination $anterior -ErrorAction Stop; $ok = $true } catch { if ($i -eq 0) { L ('no puedo apartar la carpeta todavía: ' + $_) }; Cierra } }
  if (-not $ok) { throw 'no pude apartar la versión actual' }
  Move-Item -LiteralPath $nueva.FullName -Destination $dir -ErrorAction Stop
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  L 'instalada la versión nueva'
  Get-ChildItem -LiteralPath (Split-Path -Parent $zip) -Filter 'JarvisHUD-v*.zip' | Where-Object { $_.FullName -ne $zip } | Remove-Item -Force -ErrorAction SilentlyContinue
} catch {
  L ('fallo al instalar: ' + $_)
  if ((-not (Test-Path -LiteralPath $dir)) -and (Test-Path -LiteralPath $anterior)) { Move-Item -LiteralPath $anterior -Destination $dir }
  F 'fallo'; Set-Content -LiteralPath (Join-Path $estado 'limpio.txt') -Value '1' -Encoding ASCII; $r = Abre; L ('abro la que había: ' + $r); exit 1
}
F 'abriendo'; $r = Abre; L ('primer arranque: ' + $r)
if ($r -ne 'bien') {   # lo que haría una persona: cerrarla y volver a abrirla
  F 'repite'; Cierra; Set-Content -LiteralPath (Join-Path $estado 'limpio.txt') -Value '1' -Encoding ASCII; $r = Abre; L ('segundo arranque: ' + $r)
}
if ($r -eq 'cerrada') {
  L 'la versión nueva no se queda abierta: vuelvo a la anterior'; Cierra
  if (Test-Path -LiteralPath $rota) { Remove-Item -LiteralPath $rota -Recurse -Force -ErrorAction SilentlyContinue }
  try { Move-Item -LiteralPath $dir -Destination $rota -ErrorAction Stop; Move-Item -LiteralPath $anterior -Destination $dir -ErrorAction Stop } catch { L ('no pude volver a la anterior: ' + $_) }
  F 'vuelta'; Set-Content -LiteralPath (Join-Path $estado 'limpio.txt') -Value '1' -Encoding ASCII; $r = Abre; L ('abro la anterior: ' + $r); exit 1
}
if ($r -eq 'muda') { L 'está abierta, pero no ha dicho que esté en pie: la dejo'; F 'tarda' } else { L 'la versión nueva funciona'; F 'fin' }
`

const EN = app.getLocale().startsWith('en'), T = (es, en) => EN ? en : es
const huella = async f => { const h = crypto.createHash('sha256'); await new Promise((ok, ko) => fs.createReadStream(f).on('data', d => h.update(d)).on('end', ok).on('error', ko)); return h.digest('hex') }
const existe = f => fs.promises.access(f).then(() => true, () => false)
const espera = ms => new Promise(r => setTimeout(r, ms))
const carpetaEstado = () => path.join(app.getPath('userData'), 'actualizar')

// Lo que depende de Windows, aparte: así se puede probar todo lo demás sin él
const sistema = {
  puede: () => process.platform === 'win32' && app.isPackaged,
  programa: 'Jarvis actualizador.exe',
  async descomprime(zip, a, log) {   // tar.exe (viene con Windows 10/11) tarda segundos; Expand-Archive llegó a tardar 14 minutos
    const corre = (x, args, m) => new Promise((ok, ko) => execFile(x, args, { timeout: m * 60000, windowsHide: true }, e => e ? ko(new Error('no pude descomprimir: ' + e.message.slice(0, 200))) : ok()))
    try { await corre(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', a], 10) } catch (e) {
      log('actualizar: tar falló (' + e.message.slice(0, 120) + '); pruebo con Expand-Archive'); const q = s => "'" + s.replace(/'/g, "''") + "'"
      await corre('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath ${q(zip)} -DestinationPath ${q(a)} -Force`], 20)
    }
  },
  // Lo crea WINDOWS (WMI), no esta app: como hijo nuestro, Windows lo mataba al cerrarnos y la actualización se quedaba a medias.
  lanza(ps1, args) {
    const q = s => "'" + String(s).replace(/'/g, "''") + "'", c = `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${ps1}" ` + args.map(x => typeof x === 'number' ? x : `"${x}"`).join(' ')
    return new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$c = ${q(c)}; try { $si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $c; ProcessStartupInformation = $si } -ErrorAction Stop } catch { $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $c } }; "$($r.ReturnValue) $($r.ProcessId)"`],
    { timeout: 45000, windowsHide: true }, (e, out) => ok(e ? 'error ' + e.message.slice(0, 120) : String(out || '').trim())))
  }
}

// c: { win(), tray(), menu(), bridge, log, cfg, guarda(), icono(), cerrarAyudas(), marcarBien(), hablando(), masNueva(a, b), oido(si), atajos(), fallo(donde, que) }
function crear(c) {
  let carga = null, bloqueo = null, alPulsar = null, enMarcha = false, siguiendo = false
  // ---- la pantalla de carga
  async function abre(x) {
    if (!carga || carga.isDestroyed()) {
      const w = carga = new BrowserWindow({ width: 460, height: 330, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, show: false, backgroundColor: '#04080d', title: 'Jarvis', icon: c.icono(),
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } })
      w.webContents.setWindowOpenHandler(() => { const f = alPulsar; alPulsar = null; if (f) setImmediate(f); return { action: 'deny' } })
      w.on('close', e => { if (bloqueo) e.preventDefault() })   // Alt+F4 a mitad: no
      await w.loadFile(path.join(__dirname, 'carga', 'carga.html')); if (w.isDestroyed()) return; w.show()
    }
    pon(x)
  }
  const pon = x => { if (carga && !carga.isDestroyed()) carga.webContents.executeJavaScript('pon(' + JSON.stringify(x) + ')').catch(() => {}) }
  function quita() { const w = carga; carga = null; alPulsar = null; if (w && !w.isDestroyed()) w.destroy() }
  // ---- que no se pueda tocar la app: se esconden sus ventanas, y el icono, los atajos y las órdenes no hacen nada
  function bloquea() {
    if (bloqueo) return
    const win = c.win(), vistas = BrowserWindow.getAllWindows().filter(w => w !== carga && w.isVisible()); bloqueo = { vistas, show: win.show }
    vistas.forEach(w => w.hide()); win.show = () => { if (carga && !carga.isDestroyed()) carga.focus() }
    c.oido(false); globalShortcut.unregisterAll()
    c.tray()?.setContextMenu(Menu.buildFromTemplate([{ label: T('Actualizando Jarvis…', 'Updating Jarvis…'), enabled: false }]))
  }
  function desbloquea() {
    if (!bloqueo) return
    const { vistas, show } = bloqueo; bloqueo = null; const win = c.win(); win.show = show
    vistas.forEach(w => { if (!w.isDestroyed()) w.show() }); c.atajos(); c.oido(true); if (c.menu()) c.tray()?.setContextMenu(c.menu())
  }
  async function mal(texto) {   // se explica y se sigue con la versión que hay
    desbloquea(); await abre({ titulo: T('No se ha podido actualizar', 'The update didn’t work'), texto: String(texto).slice(0, 220), boton: T('Seguir como estaba', 'Carry on as before') }).catch(() => {}); alPulsar = quita
  }
  function baja(ruta, destino, total, avance) {
    return new Promise((ok, ko) => {
      const req = http.request({ host: '127.0.0.1', port: c.cfg.localBridgePort, path: ruta, method: 'GET', timeout: 120000, headers: { Authorization: `Bearer ${c.token}` } }, res => {
        if (res.statusCode !== 200) { res.resume(); return ko(new Error(`HTTP ${res.statusCode}`)) }
        let n = 0, t = 0; const out = fs.createWriteStream(destino)
        res.on('data', d => { n += d.length; if (Date.now() - t > 300) { t = Date.now(); avance(Math.min(1, n / (total || n))) } })
        res.on('aborted', () => ko(new Error('se ha cortado la descarga'))); res.pipe(out); out.on('finish', ok); out.on('error', ko)
      })
      req.on('timeout', () => req.destroy(new Error('la descarga se ha quedado parada'))); req.on('error', ko); req.end()
    })
  }
  // La copia que enseña el progreso mientras la app está cerrada. Es el mismo programa oficial, con otro nombre, junto a la app.
  async function preparaCarga(dir, exe, version) {
    const d = dir + '.carga'; await fs.promises.rm(d, { recursive: true, force: true, maxRetries: 3 }); await fs.promises.mkdir(path.join(d, 'resources', 'app'), { recursive: true })
    for (const x of await fs.promises.readdir(dir, { withFileTypes: true })) if (x.isFile()) await fs.promises.copyFile(path.join(dir, x.name), path.join(d, x.name === exe ? sistema.programa : x.name))
    await fs.promises.mkdir(path.join(d, 'locales')); for (const x of await fs.promises.readdir(path.join(dir, 'locales'))) if (/^(es|en-US|en-GB)\.pak$/.test(x)) await fs.promises.copyFile(path.join(dir, 'locales', x), path.join(d, 'locales', x))
    const ap = path.join(d, 'resources', 'app'), est = carpetaEstado(); for (const x of ['package.json', 'main.js', 'carga.html']) await fs.promises.writeFile(path.join(ap, x), fs.readFileSync(path.join(__dirname, 'carga', x)))
    const b = carga && !carga.isDestroyed() ? carga.getBounds() : null
    await fs.promises.writeFile(path.join(ap, 'ajustes.json'), JSON.stringify({ version, idioma: EN ? 'en' : 'es', fase: path.join(est, 'fase.txt'), lista: path.join(est, 'carga.txt'), datos: path.join(est, 'datos'), sitio: b && { x: b.x, y: b.y } }))
    return path.join(d, sistema.programa)
  }

  // de: por dónde va ya la barra (50 si antes se ha puesto al día el servidor)
  async function actualizar(quien, de = 0) {
    if (enMarcha) return
    enMarcha = true; const tramo = x => de + (80 - de) * x
    try {
      const s = await c.bridge('GET', '/app/version', null, 30000)
      if (!c.masNueva(s.version, app.getVersion())) { desbloquea(); quita(); return }
      const titulo = T(`Actualizo Jarvis a la ${s.version}`, `Updating Jarvis to ${s.version}`)
      await abre({ titulo, texto: T('Descargo la versión nueva…', 'Downloading the new version…'), pct: tramo(0), hasta: tramo(0.05) }); bloquea()
      const tmp = path.join(os.tmpdir(), 'jarvis-hud'), est = carpetaEstado(); await fs.promises.mkdir(tmp, { recursive: true }); await fs.promises.mkdir(est, { recursive: true })
      const zip = path.join(tmp, `JarvisHUD-v${s.version}.zip`)
      if (!await existe(zip) || await huella(zip) !== s.sha256) {   // si ya estaba bajada, no se repite
        c.log(`actualizar (${quien}): bajando la ${s.version}`)
        await baja(`/app/descargar-version?v=${encodeURIComponent(s.version)}`, zip, s.bytes, x => pon({ pct: tramo(0.05 + 0.5 * x), texto: T(`Descargo la versión nueva: ${Math.round(x * s.bytes / 1e6)} de ${Math.round(s.bytes / 1e6)} MB`, `Downloading the new version: ${Math.round(x * s.bytes / 1e6)} of ${Math.round(s.bytes / 1e6)} MB`) }))
        if (await huella(zip) !== s.sha256) throw new Error(T('la descarga llegó dañada', 'the download was damaged'))
      }
      pon({ pct: tramo(0.55), hasta: tramo(0.84), texto: T('La preparo…', 'Getting it ready…') })
      const dir = path.dirname(process.execPath), exe = path.basename(process.execPath), nueva = dir + '.nueva', marca = path.join(nueva, '.paquete')
      if (await fs.promises.readFile(marca, 'utf8').catch(() => '') !== s.sha256) {
        const t0 = Date.now(); await fs.promises.rm(nueva, { recursive: true, force: true, maxRetries: 3 }); await fs.promises.mkdir(nueva, { recursive: true })
        await sistema.descomprime(zip, nueva, c.log); await fs.promises.writeFile(marca, s.sha256); c.log(`actualizar: descomprimida en ${Math.round((Date.now() - t0) / 1000)} s`)
      }
      const nd = (await fs.promises.readdir(nueva, { withFileTypes: true })).find(x => x.isDirectory()); if (!nd) throw new Error(T('el paquete no trae la app', 'the package has no app'))
      const suma = await huella(path.join(nueva, nd.name, exe))
      pon({ pct: tramo(0.84), hasta: 79 }); let prog = ''
      try { prog = await preparaCarga(dir, exe, s.version) } catch (e) { c.log('actualizar: sin pantalla de carga aparte: ' + e.message) }
      for (const x of ['fase.txt', 'carga.txt', 'viva.txt', 'limpio.txt']) await fs.promises.rm(path.join(est, x), { force: true })
      if (c.hablando()) throw new Error(T('estás hablando con Jarvis; lo intento cuando acabes', 'you are talking to Jarvis; I’ll try again when you finish'))
      const ps1 = path.join(tmp, 'actualizar.ps1'); await fs.promises.writeFile(ps1, '\ufeff' + PS1, 'utf8')
      await fs.promises.writeFile(path.join(path.dirname(dir), 'Volver a la versión anterior de Jarvis HUD.cmd'),
        `@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Process -Name '${path.parse(exe).name}' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2; $d='${dir}'; if (Test-Path ($d+'.anterior')) { if (Test-Path ($d+'.rota')) { Remove-Item ($d+'.rota') -Recurse -Force }; Move-Item $d ($d+'.rota') -Force; Move-Item ($d+'.anterior') $d; Start-Process (Join-Path $d '${exe}') } else { Write-Host 'No hay versión anterior guardada' ; pause }"\r\n`).catch(() => {})
      const r = await sistema.lanza(ps1, [process.pid, zip, dir, exe, path.parse(exe).name, path.join(tmp, 'actualizar.log'), est, prog, suma])
      c.log(`actualizar: instalador creado por Windows (${r})`)
      if (!/^0 \d+/.test(r)) throw new Error(T('Windows no ha dejado empezar el cambio', 'Windows didn’t let the change start'))
      c.cfg.vieneDe = app.getVersion(); c.guarda()
      for (let i = 0; prog && i < 60 && !await existe(path.join(est, 'carga.txt')); i++) await espera(250)   // la otra pantalla ya está delante: relevo sin huecos
      c.log(`actualizar: me cierro para poner la ${s.version}`); c.marcarBien(); c.cerrarAyudas()
      setTimeout(() => process.kill(process.pid, 'SIGKILL'), 3000)   // si algo se queda esperando al cerrar, se corta: así no se queda congelada
      await espera(500); bloqueo = null; try { c.tray()?.destroy() } catch { /* nada */ }
      BrowserWindow.getAllWindows().forEach(w => { try { w.destroy() } catch { /* nada */ } }); app.exit(0)
    } catch (e) { c.log('actualizar: ' + e.message); enMarcha = false; c.fallo('app', e.message); await mal(T('Sigo con la versión de antes. ', 'I’m staying on the previous version. ') + e.message) }
  }

  // «Instalar», desde la app: primero el servidor (0-50 %) y después la app (50-100 %), con la misma pantalla
  async function todo() {
    if (enMarcha || siguiendo) { if (carga && !carga.isDestroyed()) carga.focus(); return }
    siguiendo = true
    try {
      let id; try { const r = await c.bridge('POST', '/app/actualizar', { accion: 'instalar', desde: 'app' }, 60000); if (r.error) throw new Error(r.error); id = r.id } catch (e) { return await mal(e.message) }
      await abre({ titulo: T('Actualizo Jarvis', 'Updating Jarvis'), texto: T('Preparo la actualización…', 'Preparing the update…'), pct: 1, hasta: 4 })
      let mudo = Date.now(), fondo = false
      for (;;) {
        await espera(1500)
        let p; try { p = (await c.bridge('GET', '/app/actualizar', null, 15000)).progreso } catch { p = null }
        if (!p || p.id !== id) { if (Date.now() - mudo > 6 * 60000) return await mal(T('El servidor no contesta. Jarvis te avisará por Telegram cuando acabe.', 'The server isn’t answering. Jarvis will message you when it’s done.')); continue }
        mudo = Date.now()
        if (p.fase === 'fin') { if (p.bien) break; return await mal(p.texto) }
        if (p.fase === 'espera') {
          desbloquea(); if (fondo) continue
          await abre({ texto: p.texto, pct: 4, hasta: 5, boton: T('Seguir usando Jarvis', 'Keep using Jarvis') }); alPulsar = () => { fondo = true; quita() }
        } else { fondo = false; await abre({ texto: p.texto, pct: 5 + p.pct * 0.45, hasta: 5 + (p.hasta || p.pct) * 0.45 }); alPulsar = null; bloquea() }
      }
      while (c.hablando()) await espera(2000)
      siguiendo = false; await actualizar('la persona', 50)
    } catch (e) { c.log('actualizar: ' + e.message); await mal(e.message) } finally { siguiendo = false }
  }
  return { actualizar, todo, bloqueada: () => !!bloqueo, enMarcha: () => enMarcha || siguiendo }
}

// Al abrirse: «estoy en pie» (actualizar.ps1 lo espera) y, pasado un rato, fuera la copia de la pantalla de carga
function viva(log) {
  const est = carpetaEstado(); try { fs.mkdirSync(est, { recursive: true }); fs.writeFileSync(path.join(est, 'viva.txt'), app.getVersion()) } catch (e) { log('actualizar: no pude decir que estoy en pie: ' + e.message) }
  if (sistema.puede()) setTimeout(() => fs.promises.rm(path.dirname(process.execPath) + '.carga', { recursive: true, force: true, maxRetries: 3 }).catch(() => {}), 120000)
}

module.exports = { crear, viva, sistema, PS1 }
