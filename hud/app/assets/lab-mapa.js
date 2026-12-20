// Se carga ANTES de cada simulación del laboratorio en este PC (node -r). Las simulaciones se escribieron para el servidor
// (/home/usuario/jarvis-hud/...): aquí esas rutas se traducen a la copia local (espejo) y se apunta qué archivos escribe,
// para devolverlos al servidor al acabar. El modelo de permisos de Node solo deja leer y escribir dentro del espejo.
'use strict'
const fs = require('fs'), path = require('path'), Module = require('module')
const PRE = '/home/usuario/jarvis-hud/', ESP = process.env.LAB_ESPEJO, LISTA = process.env.LAB_ESCRITOS
const mapa = p => (typeof p === 'string' && p.startsWith(PRE)) ? path.join(ESP, ...p.slice(PRE.length).split('/')) : p
const escritos = new Set(), apunta = p => { try { if (typeof p === 'string') escritos.add(path.resolve(p)) } catch {} }
const envolver = (obj, nombres, escribe, dos) => { for (const n of nombres) { const f = obj[n]; if (typeof f !== 'function') continue
  obj[n] = function (a, b, ...r) { a = mapa(a); if (dos) { b = mapa(b); if (escribe) apunta(b) } else if (escribe) apunta(a); return f.call(this, a, b, ...r) } } }
envolver(fs, ['readFileSync', 'existsSync', 'statSync', 'lstatSync', 'readdirSync', 'accessSync', 'realpathSync', 'createReadStream', 'readFile', 'stat', 'lstat', 'readdir', 'access', 'mkdirSync', 'mkdir', 'opendirSync', 'rmSync', 'unlinkSync', 'rm', 'unlink'], false, false)
envolver(fs, ['writeFileSync', 'appendFileSync', 'writeFile', 'appendFile', 'createWriteStream'], true, false)
envolver(fs, ['renameSync', 'copyFileSync', 'rename', 'copyFile'], true, true)
const openSync = fs.openSync; fs.openSync = function (p, flags, ...r) { p = mapa(p); if (/[wa+]/.test(String(flags || 'r'))) apunta(p); return openSync.call(this, p, flags, ...r) }
if (fs.promises) { envolver(fs.promises, ['readFile', 'stat', 'readdir', 'access', 'mkdir', 'rm', 'unlink'], false, false); envolver(fs.promises, ['writeFile', 'appendFile'], true, false); envolver(fs.promises, ['rename', 'copyFile'], true, true) }
const resolver = Module._resolveFilename; Module._resolveFilename = function (req, ...a) { return resolver.call(this, mapa(req), ...a) }
const escribir = fs.writeFileSync.bind(fs)
process.on('exit', () => { try { escribir(LISTA, JSON.stringify([...escritos])) } catch {} })
