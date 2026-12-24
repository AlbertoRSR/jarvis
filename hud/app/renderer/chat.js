// Chat escrito con Jarvis: aparece en la ventana principal cuando el servidor dice que no hay voz (falta la clave de OpenAI).
// Es el mismo Jarvis y la misma memoria que por Telegram. Si la clave se añade después, vuelve la voz sola.
// Lo usan la app del PC (hud.js) y la web del móvil. Las respuestas se pintan como texto: nunca se interpreta HTML.
'use strict'
;(() => {
  const EN = !/^es/i.test(navigator.language || 'es')
  const T = EN ? {
    escribe: 'Write to Jarvis…', enviar: 'Send', parar: 'Stop', piensa: 'Thinking', usando: 'Using', vacio: 'Write to me here. I remember what we talk about on Telegram too.',
    lista: 'Write to me', error: 'I couldn’t answer', sinRed: 'No connection to the server. I’ll keep your message here: send it again when it’s back.', parado: 'Stopped', permiso: 'I need your permission', si: 'Allow once', no: 'Don’t allow',
    hecho: 'Answered', hoy: 'Today', ayer: 'Yesterday', enlace: 'Written chat', ayuda: 'Message to Jarvis. Enter sends, Shift+Enter adds a line'
  } : {
    escribe: 'Escríbele a Jarvis…', enviar: 'Enviar', parar: 'Parar', piensa: 'Pensando', usando: 'Usando', vacio: 'Escríbeme por aquí. También me acuerdo de lo que hablamos por Telegram.',
    lista: 'Escríbeme', error: 'No he podido contestar', sinRed: 'No hay conexión con el servidor. Te guardo aquí el mensaje: vuelve a enviarlo cuando vuelva.', parado: 'Parado', permiso: 'Necesito tu permiso', si: 'Permitir esta vez', no: 'No permitir',
    hecho: 'Contestado', hoy: 'Hoy', ayer: 'Ayer', enlace: 'Chat escrito', ayuda: 'Mensaje para Jarvis. Intro envía, Mayús+Intro salta de línea'
  }
  const LOC = EN ? 'en-GB' : 'es-ES'
  let caja, hilo, texto, boton, espera = null, burbuja = null, parcial = '', ocupado = false, ultimoDia = '', conectado = false, cargado = false, nPeticion = 0
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }

  // ------------------------------------------------ texto → nodos (negrita, código y enlaces; todo lo demás, literal)
  function abrir(url) { if (window.jarvis.abrirEnlace) window.jarvis.abrirEnlace(url); else window.open(url, '_blank', 'noopener,noreferrer') }
  function enlinea(destino, t) {
    const re = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`]+)/g
    let i = 0
    for (const m of t.matchAll(re)) {
      if (m.index > i) destino.append(t.slice(i, m.index))
      let p = m[0]; i = m.index + p.length
      if (p.startsWith('**')) destino.append(el('b', '', p.slice(2, -2)))
      else if (p.startsWith('`')) destino.append(el('code', '', p.slice(1, -1)))
      else {
        const md = /^\[([^\]]+)\]\((.+)\)$/.exec(p); let cola = ''
        if (!md) { cola = (/[.,;:!?)\]]+$/.exec(p) || [''])[0]; p = p.slice(0, p.length - cola.length) }
        const url = md ? md[2] : p, a = el('a', '', md ? md[1] : p)
        a.href = url; a.title = url; a.rel = 'noopener noreferrer'
        a.addEventListener('click', e => { e.preventDefault(); abrir(url) })
        destino.append(a, cola)
      }
    }
    if (i < t.length) destino.append(t.slice(i))
  }
  function pinta(nodo, t) {
    nodo.replaceChildren()
    t.split(/```[^\n]*\n?/).forEach((trozo, i) => { if (i % 2) nodo.append(el('pre', '', trozo.replace(/\n$/, ''))); else enlinea(nodo, trozo) })
  }

  // ------------------------------------------------ hilo
  const abajo = () => hilo.scrollHeight - hilo.scrollTop - hilo.clientHeight < 80
  const baja = () => { hilo.scrollTop = hilo.scrollHeight }
  function dia(ts) {
    const d = new Date(ts * 1000), k = d.toDateString()
    if (k === ultimoDia) return
    ultimoDia = k
    const hoy = new Date(), ayer = new Date(); ayer.setDate(ayer.getDate() - 1)
    hilo.append(el('div', 'dia', k === hoy.toDateString() ? T.hoy : k === ayer.toDateString() ? T.ayer : d.toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' })))
  }
  function mensaje(quien, t, ts, via) {
    hilo.querySelector('.vacio')?.remove(); dia(ts)
    const m = el('div', 'm ' + quien), c = el('span'); pinta(c, t); m.append(c)
    m.append(el('small', '', new Date(ts * 1000).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' }) + (via ? ' · ' + via : '')))
    if (espera) hilo.insertBefore(m, espera); else hilo.append(m)
    return m
  }
  function pensando(t) {
    if (!espera) { espera = el('div', 'pensando'); espera.append(el('i'), el('i'), el('i'), el('span')); hilo.append(espera) }
    const pegado = abajo(); espera.lastChild.textContent = t || T.piensa; if (pegado) baja()
  }
  function quitaEspera() { espera?.remove(); espera = null }

  function conversacion() { // una por rato de charla; el hilo común del servidor une todas
    let c = {}
    try { c = JSON.parse(localStorage.getItem('jarvis.chat') || '{}') } catch { /* nada */ }
    if (!c.id || Date.now() - (c.t || 0) > 12 * 3600e3) c.id = 'chat-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    c.t = Date.now()
    try { localStorage.setItem('jarvis.chat', JSON.stringify(c)) } catch { /* nada */ }
    return c.id
  }
  function ajusta() { texto.style.height = 'auto'; texto.style.height = Math.min(160, texto.scrollHeight + 2) + 'px'; if (!ocupado) boton.disabled = !texto.value.trim() }

  async function enviar() {
    const t = texto.value.trim()
    if (!t || ocupado) return
    if (!conectado) { mensaje('jarvis fallo', T.sinRed, Date.now() / 1000); baja(); return }
    texto.value = ''; ocupado = true; boton.disabled = false; boton.textContent = T.parar; ajusta()
    mensaje('yo', t, Date.now() / 1000); pensando(); baja(); parcial = ''; burbuja = null
    const mio = ++nPeticion, conv = conversacion(); ESTADO.conv = conv; window.setState?.('think', T.piensa)
    try {
      const r = await window.jarvis.askStream(t, '', conv, { gen: -1, d: 'chat' })
      if (mio !== nPeticion) return
      const fin = String(r?.answer || '').trim() || parcial.trim() || T.error
      if (burbuja) pinta(burbuja.firstChild, fin); else mensaje('jarvis', fin, Date.now() / 1000)
    } catch (e) {
      if (mio !== nPeticion) return
      mensaje('jarvis fallo', `${T.error}: ${String(e?.message || e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '').slice(0, 300)}`, Date.now() / 1000)
      if (!texto.value) { texto.value = t; ajusta() }
    } finally {
      if (mio === nPeticion) { quitaEspera(); hilo.querySelectorAll('.permiso').forEach(p => p.remove()); burbuja = null; ocupado = false; boton.textContent = T.enviar; ajusta(); baja(); window.setState?.('idle', T.lista) }
    }
  }
  function parar() {
    if (!ocupado) return
    nPeticion++; window.jarvis.cancelar?.(ESTADO.conv)?.catch?.(() => {})
    if (burbuja && parcial.trim()) pinta(burbuja.firstChild, parcial.trim()); else mensaje('jarvis', T.parado, Date.now() / 1000)
    quitaEspera(); hilo.querySelectorAll('.permiso').forEach(p => p.remove()); burbuja = null; ocupado = false; boton.textContent = T.enviar; ajusta(); window.setState?.('idle', T.lista)
  }
  function permiso(ev) {
    const p = el('div', 'permiso'); p.append(el('b', '', T.permiso), el('span', '', ev.text || ev.command || ''))
    if (ev.command && ev.text) p.append(el('code', '', ev.command))
    const b = el('div')
    for (const [q, txt] of [['once', T.si], ['deny', T.no]]) {
      const x = el('button', 'btn', txt)
      x.addEventListener('click', async () => { p.replaceChildren(el('span', '', T.hecho)); try { await window.jarvis.approve(ev.run_id, q, ev.request_id) } catch (e) { p.textContent = String(e?.message || e) } setTimeout(() => p.remove(), 1500) })
      b.append(x)
    }
    p.append(b); hilo.insertBefore(p, espera); baja()
  }

  async function historial() {
    if (cargado || !window.jarvis.chatHistorial) return
    cargado = true
    try {
      const r = await window.jarvis.chatHistorial(60)
      const anteriores = r?.mensajes || []
      if (!anteriores.length || ocupado) return
      hilo.replaceChildren(); ultimoDia = ''
      for (const m of anteriores) mensaje(m.de === 'yo' ? 'yo' : 'jarvis', String(m.texto || ''), Number(m.ts) || 0, m.via === 'chat' ? '' : m.via)
      baja()
    } catch (e) { cargado = false; window.jarvis.log?.('chat: historial ' + e) }
  }

  function monta() {
    if (caja) return
    const log = document.getElementById('log')
    caja = el('section'); caja.id = 'chat'; caja.setAttribute('aria-label', T.enlace)
    hilo = el('div'); hilo.id = 'chatHilo'; hilo.setAttribute('role', 'log'); hilo.append(el('div', 'vacio', T.vacio))
    const f = el('form'); f.id = 'chatEscribe'
    texto = el('textarea'); texto.id = 'chatTexto'; texto.rows = 1; texto.placeholder = T.escribe; texto.setAttribute('aria-label', T.ayuda); texto.spellcheck = true
    boton = el('button', 'btn', T.enviar); boton.id = 'chatEnviar'; boton.type = 'submit'; boton.disabled = true
    f.append(texto, boton); caja.append(hilo, f); log.after(caja)
    f.addEventListener('submit', e => { e.preventDefault(); ocupado ? parar() : enviar() })
    texto.addEventListener('input', ajusta)
    texto.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar() }
      if (e.key !== 'Escape') e.stopPropagation() // las teclas del chat no son atajos del HUD
    })
    for (const id of ['tSession', 'tRec']) document.getElementById(id)?.parentElement?.classList.add('solo-voz')
  }

  const ESTADO = window.ChatEscrito = {
    activo: false, conv: '',
    // cada aviso de conexión trae si hay voz (sí o no). Devuelve si ahora manda el chat.
    estado(s) {
      conectado = s.link === 'up'
      if (s.link !== 'up') return this.activo
      const antes = this.activo
      this.activo = s.voiceReady === false
      if (this.activo && !antes) { monta(); document.body.classList.add('sin-voz'); historial(); window.expand?.(false); setTimeout(() => this.foco(), 400) }
      if (!this.activo && antes) document.body.classList.remove('sin-voz')
      return this.activo
    },
    foco() { if (this.activo && !/Android|iPhone|iPad/i.test(navigator.userAgent)) texto?.focus() },
    etiqueta: T.lista,
    aviso(t, quien) { if (caja && t) { mensaje('jarvis', (quien ? quien + ': ' : '') + t, Date.now() / 1000); baja() } }, // avisos que por voz se dirían
    // lo que va haciendo Jarvis en una petición del chat. true = ya está atendido aquí
    recibe(ev) {
      if (ev.d !== 'chat') return false
      if (!ocupado) return true
      const pegado = abajo()
      if (ev.t === 'delta') {
        parcial += ev.text || ''
        if (parcial.trim()) { if (!burbuja) burbuja = mensaje('jarvis', '', Date.now() / 1000); pinta(burbuja.firstChild, parcial) }
      } else if (ev.t === 'exec') { // lo dicho antes de usar una herramienta es un comentario: la respuesta viene después
        burbuja?.remove(); burbuja = null; parcial = ''; pensando(`${T.usando}: ${ev.name || '?'}`)
      } else if (ev.t === 'think') pensando()
      else if (ev.t === 'espera') pensando(ev.text)
      else if (ev.t === 'result') pensando()
      else if (ev.t === 'approval') permiso(ev)
      if (pegado) baja()
      return true
    }
  }
})()
