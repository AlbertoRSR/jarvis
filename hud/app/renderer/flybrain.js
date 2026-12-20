// Cerebro de la mosca: conectoma real de Drosophila (FlyWire v783, 138.639 neuronas, 15,1 M conexiones)
// con el modelo «leaky integrate-and-fire» de Shiu et al. (Nature 2024), igual que la referencia en Brian2:
//   dv/dt = (v0 − v + g) / t_mbr      dg/dt = −g / tau      (sin cambios durante el periodo refractario)
//   disparo si v > v_th → v = v_rst, g = 0; cada disparo suma w·0,275 mV a g de las neuronas destino tras 1,8 ms
//   entrada sensorial: proceso de Poisson que suma 0,275 mV · 250 directamente a v (como PoissonInput)
// Integración exacta de la ecuación lineal en cada paso (equivale al method='linear' de Brian2).
// Solo se calculan las neuronas «activas» (fuera del reposo): el resto del cerebro en reposo no cuesta nada.
// Funciona en navegador/Web Worker y en Node (para pruebas).
'use strict'

const P = { v0: -52, vrst: -52, vth: -45, tmbr: 20, tau: 5, trfc: 2.2, tdly: 1.8, wsyn: 0.275, fpoi: 250 }

function createBrain(buffer, { dt = 0.1, seed = 12345, eps = 1e-4 } = {}) {
  // eps: carga (mV) por debajo de la cual una neurona vuelve al reposo y deja de calcularse
  const u32 = new Uint32Array(buffer, 0, 3)
  if (u32[0] !== 0x464C5931) throw new Error('conectoma: formato desconocido')
  const N = u32[1], E = u32[2]
  let off = 12
  const rowptr = new Uint32Array(buffer, off, N + 1); off += (N + 1) * 4
  const post = new Uint32Array(buffer, off, E); off += E * 4
  const wraw = new Int16Array(buffer, off, E)

  // Estado de todas las neuronas (u = v − v0, g), con «evaluación perezosa»: cada neurona guarda el
  // instante de su último cálculo (Tl) y su estado se avanza con la solución EXACTA de la ecuación solo
  // cuando le llega algo. Solo se integran paso a paso las neuronas «calientes», las que podrían
  // alcanzar el umbral. Sin más entradas, u(t) ≤ u + K·g con K = máximo del núcleo sináptico (≈0,157):
  // si eso no llega al umbral, es imposible que dispare y no hace falta calcularla en cada paso.
  const U = new Float32Array(N), Gs = new Float32Array(N), Tl = new Float64Array(N), Ref = new Float64Array(N).fill(-1)
  const noRefr = new Uint8Array(N)          // neuronas con entrada de Poisson: sin periodo refractario (como en Brian2)
  const hotSlot = new Int32Array(N).fill(-1)
  let hot = new Int32Array(8192), nHot = 0
  const delaySteps = Math.round(P.tdly / dt)
  const ring = Array.from({ length: delaySteps + 1 }, () => [])
  const spikeCount = new Uint32Array(N)
  const listeners = []
  let t = 0, step = 0
  let rnd = seed >>> 0
  const rand = () => ((rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) / 4294967296)

  const thr = P.vth - P.v0, rst = P.vrst - P.v0
  const wScale = P.wsyn, poiKick = P.wsyn * P.fpoi
  const C = P.tau / (P.tau - P.tmbr)
  const tPeak = Math.log(P.tmbr / P.tau) * P.tau * P.tmbr / (P.tmbr - P.tau)
  const K = C * (Math.exp(-tPeak / P.tau) - Math.exp(-tPeak / P.tmbr)) // ≈ 0,157
  const em = Math.exp(-dt / P.tmbr), es = Math.exp(-dt / P.tau), kg = C * (es - em)
  // tablas de exponenciales para saltos de n pasos (el tiempo avanza en múltiplos de dt): evita Math.exp por mensaje
  const TAB = Math.ceil(300 / dt) // hasta 300 ms; más allá se usa Math.exp (y casi todo ya ha decaído a 0)
  const EA = new Float64Array(TAB + 1), EB = new Float64Array(TAB + 1)
  for (let n = 0; n <= TAB; n++) { EA[n] = Math.exp(-n * dt / P.tmbr); EB[n] = Math.exp(-n * dt / P.tau) }

  // lleva la neurona i al instante «now» con la solución exacta (respetando el periodo refractario)
  function advance(i, now) {
    let from = Tl[i]
    if (from >= now) return
    const r = Ref[i]
    if (r > from && !noRefr[i]) from = r < now ? r : now // durante el periodo refractario el estado no cambia
    const d = now - from
    if (d > 0) {
      const u = U[i], g = Gs[i]
      if (u !== 0 || g !== 0) {
        const n = Math.round(d / dt)
        let a, b
        if (n <= TAB && Math.abs(n * dt - d) < 1e-9) { a = EA[n]; b = EB[n] } else { a = Math.exp(-d / P.tmbr); b = Math.exp(-d / P.tau) }
        let nu = u * a + g * C * (b - a), ng = g * b
        if (nu < eps && nu > -eps && ng < eps && ng > -eps) { nu = 0; ng = 0 }
        U[i] = nu; Gs[i] = ng
      }
    }
    Tl[i] = now
  }
  function makeHot(i) {
    if (hotSlot[i] >= 0) return
    if (nHot === hot.length) { const h = new Int32Array(hot.length * 2); h.set(hot); hot = h }
    hotSlot[i] = nHot; hot[nHot++] = i
  }
  // cota exacta del máximo futuro sin nuevas entradas: max(u,0) + K·max(g,0) (si u < 0, al relajarse hacia 0 no baja de 0)
  const canFire = i => (U[i] > 0 ? U[i] : 0) + K * (Gs[i] > 0 ? Gs[i] : 0) > thr - 1e-3

  // entradas sensoriales: { nombre: { idx: Int32Array, rate (Hz) } }
  const inputs = new Map()
  function setInput(name, indices, rateHz) {
    const idx = Int32Array.from(indices)
    for (const i of idx) noRefr[i] = 1
    inputs.set(name, { idx, rate: rateHz })
  }
  function setRate(name, rateHz) { const s = inputs.get(name); if (s) s.rate = rateHz }

  function stepOnce() {
    // 1) entradas de Poisson
    for (const s of inputs.values()) {
      if (s.rate <= 0) continue
      const p = s.rate * dt / 1000, idx = s.idx
      for (let k = 0; k < idx.length; k++) if (rand() < p) { const i = idx[k]; advance(i, t); U[i] += poiKick; if (canFire(i)) makeHot(i) }
    }
    // 2) llegada de disparos con retardo (en Brian2 on_pre se aplica también durante el periodo refractario)
    const slotList = ring[step % ring.length]
    for (let k = 0; k < slotList.length; k++) {
      const pre = slotList[k]
      for (let e = rowptr[pre], end = rowptr[pre + 1]; e < end; e++) {
        const j = post[e]
        if (hotSlot[j] < 0) { advance(j, t); Gs[j] += wraw[e] * wScale; if (canFire(j)) makeHot(j) }
        else Gs[j] += wraw[e] * wScale // las calientes ya están al día (Tl = t)
      }
    }
    slotList.length = 0
    // 3) integrar solo las neuronas calientes y detectar disparos
    const out = ring[(step + delaySteps) % ring.length], tn = t + dt
    for (let k = 0; k < nHot; k++) {
      const i = hot[k]
      if (t < Ref[i] && !noRefr[i]) { Tl[i] = tn; continue } // refractaria: estado congelado
      const u = U[i], g = Gs[i]
      let nu = u * em + g * kg, ng = g * es
      Tl[i] = tn
      if (nu > thr) {
        nu = rst; ng = 0; Ref[i] = t + P.trfc; spikeCount[i]++; out.push(i)
        for (let L = 0; L < listeners.length; L++) listeners[L](i, t)
        U[i] = nu; Gs[i] = ng
        continue // sigue caliente al menos durante el periodo refractario
      }
      U[i] = nu; Gs[i] = ng
      if (!canFire(i) && !(tn < Ref[i])) { // ya no puede disparar: se duerme (sale de la lista, quitando y rellenando con la última)
        hotSlot[i] = -1
        const last = hot[--nHot]
        if (k < nHot) { hot[k] = last; hotSlot[last] = k; k-- }
      }
    }
    t = tn; step++
  }

  return {
    N, E, dt,
    get t() { return t },
    get activeCount() { return nHot },
    hotIds() { return Array.from(hot.subarray(0, nHot)) },
    topSpikers(n = 300) { const idx = []; for (let i = 0; i < N; i++) if (spikeCount[i]) idx.push(i); idx.sort((a, b) => spikeCount[b] - spikeCount[a]); return idx.slice(0, n).map(i => [i, spikeCount[i]]) },
    get eps() { return eps },
    setInput, setRate,
    run(ms) { const n = Math.round(ms / dt); for (let k = 0; k < n; k++) stepOnce() },
    spikes: spikeCount,
    graph: { rowptr, post, w: wraw }, // conexiones (solo lectura): para la ventana del cerebro
    onSpike(fn) { listeners.push(fn) },
    resetCounts() { spikeCount.fill(0) },
    reset() { U.fill(0); Gs.fill(0); Tl.fill(0); Ref.fill(-1); hotSlot.fill(-1); nHot = 0; ring.forEach(r => { r.length = 0 }); t = 0; step = 0; spikeCount.fill(0) }
  }
}

if (typeof module !== 'undefined') module.exports = { createBrain, PARAMS: P }
else self.createBrain = createBrain
