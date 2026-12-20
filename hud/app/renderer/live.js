// Conversación de voz en tiempo real (OpenAI gpt-live-1) por WebRTC.
// Adaptación del cliente oficial de Hermes Desktop (apps/desktop/src/lib/voice-live.ts):
// mismo protocolo (oai-events, session.delegation.created, session.commentary.append…).
// La sesión se abre a través del puente del servidor: la clave de OpenAI nunca llega aquí.
'use strict'

const APPEND_CHAR_LIMIT = 1400
const CONTEXT_WINDOW_MS = 5 * 60_000
const CONTEXT_MAX_FRAGMENTS = 80
const ICE_GATHER_TIMEOUT_MS = 10_000
const CLOSE_TIMEOUT_MS = 15_000
// Colgar sin cortar la última sílaba: antes de pedir el cierre se espera a que la voz de Jarvis lleve
// QUIET_BEFORE_CLOSE_MS en silencio, y tras el cierre se deja sonar lo que quede en el altavoz.
const QUIET_BEFORE_CLOSE_MS = 800
const MAX_WAIT_BEFORE_CLOSE_MS = 10_000
const QUIET_AFTER_CLOSE_MS = 500
const MAX_DRAIN_MS = 2500

function chunkForCommentary(text, limit = APPEND_CHAR_LIMIT) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  if (clean.length <= limit) return [clean]
  const out = []; let cur = ''
  for (const sentence of clean.split(/(?<=[.!?])\s+/)) {
    if (sentence.length > limit) {
      if (cur) { out.push(cur); cur = '' }
      for (let i = 0; i < sentence.length; i += limit) out.push(sentence.slice(i, i + limit))
      continue
    }
    const cand = cur ? `${cur} ${sentence}` : sentence
    if (cand.length > limit) { out.push(cur); cur = sentence } else cur = cand
  }
  if (cur) out.push(cur)
  return out
}

// Texto del encargo: lo último que dijo Tony + la conversación reciente como contexto.
window.delegationPrompt = function delegationPrompt(fragments) {
  const turns = []
  for (const f of fragments) {
    const last = turns.at(-1)
    if (last && last.speaker === f.speaker) last.text += f.text
    else turns.push({ speaker: f.speaker, text: f.text })
  }
  const lastUser = [...turns].reverse().find(t => t.speaker === 'user')
  const prompt = (lastUser?.text ?? '').replace(/\s+/g, ' ').trim()
  const transcript = turns
    .map(t => `${t.speaker === 'user' ? 'Tony' : 'Voz de Jarvis'}: ${t.text.replace(/\s+/g, ' ').trim()}`)
    .filter(l => !l.endsWith(': '))
    .join('\n')
  return { context: transcript, prompt: prompt || transcript.slice(-400) }
}

function waitForIce(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pc.removeEventListener('icegatheringstatechange', on); resolve() }, ICE_GATHER_TIMEOUT_MS)
    function on() { if (pc.iceGatheringState === 'complete') { clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', on); resolve() } }
    pc.addEventListener('icegatheringstatechange', on)
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') { clearTimeout(timer); reject(new Error('Falló la conexión WebRTC')) } })
  })
}

window.VoiceLiveSession = class VoiceLiveSession {
  constructor(handlers) {
    this.h = handlers
    this.audio = new Audio(); this.audio.autoplay = true
    this.peer = null; this.events = null; this.mic = null
    this.finalized = false; this.started = false; this.counter = 0
    this.transcript = []; this.activeDelegationId = null
    this.ctx = null; this.timers = []; this.closeTimer = null
    this.held = !!handlers.holdMic // micro en espera mientras suena el saludo
    this.lastLoud = 0 // última vez que se oyó la voz de Jarvis por el altavoz
    this.closing = false; this.draining = false
  }

  send(ev) {
    if (!this.events || this.events.readyState !== 'open') return false
    this.events.send(JSON.stringify(ev)); return true
  }
  nextId(p) { this.counter += 1; return `${p}_${this.counter}` }

  contextWindow() {
    const last = this.transcript.at(-1)
    if (!last) return []
    const floor = last.endMs - CONTEXT_WINDOW_MS
    return this.transcript.filter(f => f.endMs >= floor).slice(-CONTEXT_MAX_FRAGMENTS)
  }

  async start(history = []) {
    const pc = new RTCPeerConnection(); this.peer = pc
    pc.addEventListener('track', e => {
      const stream = new MediaStream([e.track])
      this.audio.srcObject = stream
      this.audio.play().catch(() => {})
      this.probe(stream, 'remote')
    })
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') this.endSoft('connection_lost', null)
    })
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: true, echoCancellation: true, noiseSuppression: true } })
    for (const tr of this.mic.getAudioTracks()) { tr.enabled = !this.held; pc.addTrack(tr, this.mic) }
    this.probe(this.mic, 'local')
    const ev = pc.createDataChannel('oai-events'); this.events = ev
    ev.addEventListener('message', ({ data }) => this.onEvent(String(data)))
    ev.addEventListener('close', () => { if (!this.finalized) this.endSoft(this.closing ? 'close_requested' : 'connection_lost', null) })
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer)
    await waitForIce(pc)
    const sdp = pc.localDescription?.sdp
    if (!sdp) throw new Error('No se pudo preparar el audio')
    const res = await window.jarvis.liveSession(sdp, history)
    if (!res?.sdp) throw new Error('El servidor no pudo abrir la sesión de voz')
    this.sessionId = res.session_id || null
    await pc.setRemoteDescription({ sdp: res.sdp, type: 'answer' })
  }

  // Nivel de audio (0..1) de mi micro y de la voz de Jarvis, para animar el núcleo.
  probe(stream, who) {
    try {
      this.ctx = this.ctx || new AudioContext()
      const src = this.ctx.createMediaStreamSource(stream)
      const an = this.ctx.createAnalyser(); an.fftSize = 512; src.connect(an)
      const buf = new Uint8Array(an.frequencyBinCount)
      let quiet = 0, speaking = false
      this.timers.push(setInterval(() => {
        an.getByteTimeDomainData(buf)
        let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
        const lvl = Math.min(1, peak / 70)
        this.h.onLevel?.(who, lvl)
        if (who === 'remote') {
          const loud = peak > 6; quiet = loud ? 0 : quiet + 1
          if (loud) this.lastLoud = Date.now()
          const now = loud || quiet < 4
          if (now !== speaking) { speaking = now; this.h.onSpeakingChange?.(speaking) }
        }
      }, 60))
    } catch { /* sin analizador: la conversación sigue funcionando */ }
  }

  onEvent(raw) {
    let e; try { e = JSON.parse(raw) } catch { return }
    switch (e.type) {
      case 'session.started': this.started = true; this.sessionId = e.session?.id ?? this.sessionId; this.h.onStarted?.(); return
      case 'session.input_transcript.delta':
      case 'session.output_transcript.delta': {
        const f = { speaker: e.type === 'session.input_transcript.delta' ? 'user' : 'assistant', text: e.delta ?? '', startMs: e.start_ms ?? 0, endMs: e.end_ms ?? 0 }
        this.transcript.push(f)
        if (this.transcript.length > 2000) this.transcript.splice(0, 500)
        this.h.onTranscript?.(f); return
      }
      case 'session.delegation.created': {
        const id = e.delegation?.id
        if (id) { this.activeDelegationId = id; this.h.onDelegation(id, this.contextWindow()) }
        return
      }
      case 'error':
        if ((e.error?.code ?? '') === 'context_injection_incomplete') return
        this.h.onError?.(e.error?.message ?? 'Error de la voz', false); return
      case 'session.closed': this.endSoft(e.reason ?? 'closed', e.usage?.seconds ?? null); return
      default: return
    }
  }

  think(id, content) {
    const text = String(content || '').replace(/\s+/g, ' ').trim().slice(0, APPEND_CHAR_LIMIT)
    if (text) this.send({ content: text, delegation_id: id, event_id: this.nextId('think'), type: 'session.thinking.append' })
  }
  speak(id, content) {
    for (const chunk of chunkForCommentary(content)) this.send({ content: chunk, delegation_id: id, event_id: this.nextId('say'), type: 'session.commentary.append' })
  }
  holdMic(v) {
    this.held = !!v
    for (const tr of this.mic?.getAudioTracks() ?? []) tr.enabled = !v
  }
  instruct(content) {
    const text = String(content || '').trim().slice(0, APPEND_CHAR_LIMIT)
    if (text) this.send({ content: text, delegation_id: null, event_id: this.nextId('instr'), type: 'session.instructions.append' })
  }
  setMuted(m) {
    for (const tr of this.mic?.getAudioTracks() ?? []) tr.enabled = !m
    this.send({ event_id: this.nextId(m ? 'mute' : 'unmute'), type: m ? 'session.input_audio.mute' : 'session.input_audio.unmute' })
  }
  // Colgar. minWaitMs: margen para que la voz empiece a contestar (p. ej. a «adiós») antes de cerrar.
  // Se espera a que Jarvis termine la frase (silencio de QUIET_BEFORE_CLOSE_MS) y el micro deja de enviar ya.
  close({ minWaitMs = 0 } = {}) {
    if (this.finalized || this.closing) return
    this.closing = true
    for (const tr of this.mic?.getAudioTracks() ?? []) tr.enabled = false
    const t0 = Date.now()
    const tryClose = () => {
      if (this.finalized) return
      const waited = Date.now() - t0
      const quiet = Date.now() - this.lastLoud >= QUIET_BEFORE_CLOSE_MS
      if ((waited >= minWaitMs && quiet) || waited >= Math.max(minWaitMs, MAX_WAIT_BEFORE_CLOSE_MS)) {
        if (!this.send({ type: 'session.close' })) return this.endSoft('close_requested', null)
        this.closeTimer = setTimeout(() => this.finish('close_requested', null), CLOSE_TIMEOUT_MS)
      } else this.timers.push(setTimeout(tryClose, 100))
    }
    tryClose()
  }
  // Fin sin cortar: deja que el altavoz termine lo que tenga (hasta MAX_DRAIN_MS) y luego cierra todo.
  endSoft(reason, usageSeconds) {
    if (this.finalized) return
    if (usageSeconds != null) this.usageSeconds = usageSeconds
    if (this.draining) return
    this.draining = true; this.endReason = reason
    const t0 = Date.now()
    const tryEnd = () => {
      if (this.finalized) return
      if (Date.now() - this.lastLoud >= QUIET_AFTER_CLOSE_MS || Date.now() - t0 >= MAX_DRAIN_MS) this.finish(this.endReason, this.usageSeconds ?? null)
      else this.timers.push(setTimeout(tryEnd, 80))
    }
    tryEnd()
  }
  finish(reason, usageSeconds) {
    if (this.finalized) return
    this.finalized = true
    clearTimeout(this.closeTimer); this.timers.forEach(t => { clearInterval(t); clearTimeout(t) })
    this.ctx?.close().catch(() => {})
    this.mic?.getTracks().forEach(t => t.stop())
    try { this.events?.close() } catch { /* ya cerrado */ }
    try { this.peer?.close() } catch { /* ya cerrado */ }
    this.audio.srcObject = null; this.audio.pause()
    this.h.onClosed?.(reason, usageSeconds ?? this.usageSeconds ?? null)
  }
}
