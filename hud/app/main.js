// Jarvis HUD — proceso principal (Electron).
// Ventana flotante, túnel SSH al servidor, contraseña del puente y llamadas HTTP al puente.
// La contraseña del puente vive SOLO aquí (nunca llega a la parte visual).
'use strict'

const { app, BrowserWindow, WebContentsView, ipcMain, screen, Tray, Menu, nativeImage, session, shell, globalShortcut, MessageChannelMain, powerMonitor, dialog, Notification } = require('electron')
const { EventEmitter } = require('node:events')
if (process.platform === 'win32') app.setAppUserModelId('Jarvis HUD') // necesario para las notificaciones de Windows
const { spawn, execFile, fork } = require('node:child_process')
const os = require('node:os')
const crypto = require('node:crypto')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

// ---------------------------------------------------------------- configuración
const DEFAULTS = {
  host: 'mi-servidor',
  user: 'usuario',
  port: 22,
  identityFile: '',            // vacío = la clave por defecto de ~/.ssh
  remoteBridgePort: 8770,
  localBridgePort: 18770,
  idleCloseSeconds: 45,        // cierra la conversación tras este silencio (ahorra dinero)
  maxSessionMinutes: 20,
  parkAfterSeconds: 8,         // Jarvis trabajando y nadie habla: cuelga la voz y vuelve con la respuesta
  resumeIdleSeconds: 20,       // al volver con una respuesta, cuelga antes si Tony no contesta
  recordTraining: false,       // solo si la persona lo activa: graba el micro (trozos con voz) para entrenar el oído de Jarvis
  pcJarvis: true,              // Jarvis puede usar este PC (nivel 1: abrir apps, webs, teclear, atajos, volumen)
  sounds: true,
  autostart: false,            // solo si la persona lo activa
  aspecto: 'auto',             // auto (completo si la gráfica puede; si no, ligero) · completo · ligero
  overlay: false,              // hacerse pequeño encima de juegos y vídeos a pantalla completa
  juegos: false,               // vigilar qué juegos se abren y leer la biblioteca de las tiendas
  pinned: false,
  anchor: null
}
const userDir = app.getPath('userData')
const configPath = path.join(userDir, 'config.json')
const logPath = path.join(userDir, 'jarvis-hud.log')

// Servidores antiguos de Jarvis: si el config.json guardado apunta a uno de
// uno de ellos, se cambia solo al servidor (los demás ajustes de Tony se conservan).
const OLD_HOSTS = []
function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'))
    if (OLD_HOSTS.includes(String(saved.host || '').trim())) {
      saved.host = DEFAULTS.host
      try { fs.writeFileSync(configPath, JSON.stringify({ ...DEFAULTS, ...saved }, null, 2)) } catch { /* se usa igual en memoria */ }
    }
    return { ...DEFAULTS, ...saved }
  } catch {
    fs.mkdirSync(userDir, { recursive: true })
    fs.writeFileSync(configPath, JSON.stringify(DEFAULTS, null, 2))
    return { ...DEFAULTS }
  }
}
const cfg = loadConfig()
// Arranque seguro: solo cuenta la primera copia (una segunda se cierra enseguida y no debe tocar la marca)
const PRIMERA = app.requestSingleInstanceLock()
const seguro = PRIMERA ? require('./ligero').sesion(userDir, app) : { mal: false, bien() {} }
const APTO = require('./ligero').puede3d(cfg.grafica)   // lo que apuntó el instalador, o lo que mire la app la primera vez
if (seguro.mal && seguro.tenia3d) { cfg.mal3d = 'la última vez se cerró mal con los efectos 3D puestos'; if (cfg.aspecto === 'completo') cfg.aspecto = 'auto'; guardaYa() }
const LIGERO = seguro.mal || cfg.aspecto === 'ligero' || (cfg.aspecto !== 'completo' && (!APTO.si || !!cfg.mal3d))
if (PRIMERA && !LIGERO) seguro.apunta(true)
const CRISTAL = !LIGERO || (!seguro.mal && cfg.fondoOpaco !== true)   // fondo transparente; en modo seguro, o si la persona lo quita, opaco
function guardaYa() { try { fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2)) } catch { /* se queda como estaba */ } }
if (LIGERO) {   // sin tocar la tarjeta gráfica: ni aceleración, ni WebGL (ninguna página puede crear 3D), ni 3D por software
  app.disableHardwareAcceleration(); for (const x of ['disable-3d-apis', 'disable-software-rasterizer']) app.commandLine.appendSwitch(x)
} else app.commandLine.appendSwitch('force_high_performance_gpu')   // en portátiles con dos gráficas, la buena
function pide3d(que) {
  dialog.showMessageBox({ type: 'info', title: 'Jarvis', message: `${que} necesita los efectos 3D`, detail: `Ahora la app va en ligero${seguro.mal ? ' (modo seguro)' : cfg.mal3d ? ', porque ' + cfg.mal3d : APTO.si ? '' : ', porque ' + APTO.porque}. Con una gráfica sencilla, el 3D puede ir lento o llegar a bloquear Windows. Al activarlo, la app se reinicia; si va mal, vuelve sola a ligero.`, buttons: ['Dejarlo así', 'Activar y reiniciar'], defaultId: 0, cancelId: 0 })
    .then(r => { if (r.response === 1) cambiar3d(true) }).catch(() => {})
}
function cambiar3d(si, porque = '') { if (si) { cfg.aspecto = 'completo'; cfg.mal3d = '' } else if (porque) { cfg.aspecto = 'auto'; cfg.mal3d = porque; cfg.aviso3d = porque } else cfg.aspecto = 'ligero'; guardaYa(); log('aspecto: ' + cfg.aspecto + (porque ? ' (' + porque + ')' : '')); reiniciaApp() }
function reiniciaApp() {   // antes de volver a abrirse, se cierran sus programas de apoyo: si no, el túnel viejo se queda con el puerto
  quitting = true; seguro.bien()
  try { tunnel?.kill() } catch { /* ya cerrado */ } try { require('./manos').parar() } catch { /* nada */ } try { require('./pc').parar() } catch { /* nada */ }
  setTimeout(() => { app.relaunch({ args: process.argv.slice(1).filter(a => a !== '--al-encender') }); app.exit(0) }, 800)
}
let saveTimer = null
function saveConfig() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { try { fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2)) } catch (e) { log('config: ' + e) } }, 400)
}
function applyAutostart() {
  if (process.platform !== 'win32' || !app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: !!cfg.autostart, path: process.execPath, args: ['--al-encender'] })
}

function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.join(' ')}\n`
  // 0.9.19: el giro del registro va aparte. Antes, si Windows no dejaba renombrarlo (archivo abierto por otro programa),
  // el error se tragaba también la escritura y el registro se quedó MUDO desde el 4/12 (no se vio por qué falló la actualización).
  try {
    if (fs.existsSync(logPath) && fs.statSync(logPath).size > 2_000_000) {
      try { fs.rmSync(logPath + '.1', { force: true }); fs.renameSync(logPath, logPath + '.1') }
      catch { try { fs.truncateSync(logPath, 0) } catch { /* se sigue escribiendo igual */ } }
    }
  } catch { /* nada */ }
  try { fs.appendFileSync(logPath, line) } catch { /* sin registro no pasa nada */ }
  // Lo importante (actualizaciones) también al servidor, para verlo desde allí
  if (/^(actualizar|manos|discord|permisos|fondo|umbrales)/.test(String(parts[0] || '')) && typeof bridge === 'function') bridge('POST', '/app/registro', { linea: line.trim() }, 10000).catch(() => {})
}

// ---------------------------------------------------------------- SSH
function sshPath() {
  const win = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe')
  return process.platform === 'win32' && fs.existsSync(win) ? win : 'ssh'
}
function sshBaseArgs() {
  const a = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', '-o', 'StrictHostKeyChecking=accept-new', '-p', String(cfg.port)]
  if (cfg.identityFile) a.push('-i', cfg.identityFile)
  return a
}

let token = ''
let tunnel = null
let tunnelUp = false
let quitting = false
let tunnelBackoff = 2000

function fetchToken() {
  return new Promise((resolve, reject) => {
    execFile(sshPath(), [...sshBaseArgs(), `${cfg.user}@${cfg.host}`, 'cat ~/jarvis-hud/server/hud_token'],
      { windowsHide: true, timeout: 20000 }, (err, stdout, stderr) => {
        if (err) return reject(new Error((stderr || err.message).trim().slice(0, 300)))
        const t = String(stdout).trim()
        if (t.length < 20) return reject(new Error('contraseña del puente vacía'))
        resolve(t)
      })
  })
}

function startTunnel() {
  if (quitting) return
  const args = [...sshBaseArgs(), '-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=20',
    '-o', 'ServerAliveCountMax=3', '-L', `127.0.0.1:${cfg.localBridgePort}:127.0.0.1:${cfg.remoteBridgePort}`,
    `${cfg.user}@${cfg.host}`]
  log('túnel: arrancando')
  tunnel = spawn(sshPath(), args, { windowsHide: true })
  let err = ''
  tunnel.stderr.on('data', d => { err += d })
  tunnel.on('exit', code => {
    tunnelUp = false
    log('túnel: cerrado', code, err.trim().slice(0, 300))
    send('status', { link: 'down', detail: err.trim().slice(0, 160) })
    if (!quitting) { setTimeout(startTunnel, tunnelBackoff); tunnelBackoff = Math.min(tunnelBackoff * 2, 60000) }
  })
}

// ---------------------------------------------------------------- llamadas al puente
function bridge(method, route, body, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null
    const req = http.request({
      host: '127.0.0.1', port: cfg.localBridgePort, path: route, method, timeout: timeoutMs,
      headers: { Authorization: `Bearer ${token}`, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) }
    }, res => {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', c => { raw += c })
      res.on('end', () => {
        let json = {}
        try { json = JSON.parse(raw || '{}') } catch { /* respuesta no JSON */ }
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(json)
        else reject(new Error(json.error || `HTTP ${res.statusCode}`))
      })
    })
    req.on('timeout', () => req.destroy(new Error('tiempo de espera agotado')))
    req.on('error', reject)
    if (data) req.write(data)
    req.end()
  })
}

let fallosCon = 0
async function connectLoop() {
  while (!quitting) {
    try {
      if (!token) { token = await fetchToken(); log('puente: contraseña obtenida') }
      const h = await bridge('GET', '/health', null, 8000)
      if (!tunnelUp) { tunnelUp = true; tunnelBackoff = 2000; log('puente: conectado', JSON.stringify(h)); alConectar() }
      send('status', { link: 'up', voiceReady: !!h.voice_ready, voice: h.voice, epoca: typeof h.epoca === 'number' ? h.epoca : undefined })
    } catch (e) {
      tunnelUp = false
      send('status', { link: 'down', detail: String(e.message || e).slice(0, 160) })
      if (/Permission denied|contraseña/.test(String(e.message))) token = ''
    }
    fallosCon = tunnelUp ? 0 : fallosCon + 1   // sin conexión, cada vez más espaciado: de 4 s a 1 min
    await new Promise(r => setTimeout(r, !tunnelUp ? Math.min(60000, 4000 * 2 ** Math.min(4, Math.max(0, fallosCon - 3))) : talking ? 8000 : 30000))
  }
}

// ---------------------------------------------------------------- servidor local de la interfaz
// La interfaz se sirve en http://127.0.0.1:<puerto> (origen seguro para micrófono y WebRTC).
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.gz': 'application/gzip', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' }
const ROUTES = {
  '/vosk.js': path.join(__dirname, 'node_modules', 'vosk-browser', 'dist', 'vosk.js'),
  '/model.tar.gz': path.join(__dirname, 'assets', 'vosk-model-small-es-0.42.tar.gz')
}
const THREE_DIR = path.join(__dirname, 'node_modules', 'three')
function startUiServer() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x')
      let file = ROUTES[url.pathname]
      if (!file && url.pathname.startsWith('/three/')) {
        const rel = url.pathname.slice('/three/'.length)
        if (rel.includes('..')) { res.writeHead(400); return res.end() }
        file = path.join(THREE_DIR, rel)
      }
      if (!file) {
        const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
        if (rel.includes('..')) { res.writeHead(400); return res.end() }
        file = path.join(__dirname, 'renderer', rel)
      }
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); return res.end('no existe') }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
        res.end(buf)
      })
    })
    srv.listen(0, '127.0.0.1', () => resolve(srv.address().port))
  })
}

// ---------------------------------------------------------------- ventana
let win = null
let tray = null
const SIZES = { compact: { w: 230, h: 250 }, expanded: { w: 980, h: 600 } }
let mode = 'compact'
let anchor = null // esquina inferior derecha de la ventana, para expandir hacia arriba/izquierda (se recuerda entre reinicios)

function placeWindow(newMode) {
  if (!win) return
  if (newMode === 'grande') { // 1.0.0: todo el ordenador, transparente encima, por encima de todo
    if (mode !== 'grande') { const b0 = win.getBounds(); anchor = { right: b0.x + b0.width, bottom: b0.y + b0.height } }
    const d = screen.getDisplayNearestPoint(anchor ? { x: anchor.right - 10, y: anchor.bottom - 10 } : screen.getCursorScreenPoint())
    mode = 'grande'; win.setResizable(false); win.setAlwaysOnTop(true, 'screen-saver'); if (!CRISTAL) { win.setResizable(true); win.setFullScreen(true) } else win.setBounds(d.bounds)
    win.focus(); win.encima?.(true)
    return
  }
  win.encima?.(false)
  if (mode === 'grande' && !CRISTAL && win.isFullScreen()) {   // al salir de pantalla completa, Windows tarda un instante: después se coloca
    mode = 'saliendo'; win.once('leave-full-screen', () => setTimeout(() => { win.setResizable(false); placeWindow(newMode) }, 60)); win.setFullScreen(false); return
  }
  if (mode === 'grande') { win.setIgnoreMouseEvents(false); win.setAlwaysOnTop(true, 'floating'); mode = 'saliendo' }
  const s = newMode === 'expanded' && hayPanelActivo()
    ? (() => { const wa = screen.getDisplayNearestPoint(anchor ? { x: anchor.right - 10, y: anchor.bottom - 10 } : screen.getCursorScreenPoint()).workArea; return { w: Math.min(1560, wa.width - 40), h: Math.min(960, wa.height - 30) } })()
    : SIZES[newMode]
  const b = win.getBounds()
  if (!anchor && cfg.anchor && screen.getAllDisplays().some(d => {
    const a = d.workArea; return cfg.anchor.right > a.x + 100 && cfg.anchor.right <= a.x + a.width + 5 && cfg.anchor.bottom > a.y + 100 && cfg.anchor.bottom <= a.y + a.height + 5
  })) anchor = { ...cfg.anchor }
  if (!anchor) {
    const wa = screen.getPrimaryDisplay().workArea
    anchor = { right: wa.x + wa.width - 24, bottom: wa.y + wa.height - 24 }
  } else if (mode === newMode) {
    anchor = { right: b.x + b.width, bottom: b.y + b.height }
  }
  const area = screen.getDisplayNearestPoint({ x: anchor.right - 10, y: anchor.bottom - 10 }).workArea
  const x = Math.max(area.x, Math.min(anchor.right - s.w, area.x + area.width - s.w))
  const y = Math.max(area.y, Math.min(anchor.bottom - s.h, area.y + area.height - s.h))
  win.setBounds({ x, y, width: s.w, height: s.h })
  mode = newMode
}

// ---------------------------------------------------------------- oficina 3D (ventana aparte, solo a mano)
let officeWin = null, uiPort = 0, talking = false
function toggleOffice() {
  if (officeWin && !officeWin.isDestroyed()) { officeWin.close(); return }
  abrirOficina()
}
function abrirOficina() {
  if (officeWin && !officeWin.isDestroyed()) { if (officeWin instanceof Acoplado) officeWin.show(); else alFrente(officeWin); return }
  officeWin = ventana({ fullscreen: true, backgroundColor: '#04070c', title: 'Oficina de Jarvis' }, LIGERO ? 'oficina2d.html' : 'office.html', 'oficina', 'oficina')
  officeWin.on('closed', () => { officeWin = null; log('oficina: cerrada'); panelesCambian() })
}

// ---------------------------------------------------------------- mapa de documentos y chats de Claude Code (ventanas aparte)
let mapaWin = null, chatsWin = null, mapaPendiente = [], chatPedido = null
function ventana(opts, url, nombre, id) {
  if (id && (cfg.paneles?.[id] || 'dentro') === 'dentro') { const a = new Acoplado(id, url, nombre); setTimeout(() => activarPanel(id), 0); return a }   // cuando ya está apuntada: antes se abría sin verse
  const w = new BrowserWindow({ frame: false, backgroundColor: '#03070c', icon: trayIcon(), show: false, ...opts,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } })
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', e => e.preventDefault())
  w.once('ready-to-show', () => (id ? alFrente(w) : w.show()))
  w.loadURL(`http://127.0.0.1:${uiPort}/${url}`)
  log(nombre + ': abierto')
  if (id) { w.on('closed', () => setTimeout(panelesCambian, 0)); setTimeout(panelesCambian, 0) }
  return w
}

// ---------------------------------------------------------------- 1.0.0: pestañas ACOPLADAS dentro de la ventana de Jarvis
// Se comportan como una ventana (close, show, focus, webContents, 'closed'…) para que el resto del código no cambie.
let muelleRect = null
class Acoplado extends EventEmitter {
  constructor(id, url, nombre) {
    super(); this.id = id; this.nombre = nombre; this.activo = false; this.destruido = false
    this.view = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } })
    this.webContents = this.view.webContents
    this.view.setBackgroundColor('#03070c')
    this.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    this.webContents.on('will-navigate', e => e.preventDefault())
    this.webContents.on('did-finish-load', () => this.emit('ready-to-show'))
    win.contentView.addChildView(this.view)
    this.webContents.loadURL(`http://127.0.0.1:${uiPort}/${url}`)
    log(nombre + ': abierto dentro de Jarvis')
  }
  isDestroyed() { return this.destruido }
  show() { activarPanel(this.id) }
  focus() { if (!this.destruido) this.webContents.focus() }
  getBounds() { return win.getBounds() }
  close() {
    if (this.destruido) return
    this.destruido = true; this.activo = false
    try { win.contentView.removeChildView(this.view) } catch { /* ya fuera */ }
    try { this.webContents.close() } catch { /* ya cerrado */ }
    log(this.nombre + ': cerrado')
    this.emit('closed'); ajustarTamano(); panelesCambian()
  }
}
const PANEL = {
  mapa: { obj: () => mapaWin, abrir: () => abrirMapa() },
  chats: { obj: () => chatsWin, abrir: () => abrirChats() },
  oficina: { obj: () => officeWin, abrir: () => abrirOficina() },
  capacidades: { obj: () => capWin, abrir: () => abrirCapacidades() }
}
const vivo = o => o && !o.isDestroyed()
function acoplados() { return Object.values(PANEL).map(p => p.obj()).filter(o => vivo(o) && o instanceof Acoplado) }
function activarPanel(id) {
  for (const a of acoplados()) {
    a.activo = a.id === id
    a.view.setVisible(a.activo)
    if (a.activo && muelleRect) a.view.setBounds(muelleRect)
  }
  if (mode === 'compact') send('command', 'normal')
  win.show(); win.moveTop(); win.focus(); ajustarTamano(); panelesCambian()
  const a = acoplados().find(x => x.activo); if (a) a.webContents.focus()
}
function ocultarPanel(id) {
  const o = PANEL[id]?.obj(); if (!(vivo(o) && o instanceof Acoplado)) return
  o.activo = false; o.view.setVisible(false); ajustarTamano(); panelesCambian()
}
// 1.0.1: una pestaña en su propia ventana se pone DELANTE (antes el HUD, que está siempre encima, la tapaba)
function alFrente(w) {
  if (!vivo(w)) return
  if (mode !== 'compact') send('command', 'pequeno') // el HUD se hace pequeño para no taparla
  w.show(); w.setAlwaysOnTop(true, 'floating'); w.moveTop(); w.focus()
  setTimeout(() => { if (vivo(w)) w.setAlwaysOnTop(false) }, 1500)
}
// ---------------------------------------------------------------- 1.0.1: fondo de pantalla animado (Wallpaper Engine)
// La app deja el fondo en %USERPROFILE%\Jarvis\fondo-de-pantalla y le cuenta su estado por http://127.0.0.1:8779/estado
// (solo dentro de este PC). Así el fondo sabe si Jarvis escucha, piensa o habla.
const FONDO_DIR = path.join(os.homedir(), 'Jarvis', 'fondo-de-pantalla')
const nucleoEstado = { estado: 'boot', nivel: 0, linea: null }
function prepararFondo() {
  try {
    fs.mkdirSync(FONDO_DIR, { recursive: true })
    const copiar = (de, a) => fs.writeFileSync(path.join(FONDO_DIR, a), fs.readFileSync(de))
    copiar(path.join(__dirname, 'fondo', 'index.html'), 'index.html'); copiar(path.join(__dirname, 'fondo', 'project.json'), 'project.json')
    copiar(path.join(__dirname, 'renderer', 'core.js'), 'core.js'); copiar(path.join(__dirname, 'renderer', 'nucleo.js'), 'nucleo.js')
    copiar(path.join(THREE_DIR, 'build', 'three.min.js'), 'three.min.js')
    log('fondo: preparado en ' + FONDO_DIR)
  } catch (e) { log('fondo: no se pudo preparar: ' + e.message) }
}
function servidorFondo() {
  const srv = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET' && req.url.startsWith('/estado')) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(nucleoEstado)) }
    res.statusCode = 404; res.end()
  })
  escucharConReintento(srv, 8779, 'fondo')
}
// 1.6.6: si el puerto aún lo tiene una versión anterior que se está cerrando, se reintenta (antes se quedaba sin él para siempre)
function escucharConReintento(srv, puerto, nombre, n = 0) {
  srv.removeAllListeners('error')
  srv.on('error', e => {
    if (e.code === 'EADDRINUSE' && n < 10) setTimeout(() => escucharConReintento(srv, puerto, nombre, n + 1), 3000)
    else log(`${nombre}: el puerto ${puerto} no está libre (${e.code || e.message})`)
  })
  try { srv.listen(puerto, '127.0.0.1') } catch (e) { log(`${nombre}: ${e.message}`) }
}
ipcMain.on('hud:nucleo', (_e, d) => {
  if (!d || typeof d !== 'object') return
  if (typeof d.estado === 'string') nucleoEstado.estado = d.estado.slice(0, 12)
  if (Number.isFinite(d.nivel)) nucleoEstado.nivel = Math.max(0, Math.min(1, d.nivel))
  if (typeof d.linea === 'string') nucleoEstado.linea = { k: d.linea.slice(0, 8), t: Date.now() }
})
function hayPanelActivo() { return acoplados().some(a => a.activo) }
function ajustarTamano() { if (mode === 'expanded') placeWindow('expanded') }
function estadoPaneles() {
  return { prefs: cfg.paneles || {}, abiertos: Object.entries(PANEL).filter(([, p]) => vivo(p.obj())).map(([id, p]) => {
    const o = p.obj(); return { id, dentro: o instanceof Acoplado, activo: o instanceof Acoplado ? o.activo : false }
  }) }
}
function panelesCambian() { send('paneles:estado', estadoPaneles()) }
function abrirPanel(id, donde) {
  const p = PANEL[id]; if (!p) return false
  if (donde && donde !== (cfg.paneles?.[id] || 'dentro')) return moverPanel(id, donde), true
  const o = p.obj()
  if (vivo(o)) { if (o instanceof Acoplado) activarPanel(id); else alFrente(o); return true }
  p.abrir(); return true
}
function moverPanel(id, donde) {
  cfg.paneles = { ...(cfg.paneles || {}), [id]: donde === 'fuera' ? 'fuera' : 'dentro' }; saveConfig()
  const o = PANEL[id]?.obj()
  if (vivo(o)) { if (o instanceof Acoplado) { o.close(); PANEL[id].abrir() } else { o.once('closed', () => setTimeout(() => PANEL[id].abrir(), 50)); o.close() } }
  else panelesCambian()
}
ipcMain.handle('paneles:estado', () => estadoPaneles())
ipcMain.on('paneles:abrir', (_e, id, donde) => abrirPanel(String(id), donde))
ipcMain.on('paneles:cerrar', (_e, id) => { const o = PANEL[String(id)]?.obj(); if (vivo(o)) o.close() })
ipcMain.on('paneles:ocultar', (_e, id) => ocultarPanel(String(id)))
ipcMain.on('paneles:mover', (_e, id, donde) => moverPanel(String(id), String(donde)))
ipcMain.on('paneles:muelle', (_e, r) => {
  muelleRect = r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0 ? { x: r.x | 0, y: r.y | 0, width: r.width | 0, height: r.height | 0 } : null
  for (const a of acoplados()) if (a.activo && muelleRect) a.view.setBounds(muelleRect)
})
// modo grande: el ratón atraviesa la ventana salvo encima de las piezas del HUD
ipcMain.on('hud:raton', (_e, sobre) => { if (win && mode === 'grande') win.setIgnoreMouseEvents(!sobre, { forward: true }) })
let cpuPrev = null
ipcMain.handle('hud:sistema', () => {
  const c = os.cpus().reduce((a, x) => { const t = x.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a }, { idle: 0, total: 0 })
  const cpu = cpuPrev && c.total > cpuPrev.total ? Math.round(100 * (1 - (c.idle - cpuPrev.idle) / (c.total - cpuPrev.total))) : 0
  cpuPrev = c
  return { cpu: Math.max(0, Math.min(100, cpu)), ram: Math.round(100 * (1 - os.freemem() / os.totalmem())) }
})
function abrirMapa() {
  if (mapaWin && !mapaWin.isDestroyed()) { if (mapaWin instanceof Acoplado) mapaWin.show(); else alFrente(mapaWin); return false }
  mapaWin = ventana({ fullscreen: true, title: 'Mapa de documentos' }, LIGERO ? 'mapa2d.html' : 'mapa.html', 'mapa', 'mapa')
  mapaWin.on('closed', () => { mapaWin = null; mapaPendiente = [] })
  return true
}
function toggleMapa() { if (mapaWin && !mapaWin.isDestroyed()) mapaWin.close(); else abrirMapa() }
function abrirChats(chat) {
  if (chat) chatPedido = chat
  if (chatsWin && !chatsWin.isDestroyed()) { if (chatsWin instanceof Acoplado) chatsWin.show(); else alFrente(chatsWin); if (chat) chatsWin.webContents.send('chats:abrir', chat); return }
  const wa = screen.getPrimaryDisplay().workArea
  chatsWin = ventana({ width: Math.min(1240, wa.width - 80), height: Math.min(820, wa.height - 60), minWidth: 760, minHeight: 480, title: 'Chats de Claude Code' }, 'chats.html', 'chats', 'chats')
  chatsWin.on('closed', () => { chatsWin = null })
}
function toggleChats() { if (chatsWin && !chatsWin.isDestroyed()) chatsWin.close(); else abrirChats() }
// «Qué sé hacer» (0.9.18): la chuleta de Jarvis, generada en el servidor de sus herramientas
let capWin = null
function abrirCapacidades() {
  if (capWin && !capWin.isDestroyed()) { if (capWin instanceof Acoplado) capWin.show(); else alFrente(capWin); return }
  const wa = screen.getPrimaryDisplay().workArea
  capWin = ventana({ width: Math.min(1180, wa.width - 80), height: Math.min(820, wa.height - 60), minWidth: 640, minHeight: 420, title: 'Qué sé hacer' }, 'capacidades.html', 'capacidades', 'capacidades')
  capWin.on('closed', () => { capWin = null })
}
function toggleCapacidades() { if (capWin && !capWin.isDestroyed()) capWin.close(); else abrirCapacidades() }
// Órdenes que Jarvis deja para esta app (mover el mapa, abrir un chat). Se piden cada 2 s mientras hay conexión.
// 0.9.17: «long-poll». La petición se queda abierta en el servidor hasta 25 s y vuelve EN CUANTO hay una orden; nada más
// volver se abre otra. Antes se preguntaba cada 2 s (1 s de espera de media por orden).
async function ordenesJarvis() {
  if (!tunnelUp) return 'sin-tunel'
  let r
  try { r = await bridge('GET', '/app/comandos?espera=25&quieto=' + Math.round(powerMonitor.getSystemIdleTime()), null, 30000) } catch { return 'error' }
  procesarOrdenes(r)
  return 'ok'
}
let bucleOrdenes = false
async function bucleDeOrdenes() {
  if (bucleOrdenes) return
  setTimeout(() => actualizaciones(), 20000)   // qué tiene elegido, para el menú
  bucleOrdenes = true
  for (;;) {
    const t = Date.now()
    const e = await ordenesJarvis().catch(() => 'error')
    // sin túnel o error: esperar 2 s; si el servidor contestó al momento sin esperar (puente antiguo), no machacarlo
    if (e !== 'ok') await new Promise(r => setTimeout(r, 2000))
    else if (Date.now() - t < 500) await new Promise(r => setTimeout(r, 1000))
  }
}
function procesarOrdenes(r) {
  for (const c of r.comandos || []) {
    log('orden de Jarvis: ' + JSON.stringify(c).slice(0, 160))
    if (c.tipo === 'mapa') {
      if (abrirMapa()) mapaPendiente.push(c)
      else mapaWin.webContents.send('mapa:orden', c)
    } else if (c.tipo === 'chats') abrirChats(c.chat)
    else if (c.tipo === 'pc') ejecutarPC(c)
    else if (c.tipo === 'aviso') avisoChat(c)
    else if (c.tipo === 'decir') ordenDecir(c)
    else if (c.tipo === 'marca') { marcaPC(Number(c.args?.segundos) || 0); responder(c, { ok: true, detalle: 'marca' }) } // 1.6.2
    else if (c.tipo === 'notificar') ordenNotificar(c)
    else if (c.tipo === 'vigilar') { vigilarJuegos(!!c.args?.activo); responder(c, { ok: true, detalle: c.args?.activo ? 'vigilando juegos' : 'sin vigilar' }) }
  }
}
// Un chat de Claude Code ha contestado a lo que le mandó Tony: notificación de Windows (clic → abre ese chat)
// y, si está en una llamada con Jarvis, la voz se lo dice (lo decide hud.js).
function avisoChat(c) { // se contesta por la vía por la que preguntó: si fue por voz, lo dice la voz (hud.js)
  const titulo = (c.terminado ? 'Ha respondido el ' : 'Sigue trabajando el ') + (c.nombre || c.chat)
  if (c.hablar) send('aviso', c)
  if (chatsWin && !chatsWin.isDestroyed()) chatsWin.webContents.send('chats:refrescar', c.chat)
  log('aviso de chat: ' + titulo)
}
const pc = require('./pc')
const responder = (c, r) => bridge('POST', '/app/resultado', { id: c.id, ...r }, 10000).catch(() => {})
// ---- 0.9.20: apagar, reiniciar o suspender con cuenta atrás (60 s) que se cancela («Jarvis, cancela»)
let apagadoT = null, apagadoAviso = null
function ordenApagar(a) {
  const modo = ['apagar', 'reiniciar', 'suspender'].includes(a.modo) ? a.modo : 'apagar'
  const seg = Math.max(10, Math.min(600, Number(a.segundos) || 60))
  clearInterval(apagadoAviso); clearTimeout(apagadoT)
  const fin = Date.now() + seg * 1000, verbo = { apagar: 'Apago', reiniciar: 'Reinicio', suspender: 'Suspendo' }[modo]
  avisoGrande(`${verbo} el PC en ${seg} s. Di «Jarvis, cancela» para pararlo.`)
  apagadoAviso = setInterval(() => { const q = Math.round((fin - Date.now()) / 1000); if (q === 30 || q === 10) avisoGrande(`${verbo} el PC en ${q} s. Di «Jarvis, cancela» para pararlo.`) }, 1000)
  apagadoT = setTimeout(() => {
    clearInterval(apagadoAviso); apagadoT = null; log('PC: ' + modo + ' ahora')
    if (modo === 'suspender') execFile('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false)'], { windowsHide: true }, () => {})
    else execFile('shutdown.exe', [modo === 'reiniciar' ? '/r' : '/s', '/t', '0'], { windowsHide: true }, () => {})
  }, seg * 1000)
  log(`PC: ${modo} en ${seg} s (cancelable)`)
  return { ok: true, detalle: `${verbo} el PC en ${seg} segundos (se cancela con «cancela»)` }
}
function cancelarApagado() {
  const habia = !!apagadoT
  clearTimeout(apagadoT); clearInterval(apagadoAviso); apagadoT = null
  execFile('shutdown.exe', ['/a'], { windowsHide: true }, () => {}) // por si Windows ya lo tenía programado
  if (habia) avisoGrande('Cancelado: el PC sigue encendido.')
  return { ok: true, detalle: habia ? 'Cancelado: el PC sigue encendido' : 'No había ningún apagado en marcha' }
}
// ---- 0.9.18.2: órdenes de las rutinas
function ordenDecir(c) { // Jarvis le dice algo por voz (lo mete en la llamada o la abre)
  const texto = String(c.args?.texto || '').slice(0, 1500)
  if (texto) send('aviso', { hablar: true, decir: true, texto })
  responder(c, { ok: !!texto, detalle: texto ? 'dicho' : 'sin texto' })
}
// 0.9.18.6: aviso PROPIO de Jarvis por encima de todo (las notificaciones de Windows se ocultan con un juego a pantalla
// completa). Franja arriba en el centro, sin robar el foco, 9 s. En juegos a pantalla completa «exclusiva» puede no verse:
// por eso también se dice por voz.
let osdT = null
function avisoEnJuego(texto) { // 1.4: con un juego a pantalla completa «exclusiva» las ventanas no se ven: se escribe dentro con RivaTuner
  pc.osd(`<C=5FE3FF>JARVIS<C> ${texto}`).then(r => { if (!r.ok) log('aviso en el juego: ' + (r.detalle || 'no se pudo')) })
  clearTimeout(osdT); osdT = setTimeout(() => pc.osd(''), 9000)
}
function avisoGrande(texto, interrumpir = false) { // interrumpir: se pone delante a la fuerza (saca del juego a pantalla completa)
  if (overlay && overlay.exclusiva) avisoEnJuego(texto)
  const d = screen.getPrimaryDisplay(), ancho = Math.min(760, d.workArea.width - 40)
  const w = new BrowserWindow({ width: ancho, height: 120, x: d.bounds.x + Math.round((d.bounds.width - ancho) / 2), y: d.bounds.y + 24,
    frame: false, transparent: CRISTAL, backgroundColor: !CRISTAL ? '#030c14' : '#00000000', resizable: false, movable: false, focusable: interrumpir, skipTaskbar: !interrumpir, alwaysOnTop: true, show: false,
    webPreferences: { javascript: false, sandbox: true } })
  w.setAlwaysOnTop(true, 'screen-saver'); w.setVisibleOnAllWorkspaces(true); if (!interrumpir) w.setIgnoreMouseEvents(true)
  const encima = setInterval(() => { try { if (w.isDestroyed()) return clearInterval(encima); w.setAlwaysOnTop(true, 'screen-saver'); w.moveTop() } catch { clearInterval(encima) } }, 1000) // 1.4: que no lo tape la pantalla completa
  const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:transparent;font-family:'Segoe UI',system-ui">
<div style="margin:6px;padding:18px 24px;border-radius:16px;background:rgba(3,12,20,.94);border:2px solid #5fe3ff;box-shadow:0 0 28px rgba(95,227,255,.55);color:#e8fbff;font-size:20px;line-height:1.35">
<b style="color:#5fe3ff;letter-spacing:.15em;font-size:13px">JARVIS</b><br>${esc(texto)}</div>`
  w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  w.once('ready-to-show', () => { if (interrumpir) { w.show(); w.focus(); w.moveTop() } else w.showInactive() })
  setTimeout(() => { if (!w.isDestroyed()) w.close() }, interrumpir ? 12000 : 9000)
}
// ---- 1.6.2: marca pequeña «Jarvis está usando tu PC» (Tony, 19/12). Arriba a la derecha, por encima de todo, no se
// puede pulsar ni roba el foco. Se enciende con cada acción visible de Jarvis en el PC y durante toda una misión.
let marcaWin = null, marcaHasta = 0, marcaTimer = null
const PC_VISIBLE = new Set(['abrir_app', 'abrir_web', 'abrir_carpeta', 'abrir_archivo', 'escribir', 'atajo', 'enfocar', 'maximizar', 'restaurar', 'minimizar',
  'colocar', 'navegar', 'buscar_en', 'ir_a_pestana', 'cerrar_app', 'cerrar_pestana', 'ver_pantalla', 'abrir_juego', 'cerrar_juego', 'gestos_juego', 'instalar_juego', 'desinstalar_juego', 'clip'])
function marcaPC(segundos) {
  if (segundos <= 0) { marcaHasta = 0 } else marcaHasta = Math.max(marcaHasta, Date.now() + Math.min(4 * 3600, segundos) * 1000)
  // 1.6.7 (Tony, 20/12): mientras Jarvis usa la pantalla, su ventana se queda en pequeño (no crece al abrirse la voz): le tapaba la vista
  if (segundos > 0) { try { send('usando-pc', true); if (mode !== 'compact') send('command', 'pequeno') } catch { /* nada */ } }
  try {
    if (segundos > 0 && (!marcaWin || marcaWin.isDestroyed())) {
      const d = screen.getPrimaryDisplay(), ancho = 236, alto = 34
      marcaWin = new BrowserWindow({ width: ancho, height: alto, x: d.bounds.x + d.bounds.width - ancho - 14, y: d.bounds.y + 10, frame: false, transparent: CRISTAL, backgroundColor: !CRISTAL ? '#030c14' : '#00000000',
        resizable: false, movable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false, webPreferences: { javascript: false, sandbox: true } })
      marcaWin.setAlwaysOnTop(true, 'screen-saver'); marcaWin.setVisibleOnAllWorkspaces(true); marcaWin.setIgnoreMouseEvents(true)
      const html = `<!doctype html><meta charset="utf-8"><style>@keyframes l{50%{opacity:.35}}</style><body style="margin:0;background:transparent;font-family:'Segoe UI',system-ui">
<div style="margin:3px;padding:5px 11px;border-radius:999px;background:rgba(3,12,20,.88);border:1px solid #ffb547;color:#ffe2b0;font-size:12.5px;white-space:nowrap;display:flex;align-items:center;gap:8px">
<span style="width:8px;height:8px;border-radius:50%;background:#ffb547;box-shadow:0 0 8px #ffb547;animation:l 1.4s ease-in-out infinite"></span>Jarvis está usando tu PC</div>`
      marcaWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
      marcaWin.once('ready-to-show', () => { try { marcaWin.showInactive() } catch { /* cerrada */ } })
    }
    if (!marcaTimer) marcaTimer = setInterval(() => {
      try {
        if (Date.now() >= marcaHasta) { clearInterval(marcaTimer); marcaTimer = null; if (marcaWin && !marcaWin.isDestroyed()) marcaWin.close(); marcaWin = null; try { send('usando-pc', false) } catch { /* nada */ } return }
        if (marcaWin && !marcaWin.isDestroyed()) { marcaWin.setAlwaysOnTop(true, 'screen-saver'); marcaWin.moveTop() } // que no la tape la pantalla completa
      } catch { /* nada */ }
    }, 1000)
  } catch (e) { log('marca del PC: ' + String(e.message || e).slice(0, 120)) }
}
function ordenNotificar(c) {
  const texto = String(c.args?.texto || '').slice(0, 300)
  if (/con el ratón y el teclado/.test(texto)) ultAvisoManos = Date.now()   // ya avisa el servidor: no dos veces
  try { avisoGrande(texto, !!c.args?.interrumpir); responder(c, { ok: true, detalle: 'aviso mostrado' }) }
  catch (e) { try { new Notification({ title: 'Jarvis', body: texto, icon: trayIcon() }).show(); responder(c, { ok: true, detalle: 'aviso de Windows' }) } catch (e2) { responder(c, { ok: false, detalle: String(e2.message || e2) }) } }
}
// Modo estudio: mientras esté activo, se mira cada 8 s si se ha abierto un juego y se avisa al servidor (las rutinas deciden)
let vigilando = false, juegosVistos = new Set()
function vigilarJuegos(activo) {
  vigilando = activo; log('vigilancia de juegos (modo estudio): ' + (activo ? 'sí' : 'no'))
  if (activo) pc.juegosAbiertos().then(js => { juegosVistos = new Set(js.map(j => j.pid)) }).catch(() => {}) // los que ya estaban no cuentan
}

// 1.1: PARTIDAS. Siempre que Jarvis pueda usar el PC, cada 8 s se mira qué juego hay abierto (un solo vigilante para todo):
//  · modo estudio: un juego nuevo → evento «juego» al servidor (las rutinas deciden), como antes;
//  · al empezar una partida: modo juego (pc.modoJuego) y aviso al servidor (tiempo de juego); el servidor contesta con la
//    configuración (¿modo juego sí/no?, perfiles de Afterburner), así se cambia sin sacar otra versión de la app;
//  · cada minuto, latido (si el PC se apaga a lo bruto, el servidor cierra la partida con el último);
//  · al acabar: todo como estaba. Lo que hay que deshacer se guarda en disco por si la app se cierra a mitad de partida.
let partida = null, partidasOcupado = false
const MODO_JUEGO_F = () => path.join(app.getPath('userData'), 'modo-juego.json')
const nombreJuego = j => j.juego || j.nombre
async function vueltaPartidas() {
  if (partidasOcupado || seguro.mal || cfg.pcJarvis === false || (cfg.juegos !== true && !vigilando) || process.platform !== 'win32') return
  partidasOcupado = true
  try {
    const js = await pc.juegosAbiertos()
    if (vigilando) for (const j of js) if (!juegosVistos.has(j.pid)) { log('juego abierto: ' + nombreJuego(j)); bridge('POST', '/app/evento', { tipo: 'juego', datos: j }, 10000).catch(() => {}) }
    juegosVistos = new Set(js.map(j => j.pid))
    const sigue = partida && js.filter(j => nombreJuego(j) === partida.juego)
    if (partida && !sigue.length) await terminarPartida()
    if (!partida && js.length) await empezarPartida(js[0], js.filter(j => nombreJuego(j) === nombreJuego(js[0])))
    else if (partida && sigue.length) {
      const nuevos = sigue.filter(j => !partida.pids.has(j.pid)).map(j => j.pid) // los juegos abren procesos hijos: también con prioridad
      if (nuevos.length && partida.estado) { nuevos.forEach(p => partida.pids.add(p)); await pc.prioridadAlta(nuevos) }
      if (Date.now() - partida.latido > 60000) { partida.latido = Date.now(); const pj = partida; bridge('POST', '/app/juego', { estado: 'sigue', juego: partida.juego, tienda: partida.tienda, t: Date.now() / 1000 }, 10000).then(r => { if (r && r.avisos) pj.conf.avisos = r.avisos }).catch(() => {}) } // 1.5.4: umbrales al día
    }
  } catch (e) { log('partidas: ' + e.message) } finally { partidasOcupado = false }
}
async function empezarPartida(j, procs) {
  partida = { juego: nombreJuego(j), tienda: j.tienda || '', inicio: Date.now() / 1000, pids: new Set(procs.map(x => x.pid)), latido: Date.now(), conf: {}, estado: null }
  log(`partida: empieza ${partida.juego}${partida.tienda ? ' (' + partida.tienda + ')' : ''}`)
  try { partida.conf = (await bridge('POST', '/app/juego', { estado: 'empieza', juego: partida.juego, tienda: partida.tienda, proceso: j.nombre, t: partida.inicio }, 10000)) || {} } catch { /* sin servidor: modo juego igualmente */ }
  if (partida.conf.vigilar_rendimiento !== false) { const p0 = partida; asegurarMedidores().catch(() => {}).finally(() => { if (partida === p0) vigilarRendimiento(p0) }) } // 1.3/1.4
  if (partida.conf.modo_juego === false) return
  try {
    partida.estado = await pc.modoJuego(true, procs, {}, partida.conf.afterburner || {})
    fs.writeFileSync(MODO_JUEGO_F(), JSON.stringify({ plan: partida.estado.plan, afterburner: partida.conf.afterburner || {}, juego: partida.juego }))
    log('modo juego: ' + (partida.estado.hecho.join(', ') || 'nada que cambiar'))
  } catch (e) { log('modo juego: ' + e.message) }
}
// 1.3: VIGILANTE DE RENDIMIENTO mientras dura la partida (mediciones de MSI Afterburner + RivaTuner, y ping).
// Cada 5 s una lectura; avisa (franja en pantalla + voz) solo si algo va mal de forma sostenida, como mucho una vez cada
// 10 min por tipo; cada minuto manda un resumen al servidor (para el futuro ajuste automático con IA local).
// 1.4: frase corta hablada con la voz de Jarvis, sin abrir la llamada (barato y no se queda escuchando)
async function decirCorto(texto) {
  try { const a = await bridge('GET', '/frase?texto=' + encodeURIComponent(texto), null, 20000); if (a && a.mp3_b64) send('audio', a) } catch (e) { log('frase: ' + e.message) }
}
// 1.4: si al empezar a jugar Afterburner/RivaTuner no están abiertos, Jarvis los abre (con sus tareas de Windows con
// permisos, creadas una vez por Tony): dice «Abriendo RivaTuner» y espera ~3 s por si Tony dice «espera».
async function asegurarMedidores() {
  if (await pc.sensores()) return true
  avisoGrande('Abriendo RivaTuner y Afterburner para vigilar la partida… (di «espera» si no quieres)')
  decirCorto('Abriendo RivaTuner.')
  const t0 = Date.now() / 1000
  await new Promise(r => setTimeout(r, 3500))
  let parar = false
  try {
    const r = await bridge('GET', `/oido/decisiones?desde=${t0 - 1}&espera=2`, null, 10000)
    parar = (r?.decisiones || []).some(d => /\b(espera|esper[aá]te|para|no|cancela|d[eé]jalo|ahora no)\b/i.test(d.texto || ''))
  } catch { /* sin juez: se abre */ }
  if (parar) { log('medidores: Tony ha dicho que espere · no los abro'); decirCorto('Vale, no lo abro.'); return false }
  const a = await pc.lanzarTarea('Afterburner'), b = await pc.lanzarTarea('RTSS')
  if (a.falta || b.falta) { log('medidores: faltan las tareas de Windows \\Jarvis\\Afterburner y \\Jarvis\\RTSS'); return false }
  log(`medidores: Afterburner ${a.ok ? 'abierto' : 'falló'}, RivaTuner ${b.ok ? 'abierto' : 'falló'}`)
  return a.ok
}
let rendT = null
function vigilarRendimiento(p) {
  clearInterval(rendT)
  const r = { muestras: [], avisos: {}, ultimoEnvio: Date.now(), pings: [], falta: false, avisadaFalta: false }
  // 1.5.4: aviso de la gráfica a 88 °C (83 °C es la temperatura a la que la RTX 3060 se regula sola: avisaba siempre).
  // Los umbrales se vuelven a leer en cada vuelta: el servidor los manda al empezar Y cada minuto (si falló al empezar, se corrige solo).
  const BASE = { gpu_c: 88, cpu_c: 90, ping_ms: 150, fps_caida: 0.55 }
  let lim = BASE, limTxt = ''
  const leerLim = () => {
    lim = Object.assign({}, BASE, p.conf.avisos || {})
    const t = `gráfica ${lim.gpu_c} °C, procesador ${lim.cpu_c} °C, ping ${lim.ping_ms} ms (${p.conf.avisos ? 'del servidor' : 'por defecto: aún no han llegado del servidor'})`
    if (t !== limTxt) { limTxt = t; log('umbrales: ' + t) }
  }
  leerLim()
  const avisar = (tipo, texto) => {
    if (Date.now() - (r.avisos[tipo] || 0) < 10 * 60000) return
    r.avisos[tipo] = Date.now(); log('rendimiento: ' + texto)
    try { avisoGrande(texto) } catch { /* sin franja */ }
    decirCorto(texto) // 1.4: dicho sin abrir la llamada (antes abría la voz completa en mitad de la partida)
    bridge('POST', '/app/rendimiento', { juego: p.juego, t: Date.now() / 1000, aviso: tipo, texto }, 10000).catch(() => {})
  }
  let vuelta = 0
  rendT = setInterval(async () => {
    if (partida !== p) return clearInterval(rendT)
    vuelta++
    leerLim()
    try {
      const s = await pc.sensores()
      if (!s) { r.falta = true; return }
      const m = { t: Date.now() / 1000, ...s }
      if (vuelta % 3 === 0) { const q = await pc.ping(); m.ping = q.perdido ? -1 : q.ms }
      r.muestras.push(m); if (r.muestras.length > 60) r.muestras.shift()
      const ult = n => r.muestras.slice(-n)
      const todas = (n, f) => ult(n).length === n && ult(n).every(f)
      if (todas(6, x => x.gpu_c >= lim.gpu_c)) avisar('gpu', `Oye, se te está calentando la gráfica: va a ${Math.round(m.gpu_c)} °C.`)
      if (todas(6, x => x.cpu_c >= lim.cpu_c)) avisar('cpu', `Ojo, el procesador va a ${Math.round(m.cpu_c)} °C.`)
      const fps = r.muestras.map(x => x.fps).filter(v => v > 0).sort((a, b) => a - b)
      const med = fps.length >= 12 ? fps[Math.floor(fps.length / 2)] : 0
      if (med > 30 && todas(4, x => x.fps > 0 && x.fps < med * lim.fps_caida)) avisar('fps', `Se te han caído los FPS: de unos ${Math.round(med)} a ${Math.round(m.fps)}.`)
      const pings = r.muestras.filter(x => x.ping != null).slice(-3)
      if (pings.length === 3 && pings.every(x => x.ping === -1)) avisar('red', 'Se te ha caído la conexión a internet.')
      else if (pings.length === 3 && pings.every(x => x.ping >= lim.ping_ms)) avisar('ping', `Tu conexión va mal: ${Math.round(pings[2].ping)} ms de ping.`)
      if (Date.now() - r.ultimoEnvio > 60000) { // resumen del último minuto
        r.ultimoEnvio = Date.now()
        const u = ult(12), media = k => { const v = u.map(x => x[k]).filter(x => x != null && x >= 0); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null }
        const max = k => { const v = u.map(x => x[k]).filter(x => x != null); return v.length ? Math.max(...v) : null }
        bridge('POST', '/app/rendimiento', { juego: p.juego, t: Date.now() / 1000, fps: media('fps'), fps_min: u.map(x => x.fps).filter(x => x > 0).reduce((a, b) => Math.min(a, b), 1e9) || null,
          gpu_c: media('gpu_c'), gpu_c_max: max('gpu_c'), gpu_uso: media('gpu_uso'), cpu_c: media('cpu_c'), cpu_uso: media('cpu_uso'), ping: media('ping'), vram_mb: media('vram_mb'), gpu_w: media('gpu_w') }, 10000).catch(() => {})
      }
    } catch (e) { log('rendimiento: ' + e.message) }
  }, 5000)
}
async function terminarPartida() {
  const p = partida; partida = null
  log(`partida: termina ${p.juego} (${Math.round((Date.now() / 1000 - p.inicio) / 60)} min)`)
  bridge('POST', '/app/juego', { estado: 'termina', juego: p.juego, tienda: p.tienda, inicio: p.inicio, t: Date.now() / 1000 }, 10000).catch(() => {})
  if (p.estado) await deshacerModoJuego(p.estado, p.conf.afterburner || {})
}
async function deshacerModoJuego(estado, perfiles) {
  try { const r = await pc.modoJuego(false, [], estado, perfiles); log('modo juego quitado: ' + (r.hecho.join(', ') || 'prioridades normales')) } catch (e) { log('modo juego (quitar): ' + e.message) }
  try { fs.unlinkSync(MODO_JUEGO_F()) } catch { /* ya no estaba */ }
}
setTimeout(async () => { // al arrancar: si la app se cerró a mitad de partida y ya no hay juego, se deja el PC como estaba
  try {
    const g = JSON.parse(fs.readFileSync(MODO_JUEGO_F(), 'utf8'))
    if (!(await pc.juegosAbiertos()).length) { log('modo juego pendiente de quitar (la app se cerró jugando)'); await deshacerModoJuego({ plan: g.plan }, g.afterburner || {}) }
  } catch { /* no había nada pendiente */ }
  setInterval(vueltaPartidas, 8000)
  // 1.3: la biblioteca (y la cuenta de Steam) al servidor al arrancar y cada 30 min: avisos de actualizaciones,
  // recomendaciones y la lista de deseados de Steam. Sin jugar no cuesta nada (son listas que ya tiene cada tienda).
  const enviarBiblioteca = async () => {
    if (cfg.pcJarvis === false || cfg.juegos !== true || seguro.mal || process.platform !== 'win32') return
    try {
      const [bib, steamid] = await Promise.all([pc.biblioteca(true), pc.steamId()])
      await bridge('POST', '/app/biblioteca', { steamid, juegos: bib.map(j => ({ nombre: j.nombre, tienda: j.tienda, id: j.id, actualizar: !!j.actualizar })) }, 20000)
    } catch (e) { log('biblioteca: ' + e.message) }
  }
  setTimeout(enviarBiblioteca, 60000); setInterval(enviarBiblioteca, 30 * 60000)
}, 15000)
// 1.4: MODO OVERLAY. Con algo a pantalla completa delante (juego, máquina virtual, vídeo…), Windows lo pone por encima de
// Jarvis. Entonces Jarvis se hace pequeño en la esquina de ESA pantalla, deja pasar los clics, no se agranda y se vuelve
// a poner encima cada 2 s; los avisos también. Con un juego en exclusiva (Direct3D) los avisos van además DENTRO del juego
// (capa de RivaTuner). Al salir de la pantalla completa, todo como estaba.
let overlay = null, overlayEncima = null, overlayMirando = false
const NO_PANTALLA = /^(explorer|jarvis hud|shellexperiencehost|searchhost|startmenuexperiencehost|lockapp|textinputhost|applicationframehost)$/i
async function vueltaOverlay() {
  if (!win || win.isDestroyed() || process.platform !== 'win32' || cfg.overlay !== true || seguro.mal || overlayMirando) return
  overlayMirando = true   // de una en una: en un PC lento se amontonaban, y cada una que caducaba arrancaba otro PowerShell
  const f = await pc.pantallaCompleta().finally(() => { overlayMirando = false })
  if (f.estado == null) return
  const d = screen.getDisplayMatching({ x: f.x || 0, y: f.y || 0, width: Math.max(1, f.w || 1), height: Math.max(1, f.h || 1) })
  const cubre = f.w >= d.bounds.width && f.h >= d.bounds.height
  const completa = !NO_PANTALLA.test(f.proceso || '') && mode !== 'grande' && ([2, 3, 4].includes(f.estado) || cubre)
  if (completa && !overlay) entrarOverlay(d, f)
  else if (!completa && overlay) salirOverlay()
  else if (overlay) overlay.exclusiva = f.estado === 3
}
function entrarOverlay(d, f) {
  overlay = { modo: mode, exclusiva: f.estado === 3, proceso: f.proceso }
  log(`overlay: ${f.proceso} a pantalla completa${overlay.exclusiva ? ' (exclusiva)' : ''} · Jarvis en pequeño`)
  send('command', 'overlay-on')
  const t = { w: 150, h: 170 }
  try {
    win.setIgnoreMouseEvents(true, { forward: true }); win.setFocusable(false)
    win.setBounds({ x: d.bounds.x + d.bounds.width - t.w - 12, y: d.bounds.y + d.bounds.height - t.h - 12, width: t.w, height: t.h })
    win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop()
  } catch (e) { log('overlay: ' + e.message) }
  clearInterval(overlayEncima)
  overlayEncima = setInterval(() => { try { if (overlay && win && !win.isDestroyed()) { win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop() } } catch { /* nada */ } }, 2000)
}
function salirOverlay() {
  const o = overlay; overlay = null; clearInterval(overlayEncima)
  log('overlay: fin de la pantalla completa · Jarvis como estaba')
  try { win.setIgnoreMouseEvents(false); win.setFocusable(true); win.setAlwaysOnTop(true, 'floating') } catch { /* nada */ }
  mode = 'saliendo'; placeWindow(o.modo === 'grande' ? 'compact' : o.modo)
  send('command', 'overlay-off')
}
setInterval(() => { vueltaOverlay().catch(() => {}) }, 2000)

// Al conectar con el servidor: ¿sigue el modo estudio? y, si el PC acaba de encenderse, el evento «arranque» (saludo)
let arranqueEnviado = false, ultAvisoManos = 0
// Antes de coger el ratón y el teclado, siempre se avisa en pantalla (una vez por racha de 3 minutos) y se deja leer.
async function avisoManos() {
  const ya = Date.now() - ultAvisoManos < 180000; ultAvisoManos = Date.now(); marcaPC(12)
  if (!ya) { avisoGrande('Voy a manejar tu ordenador con el ratón y el teclado. Si mueves el ratón, me paro. Si algo se atasca: Ctrl+Alt+Mayús+Retroceso.'); await new Promise(r => setTimeout(r, 2000)) }
}
let manosArrancadas = false
async function alConectar() {
  if (!manosArrancadas && !seguro.mal) { manosArrancadas = true; require('./manos').arrancar({ bridge, log, cfg, sshPath, sshBaseArgs, avisar: avisoManos }).catch(e => log('manos: ' + e.message)) }
  bridge('GET', '/app/vigilancia', null, 10000).then(v => { if (v && v.activo !== vigilando) vigilarJuegos(!!v.activo) }).catch(() => {})
  if (arranqueEnviado || os.uptime() > 15 * 60) return
  arranqueEnviado = true
  let dispositivos = []
  try { dispositivos = (await pc.ejecutar({ accion: 'dispositivos', args: {} }, log)).datos?.dispositivos || [] } catch { /* sin datos */ }
  log('PC recién encendido: evento arranque (' + dispositivos.length + ' dispositivos de audio)')
  bridge('POST', '/app/evento', { tipo: 'arranque', datos: { dispositivos, uptime: Math.round(os.uptime()) } }, 10000).catch(() => {})
}
// Permisos de Spotify (y Discord por web): el navegador vuelve a http://127.0.0.1:8899/<servicio>?code=… y se manda al servidor
const srvPermisos = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:8899'); const servicio = u.pathname.slice(1); const code = u.searchParams.get('code')
  let msg = 'Algo no ha ido bien: vuelve a pedírselo a Jarvis.'
  if (['spotify', 'discord'].includes(servicio) && code) {
    try { await bridge('POST', '/app/oauth', { servicio, code }, 20000); msg = `¡Listo! Jarvis ya puede usar tu ${servicio === 'spotify' ? 'Spotify' : 'Discord'}. Puedes cerrar esta pestaña.` } catch (e) { msg = 'No se pudo guardar el permiso: ' + e.message }
  } else if (u.searchParams.get('error')) msg = 'Has rechazado el permiso. Si fue sin querer, pídeselo otra vez a Jarvis.'
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><meta charset="utf-8"><title>Jarvis</title><body style="background:#03070c;color:#5fe3ff;font:20px system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>${msg}</p>`)
})
escucharConReintento(srvPermisos, 8899, 'permisos')
// 0.9.18.2: las órdenes del PC, DE UNA EN UNA y en orden de llegada. El 5/12 Jarvis mandó a la vez «pon Spotify delante» y
// «Alt+F4»: la tecla llegó antes que la ventana y cerró Discord (o sacó el «Apagar el equipo» en el escritorio).
let colaPC = Promise.resolve()
function ejecutarPC(c) { colaPC = colaPC.then(() => ejecutarPCAhora(c)).catch(() => {}); return colaPC }
async function ejecutarPCAhora(c) {
  let r
  if (PC_VISIBLE.has(c.accion)) marcaPC(c.accion === 'gestos_juego' ? 30 : 12) // 1.6.2
  if (c.accion === 'discord') { // 0.9.18.2: Discord oficial (RPC local)
    let r; try { r = await require('./discord').hacer(c.args || {}, bridge, log) } catch (e) { r = { ok: false, detalle: 'Discord: ' + String(e.message || e).slice(0, 250) } }
    log(`discord: ${c.args?.que} → ${r.ok ? 'ok' : 'no'} ${r.detalle}`); return responder(c, r)
  }
  if (seguro.mal) return responder(c, { ok: false, detalle: 'La app está en modo seguro porque la última vez no se cerró bien: ahora no puedo usar este ordenador. La persona puede volver al modo normal desde el icono de Jarvis, junto al reloj.' })
  if (c.accion === 'apagar') return responder(c, ordenApagar(c.args || {}))
  if (c.accion === 'cancelar_apagado') return responder(c, cancelarApagado())
  if (c.accion === 'hud') { // 1.0.0: «ponte en grande», «abre el mapa aquí dentro / en otra ventana»
    const a = c.args || {}, hecho = []
    if (['grande', 'normal', 'pequeno'].includes(a.modo)) { win.show(); send('command', a.modo); hecho.push({ grande: 'en grande (todo el ordenador)', normal: 'en tamaño ventana', pequeno: 'en pequeño' }[a.modo]) }
    if (a.panel && PANEL[a.panel]) { abrirPanel(a.panel, a.donde === 'fuera' || a.donde === 'dentro' ? a.donde : undefined); hecho.push(`${a.panel} abierto${a.donde === 'fuera' ? ' en otra ventana' : a.donde === 'dentro' ? ' dentro de Jarvis' : ''}`) }
    return responder(c, hecho.length ? { ok: true, detalle: 'HUD: ' + hecho.join('; ') } : { ok: false, detalle: 'Falta modo (grande|normal|pequeno) o panel (mapa|chats|oficina|capacidades)' })
  }
  if (c.accion === 'que_se_hacer') { abrirCapacidades(); return bridge('POST', '/app/resultado', { id: c.id, ok: true, detalle: 'Abierta la ventana «Qué sé hacer»' }, 10000).catch(() => {}) }
  if (c.accion === 'guardar_clave') { // la persona ha copiado una clave: va al servidor sin que la vea la IA ni quede en el registro
    const { clipboard } = require('electron'); const valor = clipboard.readText()
    try { r = await bridge('POST', '/app/clave', { nombre: String(c.args?.clave || ''), valor }, 15000); if (r.ok) clipboard.clear() } catch { r = { ok: false, detalle: 'No he podido guardarla' } }
    log(`app: guardar_clave ${c.args?.clave} → ${r.ok ? 'guardada' : 'no'}`)
    return bridge('POST', '/app/resultado', { id: c.id, ok: !!r.ok, detalle: r.detalle }, 10000).catch(() => {})
  }
  if (c.accion === 'version_app' || c.accion === 'actualizar_app') { // la propia app: no depende del permiso de usar el PC
    try { r = await (c.accion === 'version_app' ? estadoVersion() : pedirActualizacion('Jarvis')) } catch (e) { r = { ok: false, detalle: String(e.message || e).slice(0, 300) } }
    log(`app: ${c.accion} → ${r.detalle}`)
    return bridge('POST', '/app/resultado', { id: c.id, ...r }, 10000).catch(() => {})
  }
  if (cfg.pcJarvis === false) r = { ok: false, detalle: 'Tony ha quitado el permiso para que Jarvis use este PC (menú de la bandeja de la app).' }
  else try { r = await pc.ejecutar(c, log) } catch (e) { r = { ok: false, detalle: String(e.message || e).slice(0, 300) } }
  log(`pc: ${c.accion} → ${r.ok ? 'ok' : 'no'} ${String(r.detalle || '').slice(0, 120)}`)
  bridge('POST', '/app/resultado', { id: c.id, ...r }, 10000).catch(e => log('pc: no pude devolver el resultado: ' + e.message))
}
bucleDeOrdenes()
app.on('will-quit', () => { try { pc.parar() } catch { /* nada */ } try { require('./manos').parar() } catch { /* nada */ } })
setTimeout(() => { if (cfg.pcJarvis !== false && !LIGERO) pc.calentar() }, 5000) // PowerShell abierto y apps en memoria antes de la 1.ª orden
const enc = encodeURIComponent
const fallo = e => ({ error: String(e.message || e).slice(0, 300) })
ipcMain.handle('docs:lista', (_e, id, p) => bridge('GET', `/docs/lista?id=${enc(id)}&p=${p | 0}`, null, 20000).catch(fallo))
ipcMain.handle('docs:buscar', (_e, q) => bridge('GET', `/docs/buscar?q=${enc(q)}`, null, 20000).catch(fallo))
ipcMain.handle('docs:leer', (_e, id) => bridge('GET', `/docs/leer?id=${enc(id)}`, null, 60000).catch(fallo))
ipcMain.handle('docs:guardar', (_e, id, texto, m) => bridge('POST', '/docs/guardar', { id, texto, m }, 60000).catch(fallo))
function bajar(id, destino) { // descarga en streaming del puente a un archivo del PC
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: cfg.localBridgePort, path: `/docs/descargar?id=${enc(id)}`, method: 'GET', timeout: 600000,
      headers: { Authorization: `Bearer ${token}` } }, res => {
      if (res.statusCode !== 200) { let raw = ''; res.on('data', c => { raw += c }); res.on('end', () => { let j = {}; try { j = JSON.parse(raw) } catch {} reject(new Error(j.error || `HTTP ${res.statusCode}`)) }); return }
      const out = fs.createWriteStream(destino); res.pipe(out); out.on('finish', () => resolve(destino)); out.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('tiempo de espera agotado'))); req.on('error', reject); req.end()
  })
}
const nombreSeguro = n => String(n || 'archivo').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 180)
ipcMain.handle('docs:descargar', async (e, id, nombre) => {
  const w = BrowserWindow.fromWebContents(e.sender)
  const r = await dialog.showSaveDialog(w, { defaultPath: path.join(app.getPath('downloads'), nombreSeguro(nombre)) })
  if (r.canceled || !r.filePath) return { cancelado: true }
  try { await bajar(id, r.filePath); log('descarga: ' + r.filePath); return { ok: true, ruta: r.filePath } } catch (err) { return fallo(err) }
})
ipcMain.handle('docs:abrir-pc', async (_e, id, nombre) => {
  try {
    const dir = path.join(os.tmpdir(), 'jarvis-hud'); fs.mkdirSync(dir, { recursive: true })
    const destino = path.join(dir, nombreSeguro(nombre)); await bajar(id, destino)
    const err = await shell.openPath(destino); return err ? { error: err } : { ok: true }
  } catch (err) { return fallo(err) }
})
ipcMain.handle('chats:listar', () => bridge('GET', '/chats', null, 30000).catch(fallo))
ipcMain.handle('chats:conversacion', (_e, chat, n) => bridge('GET', `/chats/conversacion?chat=${enc(chat)}&n=${n | 0}`, null, 30000).catch(fallo))
ipcMain.handle('chats:enviar', (_e, chat, texto) => bridge('POST', '/chats/enviar', { chat, texto }, 30000).catch(fallo))
ipcMain.handle('hud:despedida', (_e, texto) => bridge('POST', '/despedida', { texto: String(texto || '').slice(0, 300) }, 5000).catch(fallo))
ipcMain.handle('chats:artefactos', (_e, chat) => bridge('GET', `/chats/artefactos?chat=${enc(chat)}`, null, 30000).catch(fallo))
// Visor de artefactos dentro de la app: ventana aparte con su propia sesión de claude.ai (la primera vez pide iniciar sesión).
// Sin acceso a nada del PC (sin preload, aislada). Otros enlaces se abren en el navegador.
const LOGIN = /^https:\/\/([a-z0-9-]+\.)*(claude\.ai|anthropic\.com|google\.com|googleusercontent\.com|apple\.com|live\.com|microsoftonline\.com)\//
function verArtefacto(url, titulo) {
  if (!/^https:\/\/claude\.ai\//.test(String(url))) return
  const wa = screen.getPrimaryDisplay().workArea
  const w = new BrowserWindow({ width: Math.min(1360, wa.width - 60), height: Math.min(900, wa.height - 40), title: titulo ? `${titulo} · Jarvis` : 'Artefacto · Jarvis',
    backgroundColor: '#03070c', autoHideMenuBar: true, icon: trayIcon(),
    webPreferences: { partition: 'persist:claude', sandbox: true, contextIsolation: true, nodeIntegration: false } })
  w.webContents.setWindowOpenHandler(({ url: u }) => LOGIN.test(u)
    ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:claude', sandbox: true } } }
    : (/^https:\/\//.test(u) && shell.openExternal(u), { action: 'deny' }))
  w.webContents.on('will-navigate', (e, u) => { if (!LOGIN.test(u)) { e.preventDefault(); if (/^https:\/\//.test(u)) shell.openExternal(u) } })
  w.loadURL(String(url)); log('visor de artefactos: ' + url)
}
ipcMain.on('artefacto:ver', (_e, url, titulo) => verArtefacto(url, titulo))
ipcMain.handle('mapa:listo', () => { const p = mapaPendiente; mapaPendiente = []; return p })
ipcMain.handle('chats:listo', () => { const c = chatPedido; chatPedido = null; return c })
ipcMain.on('abrir-enlace', (_e, url) => { if (/^https?:\/\/[^\s]+$/.test(String(url))) shell.openExternal(String(url)) })
ipcMain.on('mapa:toggle', () => toggleMapa())
ipcMain.on('mapa:close', () => { if (mapaWin && !mapaWin.isDestroyed()) mapaWin.close() })
ipcMain.on('chats:toggle', () => toggleChats())
ipcMain.handle('app:capacidades', () => bridge('GET', '/app/capacidades', null, 20000).catch(fallo))
ipcMain.on('capacidades:toggle', () => toggleCapacidades())
ipcMain.on('capacidades:close', () => { if (capWin && !capWin.isDestroyed()) capWin.close() })
ipcMain.on('chats:close', () => { if (chatsWin && !chatsWin.isDestroyed()) chatsWin.close() })

function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload) }

function trayIcon() {
  // Icono de anillo cian dibujado en un PNG de 32x32 incluido en assets.
  const p = path.join(__dirname, 'assets', 'icon.png')
  return fs.existsSync(p) ? nativeImage.createFromPath(p) : nativeImage.createEmpty()
}

async function createWindow() {
  const port = await startUiServer(); uiPort = port
  win = new BrowserWindow({
    width: SIZES.compact.w, height: SIZES.compact.h, frame: false, transparent: CRISTAL, resizable: false,
    alwaysOnTop: !LIGERO, skipTaskbar: !LIGERO, hasShadow: false, show: false, fullscreenable: true, backgroundColor: CRISTAL ? '#00000000' : '#04080d',
    title: 'Jarvis HUD', icon: trayIcon(),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  })
  if (LIGERO && CRISTAL) {   // en grande tapa la barra de tareas solo mientras se usa: con Alt+Tab o el Administrador de tareas, deja paso
    const pon = win.setAlwaysOnTop.bind(win); win.encima = si => { try { si ? pon(true, 'screen-saver') : pon(false) } catch { /* cerrada */ } }
    win.on('blur', () => win.encima(false)); win.on('focus', () => { if (mode === 'grande') win.encima(true) })
  }
  if (LIGERO) { win.setAlwaysOnTop = () => {}; win.setIgnoreMouseEvents = () => {} }   // nunca tapa a los demás programas ni deja de recoger el ratón
  else win.setAlwaysOnTop(true, 'floating')
  for (const e of ['session-end', 'query-session-end']) win.on(e, () => seguro.bien())   // Windows se apaga: es un cierre normal
  win.on('unresponsive', () => { log('ventana: no responde'); suelta('no responde') }); win.webContents.on('render-process-gone', (_e, d) => log('ventana: se ha caído (' + d.reason + ')'))
  win.on('moved', () => { if (mode === 'grande' || mode === 'saliendo' || overlay) return; const b = win.getBounds(); anchor = { right: b.x + b.width, bottom: b.y + b.height }; cfg.anchor = anchor; saveConfig() })
  placeWindow('compact')
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', e => e.preventDefault())
  await win.loadURL(`http://127.0.0.1:${port}/${LIGERO ? '?ligero=1' + (CRISTAL ? '' : '&opaco=1') : ''}`)
  win.show()
  if (LIGERO && !process.argv.includes('--al-encender')) send('command', 'normal')   // abre en tamaño ventana, con el chat a la vista
  if (!seguro.mal) setTimeout(() => novedades(false), 4000)
  if (seguro.mal) avisoSeguro()
  else if (cfg.aviso3d) { dialog.showMessageBox({ type: 'info', title: 'Jarvis', message: 'He vuelto al modo ligero', detail: `He quitado los efectos 3D porque ${cfg.aviso3d}. Todo lo demás funciona igual.` }).catch(() => {}); cfg.aviso3d = ''; saveConfig() }
  if (!LIGERO) { setTimeout(() => mal3d('la ventana no respondía'), 30000); win.on('unresponsive', () => mal3d('la ventana no respondía')) }

  tray = new Tray(trayIcon())
  tray.setToolTip('Jarvis HUD')
  tray.setContextMenu(menuBandeja = Menu.buildFromTemplate([
    { label: 'Mostrar / ocultar', click: () => (win.isVisible() ? win.hide() : win.show()) },
    { label: 'Hablar con Jarvis   (Ctrl+Alt+Espacio)', click: () => send('command', 'talk') },
    { label: 'Cambiar tamaño   (Ctrl+Alt+J)', click: () => send('command', 'toggle-size') },
    { label: 'Oficina   (Ctrl+Alt+O)', click: () => toggleOffice() },
    { label: 'Mapa de documentos   (Ctrl+Alt+M)', click: () => toggleMapa() },
    { label: 'Chats de Claude Code   (Ctrl+Alt+H)', click: () => toggleChats() },
    { label: 'Qué sé hacer', click: () => toggleCapacidades() },
    { label: 'Aspecto', submenu: [
      { label: `Automático (en este PC: ${APTO.si && !cfg.mal3d ? 'completo' : 'ligero'})`, type: 'radio', checked: !['completo', 'ligero'].includes(cfg.aspecto), click: () => { cfg.aspecto = 'auto'; guardaYa(); if (LIGERO === (APTO.si && !cfg.mal3d)) reiniciaApp() } },
      { label: 'Completo, con 3D', type: 'radio', checked: cfg.aspecto === 'completo', click: () => { if (LIGERO) pide3d('El aspecto completo'); else { cfg.aspecto = 'completo'; guardaYa() } } },
      { label: 'Ligero', type: 'radio', checked: cfg.aspecto === 'ligero', click: () => cambiar3d(false) },
      ...(LIGERO && !seguro.mal ? [{ type: 'separator' }, { label: 'Fondo transparente (reinicia la app)', type: 'checkbox', checked: CRISTAL, click: i => { cfg.fondoOpaco = !i.checked; guardaYa(); reiniciaApp() } }] : [])] },
    { label: 'Novedades de esta versión', click: () => novedades(true) },
    ...(seguro.mal ? [{ label: 'Salir del modo seguro (reinicia la app)', click: salirDeSeguro }] : []),
    { label: 'Actualizaciones', submenu: [
      { id: 'act-solo', label: 'Actualizarse solo', type: 'radio', checked: cfg.actualizar === 'solo', click: () => actualizaciones({ accion: 'modo', modo: 'solo' }) },
      { id: 'act-avisar', label: 'Avisarme antes', type: 'radio', checked: cfg.actualizar !== 'solo', click: () => actualizaciones({ accion: 'modo', modo: 'avisar' }) },
      { type: 'separator' }, { label: 'Buscar ahora', click: () => actualizaciones({ accion: 'buscar' }, true) }] },
    { label: 'Escucha de «Hey Jarvis»', type: 'checkbox', checked: true, click: i => send('command', i.checked ? 'wake-on' : 'wake-off') },
    { label: 'Dejar que Jarvis use este PC', type: 'checkbox', checked: cfg.pcJarvis !== false, click: i => { cfg.pcJarvis = i.checked; saveConfig(); const m = require('./manos'); if (i.checked && !seguro.mal) m.reanudar(); else m.parar() } },
    { label: 'Avisos y ayudas para juegos', type: 'checkbox', checked: cfg.juegos === true, click: i => { cfg.juegos = cfg.overlay = i.checked; saveConfig() } },
    { label: 'Grabar para entrenar el oído', type: 'checkbox', checked: cfg.recordTraining !== false, click: i => { cfg.recordTraining = i.checked; saveConfig(); send('command', i.checked ? 'rec-on' : 'rec-off') } },
    { label: 'Sonidos', type: 'checkbox', checked: cfg.sounds !== false, click: i => { cfg.sounds = i.checked; saveConfig(); send('command', i.checked ? 'sounds-on' : 'sounds-off') } },
    { label: 'Arrancar con Windows', type: 'checkbox', checked: !!cfg.autostart, click: i => { cfg.autostart = i.checked; saveConfig(); applyAutostart() } },
    { type: 'separator' },
    { label: 'Abrir registro de errores', click: () => shell.openPath(logPath) },
    { label: 'Salir', click: () => { quitting = true; app.quit() } }
  ]))
  tray.on('click', () => (win.isVisible() ? win.focus() : win.show()))
}

let menuBandeja = null
// La versión de Jarvis en el servidor (actualizar.py). La app se cambia después con su propio actualizador.
async function actualizaciones(pedido, ver) {
  let r; try { r = await bridge(pedido ? 'POST' : 'GET', '/app/actualizar', pedido || null, 620000) } catch (e) { r = { error: 'No llego al servidor' } }
  if (r.modo) { cfg.actualizar = r.modo; saveConfig(); const m = menuBandeja?.getMenuItemById('act-' + r.modo); if (m) m.checked = true }
  if (r.error && pedido) return dialog.showMessageBox({ type: 'warning', title: 'Actualizaciones', message: 'No he podido', detail: String(r.error).slice(0, 300) })
  if (!ver) return
  const n = r.nueva, x = await dialog.showMessageBox({ type: 'info', title: 'Actualizaciones', message: n ? `Hay una versión nueva: la ${n.version}` : `Tienes la última versión: la ${r.instalada}`,
    detail: n ? [n.resumen, n.necesita && 'Necesita algo de ti: ' + n.necesita].filter(Boolean).join('\n\n').slice(0, 700) : '', buttons: n ? ['Instalar', 'Ahora no'] : ['Vale'], cancelId: n ? 1 : 0 })
  if (n && x.response === 0) actualizaciones({ accion: 'instalar' })
}

// Lo nuevo, contado en lenguaje normal: una vez después de actualizarse, y cuando se quiera desde el icono. Sale de novedades.json.
function novedades(pedidas) {
  const v = app.getVersion(), antes = cfg.novedadesVistas || cfg.vieneDe || ''
  if (cfg.novedadesVistas !== v) { cfg.novedadesVistas = v; saveConfig() }
  if (!pedidas && !(antes && masNueva(v, antes))) return   // recién instalada: no hay nada con lo que comparar
  let todas = {}; try { todas = JSON.parse(fs.readFileSync(path.join(__dirname, 'novedades.json'), 'utf8')) } catch { /* sin lista */ }
  const id = app.getLocale().startsWith('en') ? 'en' : 'es'
  const cosas = Object.keys(todas).filter(x => !masNueva(x, v) && (pedidas ? x === v : masNueva(x, antes))).sort((a, b) => masNueva(a, b) ? -1 : 1).flatMap(x => todas[x][id] || [])
  if (!cosas.length && !pedidas) return
  dialog.showMessageBox({ type: 'info', title: 'Jarvis', message: id === 'en' ? `What's new in ${v}` : `Esto es lo nuevo de la ${v}`, detail: cosas.slice(0, 12).map(x => '• ' + x).join('\n\n') || '—', buttons: [id === 'en' ? 'Got it' : 'Entendido'] }).catch(() => {})
}
function salirDeSeguro() { reiniciaApp() }
function avisoSeguro() {
  log('MODO SEGURO: la última vez la app no se cerró bien')
  dialog.showMessageBox({ type: 'warning', title: 'Jarvis · modo seguro', message: 'La última vez Jarvis no se cerró bien', detail: 'Lo abro en modo seguro: solo el chat, sin efectos 3D y sin usar tu ratón ni tu teclado. Si el ordenador se bloqueó, sigue así y cuéntalo. Si solo se fue la luz o lo cerraste a la fuerza, puedes volver a lo normal.', buttons: ['Seguir en modo seguro', 'Volver a lo normal'], defaultId: 0, cancelId: 0 })
    .then(r => { if (r.response === 1) salirDeSeguro() }).catch(() => {})
}

// Micrófono permitido solo para nuestra propia interfaz local.
function allowMedia() {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const ok = permission === 'media' && /^http:\/\/127\.0\.0\.1:\d+\//.test(details.requestingUrl || wc.getURL())
    cb(ok)
  })
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) =>
    permission === 'media' && /^http:\/\/127\.0\.0\.1:\d+/.test(origin || ''))
}

// ---------------------------------------------------------------- IPC
// Con efectos 3D, la ventana mide sus primeros segundos (ligero-ui.js). Si va mal, o ni contesta, se vuelve sola al modo ligero.
let medido3d = false
function mal3d(porque) { if (LIGERO || medido3d) return; medido3d = true; log('efectos 3D: vuelvo al modo ligero (' + porque + ')'); cambiar3d(false, porque) }
ipcMain.on('hud:efectos', (_e, d) => {
  const g = String(d?.grafica || '').slice(0, 120); log(`efectos 3D: ${Number(d?.fps) || 0} imágenes por segundo, la peor espera ${Number(d?.peor) || 0} ms, ${g}`)
  if (/swiftshader|llvmpipe|basic render|software/i.test(g)) return mal3d('este ordenador no tiene una gráfica que pueda con el 3D')
  if (!(d?.fps >= 24) || d.peor > 1500) return mal3d('iba a tirones en este ordenador')
  medido3d = true
})
ipcMain.handle('hud:fuente-pantalla', async () => { // 1.6.2: identificador de la pantalla, para captar el sonido del sistema
  try { const { desktopCapturer } = require('electron'); return (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }))[0]?.id || null }
  catch (e) { log('sonido del PC: ' + String(e.message || e).slice(0, 120)); return null }
})
ipcMain.handle('hud:config', async () => {
  const remote = await bridge('GET', '/config', null, 8000).catch(() => ({}))
  return { stopPhrases: remote.stop_phrases || ['stop', 'adiós'], idleCloseSeconds: cfg.idleCloseSeconds, maxSessionMinutes: cfg.maxSessionMinutes,
    parkAfterSeconds: cfg.parkAfterSeconds, resumeIdleSeconds: cfg.resumeIdleSeconds, recordTraining: cfg.recordTraining !== false }
})
ipcMain.handle('hud:recording', async (_e, chunk) => bridge('POST', '/grabacion', chunk, 60000))
ipcMain.handle('hud:frase', async (_e, frase) => bridge('POST', '/oido/frase', frase, 8000))  // 1.0.2: frase a frase, en directo
ipcMain.handle('hud:decisiones', async (_e, desde, espera) => bridge('GET', `/oido/decisiones?desde=${Number(desde) || 0}&espera=${Math.min(25, Number(espera) || 0)}`, null, 30000))  // 1.2.2
ipcMain.handle('hud:live-session', async (_e, sdp, history) => bridge('POST', '/live/session', { sdp, history }, 45000))
ipcMain.handle('hud:ask', async (_e, text, context, conversation) => bridge('POST', '/ask', { text, context, conversation }, 310000))
let greetingCache = null
ipcMain.handle('hud:greeting', async () => (greetingCache = greetingCache || await bridge('GET', '/greeting', null, 40000)))
ipcMain.handle('hud:status', async () => bridge('GET', '/status', null, 90000))
ipcMain.handle('hud:chat-historial', async (_e, n) => bridge('GET', `/chat/historial?n=${Math.min(200, Number(n) || 60)}`, null, 15000))  // chat escrito (sin voz)
// Encargo con actividad en directo: cada línea NDJSON del puente se reenvía a la interfaz.
// tag = {gen, d}: llamada y delegación que hicieron el encargo; va en cada aviso para no mezclar llamadas.
// 1.5.1: encargos en marcha por conversación, para poder pararlos («para», «adiós», «deja de usar mi ordenador»)
const encargos = new Map()
ipcMain.handle('hud:cancelar', async (_e, conversation) => {
  const conv = String(conversation || 'default'), reqs = encargos.get(conv) || new Set()
  for (const r of reqs) { try { r.destroy(new Error('parado por Tony')) } catch { /* ya cerrado */ } }
  encargos.delete(conv)
  try { return await bridge('POST', '/cancelar', { conversation: conv }, 8000) } catch (e) { log('cancelar: ' + e.message); return { ok: false } }
})
ipcMain.handle('hud:ask-stream', (_e, text, context, conversation, tag) => new Promise((resolve, reject) => {
  const mark = tag && typeof tag === 'object' ? { gen: Number(tag.gen), d: String(tag.d || '') } : {}
  const data = Buffer.from(JSON.stringify({ text, context, conversation }))
  const req = http.request({ host: '127.0.0.1', port: cfg.localBridgePort, path: '/ask-stream', method: 'POST', timeout: 340000,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': data.length } }, res => {
    if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)) }
    let buf = '', answer = null, failed = null, epoca
    res.setEncoding('utf8')
    res.on('data', chunk => {
      buf += chunk
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const lineTxt = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
        if (!lineTxt) continue
        let ev; try { ev = JSON.parse(lineTxt) } catch { continue }
        if (ev.t === 'done') { answer = ev.answer || ''; epoca = ev.epoca }
        else if (ev.t === 'error') failed = ev.text
        else send('activity', { ...ev, ...mark })
      }
    })
    res.on('end', () => (failed && answer === null ? reject(new Error(failed)) : resolve({ answer: answer || '', epoca })))
  })
  const conv = String(conversation || 'default')
  if (!encargos.has(conv)) encargos.set(conv, new Set())
  encargos.get(conv).add(req)
  req.on('close', () => { encargos.get(conv)?.delete(req) })
  req.on('timeout', () => req.destroy(new Error('tiempo de espera agotado')))
  req.on('error', reject)
  req.write(data); req.end()
}))
// 1.5: VÍA RÁPIDA de voz (sistema doble): el puente dice el texto con la voz de Jarvis y el audio (PCM 24 kHz) llega por
// trozos; se reenvía a la interfaz según llega para que empiece a sonar cuanto antes. Se puede cortar (Tony le interrumpe).
const hablas = new Map()
ipcMain.handle('hud:habla', (_e, id, texto) => new Promise((resolve, reject) => {
  id = String(id || '')
  const req = http.request({ host: '127.0.0.1', port: cfg.localBridgePort, path: '/habla?texto=' + encodeURIComponent(String(texto || '').slice(0, 600)),
    method: 'GET', timeout: 45000, headers: { Authorization: `Bearer ${token}` } }, res => {
    if (res.statusCode !== 200) { res.resume(); hablas.delete(id); return reject(new Error(`HTTP ${res.statusCode}`)) }
    let n = 0
    res.on('data', c => { n += c.length; send('habla', { id, pcm: c }) })
    res.on('end', () => { hablas.delete(id); send('habla', { id, fin: true }); resolve({ bytes: n }) })
    res.on('error', e => { hablas.delete(id); reject(e) })
  })
  hablas.set(id, req)
  req.on('timeout', () => req.destroy(new Error('tiempo de espera agotado')))
  req.on('error', e => { hablas.delete(id); reject(e) })
  req.end()
}))
ipcMain.handle('hud:habla-parar', (_e, id) => { const r = hablas.get(String(id || '')); if (r) { r.destroy(); hablas.delete(String(id)) } return true })
ipcMain.handle('hud:transcript', async (_e, conversation, turnos) => bridge('POST', '/voz-transcripcion', { conversation: String(conversation || ''), turnos: Array.isArray(turnos) ? turnos.slice(0, 2000) : [] }, 20000))
ipcMain.handle('hud:approve', async (_e, runId, choice, requestId) => bridge('POST', '/approve', { run_id: String(runId || ''), request_id: String(requestId || ''), choice: choice === 'once' ? 'once' : 'deny' }, 30000))
ipcMain.handle('hud:verify', async (_e, pcm16b64, meta) => bridge('POST', '/verify', { pcm16_b64: pcm16b64, rate: 16000, meta: meta && typeof meta === 'object' ? meta : {} }, 15000))
ipcMain.handle('hud:notify-approval', async (_e, text, command) => bridge('POST', '/aviso-permiso', { text: String(text || '').slice(0, 300), command: String(command || '').slice(0, 200) }, 30000))
ipcMain.handle('hud:prefs', () => ({ sounds: cfg.sounds !== false, pinned: !!cfg.pinned }))
ipcMain.on('hud:save-pref', (_e, key, value) => { if (['pinned', 'sounds'].includes(key)) { cfg[key] = !!value; saveConfig() } })
// La ventana avisa cada 2 s de que sigue viva. Si en grande calla 8 s, deja de tapar la pantalla.
let vivaT = Date.now(), calladaT = 0
ipcMain.on('hud:viva', () => { vivaT = Date.now(); if (calladaT) { calladaT = 0; log('ventana: vuelve a responder') } })
function suelta(porque) {
  if (calladaT || !win || win.isDestroyed() || mode !== 'grande') return
  calladaT = Date.now(); log('ventana: ' + porque + ' en grande: dejo libre la pantalla')
  try { win.setIgnoreMouseEvents(true); win.setAlwaysOnTop(false); if (win.isFullScreen()) win.setFullScreen(false); win.minimize() } catch { /* nada */ }
  send('command', 'normal'); mode = 'saliendo'; setTimeout(() => { try { win.setIgnoreMouseEvents(false) } catch { /* nada */ } }, 3000)
}
setInterval(() => { if (mode === 'grande' && Date.now() - vivaT > 8000) suelta('no responde') }, 2000)
ipcMain.on('hud:pide3d', (_e, que) => pide3d(String(que || 'Esto').slice(0, 40)))
ipcMain.on('chats:abrir-uno', (_e, c) => abrirChats(String(c || '').slice(0, 60) || undefined))
ipcMain.handle('hud:oficina', () => bridge('GET', '/oficina', null, 40000).catch(fallo))
ipcMain.on('hud:mode', (_e, m) => { if (overlay) { if (m !== 'compact') send('command', 'overlay-on'); return } placeWindow(m === 'expanded' || m === 'grande' ? m : 'compact'); if (m === 'compact') for (const a of acoplados()) { a.activo = false; a.view.setVisible(false) } panelesCambian() })
ipcMain.on('hud:log', (_e, msg) => log('ui:', String(msg).slice(0, 2000)))
ipcMain.on('hud:hide', () => win && win.hide())
ipcMain.on('office:toggle', () => toggleOffice())
// Memoria de la mosca (su mapa): un archivo JSON por mosca en la carpeta de datos de la app (sobrevive a cerrar la app)
const flyDir = path.join(userDir, 'mosca')
const flyId = id => /^[a-z0-9-]{1,40}$/.test(String(id)) ? String(id) : null
ipcMain.handle('fly:load', async (_e, id) => {
  const k = flyId(id); if (!k) return null
  try { return JSON.parse(fs.readFileSync(path.join(flyDir, k + '.json'), 'utf8')) } catch { return null }
})
ipcMain.handle('fly:save', async (_e, id, data) => {
  const k = flyId(id); if (!k) return false
  const txt = JSON.stringify(data); if (txt.length > 8_000_000) return false
  try { fs.mkdirSync(flyDir, { recursive: true }); const f = path.join(flyDir, k + '.json'); fs.writeFileSync(f + '.tmp', txt); fs.renameSync(f + '.tmp', f); return true }
  catch (e) { log('mosca: no se pudo guardar su memoria: ' + e); return false }
})
ipcMain.on('office:close', () => { if (officeWin && !officeWin.isDestroyed()) officeWin.close() })
// Jarvis hablando → el holograma de recepción se ilumina
ipcMain.on('hud:talking', (_e, v) => {
  talking = !!v; if (officeWin && !officeWin.isDestroyed()) officeWin.webContents.send('jarvis-talking', !!v)
  if (!talking && actualizacionPendiente) setTimeout(() => { if (!talking && actualizacionPendiente) actualizar(actualizacionPendiente) }, 5000) // al colgar
})

// ---------------------------------------------------------------- actualización automática (a petición y de noche)
// La app se baja la versión nueva del puente, comprueba su huella y deja a un script de PowerShell la instalación:
// espera a que esta app se cierre, aparta la carpeta actual a «<carpeta>.anterior», descomprime la nueva en su sitio
// y la arranca. Si la nueva se cierra sola al arrancar, vuelve a la anterior. Los ajustes (config.json) están en
// %APPDATA% y no se tocan. Nunca en mitad de una llamada.
let actualizacionPendiente = null, actualizando = false
const vnum = v => String(v || '0').split(/[.-]/).map(n => parseInt(n, 10) || 0) // admite 0.9.18.2 / 0.9.18-2
function masNueva(a, b) { const x = vnum(a), y = vnum(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false }
async function estadoVersion() {
  const s = await bridge('GET', '/app/version', null, 30000)
  const hay = masNueva(s.version, app.getVersion())
  return { ok: true, detalle: hay ? `Tengo la ${app.getVersion()}; en el servidor hay la ${s.version}` : `Tengo la última: ${app.getVersion()}`, datos: { actual: app.getVersion(), servidor: s.version, hay_nueva: hay } }
}
async function pedirActualizacion(quien) {
  const s = await bridge('GET', '/app/version', null, 30000)
  if (!masNueva(s.version, app.getVersion())) return { ok: true, detalle: `Ya tengo la última versión (${app.getVersion()})` }
  if (process.platform !== 'win32' || !app.isPackaged) return { ok: false, detalle: 'Solo me puedo actualizar sola en la app instalada en Windows' }
  if (talking) { actualizacionPendiente = quien; return { ok: true, detalle: `Me actualizo a la ${s.version} en cuanto cuelgues (unos segundos sin voz)` } }
  setTimeout(() => actualizar(quien), 1500)
  return { ok: true, detalle: `Me actualizo ya a la ${s.version}: me reinicio y vuelvo en unos segundos` }
}
const ACTUALIZAR_PS1 = String.raw`param([int]$pidViejo, [string]$zip, [string]$dir, [string]$exe, [string]$log)
function L($m) { Add-Content -Path $log -Value ((Get-Date -Format 's') + ' ' + $m) -Encoding UTF8 }
try { Wait-Process -Id $pidViejo -Timeout 20 -ErrorAction SilentlyContinue } catch {}
Start-Sleep -Seconds 2
# 1.6.6: si la versión anterior (o cualquier resto suyo) sigue abierta, se cierra a la fuerza ANTES de instalar y arrancar la nueva
$nombre = [IO.Path]::GetFileNameWithoutExtension($exe)
$restos = @(Get-Process -Name $nombre -ErrorAction SilentlyContinue)
if ($restos.Count -gt 0) {
  L ('la versión anterior seguía abierta (' + $restos.Count + ' procesos): la cierro a la fuerza')
  $restos | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 4
}
$anterior = $dir + '.anterior'; $tmp = $dir + '.nueva'
try {
  if (-not (Test-Path -LiteralPath $tmp)) { Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force } # normalmente ya viene descomprimida
  $nueva = Get-ChildItem -LiteralPath $tmp -Directory | Select-Object -First 1
  if (-not $nueva -or -not (Test-Path (Join-Path $nueva.FullName $exe))) { throw 'el paquete no trae la app' }
  if (Test-Path -LiteralPath $anterior) { Remove-Item -LiteralPath $anterior -Recurse -Force }
  $ok = $false
  for ($i = 0; $i -lt 15 -and -not $ok; $i++) { try { Move-Item -LiteralPath $dir -Destination $anterior -ErrorAction Stop; $ok = $true } catch { Start-Sleep -Seconds 2 } }
  if (-not $ok) { throw 'no pude apartar la versión actual (¿sigue abierta?)' }
  Move-Item -LiteralPath $nueva.FullName -Destination $dir -ErrorAction Stop
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  L 'instalada la versión nueva'
  try { Get-ChildItem -LiteralPath (Split-Path -Parent $zip) -Filter 'JarvisHUD-v*.zip' | Where-Object { $_.FullName -ne $zip } | Remove-Item -Force -ErrorAction SilentlyContinue } catch {} # 1.6.6: no acumular paquetes viejos (225 MB cada uno)
} catch {
  L ('fallo al instalar: ' + $_)
  if ((-not (Test-Path -LiteralPath $dir)) -and (Test-Path -LiteralPath $anterior)) { Move-Item -LiteralPath $anterior -Destination $dir }
  Start-Process (Join-Path $dir $exe); exit 1
}
$p = $null; try { $p = Start-Process (Join-Path $dir $exe) -PassThru -ErrorAction Stop } catch { L ('Windows no deja abrir la versión nueva: ' + $_) }
if ($p) { Start-Sleep -Seconds 45 }
if (-not $p -or $p.HasExited) {
  L 'la versión nueva se cerró al arrancar: vuelvo a la anterior'
  if (Test-Path -LiteralPath ($dir + '.rota')) { Remove-Item -LiteralPath ($dir + '.rota') -Recurse -Force }
  Move-Item -LiteralPath $dir -Destination ($dir + '.rota'); Move-Item -LiteralPath $anterior -Destination $dir; Start-Process (Join-Path $dir $exe)
} else { L 'la versión nueva sigue en marcha' }
`
function bajarA(ruta, destino, timeoutMs = 900000) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: cfg.localBridgePort, path: ruta, method: 'GET', timeout: timeoutMs, headers: { Authorization: `Bearer ${token}` } }, res => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)) }
      const out = fs.createWriteStream(destino); res.pipe(out); out.on('finish', () => resolve(destino)); out.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('tiempo de espera agotado'))); req.on('error', reject); req.end()
  })
}
async function actualizar(quien) {
  if (actualizando) return
  actualizando = true; actualizacionPendiente = null
  try {
    const s = await bridge('GET', '/app/version', null, 30000)
    if (!masNueva(s.version, app.getVersion())) return
    const dirTmp = path.join(os.tmpdir(), 'jarvis-hud'); fs.mkdirSync(dirTmp, { recursive: true })
    const zip = path.join(dirTmp, `JarvisHUD-v${s.version}.zip`)
    const huella = async f => { const h = crypto.createHash('sha256'); await new Promise((ok, ko) => fs.createReadStream(f).on('data', d => h.update(d)).on('end', ok).on('error', ko)); return h.digest('hex') }
    if (!fs.existsSync(zip) || await huella(zip) !== s.sha256) { // si ya estaba bajada (se interrumpió), no se repite
      log(`actualizar (${quien}): bajando la ${s.version}`)
      await bajarA(`/app/descargar-version?v=${encodeURIComponent(s.version)}`, zip)
      if (await huella(zip) !== s.sha256) throw new Error('la descarga llegó dañada (huella distinta)')
    }
    const dir = path.dirname(process.execPath), exe = path.basename(process.execPath)
    // Se descomprime AHORA, con la app aún funcionando (225 MB tardan un rato); al cerrarse solo queda cambiar carpetas.
    // 0.9.19: si ya se descomprimió ESTE mismo paquete (p. ej. empezó una llamada justo después), no se repite (eran 1-3 min).
    const marca = path.join(dir + '.nueva', '.paquete')
    let lista = false; try { lista = fs.readFileSync(marca, 'utf8') === s.sha256 } catch { /* no estaba */ }
    if (!lista) {
      fs.rmSync(dir + '.nueva', { recursive: true, force: true })
      log(`actualizar: descomprimiendo la ${s.version}`)
      // tar.exe (viene con Windows 10/11) descomprime en segundos; Expand-Archive tardó 14 min el 5/12. Si tar falla, el de antes.
      fs.mkdirSync(dir + '.nueva', { recursive: true })
      const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
      const conTar = () => new Promise((ok, ko) => execFile(tar, ['-xf', zip, '-C', dir + '.nueva'], { timeout: 10 * 60000, windowsHide: true },
        err => err ? ko(err) : ok()))
      const conPS = () => new Promise((ok, ko) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${(dir + '.nueva').replace(/'/g, "''")}' -Force`],
        { timeout: 20 * 60000, windowsHide: true }, err => err ? ko(new Error('no pude descomprimir: ' + err.message.slice(0, 200))) : ok()))
      const t0 = Date.now()
      try { await conTar() } catch (e) { log('actualizar: tar falló (' + String(e.message).slice(0, 120) + '); pruebo con Expand-Archive'); await conPS() }
      log(`actualizar: descomprimida en ${Math.round((Date.now() - t0) / 1000)} s`)
      fs.writeFileSync(marca, s.sha256)
    }
    if (talking) { actualizacionPendiente = quien; actualizando = false; log('actualizar: preparada; espero a que cuelgue'); return } // empezó una llamada mientras
    const ps1 = path.join(dirTmp, 'actualizar.ps1'); fs.writeFileSync(ps1, '\ufeff' + ACTUALIZAR_PS1, 'utf8')
    fs.writeFileSync(path.join(path.dirname(dir), 'Volver a la versión anterior de Jarvis HUD.cmd'),
      `@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Process -Name '${path.parse(exe).name}' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2; $d='${dir}'; if (Test-Path ($d+'.anterior')) { Move-Item $d ($d+'.rota') -Force; Move-Item ($d+'.anterior') $d; Start-Process (Join-Path $d '${exe}') } else { Write-Host 'No hay versión anterior guardada' ; pause }"\r\n`)
    // 0.9.18.5: el instalador lo crea WINDOWS (WMI, Win32_Process.Create), no esta app. Lanzado como hijo nuestro,
    // Windows lo mataba al cerrarse la app (job object de Electron): el 6/12 el ayudante del PC vio que actualizar.ps1
    // ni siquiera llegó a arrancar. Un proceso creado por WMI no pertenece a nuestro trabajo y sobrevive al cierre.
    const q = s2 => "'" + String(s2).replace(/'/g, "''") + "'"
    const linea = `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${ps1}" ${process.pid} "${zip}" "${dir}" "${exe}" "${path.join(dirTmp, 'actualizar.log')}"`
    const pidInstalador = await new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      // 1.6.6: ventana del instalador oculta de verdad (ShowWindow = 0); si Windows no acepta esa opción, como antes
      `$c = ${q(linea)}; try { $si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $c; ProcessStartupInformation = $si } -ErrorAction Stop } catch { $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $c } }; "$($r.ReturnValue) $($r.ProcessId)"`],
      { timeout: 30000, windowsHide: true }, (err, out) => ok(err ? 'error ' + err.message.slice(0, 120) : String(out || '').trim())))
    log(`actualizar: instalador creado por Windows (${pidInstalador})`)
    if (!/^0 \d+/.test(pidInstalador)) { // no se pudo: mejor no cerrarse y dejar la app funcionando
      actualizando = false; log('actualizar: no pude lanzar el instalador; sigo con la versión actual'); return
    }
    try { require('./manos').parar() } catch { /* nada */ }
    pc.parar() // que no quede ningún PowerShell nuestro con la carpeta abierta (6/12: impidió instalar la 0.9.18.3)
    log(`actualizar: instalador lanzado (${s.version}); me cierro`)
    cfg.vieneDe = app.getVersion(); saveConfig()
    // 1.6.6 (20/12): cierre DURO. Con app.quit() la versión vieja a veces no terminaba de cerrarse (seguía con los puertos y la
    // carpeta de datos cogidos), la nueva arrancaba encima y el PC entero se quedaba colgado. Se destruyen las ventanas y se sale ya.
    quitting = true
    try { tunnel && tunnel.kill() } catch { /* ya cerrado */ }
    setTimeout(() => {
      try { BrowserWindow.getAllWindows().forEach(w => { try { w.destroy() } catch { /* nada */ } }) } catch { /* nada */ }
      setTimeout(() => { try { app.exit(0) } catch { /* nada */ } process.exit(0) }, 400)
    }, 600)
    setTimeout(() => process.exit(0), 4000) // por si algo de lo anterior se queda esperando
  } catch (e) {
    log('actualizar: ' + e.message); actualizando = false
  }
}
// De noche (3:00-6:00), si hay versión nueva, el PC lleva 20 min sin usarse y no hay llamada ni mapa abierto.
setInterval(async () => {
  const h = new Date().getHours()
  if (h < 3 || h >= 6 || talking || actualizando || !tunnelUp || (mapaWin && !mapaWin.isDestroyed())) return
  if (powerMonitor.getSystemIdleTime() < 20 * 60) return
  try { const s = await bridge('GET', '/app/version', null, 30000); if (masNueva(s.version, app.getVersion())) actualizar('noche') } catch { /* sin conexión: otra vez será */ }
}, 15 * 60000)

// 1.6.6 (20/12): al arrancar, si queda vivo algún proceso de una versión ANTERIOR de la app (más antiguo que este), se cierra.
// Dos copias a la vez se pelean por los puertos y la carpeta de datos y dejaron el PC colgado en las actualizaciones del 19-20/12.
function limpiarRestos() {
  if (process.platform !== 'win32' || !app.isPackaged) return
  const nombre = path.parse(process.execPath).name.replace(/'/g, "''")
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `$yo = Get-Process -Id ${process.pid}; Get-Process -Name '${nombre}' -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -lt $yo.StartTime.AddSeconds(-3) } | ForEach-Object { $_.Id; Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }`],
    { timeout: 20000, windowsHide: true }, (err, out) => {
      const ids = String(out || '').trim().split(/\s+/).filter(Boolean)
      if (ids.length) log(`arranque: había ${ids.length} procesos de una versión anterior sin cerrar: cerrados`)
    })
}
// ---------------------------------------------------------------- arranque
if (!PRIMERA) {
  app.quit()
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus() } })
  app.whenReady().then(async () => {
    limpiarRestos() // 1.6.6
    if (!LIGERO) { prepararFondo(); servidorFondo() }
    log('Jarvis HUD', app.getVersion(), 'arrancando')
    allowMedia()
    applyAutostart()
    await createWindow()
    globalShortcut.register('CommandOrControl+Alt+J', () => { win.show(); send('command', 'toggle-size') })
    globalShortcut.register('CommandOrControl+Alt+G', () => { win.show(); send('command', 'toggle-grande') })
    globalShortcut.register('CommandOrControl+Alt+Space', () => { win.show(); send('command', 'talk-toggle') })
    globalShortcut.register('CommandOrControl+Alt+O', () => toggleOffice())
    globalShortcut.register('CommandOrControl+Alt+M', () => toggleMapa())
    globalShortcut.register('CommandOrControl+Alt+H', () => toggleChats())
    startTunnel()
    connectLoop()
    if (!cfg.grafica && process.platform === 'win32') setTimeout(() => require('./ligero').mirarGrafica().then(g => {
      cfg.grafica = g; guardaYa(); const a = require('./ligero').puede3d(g); log('gráfica: ' + a.porque + ' · ' + (a.si ? 'puede con el aspecto completo' : 'aspecto ligero'))
      if (a.si && LIGERO && !seguro.mal && cfg.aspecto !== 'ligero' && !talking && mode !== 'grande') reiniciaApp()
    }).catch(e => log('gráfica: no he podido mirarla: ' + e.message)), 4000)
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.on('before-quit', () => { quitting = true; try { tunnel && tunnel.kill() } catch { /* ya cerrado */ } })
  app.on('window-all-closed', () => app.quit())
}
