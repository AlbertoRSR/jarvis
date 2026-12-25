// Dos decisiones del arranque: ¿la vez anterior la app se cerró bien? y ¿puede este PC con el aspecto completo (3D)?
'use strict'
const fs = require('node:fs')
const path = require('node:path')

// Si la vez anterior no se cerró bien (el PC se bloqueó, se apagó a lo bruto o se cerró a la fuerza), se abre en MODO SEGURO:
// sin 3D, sin usar el ratón ni el teclado y sin programas de apoyo. Solo el chat.
function sesion(dir, app) {
  const f = path.join(dir, 'sesion.json')
  let antes = null, con3d = false
  try { antes = JSON.parse(fs.readFileSync(f, 'utf8')) } catch { /* primera vez */ }
  try { fs.unlinkSync(path.join(dir, 'actualizar', 'limpio.txt')); antes = null } catch { /* no venimos de una actualización que la haya cerrado a la fuerza */ }
  const pon = limpio => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ t: Date.now(), limpio, con3d })) } catch { /* sin disco no hay marca */ } }
  const bien = () => pon(true)
  pon(false)
  app.on('before-quit', bien); process.on('exit', bien)   // también app.exit() y process.exit()
  return { mal: !!antes && antes.limpio === false, tenia3d: !!antes?.con3d, bien, apunta: v => { con3d = v; pon(false) } }
}

// grafica: lo que dice Windows (Win32_VideoController): { tarjetas: [{ nombre, memoria_gb, controlador: 'AAAA-MM-DD' }], ram_gb }. Ante la duda, no.
const BUENAS = [/\bNVIDIA\b.*\b(?:GTX|RTX|Quadro|TITAN)\b/i, /\bNVIDIA\b.*\b[AT]\d{3,4}\b/i, /\bRadeon\b.*\b(?:RX|Pro|VII)\b/i, /\bIntel\b.*\bArc\b.*\b[AB]\d{3}/i]
const INTEGRADA = /\bVega\s+\d+\s+Graphics|\bRadeon(?:\(TM\))?\s+(?:\d+M?\s+)?Graphics\b|\b(?:UHD|HD|Iris)\b/i
function puede3d(grafica, hoy = new Date()) {
  const t = Array.isArray(grafica?.tarjetas) ? grafica.tarjetas : []
  if (!t.length) return { si: false, porque: 'todavía no sé qué gráfica tiene este ordenador' }
  if (!(grafica.ram_gb >= 7.5)) return { si: false, porque: 'este ordenador tiene poca memoria para el 3D' }
  const buena = t.find(x => BUENAS.some(r => r.test(x.nombre || '')) && !INTEGRADA.test(x.nombre || ''))
  if (!buena) return { si: false, porque: 'tiene una gráfica integrada: ' + String(t[0].nombre || 'desconocida').slice(0, 60) }
  if (!(buena.memoria_gb >= 3)) return { si: false, porque: `su gráfica (${String(buena.nombre).slice(0, 60)}) tiene poca memoria o no sé cuánta` }
  const edad = (hoy - new Date(buena.controlador)) / (365.25 * 86400000)
  if (!(edad < 4)) return { si: false, porque: 'el controlador de su gráfica es antiguo; al actualizarlo, puedes activar los efectos 3D' }
  return { si: true, porque: String(buena.nombre).slice(0, 60) }
}

// Lo mismo que apunta el instalador, para quien no lo haya usado. La memoria de verdad está en el registro: Win32_VideoController se queda en 4 GB.
const PS_GRAFICA = `$ErrorActionPreference = 'SilentlyContinue'
$m = @{}; Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' | ForEach-Object { if ($_.DriverDesc -and $_.'HardwareInformation.qwMemorySize') { $m[$_.DriverDesc] = [double]$_.'HardwareInformation.qwMemorySize' } }
$t = @(Get-CimInstance Win32_VideoController | ForEach-Object { $b = $m[$_.Name]; if (-not $b) { $b = [double]$_.AdapterRAM }; @{ nombre = $_.Name; memoria_gb = [math]::Round($b / 1GB, 1); controlador = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }) } })
@{ tarjetas = $t; ram_gb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1) } | ConvertTo-Json -Compress -Depth 4`
function mirarGrafica() {
  return new Promise((ok, mal) => {
    if (process.platform !== 'win32') return mal(new Error('solo en Windows'))
    require('node:child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS_GRAFICA, 'utf16le').toString('base64')],
      { windowsHide: true, timeout: 45000 }, (e, out) => { try { e ? mal(e) : ok(JSON.parse(String(out).trim())) } catch (x) { mal(x) } })
  })
}

module.exports = { sesion, puede3d, mirarGrafica }
