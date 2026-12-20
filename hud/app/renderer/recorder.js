// Grabadora para entrenar el «oído» de Jarvis (paso 2).
// Graba el micrófono a trozos de 1 minuto y manda al servidor SOLO los trozos en los que hubo voz.
// Con cada trozo van las «marcas» de lo que pasaba (voz de Jarvis abierta, «Hey Jarvis», lo que dijo
// Tony…): son las etiquetas seguras con las que luego aprende el juez «¿va para Jarvis?».
// No usa IA en el PC: solo mide el volumen. Lo pesado (voz a texto, huella, juez) va en el servidor.
'use strict'

window.Recorder = (() => {
  const CHUNK_MS = window.__REC_CHUNK_MS || 60_000 // un archivo por minuto (las pruebas lo acortan)
  const FRAME_MS = 100           // cada 0,1 s se mide el volumen
  const VOICE_RMS = 0.02         // por encima de esto cuenta como «hay voz» (tras quitar ruido)
  const MIN_VOICE_FRAMES = 10    // si en el minuto hubo menos de 1 s de voz, el trozo se tira
  const MAX_QUEUE = 30           // trozos guardados en memoria si no hay conexión (30 min)
  let on = false, stream = null, ctx = null, meter = null, rec = null, chunkTimer = null
  let chunk = null, queue = [], sending = false, sent = 0, dropped = 0
  let onChange = () => {}, getState = () => ({})

  function mark(ev, data = {}) {
    const e = { t: Date.now() / 1000, ev, ...data }
    if (chunk) chunk.eventos.push(e)
    recientes.push(e); while (recientes.length && recientes[0].t < e.t - 150) recientes.shift()
  }

  // ---------------------------------------------------------------- frase a frase, en directo (1.0.2)
  // Además del minuto entero (para aprender de noche), cada frase se manda EN CUANTO Tony calla, con 2 s del
  // audio de antes y las marcas recientes: en el servidor la pasa a texto Whisper en la gráfica y el juez decide
  // (de momento en modo sombra: apunta, no actúa). Detector de voz sencillo por volumen con ruido de fondo adaptable;
  // lo fino (Silero, huella, juez) lo hace el servidor.
  const SR = 16000, F = 1600                 // tramos de 0,1 s a 16 kHz
  const PREVIO_S = 2.0, MAX_FRASE_S = 15     // audio de antes que acompaña a la frase · una frase muy larga se corta
  const ABRE = 2, CIERRA = 5, MIN_VOZ = 3    // 0,2 s de voz abre la frase · 0,5 s de silencio la cierra · <0,3 s se tira
  const anillo = new Int16Array(SR * 25)     // últimos 25 s
  const recientes = []
  let total = 0, relojT = 0, relojN = 0, ruido = 0.004, seguidos = 0, callados = 0, enFrase = false
  let fIni = 0, fVoz = 0, fUlt = 0, enTramo = 0, envios = 0, proc = null, frasesEnviadas = 0, frasesPerdidas = 0
  const tramo = new Float32Array(F)
  const tDe = n => relojT - (relojN - n) / SR  // instante (reloj del PC) de la muestra n

  function alAudio(f32, rate) {
    const paso = rate / SR, n = Math.floor(f32.length / paso)
    for (let x = 0; x < n; x++) {
      const v = f32[Math.floor(x * paso)]
      anillo[total % anillo.length] = Math.max(-32768, Math.min(32767, v * 32767)); total++
      tramo[enTramo++] = v
      if (enTramo === F) { enTramo = 0; unTramo() }
    }
    relojT = Date.now() / 1000; relojN = total
  }

  function unTramo() {
    let s = 0; for (let i = 0; i < F; i++) s += tramo[i] * tramo[i]
    const rms = Math.sqrt(s / F)
    const hay = rms > Math.max(VOICE_RMS, ruido * 3)
    if (!hay) ruido = ruido * 0.97 + rms * 0.03            // el ruido de fondo se adapta solo con lo que no es voz
    if (hay) {
      seguidos++; callados = 0
      if (!enFrase && seguidos >= ABRE) { enFrase = true; fIni = total - F * seguidos; fVoz = 0 }
      if (enFrase) { fVoz++; fUlt = total }
    } else {
      seguidos = 0
      if (enFrase && ++callados >= CIERRA) cerrar()
    }
    if (enFrase && total - fIni >= MAX_FRASE_S * SR) cerrar()
  }

  // ---- 1.6.2: ¿lo que oye el micro es lo que está SONANDO por el PC (un vídeo, un juego, Discord, la propia voz de Jarvis)?
  // Se capta también el sonido del sistema y cada 20 ms se apunta el volumen del micro y el del PC. Con cada frase se manda
  // cuánto se parecen las dos curvas (correlación, probando retrasos de hasta 0,3 s). De momento solo se mide (lo usa el juez).
  const ENV_MS = 20, ENV_N = 3000 // 60 s
  const envT = new Float64Array(ENV_N), envM = new Float32Array(ENV_N), envL = new Float32Array(ENV_N)
  let envI = 0, envTimer = null, pcStream = null, pcAn = null, micAn = null, pcQuerido = false, pcEstado = 'apagado' // 1.6.6: APAGADO salvo que el servidor lo pida (20/12: con esto abierto la app no se cerraba al actualizarse)
  async function sonidoPC(quiero) {
    pcQuerido = quiero
    if (!quiero) { pararSonidoPC(); return }
    if (pcStream || !on || !ctx || !window.jarvis.fuentePantalla) return
    try {
      const id = await window.jarvis.fuentePantalla()
      if (!id) throw new Error('sin pantalla')
      pcStream = await navigator.mediaDevices.getUserMedia({
        audio: { mandatory: { chromeMediaSource: 'desktop' } },
        video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 32, maxHeight: 32, maxFrameRate: 1 } } })
      pcStream.getVideoTracks().forEach(t => t.stop()) // solo interesa el sonido
      const at = pcStream.getAudioTracks()[0]
      if (!at) throw new Error('sin sonido del sistema')
      at.addEventListener('ended', () => { pcEstado = 'cortado'; pararSonidoPC() })
      pcAn = ctx.createAnalyser(); pcAn.fftSize = 1024
      ctx.createMediaStreamSource(new MediaStream([at])).connect(pcAn) // solo al medidor: no se reproduce
      const bm = new Float32Array(1024), bl = new Float32Array(1024)
      const rms = b => { let q = 0; for (let i = 0; i < b.length; i++) q += b[i] * b[i]; return Math.sqrt(q / b.length) }
      envTimer = setInterval(() => {
        if (!pcAn || !micAn) return
        micAn.getFloatTimeDomainData(bm); pcAn.getFloatTimeDomainData(bl)
        const k = envI++ % ENV_N; envT[k] = Date.now() / 1000; envM[k] = rms(bm); envL[k] = rms(bl)
      }, ENV_MS)
      pcEstado = 'midiendo'
    } catch (e) { pcEstado = 'no disponible: ' + String(e.message || e).slice(0, 80); pararSonidoPC() }
  }
  function pararSonidoPC() {
    clearInterval(envTimer); envTimer = null
    try { pcStream?.getTracks().forEach(t => t.stop()) } catch { /* nada */ }
    pcStream = null; pcAn = null
  }
  function medidaPC(t0, t1) { // parecido entre lo que oyó el micro y lo que sonaba por el PC durante la frase
    if (!envTimer) return { estado: pcEstado }
    const M = [], L = []
    for (let j = Math.max(0, envI - ENV_N); j < envI; j++) { const k = j % ENV_N; if (envT[k] >= t0 - 0.35 && envT[k] <= t1 + 0.1) { M.push(Math.log(1e-4 + envM[k])); L.push(envL[k]) } }
    if (M.length < 15) return { estado: 'pocos datos' }
    const activo = L.filter(x => x > 0.003).length / L.length, nivelPC = L.reduce((a, b) => a + b, 0) / L.length
    const LL = L.map(x => Math.log(1e-4 + x))
    let mejor = -1, lag = 0
    for (let d = 0; d <= 15; d++) { // el micro oye el PC con algo de retraso
      const n = M.length - d; if (n < 12) break
      let sm = 0, sl = 0; for (let i = 0; i < n; i++) { sm += M[i + d]; sl += LL[i] }
      sm /= n; sl /= n
      let c = 0, vm = 0, vl = 0; for (let i = 0; i < n; i++) { const a = M[i + d] - sm, b = LL[i] - sl; c += a * b; vm += a * a; vl += b * b }
      const r = vm > 1e-9 && vl > 1e-9 ? c / Math.sqrt(vm * vl) : 0
      if (r > mejor) { mejor = r; lag = d * ENV_MS }
    }
    return { estado: 'ok', corr: +mejor.toFixed(3), lag_ms: lag, activo: +activo.toFixed(2), nivel_pc: +nivelPC.toFixed(4), n: M.length }
  }

  function cerrar() {
    enFrase = false; callados = 0
    if (fVoz < MIN_VOZ || !window.jarvis.sendPhrase) return
    if (envios >= 3) { frasesPerdidas++; return }          // sin conexión: no se acumulan (en directo ya no servirían)
    const desde = Math.max(fIni - PREVIO_S * SR, total - anillo.length + 1), hasta = total
    const pcm = new Int16Array(hasta - desde)
    for (let n = desde; n < hasta; n++) pcm[n - desde] = anillo[n % anillo.length]
    const b = new Uint8Array(pcm.buffer); let bin = ''
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000))
    const ahora = Date.now() / 1000
    envios++
    window.jarvis.sendPhrase({ audio_ini: tDe(desde), frase_ini: tDe(fIni), frase_fin: tDe(fUlt), enviado: ahora,
      estado: getState(), eventos: recientes.filter(e => e.t > ahora - 130), pc: medidaPC(tDe(fIni), tDe(fUlt)), pcm_b64: btoa(bin) })
      .then(() => { frasesEnviadas++ }, () => { frasesPerdidas++ })
      .finally(() => { envios-- })
  }

  async function start() {
    if (on || !window.jarvis.uploadRecording) return
    on = true
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (e) { on = false; onChange('sin micro: ' + (e.message || e)); return }
    ctx = new AudioContext()
    const an = ctx.createAnalyser(); an.fftSize = 2048
    const fuente = ctx.createMediaStreamSource(stream)
    fuente.connect(an)
    micAn = ctx.createAnalyser(); micAn.fftSize = 1024; fuente.connect(micAn)
    if (pcQuerido) setTimeout(() => sonidoPC(true), 1500) // 1.6.2
    if (window.jarvis.sendPhrase) {  // frase a frase en directo (1.0.2)
      proc = ctx.createScriptProcessor(4096, 1, 1)
      proc.onaudioprocess = e => { try { alAudio(e.inputBuffer.getChannelData(0), ctx.sampleRate) } catch { /* nada */ } }
      fuente.connect(proc); proc.connect(ctx.destination)  // (la salida va en silencio: no suena nada)
    }
    const buf = new Float32Array(an.fftSize)
    meter = setInterval(() => {
      if (!chunk) return
      an.getFloatTimeDomainData(buf)
      let sum = 0; for (const v of buf) sum += v * v
      if (Math.sqrt(sum / buf.length) > VOICE_RMS) chunk.voz++
    }, FRAME_MS)
    nextChunk()
    onChange('grabando')
  }

  function nextChunk() {
    if (!on) return
    const parts = []
    chunk = { inicio: Date.now() / 1000, voz: 0, eventos: [], estado: getState() }
    const mine = chunk
    rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 24_000 })
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
    rec.onstop = () => finish(mine, parts)
    rec.start()
    chunkTimer = setTimeout(() => { try { rec.stop() } catch { /* ya parado */ } nextChunk() }, CHUNK_MS)
  }

  async function finish(c, parts) {
    c.fin = Date.now() / 1000
    if (c.voz < MIN_VOICE_FRAMES && !c.eventos.length) { dropped++; return } // silencio: no se guarda
    const blob = new Blob(parts, { type: 'audio/webm' })
    const b64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(blob) })
    queue.push({ inicio: c.inicio, fin: c.fin, voz_s: c.voz * FRAME_MS / 1000, estado: c.estado, eventos: c.eventos, formato: 'webm-opus', audio_b64: b64 })
    while (queue.length > MAX_QUEUE) { queue.shift(); dropped++ }
    flush()
  }

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (queue.length) {
        try { await window.jarvis.uploadRecording(queue[0]); queue.shift(); sent++ }
        catch { break } // sin conexión: se reintenta con el siguiente trozo
      }
    } finally { sending = false; onChange(on ? 'grabando' : 'apagada') }
  }

  function stop() {
    if (!on) return
    on = false
    clearTimeout(chunkTimer); clearInterval(meter)
    pararSonidoPC(); micAn = null
    try { rec?.stop() } catch { /* ya parado */ }
    try { proc?.disconnect() } catch { /* nada */ } proc = null; enFrase = false
    stream?.getTracks().forEach(t => t.stop()); ctx?.close().catch(() => {})
    stream = null; ctx = null; chunk = null
    onChange('apagada')
  }

  return {
    start, stop, mark, sonidoPC, estadoSonidoPC: () => pcEstado,
    get on() { return on },
    // 1.4.2: ¿está hablando Tony ahora? y cuándo acabó su última frase (reloj del PC, segundos)
    hablando: () => enFrase,
    finUltimaFrase: () => (fUlt ? tDe(fUlt) : 0),
    stats: () => ({ enviados: sent, descartados: dropped, pendientes: queue.length, frases: frasesEnviadas, frases_perdidas: frasesPerdidas }),
    onChange: fn => { onChange = fn },
    setStateGetter: fn => { getState = fn }
  }
})()
