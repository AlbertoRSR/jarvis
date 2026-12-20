// Discord por su conexión local OFICIAL (RPC por la tubería discord-ipc-N del PC), HUD 0.9.18.2.
// Silenciar/activar al instante sabiendo el estado, entrar en un canal de voz («llama a Laura»), colgar y el volumen
// de cada persona. La «app» de Discord es la de Tony; su SECRETO se queda en el servidor: aquí solo llegan el
// client_id y la ficha (token). La primera vez Discord le muestra una ventana para dar permiso.
'use strict'
const net = require('node:net')
const crypto = require('node:crypto')

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 }
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

function marco(op, obj) {
  const b = Buffer.from(JSON.stringify(obj), 'utf8'); const h = Buffer.alloc(8)
  h.writeInt32LE(op, 0); h.writeInt32LE(b.length, 4); return Buffer.concat([h, b])
}

class RPC {
  constructor(clientId, rutaBase) { this.clientId = clientId; this.base = rutaBase; this.s = null; this.pend = new Map(); this.buf = Buffer.alloc(0); this.listo = false; this.autenticado = false }
  conectar() {
    if (this.s && !this.s.destroyed && this.listo) return Promise.resolve()
    return new Promise((ok, ko) => {
      let n = 0
      const probar = () => {
        if (n > 9) return ko(new Error('Discord no está abierto en el PC (o no deja conectar)'))
        const s = net.createConnection(this.base(n++))
        const fallo = () => { s.destroy(); probar() }
        s.once('error', fallo)
        s.once('connect', () => {
          s.removeListener('error', fallo)
          this.s = s; this.buf = Buffer.alloc(0); this.listo = false; this.autenticado = false
          s.on('data', d => this._datos(d))
          s.on('close', () => { this.listo = false; this.autenticado = false; for (const w of this.pend.values()) w.ko(new Error('Discord cerró la conexión')); this.pend.clear() })
          s.on('error', () => {})
          this._listo = { ok, ko }
          s.write(marco(OP.HANDSHAKE, { v: 1, client_id: this.clientId }))
          setTimeout(() => { if (!this.listo) ko(new Error('Discord no contestó al saludo')) }, 6000)
        })
      }
      probar()
    })
  }
  _datos(d) {
    this.buf = Buffer.concat([this.buf, d])
    while (this.buf.length >= 8) {
      const op = this.buf.readInt32LE(0), len = this.buf.readInt32LE(4)
      if (this.buf.length < 8 + len) break
      let m; try { m = JSON.parse(this.buf.slice(8, 8 + len).toString('utf8')) } catch { m = null }
      this.buf = this.buf.slice(8 + len)
      if (op === OP.PING) { this.s.write(marco(OP.PONG, m)); continue }
      if (op === OP.CLOSE) { this.s.destroy(); continue }
      if (!m) continue
      if (m.cmd === 'DISPATCH' && m.evt === 'READY') { this.listo = true; this._listo?.ok(); this._listo = null; continue }
      const w = m.nonce && this.pend.get(m.nonce)
      if (w) { this.pend.delete(m.nonce); clearTimeout(w.t); m.evt === 'ERROR' ? w.ko(new Error(m.data?.message || 'error de Discord')) : w.ok(m.data) }
    }
  }
  pedir(cmd, args = {}, ms = 8000) {
    return new Promise((ok, ko) => {
      const nonce = crypto.randomUUID()
      const t = setTimeout(() => { this.pend.delete(nonce); ko(new Error(`Discord no contestó a ${cmd}`)) }, ms)
      this.pend.set(nonce, { ok, ko, t })
      this.s.write(marco(OP.FRAME, { cmd, args, nonce }))
    })
  }
}

let rpc = null
const tuberia = n => process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${n}` : `${process.env.XDG_RUNTIME_DIR || '/tmp'}/discord-ipc-${n}`

// bridge(method, ruta, cuerpo, ms) → la del main.js (habla con el puente del servidor por el túnel)
async function preparar(bridge, log) {
  const conf = await bridge('GET', '/app/discord', null, 15000)
  if (!conf.client_id) throw new Error('Falta la «app» de Discord de Tony en el servidor (poner-claves-apps.sh discord)')
  if (!rpc || rpc.clientId !== conf.client_id) rpc = new RPC(conf.client_id, tuberia)
  await rpc.conectar()
  if (rpc.autenticado) return
  let ficha = conf.ficha
  if (ficha) { try { await rpc.pedir('AUTHENTICATE', { access_token: ficha }); rpc.autenticado = true; return } catch { ficha = null } }
  // Primera vez (o permiso caducado): Discord le enseña una ventana para aceptar; el código se canjea en el servidor
  log?.('discord: pido permiso a Tony (ventana de Discord)')
  const r = await rpc.pedir('AUTHORIZE', { client_id: conf.client_id, scopes: ['rpc', 'rpc.voice.read', 'rpc.voice.write', 'identify'] }, 120000)
  await bridge('POST', '/app/oauth', { servicio: 'discord', code: r.code }, 20000)
  const c2 = await bridge('GET', '/app/discord', null, 15000)
  await rpc.pedir('AUTHENTICATE', { access_token: c2.ficha }); rpc.autenticado = true
}

async function hacer(a, bridge, log) {
  await preparar(bridge, log)
  const que = a.que
  if (['silenciar', 'activar', 'alternar', 'ensordecer'].includes(que)) {
    const v = await rpc.pedir('GET_VOICE_SETTINGS')
    if (que === 'ensordecer') { await rpc.pedir('SET_VOICE_SETTINGS', { deaf: !v.deaf }); return { ok: true, detalle: v.deaf ? 'Ya te oyes otra vez (sin ensordecer)' : 'Ensordecido' } }
    const quiero = que === 'silenciar' ? true : que === 'activar' ? false : !v.mute
    if (v.mute === quiero && !(quiero === false && v.deaf)) return { ok: true, detalle: quiero ? 'Ya estabas silenciado' : 'Ya tenías el micro activo', datos: { mute: v.mute } }
    await rpc.pedir('SET_VOICE_SETTINGS', quiero ? { mute: true } : { mute: false, deaf: false })
    return { ok: true, detalle: quiero ? 'Silenciado en Discord' : 'Micro activo en Discord', datos: { mute: quiero } }
  }
  if (que === 'colgar') {
    const sel = await rpc.pedir('GET_SELECTED_VOICE_CHANNEL').catch(() => null)
    if (!sel) return { ok: true, detalle: 'No estabas en ninguna llamada' }
    await rpc.pedir('SELECT_VOICE_CHANNEL', { channel_id: null, force: true })
    return { ok: true, detalle: `Fuera de la llamada (${sel.name})` }
  }
  if (que === 'entrar') {
    const { guilds = [] } = await rpc.pedir('GET_GUILDS')
    const g = a.servidor ? guilds.find(x => norm(x.name) === norm(a.servidor)) || guilds.find(x => norm(x.name).includes(norm(a.servidor))) : null
    const buscar = g ? [g] : guilds
    for (const gg of buscar) {
      const { channels = [] } = await rpc.pedir('GET_CHANNELS', { guild_id: gg.id })
      const voz = channels.filter(c => c.type === 2 || c.type === 13)
      const c = voz.find(x => norm(x.name) === norm(a.canal)) || voz.find(x => norm(x.name).includes(norm(a.canal)))
      if (c) { await rpc.pedir('SELECT_VOICE_CHANNEL', { channel_id: c.id, force: true }, 15000); return { ok: true, detalle: `Dentro de «${c.name}» en ${gg.name}` } }
    }
    return { ok: false, detalle: a.servidor && !g ? `No encuentro el servidor «${a.servidor}»` : `No encuentro el canal de voz «${a.canal}»` }
  }
  if (que === 'volumen') {
    const sel = await rpc.pedir('GET_SELECTED_VOICE_CHANNEL')
    if (!sel) return { ok: false, detalle: 'No estás en ninguna llamada' }
    const q = norm(a.usuario)
    const vs = (sel.voice_states || []).find(s => [s.nick, s.user?.global_name, s.user?.username].some(n => norm(n) === q))
      || (sel.voice_states || []).find(s => [s.nick, s.user?.global_name, s.user?.username].some(n => norm(n).includes(q)))
    if (!vs) return { ok: false, detalle: `No veo a «${a.usuario}» en la llamada`, datos: { en_llamada: (sel.voice_states || []).map(s => s.nick || s.user?.global_name || s.user?.username) } }
    const vol = Math.max(0, Math.min(200, Number(a.volumen)))
    await rpc.pedir('SET_USER_VOICE_SETTINGS', { user_id: vs.user.id, volume: vol })
    return { ok: true, detalle: `Volumen de ${vs.nick || vs.user.global_name || vs.user.username} al ${vol} %` }
  }
  if (que === 'estado') {
    const v = await rpc.pedir('GET_VOICE_SETTINGS'); const sel = await rpc.pedir('GET_SELECTED_VOICE_CHANNEL').catch(() => null)
    return { ok: true, detalle: `${v.mute ? 'Silenciado' : 'Micro activo'}${v.deaf ? ', ensordecido' : ''}; ${sel ? 'en «' + sel.name + '»' : 'fuera de llamada'}`, datos: { mute: v.mute, deaf: v.deaf, canal: sel?.name || null, en_llamada: (sel?.voice_states || []).map(s => s.nick || s.user?.global_name || s.user?.username) } }
  }
  return { ok: false, detalle: 'Acción de Discord desconocida: ' + que }
}

module.exports = { hacer, _RPC: RPC, _marco: marco, _set: r => { rpc = r } }
