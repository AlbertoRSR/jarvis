// Si la app se cerró mal o no pudo actualizarse, lo apunta en el servidor de la persona. Solo datos técnicos, y solo de esta lista: nada de
// conversaciones, órdenes ni archivos. No sale de su casa: Jarvis le enseña el informe y es la persona quien decide si lo comparte.
'use strict'
const { app } = require('electron')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const VALEN = /^\S+ (Jarvis HUD \S+ arrancando|actualizar\b|arranque:|ventana:|MODO SEGURO|gráfica:|efectos 3D:|túnel: (arrancando|cerrado)|manos: (Windows-MCP se cerró|túnel de vuelta))/
const cola = (f, n, vale = () => true) => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(l => l && vale(l)).slice(-n) } catch { return [] } }

function crear({ bridge, log, logPath, cfg, guarda }) {
  const instalador = () => cola(path.join(os.tmpdir(), 'jarvis-hud', 'actualizar.log'), 25)
  async function manda(que, avisar) {
    const datos = { app: app.getVersion(), Windows: os.release(), memoria: Math.round(os.totalmem() / 2 ** 30) + ' GB', gráfica: cfg.grafica?.tarjetas?.[0]?.nombre || '' }
    const lineas = [...cola(logPath, 30, l => VALEN.test(l)).map(l => l.slice(0, 300)), '--- actualizar.log', ...instalador()]
    for (let i = 0; i < 20; i++) { try { return await bridge('POST', '/app/actualizar', { accion: 'fallo', que, avisar, datos, lineas }, 30000) } catch { await new Promise(r => setTimeout(r, 15000)) } }   // al arrancar aún no hay conexión
    log('fallos: no he podido apuntarlo en el servidor')
  }
  // Al abrirse: ¿el último cambio de versión acabó mal, o hubo que abrirla dos veces?
  function revisa(cerroMal) {
    const l = instalador(), i = l.map(x => / empiezo;/.test(x)).lastIndexOf(true), esta = i < 0 ? [] : l.slice(i), sello = esta[0] || ''
    const malo = esta.find(x => /fallo al instalar|vuelvo a la anterior|segundo arranque|a la fuerza|no ha dicho/.test(x))
    if (malo && cfg.falloVisto !== sello) { cfg.falloVisto = sello; guarda(); return manda('al actualizar la app: ' + malo.replace(/^\S+ /, ''), true) }
    if (cerroMal) {   // una vez puede ser que se fuera la luz: se apunta; si pasa dos veces en un día, se ofrece contarlo
      const ya = Date.now(), dos = ya - (cfg.cerroMal || 0) < 86400000; cfg.cerroMal = ya; guarda(); return manda('la app se cerró mal (se bloqueó o se cerró a la fuerza)', dos)
    }
  }
  return { manda, revisa }
}
module.exports = { crear }
