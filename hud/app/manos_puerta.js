// La puerta de las manos: entre Jarvis y Windows-MCP, dentro del PC.
//
// Por qué existe (24/12/2026): mientras la IA «tiene el control», Windows-MCP 0.9.1 se traga TODO el ratón y el teclado de la persona, y ese
// control no caduca: solo se suelta si se lo piden (ControlStatus con release), con un movimiento largo de un ratón normal o con
// Ctrl+Alt+Mayús+Retroceso. Con el panel táctil de muchos portátiles o una pantalla táctil el movimiento no cuenta: el PC se queda bloqueado.
// Aquí, después de CADA acción se le pide que suelte. Si no lo hace, se cierra Windows-MCP, y con él se va el bloqueo.
'use strict'
const http = require('node:http')

const ACTUAN = new Set(['Click', 'Type', 'Scroll', 'Move', 'Shortcut', 'MultiSelect', 'MultiEdit', 'App'])   // las que cogen el control
const MAX = 16 * 1024 * 1024

function crear({ puerto, destino, token, log, matar, avisar, plazoAccion = 25000, plazoSoltar = 4000 }) {
  let sesion = '', n = 0, cola = Promise.resolve()

  function pedir(metodo, cabeceras, cuerpo, alRecibir) {
    const p = http.request({ host: '127.0.0.1', port: destino(), path: '/mcp', method: metodo, headers: cabeceras }, alRecibir)
    if (cuerpo) p.write(cuerpo)
    p.end(); return p
  }
  // una llamada propia, con su sesión, para pedir que suelte el control
  function rpc(d, plazo) {
    return new Promise((ok, mal) => {
      const cuerpo = Buffer.from(JSON.stringify(d))
      const p = pedir('POST', { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`,
        'content-length': cuerpo.length, ...(sesion && sesion !== '-' ? { 'mcp-session-id': sesion } : {}) }, cuerpo, res => {
        if (res.headers['mcp-session-id']) sesion = res.headers['mcp-session-id']
        let t = ''; res.setEncoding('utf8'); res.on('data', c => { t += c }); res.on('error', mal)
        res.on('end', () => {
          clearTimeout(tope)
          if (res.statusCode >= 400) { sesion = ''; return mal(new Error('HTTP ' + res.statusCode)) }
          if (d.id == null) return ok(null)
          for (const l of t.split('\n').map(x => x.startsWith('data:') ? x.slice(5) : x)) {
            try { const m = JSON.parse(l); if (m.id === d.id) return m.error ? mal(new Error(m.error.message)) : ok(m.result) } catch { /* otra línea */ }
          }
          mal(new Error('sin respuesta'))
        })
      })
      const tope = setTimeout(() => { p.destroy(); mal(new Error('no contesta')) }, plazo)
      p.on('error', e => { clearTimeout(tope); mal(e) })
    })
  }
  async function soltar() {
    let por = ''
    for (let i = 0; i < 2; i++) {
      try {
        if (!sesion) {
          await rpc({ jsonrpc: '2.0', id: ++n, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'jarvis-puerta', version: '1' } } }, plazoSoltar)
          sesion = sesion || '-'
          await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, plazoSoltar)
        }
        const r = await rpc({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name: 'ControlStatus', arguments: { release: true } } }, plazoSoltar)
        const e = r?.structuredContent || JSON.parse(r?.content?.find(c => c.type === 'text')?.text || '{}')
        if (e.state && e.state !== 'ai' && !r.isError) return true
        por = 'sigue en «' + (e.state || '?') + '»'
      } catch (e) { por = String(e.message || e) }
    }
    log(`manos: Windows-MCP no suelta el ratón y el teclado (${por}): lo cierro`)
    sesion = ''; matar(); return false
  }
  const cabeceras = (req, cuerpo) => { const h = { ...req.headers }; h.host = '127.0.0.1:' + destino(); if (cuerpo) { h['content-length'] = cuerpo.length; delete h['transfer-encoding'] } return h }
  const falla = (res, e) => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end('manos: ' + String(e.message || e)) }

  function pasar(req, cuerpo, res) {
    const p = pedir(req.method, cabeceras(req, cuerpo), cuerpo, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.end()) })
    p.on('error', e => falla(res, e)); res.on('close', () => p.destroy())
  }
  // Una acción: se hace, se suelta el control y SOLO entonces se contesta. De una en una: soltar no puede pisar a la siguiente.
  async function actuar(req, cuerpo, res) {
    try { await avisar?.() } catch { /* sin cartel se sigue */ }
    return new Promise(fin => {
      let hecho = false
      const acaba = async contesta => { if (hecho) return; hecho = true; clearTimeout(tope); await soltar(); try { contesta() } catch { /* se fue */ } fin() }
      const p = pedir(req.method, cabeceras(req, cuerpo), cuerpo, r => {
        const t = []; r.on('data', c => t.push(c)); r.on('error', e => acaba(() => falla(res, e)))
        r.on('end', () => acaba(() => { const h = { ...r.headers }; delete h['transfer-encoding']; const b = Buffer.concat(t); h['content-length'] = b.length; res.writeHead(r.statusCode, h); res.end(b) }))
      })
      p.on('error', e => acaba(() => falla(res, e)))
      const tope = setTimeout(() => { log('manos: una acción tarda demasiado: suelto el ratón y el teclado'); acaba(() => falla(res, new Error('la acción ha tardado demasiado; mira la pantalla antes de repetir'))); p.destroy() }, plazoAccion)
    })
  }
  const srv = http.createServer((req, res) => {
    const t = []; let tam = 0
    req.on('data', c => { tam += c.length; if (tam > MAX) req.destroy(); else t.push(c) })
    req.on('end', () => {
      const cuerpo = Buffer.concat(t); let m = null
      try { m = JSON.parse(cuerpo.toString('utf8')) } catch { /* no es una orden */ }
      const actua = [m].flat().some(x => x && x.method === 'tools/call' && ACTUAN.has(x.params?.name))
      if (actua) cola = cola.then(() => actuar(req, cuerpo, res)).catch(() => {})
      else pasar(req, cuerpo, res)
    })
  })
  srv.requestTimeout = 0
  srv.on('error', e => log('manos: la puerta no puede abrir el puerto ' + puerto + ': ' + e.message))
  srv.listen(Number(puerto), '127.0.0.1')
  return { cerrar: () => { srv.close(); srv.closeAllConnections?.() }, soltar, reinicia: () => { sesion = '' } }
}

module.exports = { crear, ACTUAN }
