// Arranque seguro: ¿la vez anterior la app se cerró bien? Si no (el PC se bloqueó, se apagó a lo bruto o se cerró a la fuerza),
// esta vez se abre en MODO SEGURO: sin 3D, sin usar el ratón ni el teclado y sin programas de apoyo. Solo el chat.
'use strict'
const fs = require('node:fs')
const path = require('node:path')

function sesion(dir, app) {
  const f = path.join(dir, 'sesion.json')
  let antes = null
  try { antes = JSON.parse(fs.readFileSync(f, 'utf8')) } catch { /* primera vez */ }
  const pon = limpio => { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ t: Date.now(), limpio })) } catch { /* sin disco no hay marca */ } }
  const bien = () => pon(true)
  pon(false)
  app.on('before-quit', bien); process.on('exit', bien)   // también app.exit() y process.exit()
  return { mal: !!antes && antes.limpio === false, bien }
}

module.exports = { sesion }
