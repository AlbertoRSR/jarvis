// Versión móvil: implementa la misma API `window.jarvis` que en el PC (preload.js de Electron),
// pero hablando directamente con el puente por la red privada de Tailscale (/api/...).
// La identidad la comprueba el servidor con la cuenta de Tailscale; aquí no hay contraseñas.
'use strict'

;(() => {
  const statusFns = [], activityFns = [], commandFns = []
  // X-Jarvis: marca de «esto lo pide la propia app». El servidor rechaza peticiones sin ella (protección
  // contra webs ajenas que intenten mandar órdenes desde el navegador del móvil).
  const api = (path, opts = {}) => fetch('/api' + path, { cache: 'no-store', ...opts, headers: { 'X-Jarvis': '1', ...(opts.headers || {}) } })
  async function json(path, opts) {
    const r = await api(path, opts)
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
    return d
  }
  const post = (path, body) => json(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  // Estado de la conexión: se comprueba cada 20 s (y al volver a la app).
  let lastLink = null
  async function poll() {
    let s
    try { const h = await json('/health'); s = { link: 'up', voiceReady: !!h.voice_ready, voice: h.voice, epoca: typeof h.epoca === 'number' ? h.epoca : undefined } } catch (e) { s = { link: 'down', detail: String(e.message || e) } }
    if (s.link !== lastLink || s.link === 'up') statusFns.forEach(fn => fn(s))
    lastLink = s.link
  }
  let talking = false
  setTimeout(poll, 50)
  ;(function loop() { setTimeout(() => { poll(); loop() }, talking ? 8000 : 20000) })()
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll() })

  const store = {
    get: k => { try { return JSON.parse(localStorage.getItem('jarvis.' + k)) } catch { return null } },
    set: (k, v) => { try { localStorage.setItem('jarvis.' + k, JSON.stringify(v)) } catch { /* sin almacenamiento */ } }
  }

  window.jarvis = {
    config: async () => {
      const c = await json('/config')
      return { stopPhrases: c.stop_phrases || ['stop', 'adiós'], idleCloseSeconds: 45, maxSessionMinutes: 20 }
    },
    liveSession: (sdp, history) => post('/live/session', { sdp, history }),
    ask: (text, context, conversation) => post('/ask', { text, context, conversation }),
    setTalking: v => { talking = !!v },   // (el holograma de la oficina solo existe en el PC)
    notifyApproval: (text, command) => post('/aviso-permiso', { text: String(text || '').slice(0, 300), command: String(command || '').slice(0, 200) }),
    openOffice: () => {},   // la oficina 3D solo existe en el PC
    saveTranscript: (conversation, turnos) => post('/voz-transcripcion', { conversation: String(conversation || ''), turnos: Array.isArray(turnos) ? turnos.slice(0, 2000) : [] }),
    approve: (runId, choice, requestId) => post('/approve', { run_id: String(runId || ''), request_id: String(requestId || ''), choice: choice === 'once' ? 'once' : 'deny' }),
    status: () => json('/status'),
    chatHistorial: n => json('/chat/historial?n=' + (Number(n) || 60)),
    cancelar: conversation => post('/cancelar', { conversation: String(conversation || '') }),
    greeting: () => json('/greeting'),
    verify: (b64, meta) => post('/verify', { pcm16_b64: b64, rate: 16000, meta: meta || {} }),
    askStream: async (text, context, conversation, tag) => {
      const mark = tag && typeof tag === 'object' ? { gen: Number(tag.gen), d: String(tag.d || '') } : {}
      const r = await api('/ask-stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, context, conversation }) })
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`)
      const reader = r.body.getReader(), dec = new TextDecoder()
      let buf = '', answer = null, failed = null, epoca
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let i
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
          if (!line) continue
          let ev; try { ev = JSON.parse(line) } catch { continue }
          if (ev.t === 'done') { answer = ev.answer || ''; epoca = ev.epoca }
          else if (ev.t === 'error') failed = ev.text
          else activityFns.forEach(fn => fn({ ...ev, ...mark }))
        }
      }
      if (failed && answer === null) throw new Error(failed)
      return { answer: answer || '', epoca }
    },
    prefs: async () => ({ sounds: store.get('sounds') !== false, pinned: true }),
    savePref: (k, v) => store.set(k, v),
    setMode: () => {},            // en el móvil siempre se ve la versión completa
    hide: () => {},
    log: msg => console.log('[jarvis]', msg),
    onStatus: fn => statusFns.push(fn),
    onActivity: fn => activityFns.push(fn),
    onCommand: fn => commandFns.push(fn),
    command: c => commandFns.forEach(fn => fn(c))
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
})()
