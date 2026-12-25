// La pantalla de carga mientras se cambia la app. Es un programa aparte (una copia del de Electron junto a la app), porque la app tiene
// que cerrarse para poder cambiarla. Solo ENSEÑA por dónde va: lo que hace el cambio es actualizar.ps1. Si esto falla, se actualiza igual.
'use strict'
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs'), path = require('node:path')
const lee = f => { try { return fs.readFileSync(f, 'utf8').trim() } catch { return '' } }
const a = JSON.parse(lee(path.join(__dirname, 'ajustes.json'))), en = a.idioma === 'en'
app.setPath('userData', a.datos); app.disableHardwareAcceleration()
const FASES = {
  cerrando: { pct: 80, hasta: 85, texto: en ? 'Closing the previous version…' : 'Cierro la versión anterior…' },
  cambiando: { pct: 85, hasta: 91, texto: en ? 'Putting the new one in place…' : 'Pongo la nueva en su sitio…' },
  abriendo: { pct: 91, hasta: 99, texto: en ? 'Opening Jarvis. The first time takes a little longer…' : 'Abro Jarvis. La primera vez tarda un poco más…' },
  repite: { pct: 93, hasta: 99, texto: en ? 'It didn’t respond on the first try. Opening it again…' : 'No ha respondido a la primera. Lo abro otra vez…' },
  fin: { pct: 100, titulo: en ? 'Done' : 'Listo', texto: en ? `Jarvis is now on version ${a.version}.` : `Jarvis ya está en la ${a.version}.` },
  vuelta: { titulo: en ? 'I went back to the previous version' : 'He vuelto a la versión anterior', texto: en ? 'The new one didn’t open properly. Nothing was lost.' : 'La nueva no se abría bien. No se ha perdido nada.', boton: en ? 'Close' : 'Cerrar' },
  fallo: { titulo: en ? 'The app couldn’t be changed' : 'No se ha podido cambiar la app', texto: en ? 'I’m reopening the one you had. Nothing was lost.' : 'Vuelvo a abrir la que tenías. No se ha perdido nada.', boton: en ? 'Close' : 'Cerrar' },
  tarda: { titulo: en ? 'This is taking too long' : 'Está tardando demasiado', texto: en ? 'You can close this and open Jarvis from the desktop.' : 'Puedes cerrar esto y abrir Jarvis desde el escritorio.', boton: en ? 'Close' : 'Cerrar' }
}
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 460, height: 330, ...(a.sitio || {}), frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, show: false, backgroundColor: '#04080d', title: 'Jarvis',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } })
  w.webContents.setWindowOpenHandler(() => { setImmediate(() => app.exit(0)); return { action: 'deny' } })
  await w.loadFile(path.join(__dirname, 'carga.html'))
  const pon = x => w.webContents.executeJavaScript('pon(' + JSON.stringify(x) + ')').catch(() => {})
  await pon({ titulo: en ? `Updating Jarvis to ${a.version}` : `Actualizo Jarvis a la ${a.version}`, ...FASES.cerrando }); w.show()
  try { fs.writeFileSync(a.lista, '1') } catch { /* la app se cerrará igual, a su tiempo */ }
  let antes = '', t0 = Date.now()
  setInterval(() => {
    let f = lee(a.fase); if (Date.now() - t0 > 9 * 60000 && !['fin', 'vuelta', 'fallo'].includes(f)) f = 'tarda'
    if (!FASES[f] || f === antes) return
    antes = f; pon(FASES[f]); if (f === 'fin') setTimeout(() => app.exit(0), 1500); else if (FASES[f].boton) setTimeout(() => app.exit(0), 60000)
  }, 250)
})
app.on('window-all-closed', () => app.exit(0))
