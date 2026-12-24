// «Manos» de Jarvis (HUD 0.9.19): Windows-MCP — leer los botones y controles de cualquier ventana (UI Automation) y
// pulsarlos, escribir, desplazarse… como una persona. Lo arranca y lo vigila esta app; muere con ella.
// Seguridad: solo escucha DENTRO del PC (127.0.0.1), con contraseña (la da el servidor), sin herramientas peligrosas
// (PowerShell, Registro, archivos, procesos…) y sin telemetría. Jarvis llega por un SEGUNDO túnel SSH inverso
// (servidor 127.0.0.1:8770 → este PC 127.0.0.1:8770), aparte del principal: si fallara, no corta la conexión de Jarvis.
'use strict'
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const SIN = 'PowerShell,Registry,FileSystem,Process,Scrape,Notification'
let mcp = null, tunel = null, parado = false, ctx = null, puerta = null, puertoMcp = 0, caidas = [], esperaTunel = 20000, turno = 0
// Windows-MCP lo abre un lanzador: hay que cerrar también a su hijo, que es quien sujeta el ratón y el teclado
function matar(p) { if (!p || p.exitCode != null) return; try { process.platform === 'win32' ? spawn('taskkill.exe', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }).on('error', () => p.kill()) : p.kill() } catch { /* ya cerrado */ } }
const puertoLibre = () => new Promise(r => { const s = require('node:net').createServer(); s.listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => r(n)) }) })

// Con el Control inteligente de aplicaciones de Windows 11 activado, la captura rápida de Windows-MCP (dxcam) no puede cargar su pieza
// sin firmar y falla («No module named 'cv2'»). En esos PC se usa la de siempre, la de Pillow. No cambia nada de Windows: solo lo lee.
const conControl = () => new Promise(r => require('node:child_process').execFile('reg.exe', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy', '/v', 'VerifiedAndReputablePolicyState'],
  { windowsHide: true, timeout: 8000 }, (e, out) => r(!e && /0x1\s*$/.test(String(out).trim()))))

function rutaExe() {
  const cand = [path.join(os.homedir(), '.local', 'bin', 'windows-mcp.exe'), path.join(os.homedir(), '.local', 'bin', 'windows-mcp')]
  return cand.find(p => fs.existsSync(p)) || null
}

async function arrancar(c) {
  ctx = c; parado = false
  if (process.platform !== 'win32') return
  const exe = rutaExe()
  if (!exe) { c.log('manos: Windows-MCP no está instalado (uv tool install windows-mcp==0.9.1)'); return }
  let conf
  try { conf = await c.bridge('GET', '/app/windows-mcp', null, 15000) } catch (e) { c.log('manos: sin contraseña del servidor: ' + e.message); return setTimeout(() => arrancar(c), 60000) }
  if (!conf.token) { c.log('manos: el servidor no tiene contraseña para Windows-MCP'); return }
  const puerto = String(conf.puerto || 8770)
  const captura = await conControl() ? { WINDOWS_MCP_SCREENSHOT_BACKEND: 'pillow' } : {}
  puertoMcp = await puertoLibre()
  if (parado) return
  const mio = ++turno, vale = () => !parado && mio === turno   // si se apaga y se enciende, lo pendiente de antes no cuenta
  // Jarvis entra por la puerta, que hace que Windows-MCP suelte el ratón y el teclado después de cada acción (manos_puerta.js)
  puerta = require('./manos_puerta').crear({ puerto, destino: () => puertoMcp, token: conf.token, log: c.log, matar: () => matar(mcp), avisar: c.avisar })
  const lanzarMcp = () => {
    if (parado || c.cfg.pcJarvis === false) return
    // 1.2.2 (Tony: «quítala»): sin la cuenta atrás de 10 s antes de tomar el control. Lo demás sigue igual:
    // si Tony mueve el ratón, recupera el control al instante.
    const cfgMcp = path.join(os.tmpdir(), 'jarvis-hud-windows-mcp.toml')
    try { fs.writeFileSync(cfgMcp, '[control]\nconsent_countdown_seconds = 0\nmouse_takeover_units = 120\n') } catch { /* sin archivo: con su cuenta atrás */ }
    mcp = spawn(exe, ['serve', ...(fs.existsSync(cfgMcp) ? ['--config', cfgMcp] : []), '--transport', 'streamable-http', '--host', '127.0.0.1', '--port', String(puertoMcp),
      '--ip-allowlist', '127.0.0.1/32,::1/128', '--exclude-tools', SIN], {
      windowsHide: true, cwd: os.tmpdir(),
      env: { ...process.env, WINDOWS_MCP_AUTH_KEY: conf.token, ANONYMIZED_TELEMETRY: 'false', WINDOWS_MCP_LANGUAGE: 'auto', ...captura }
    })
    let err = ''
    mcp.stderr?.on('data', d => { err = (err + d).slice(-600) })
    mcp.on('exit', code => { c.log(`manos: Windows-MCP se cerró (${code}) ${err.replace(/\s+/g, ' ').slice(-200)}`); mcp = null; puerta?.reinicia()
      const t = Date.now(); caidas = caidas.filter(x => t - x < 600000); caidas.push(t)
      if (caidas.length >= 4) return c.log('manos: Windows-MCP se ha cerrado 4 veces en 10 minutos: no lo abro más hasta que se reinicie la app')
      if (vale()) setTimeout(() => vale() && lanzarMcp(), 15000) })
    c.log('manos: Windows-MCP en marcha (127.0.0.1:' + puerto + ')')
  }
  const lanzarTunel = () => {
    if (parado) return
    const args = [...c.sshBaseArgs(), '-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=20', '-o', 'ServerAliveCountMax=3',
      '-R', `127.0.0.1:${puerto}:127.0.0.1:${puerto}`, `${c.cfg.user}@${c.cfg.host}`]
    const desde = Date.now(); tunel = spawn(c.sshPath(), args, { windowsHide: true })
    let err = ''
    tunel.stderr.on('data', d => { err = (err + d).slice(-400) })
    tunel.on('exit', code => { c.log(`manos: túnel de vuelta cerrado (${code}) ${err.replace(/\s+/g, ' ').slice(-160)}`); tunel = null; if (vale()) setTimeout(() => vale() && lanzarTunel(), esperaTunel); esperaTunel = Date.now() - desde > 120000 ? 20000 : Math.min(300000, esperaTunel * 2) })
    c.log('manos: túnel de vuelta abierto (servidor:' + puerto + ' → este PC)')
  }
  lanzarMcp(); lanzarTunel()
}

function reanudar() { if (parado && ctx) arrancar(ctx).catch(e => ctx.log('manos: ' + e.message)) }
function parar() {
  parado = true; puerta?.cerrar(); puerta = null
  matar(mcp); try { tunel?.kill() } catch { /* ya cerrado */ }
  mcp = null; tunel = null
}

function estado() { return { instalado: !!rutaExe(), mcp: !!mcp, tunel: !!tunel } }

module.exports = { arrancar, parar, reanudar, estado }
