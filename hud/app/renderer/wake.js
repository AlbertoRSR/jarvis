// Escucha de "Hey Jarvis" en el PC, en dos fases:
//  1) Vosk (local, gratis) con una gramática cerrada detecta un posible "jarvis" (confianza ≥ 0,8).
//  2) Se envía SOLO ese trozo (~2 s) al servidor, que lo confirma con Groq Whisper.
// Probado con la voz de Tony: 5/5 aciertos y 0 falsas alarmas en 4 min de conversación.
//
// Vigilante (v0.5): el oído se "dormía" tras mucho rato escuchando. Ahora se vigila solo:
//  · Con ruido continuo Vosk nunca cierra la frase → se fuerza el cierre cada FORCE_FINAL_S.
//  · Si Vosk va con retraso (su reloj se queda atrás del audio) → se rearranca el reconocedor.
//  · Si Vosk deja de dar señales (ni resultados ni parciales) → se rearranca el reconocedor.
//  · Si el micrófono o el audio se paran (suspensión, cambio de dispositivo) → se rearranca todo.
//  · Por higiene, el reconocedor se renueva cada REFRESH_MIN minutos aunque todo vaya bien.
//  · La verificación con Groq tiene tiempo máximo: nunca se queda «comprobando» para siempre.
'use strict'

const GRAMMAR = JSON.stringify(['ey jarvis', 'hey jarvis', 'oye jarvis', 'hola jarvis', 'jarvis', '[unk]'])
const CONF_MIN = 0.8
const RING_SECONDS = 30      // audio guardado: Vosk puede dar el resultado varios segundos después
const COOLDOWN_MS = 3000
const VERIFY_TIMEOUT_MS = 12000
const WATCH_EVERY_MS = 2000
const FORCE_FINAL_S = 12      // segundos sin que Vosk cierre una frase → se fuerza el cierre
const LAG_MAX_S = 20          // retraso de Vosk respecto al audio que se tolera (el anillo guarda 30 s)
const SILENT_VOSK_S = 20      // segundos de audio sin ninguna señal de Vosk → reconocedor colgado
const AUDIO_STALL_S = 6       // segundos sin recibir audio del micro → audio parado
const REFRESH_MIN = 15        // renovación preventiva del reconocedor (solo si está tranquilo)
const DEAD_MIC_S = 90         // micro devolviendo ceros absolutos este tiempo → se reabre
const CARGA_ABRIR_S = 180     // carga del modelo: tiempo para arrancar Vosk y leer lo guardado (o empezar a bajar)
const CARGA_SIN_AVANCE_S = 60 // descarga parada este tiempo → se corta y se reintenta
const CARGA_PREPARAR_S = 300  // descomprimir y guardar el modelo en el móvil puede tardar

// Se ejecuta DENTRO del hilo de Vosk (se copia como texto): envuelve fetch para contar los bytes del modelo.
function contarDescarga() {
  const f = self.fetch.bind(self)
  self.fetch = async (input, init) => {
    const r = await f(input, init)
    const u = String((input && input.url) || input)
    if (!/model\.tar\.gz/.test(u) || !r.ok || !r.body) return r
    const total = parseInt(r.headers.get('Content-Length')) || 0
    const reader = r.body.getReader()
    let n = 0, ultimo = 0
    const avisa = (fase) => self.postMessage({ event: 'progreso', fase, n, total })
    const body = new ReadableStream({
      async pull(c) {
        const { done, value } = await reader.read()
        if (done) {
          if (total && n < total) { avisa('incompleta'); c.error(new Error('descarga incompleta')); return }
          avisa('descargado'); c.close(); return
        }
        n += value.length
        if (Date.now() - ultimo > 400) { ultimo = Date.now(); avisa('descarga') }
        c.enqueue(value)
      },
      cancel(e) { reader.cancel(e) }
    })
    avisa('descarga')
    return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers })
  }
}

window.WakeListener = class WakeListener {
  constructor({ onWake, onLevel, onState, log }) {
    this.onWake = onWake; this.onLevel = onLevel || (() => {}); this.onState = onState || (() => {}); this.log = log || (() => {})
    this.model = null; this.rec = null; this.stream = null; this.ctx = null; this.node = null; this.rate = 48000
    this.active = false; this.busy = false; this.lastFire = 0; this.restarting = false
    this.ring = new Int16Array(16000 * RING_SECONDS); this.total = 0 // muestras de 16 kHz desde que arrancó el reconocedor
    this.watch = null; this.stats = { forced: 0, recRestarts: 0, audioRestarts: 0 }
    this.onDevice = () => { if (this.active) this.restartAudio('cambio de dispositivo de audio') }
  }

  // Carga del modelo (12/2026): la primera vez en cada dirección se bajan ~40 MB (Vosk lo guarda luego en el
  // navegador, por dirección). Antes se veía «Cargando oído…» sin saber si avanzaba y sin tiempo máximo.
  // Ahora se enseña el progreso y, si deja de avanzar, se corta y se reintenta (lo hace hud.js).
  async load() {
    if (!this.loading) this.loading = this._load().finally(() => { this.loading = null })
    return this.loading
  }

  _load() {
    this.onState('loading')
    const url = location.origin + '/model.tar.gz'
    // La descarga la hace el hilo de Vosk, que no informa del progreso. Se le pone delante un trocito que
    // cuenta los bytes de esa descarga y avisa a la página (Vosk reenvía como evento cualquier mensaje del hilo).
    // También corta la descarga si llega incompleta, para que Vosk no dé por bueno un archivo a medias.
    const Orig = window.Worker
    window.Worker = function (src, opts) {
      const pre = `(${contarDescarga.toString()})();\nimportScripts(${JSON.stringify(String(src))});`
      return new Orig(URL.createObjectURL(new Blob([pre], { type: 'application/javascript' })), opts)
    }
    let model
    try { model = new Vosk.Model(url) } finally { window.Worker = Orig }
    return new Promise((resolve, reject) => {
      let fase = 'abriendo', timer = null, acabado = false, ultimoLog = 0
      const plazo = () => {       // segundos sin señales que se toleran en cada fase
        clearTimeout(timer)
        const s = fase === 'descarga' ? CARGA_SIN_AVANCE_S : fase === 'preparando' ? CARGA_PREPARAR_S : CARGA_ABRIR_S
        timer = setTimeout(() => fallo(`sin avanzar ${s} s (fase: ${fase})`), s * 1000)
      }
      const fallo = why => {
        if (acabado) return
        acabado = true; clearTimeout(timer)
        try { model.terminate() } catch { /* nada */ }
        try { model.worker?.terminate() } catch { /* nada */ }
        this.log('vosk: no se pudo cargar el modelo: ' + why)
        reject(new Error('oido-carga: ' + why))
      }
      model.on('progreso', m => {
        if (acabado) return
        if (m.fase === 'descarga') {
          fase = 'descarga'
          const pct = m.total ? Math.min(99, Math.floor(100 * m.n / m.total)) : null
          this.onState('downloading', { pct, mb: m.n / 1048576 })
          if (Date.now() - ultimoLog > 10000) { ultimoLog = Date.now(); this.log(`vosk: descargando modelo ${pct ?? '?'} %`) }
        } else if (m.fase === 'descargado') {
          fase = 'preparando'
          this.onState('preparing')
          this.log(`vosk: modelo descargado (${(m.n / 1048576).toFixed(1)} MB), preparándolo`)
        } else if (m.fase === 'incompleta') {
          return fallo(`descarga incompleta (${m.n} de ${m.total} bytes)`)
        }
        plazo()
      })
      // Ojo: si la descarga o la descompresión fallan, el hilo de Vosk NO manda «load» sino «error».
      // Antes nadie escuchaba ese error durante la carga y se quedaba en «Cargando oído…» para siempre.
      model.on('error', m => fallo('error de Vosk: ' + (m?.error || 'desconocido')))
      model.on('load', m => {
        if (acabado) return
        acabado = true; clearTimeout(timer)
        if (!m.result) { try { model.worker?.terminate() } catch { /* nada */ } return reject(new Error('oido-carga: Vosk no pudo abrir el modelo')) }
        this.model = model
        model.setLogLevel(-1)
        model.on('error', e => { this.log('vosk: error del modelo ' + (e?.error || '')); this.modelBroken = true })
        this.log('vosk: modelo cargado')
        resolve()
      })
      plazo()
    })
  }

  async start() {
    this.wanted = true
    if (this.active) return
    if (!this.model || this.modelBroken) { this.modelBroken = false; await this.load() }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    })
    for (const t of this.stream.getAudioTracks()) t.addEventListener('ended', () => { if (this.active) this.restartAudio('el micrófono se ha desconectado') })
    this.ctx = new AudioContext()
    this.rate = this.ctx.sampleRate
    this.newRecognizer()
    const src = this.ctx.createMediaStreamSource(this.stream)
    // ScriptProcessor: sencillo y suficiente para 1 canal; Electron lo soporta.
    this.node = this.ctx.createScriptProcessor(4096, 1, 1)
    this.node.onaudioprocess = e => {
      if (!this.active || !this.rec) return
      const f32 = e.inputBuffer.getChannelData(0)
      this.lastAudio = Date.now()
      try { this.rec.acceptWaveformFloat(f32, this.rate) } catch (err) { this.log('vosk: ' + err) }
      this.push16k(f32, this.rate)
      let peak = 0; for (let i = 0; i < f32.length; i += 8) peak = Math.max(peak, Math.abs(f32[i]))
      if (peak > 0) this.lastNonZero = Date.now()
      this.onLevel(Math.min(1, peak * 2.2))
    }
    src.connect(this.node); this.node.connect(this.ctx.destination)
    this.active = true
    this.lastAudio = this.lastNonZero = Date.now()
    navigator.mediaDevices.addEventListener?.('devicechange', this.onDevice)
    clearInterval(this.watch); this.watch = setInterval(() => this.check(), WATCH_EVERY_MS)
    this.onState('listening')
    this.log(`vosk: escuchando a ${this.rate} Hz`)
  }

  // Reconocedor nuevo (el modelo ya cargado se reutiliza: es instantáneo).
  newRecognizer() {
    try { this.rec?.remove() } catch { /* nada */ }
    const rec = new this.model.KaldiRecognizer(this.rate, GRAMMAR)
    rec.setWords(true)
    rec.on('result', m => { if (rec === this.rec) this.onResult(m.result) })
    rec.on('partialresult', m => {
      if (rec !== this.rec) return
      this.lastVosk = Date.now()
      // En cuanto Vosk empieza a oír «jarvis», se cierra la frase ya (no se espera a que Tony acabe de hablar):
      // respuesta más rápida y el trozo que se manda a Groq es justo el bueno.
      if (/jarvis/.test(m?.result?.partial || '') && Date.now() - (this.lastEarly || 0) > 1500 && !this.busy) {
        this.lastEarly = Date.now()
        setTimeout(() => { if (rec === this.rec) { try { rec.retrieveFinalResult() } catch { /* nada */ } } }, 350)
      }
    })
    this.rec = rec
    this.total = 0
    this.recBorn = this.lastVosk = this.lastFinal = Date.now()
  }

  // El vigilante: se ejecuta cada 2 s mientras el oído está activo.
  check() {
    if (!this.active || this.restarting) return
    const now = Date.now()
    // 1) audio parado (Windows suspendió el audio, el micro se fue…) o micro «muerto» (solo ceros)
    if (now - this.lastAudio > AUDIO_STALL_S * 1000 || this.ctx?.state === 'closed') return this.restartAudio('no llega audio del micrófono')
    if (this.ctx?.state === 'suspended') { this.log('vigilante del oído: el audio estaba suspendido → lo reanudo'); this.ctx.resume().catch(() => {}); return }
    if (now - this.lastNonZero > DEAD_MIC_S * 1000) return this.restartAudio('el micrófono solo da silencio absoluto')
    if (this.busy) return // verificando con Groq: no se toca el reconocedor
    // 2) Vosk colgado: llega audio pero no da ninguna señal
    if (now - this.lastVosk > SILENT_VOSK_S * 1000) return this.restartRecognizer('el reconocedor no responde')
    // 3) Vosk con retraso respecto al audio
    if (this.lag > LAG_MAX_S) return this.restartRecognizer(`el reconocedor va ${this.lag.toFixed(1)} s retrasado`)
    // 4) frase que nunca se cierra (ruido de fondo continuo): se fuerza el cierre
    if (now - this.lastFinal > FORCE_FINAL_S * 1000) {
      this.lastFinal = now; this.stats.forced++
      try { this.rec.retrieveFinalResult() } catch { /* nada */ }
      return
    }
    // 5) renovación preventiva, solo en un momento tranquilo
    if (now - this.recBorn > REFRESH_MIN * 60000 && now - this.lastFinal < 3000) this.restartRecognizer(null)
  }

  restartRecognizer(why) {
    if (why) { this.stats.recRestarts++; this.log(`vigilante del oído: ${why} → reconocedor nuevo`) }
    this.lag = 0
    try { this.newRecognizer() } catch (e) { this.restartAudio('no se pudo crear el reconocedor: ' + e) }
  }

  async restartAudio(why) {
    if (this.restarting) return
    this.restarting = true; this.stats.audioRestarts++
    this.log(`vigilante del oído: ${why} → reabro el micrófono`)
    try {
      this.stop(true)
      await new Promise(r => setTimeout(r, 800))
      if (!this.wanted) { this.restarting = false; return } // mientras tanto se abrió una llamada: no se reabre
      await this.start()
      this.log('vigilante del oído: escuchando de nuevo')
    } catch (e) {
      this.log('vigilante del oído: no pude reabrir el micrófono (' + e + '); reintento en 10 s')
      this.onState('nomic')
      setTimeout(() => { this.restarting = false; if (!this.active && this.wanted) this.restartAudio('reintento') }, 10000)
      return
    }
    this.restarting = false
  }

  // Remuestreo simple a 16 kHz (media por bloque) hacia un anillo de 10 s.
  push16k(f32, rate) {
    const ratio = rate / 16000
    const n = Math.floor(f32.length / ratio)
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio), b = Math.min(f32.length, Math.floor((i + 1) * ratio))
      let s = 0; for (let j = a; j < b; j++) s += f32[j]
      const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)))
      this.ring[this.total % this.ring.length] = v * 32767
      this.total++
    }
  }

  slice16k(startS, endS) {
    const a = Math.max(this.total - this.ring.length, Math.floor(startS * 16000))
    const b = Math.min(this.total, Math.ceil(endS * 16000))
    if (b <= a) return null
    const out = new Int16Array(b - a)
    for (let i = a; i < b; i++) out[i - a] = this.ring[i % this.ring.length]
    return out
  }

  async onResult(res) {
    // Ojo: un resultado no prueba que Vosk siga procesando audio (los cierres forzados también dan resultado);
    // la señal de vida son los resultados parciales.
    this.lastFinal = Date.now()
    if (!res || !Array.isArray(res.result) || !res.result.length) return
    // Retraso de Vosk: dónde va su reloj frente al audio que ya le hemos dado.
    this.lag = this.total / 16000 - res.result.at(-1).end
    if (this.busy || !this.active) return
    const hit = res.result.find(w => w.word === 'jarvis' && w.conf >= CONF_MIN)
    if (!hit || Date.now() - this.lastFire < COOLDOWN_MS) return
    const pcm = this.slice16k(hit.start - 1.2, hit.end + 0.4)
    if (!pcm || pcm.length < 16000 * 0.5) { this.log('vosk: «jarvis» oído pero el audio ya no está (retraso); no se puede confirmar'); return }
    this.busy = true
    this.onState('verifying')
    this.log(`vosk: posible "${res.text}" conf=${hit.conf.toFixed(2)}; confirmando…`)
    try {
      const bytes = new Uint8Array(pcm.buffer); let bin = ''
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192))
      const b64 = btoa(bin)
      const v = await Promise.race([window.jarvis.verify(b64, { lag: +(this.lag || 0).toFixed(2), conf: +hit.conf.toFixed(2) }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('el servidor tardó demasiado')), VERIFY_TIMEOUT_MS))])
      this.log(`groq: ${v.wake ? 'CONFIRMADO' : 'descartado'} («${v.text}»)`)
      if (v.wake) { this.lastFire = Date.now(); this.onWake(v.text || '') } // 1.2.2: con el texto, para saber si le LLAMA o solo le nombra
      else this.onState('listening')
    } catch (err) {
      this.log('verificación fallida: ' + err)
      this.onState('listening')
    } finally { this.busy = false }
  }

  stop(internal) {
    this.active = false
    if (!internal) this.wanted = false
    clearInterval(this.watch); this.watch = null
    navigator.mediaDevices.removeEventListener?.('devicechange', this.onDevice)
    try { this.node?.disconnect() } catch { /* nada */ }
    try { this.rec?.remove() } catch { /* nada */ }
    this.rec = null
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null
    this.ctx?.close().catch(() => {}); this.ctx = null
    this.onLevel(0)
    if (!internal) this.onState('stopped')
  }
}
