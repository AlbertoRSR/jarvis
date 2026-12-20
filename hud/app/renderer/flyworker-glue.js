// Hilo del cerebro de la mosca. Se concatena DESPUÉS de flybrain.js para formar flyworker.js.
// Mensajes recibidos: { type: 'init', parts: [urls de conectoma.bin.gz troceado], groups }
//                     { type: 'inputs', rates: { sugar, bitter, lc4, jo, or56a, p9 } }   (Hz)
//                     { type: 'pause' } / { type: 'resume' }
//                     { type: 'speed', k }            velocidad del cerebro (1 = tiempo real, 0,1 = cámara lenta, 0 = pausa)
//                     { type: 'viewer', on }           ventana del cerebro abierta: enviar fotogramas de disparos
//                     { type: 'conexiones', i, req }   pide las conexiones de entrada y salida de la neurona i
// Mensajes enviados:  progress · ready · state { ratio, rates (Hz por grupo de salida), spikesPerSec, hot } · error
//                     frame { t, list (Uint32Array) o bits (Uint8Array, 1 bit por neurona), n, ... }  (solo con viewer)
//                     conexiones { req, i, inPre, inW, outPost, outW }
'use strict'

function makeBrainRunner(post, { budgetMs = 19, tickMs = 20 } = {}) { // va en su propio hilo: puede usar casi un núcleo entero (antes 13 ms de cada 20)
  let brain = null, outOf = null, outNames = [], outSize = [], counts = null, ema = null
  let total = 0, paused = false, lastWall = 0, ratioEma = 1, lastPost = 0, spikesEma = 0
  // Vigilante de «crisis»: si la actividad es anómala (miles de neuronas activas y cientos de miles de disparos/s)
  // durante más de 5 s seguidos, se reinicia el estado neuronal (el conectoma y lo aprendido fuera de él no cambian)
  // y se informa con el historial de los últimos ~30 s para poder encontrar la causa.
  let lastRates = {}, seizures = 0, badSince = 0
  // Ventana del cerebro: disparos acumulados desde el último fotograma (lista si son pocos; si no, mapa de bits)
  let owed = 0 // ms de cerebro pendientes de simular (tiempo real × velocidad); se descuenta por bloques exactos
  let speed = 1, viewer = false, fBits = null, fList = [], fN = 0, lastFrame = 0
  const LIST_MAX = 4000
  const hist = []
  const CHUNK = 2 // ms de cerebro por bloque

  async function load(parts) {
    const bufs = []; let got = 0
    for (let k = 0; k < parts.length; k++) {
      const r = await fetch(parts[k]); if (!r.ok) throw new Error('No se pudo descargar ' + parts[k])
      if (/\.b64\.txt$/.test(parts[k])) { // trozo en texto base64 (para alojamientos que solo sirven texto)
        const txt = (await r.text()).replace(/\s+/g, ''), bin = atob(txt), u8 = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
        bufs.push(u8.buffer)
      } else bufs.push(await r.arrayBuffer())
      got++
      post({ type: 'progress', step: 'descarga', done: got, total: parts.length })
    }
    post({ type: 'progress', step: 'descomprimir' })
    const stream = new Blob(bufs).stream().pipeThrough(new DecompressionStream('gzip'))
    return await new Response(stream).arrayBuffer()
  }

  async function init({ parts, groups }) {
    const buf = await load(parts)
    brain = createBrain(buf, { dt: 0.5, eps: 0.02, seed: (Math.random() * 1e9) | 0 })
    for (const [name, idx] of Object.entries(groups.inputs)) brain.setInput(name, idx, 0)
    outNames = Object.keys(groups.outputs)
    outOf = new Int16Array(brain.N).fill(-1)
    outNames.forEach((n, g) => { for (const i of groups.outputs[n]) outOf[i] = g; outSize[g] = groups.outputs[n].length })
    counts = new Float64Array(outNames.length); ema = new Float64Array(outNames.length)
    brain.onSpike(i => {
      total++; const g = outOf[i]; if (g >= 0) counts[g]++
      if (viewer) { fBits[i >> 3] |= 1 << (i & 7); if (fN++ < LIST_MAX) fList.push(i) }
    })
    fBits = new Uint8Array((brain.N + 7) >> 3)
    post({ type: 'ready', N: brain.N, E: brain.E })
    lastWall = performance.now()
    setTimeout(tick, tickMs)
  }

  function tick() {
    const now = performance.now(), wall = Math.min(200, now - lastWall); lastWall = now
    if (brain && !paused && speed > 0) {
      // simular tanto cerebro como tiempo real haya pasado (× velocidad), sin pasar del presupuesto de cálculo
      const t0 = performance.now(); let sim = 0
      const target = wall * speed
      owed = Math.min(200, owed + target) // sin acumular más de 200 ms si el cerebro no da abasto
      while (owed >= CHUNK && performance.now() - t0 < budgetMs) {
        owed -= CHUNK
        counts.fill(0); const before = total
        brain.run(CHUNK); sim += CHUNK
        const a = 1 - Math.exp(-CHUNK / 120)
        for (let g = 0; g < outNames.length; g++) ema[g] += a * (counts[g] / outSize[g] / (CHUNK / 1000) - ema[g])
        spikesEma += (1 - Math.exp(-CHUNK / 500)) * ((total - before) / (CHUNK / 1000) - spikesEma)
      }
      if (target > 0) ratioEma += 0.1 * (sim / target - ratioEma)
      const bad = brain.activeCount > 2500 && spikesEma > 250000
      if (!bad) badSince = 0
      else if (!badSince) badSince = now
      else if (now - badSince > 5000) {
        seizures++; badSince = 0
        post({ type: 'seizure', n: seizures, t: brain.t, hot: brain.activeCount, spikesPerSec: Math.round(spikesEma), history: hist.slice(), hotIds: brain.hotIds().slice(0, 6000), topSpikers: brain.topSpikers(300) })
        brain.resetCounts()
        brain.reset(); spikesEma = 0
      }
      if (now - lastPost > 100) {
        lastPost = now
        if (!hist.length || now - hist.at(-1).w > 1000) { hist.push({ w: now, tBrain: Math.round(brain.t), inputs: { ...lastRates }, spikesPerSec: Math.round(spikesEma), hot: brain.activeCount, ratio: +ratioEma.toFixed(2) }); if (hist.length > 30) hist.shift() }
        const rates = {}; outNames.forEach((n, g) => { rates[n] = ema[g] })
        post({ type: 'state', ratio: Math.min(1, ratioEma), rates, spikesPerSec: spikesEma, hot: brain.activeCount, t: brain.t, seizures })
      }
    }
    if (brain && viewer && now - lastFrame >= ((paused || speed <= 0) ? 250 : 33)) sendFrame(now)
    setTimeout(tick, tickMs)
  }

  function sendFrame(now) {
    lastFrame = now
    const rates = {}; outNames.forEach((n, g) => { rates[n] = ema[g] })
    const f = { type: 'frame', t: brain.t, n: fN, ratio: Math.min(1, ratioEma), spikesPerSec: spikesEma, hot: brain.activeCount, rates, inputs: { ...lastRates }, speed: paused ? 0 : speed, seizures, N: brain.N }
    if (fN <= LIST_MAX) { f.list = Uint32Array.from(fList); for (const i of fList) fBits[i >> 3] = 0 }
    else { f.bits = fBits; fBits = new Uint8Array(fBits.length) }
    fList.length = 0; fN = 0
    post(f, [(f.list || f.bits).buffer])
  }

  function conexiones(i) { // salida: lista directa; entrada: recorre todas las conexiones (~15 M, unas decenas de ms)
    const { rowptr, post: dst, w } = brain.graph, N = brain.N
    const a = rowptr[i], b = rowptr[i + 1]
    const outPost = Uint32Array.from(dst.subarray(a, b)), outW = Int16Array.from(w.subarray(a, b))
    const inPre = [], inW = []
    for (let p = 0; p < N; p++) for (let e = rowptr[p], end = rowptr[p + 1]; e < end; e++) if (dst[e] === i) { inPre.push(p); inW.push(w[e]) }
    return { i, outPost, outW, inPre: Uint32Array.from(inPre), inW: Int16Array.from(inW) }
  }

  return {
    handle(m) {
      if (m.type === 'init') init(m).catch(e => post({ type: 'error', message: String(e.message || e) }))
      else if (m.type === 'inputs' && brain) { lastRates = {}; for (const [k, v] of Object.entries(m.rates)) { brain.setRate(k, Math.max(0, v)); lastRates[k] = Math.round(v) } }
      else if (m.type === 'pause') paused = true
      else if (m.type === 'resume') { paused = false; lastWall = performance.now(); owed = 0 }
      else if (m.type === 'speed') { speed = Math.max(0, Math.min(1, +m.k || 0)); lastWall = performance.now(); owed = 0 }
      else if (m.type === 'viewer') { viewer = !!m.on; fList.length = 0; fN = 0; if (fBits) fBits.fill(0) }
      else if (m.type === 'conexiones' && brain && m.i >= 0 && m.i < brain.N) { const c = conexiones(m.i | 0); post({ type: 'conexiones', req: m.req, ...c }, [c.outPost.buffer, c.outW.buffer, c.inPre.buffer, c.inW.buffer]) }
    }
  }
}

// En un Web Worker se engancha solo; en la página (modo de respaldo) se usa makeBrainRunner directamente.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const runner = makeBrainRunner((m, tr) => self.postMessage(m, tr || []))
  self.onmessage = e => runner.handle(e.data)
} else if (typeof self !== 'undefined') {
  self.makeBrainRunner = makeBrainRunner
}
