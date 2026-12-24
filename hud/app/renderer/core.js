// Núcleo animado de Jarvis (el mismo dibujo de la propuesta de diseño).
// createCore(canvas) → { setState(estado), setLevel(0..1) }
// Estados: boot (conectando), idle, verify, listen, think, speak, error
'use strict'

window.createCore = function createCore(canvas) {
  const ctx = canvas.getContext('2d')
  const ION = [95, 227, 255], AMBER = [255, 181, 71], RED = [255, 96, 96], GREY = [120, 150, 162]
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  let state = 'boot', level = 0, shown = 0, glow = .2
  let col = GREY.slice()
  const fx = [] // efectos pasajeros: { kind: 'on'|'off'|'blip', t0 }
  let flash = 0
  const t0 = performance.now()

  function fit() {
    const r = canvas.getBoundingClientRect(), d = devicePixelRatio || 1
    canvas.width = Math.max(1, Math.round(r.width * d)); canvas.height = Math.max(1, Math.round(r.height * d))
  }
  new ResizeObserver(fit).observe(canvas); fit()

  const target = () => state === 'think' || state === 'verify' ? AMBER : state === 'error' ? RED : state === 'boot' ? GREY : ION
  function ring(cx, cy, r, w, a0, a1, rgb, alpha) {
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1)
    ctx.strokeStyle = `rgba(${rgb},${alpha})`; ctx.lineWidth = w; ctx.stroke()
  }

  let ultDib = 0
  // modo ligero: 2 dibujos por segundo en reposo y 12 cuando pasa algo (no 60)
  const sigue = () => window.LIGERO ? setTimeout(() => frame(performance.now()), (state === 'idle' || state === 'error' || state === 'boot') && !fx.length ? 500 : 80) : requestAnimationFrame(frame)
  function frame(now) {
    if (window.LIGERO && !canvas.getClientRects().length) return sigue()   // no se ve: no se dibuja
    // 1.6.8: en reposo y sin efectos en marcha, 10 fotogramas por segundo
    if ((state === 'idle' || state === 'error') && !fx.length && flash < .02 && now - ultDib < 100) { sigue(); return }
    ultDib = now
    const t = (now - t0) / 1000, W = canvas.width, H = canvas.height, s = Math.min(W, H)
    const cx = W / 2, cy = H / 2
    shown += (level - shown) * .2
    const tg = state === 'idle' ? .25 : state === 'boot' ? .12 : state === 'think' || state === 'verify' ? .55 : state === 'error' ? .35 : .7 + shown * .3
    glow += (tg - glow) * .06
    flash *= .93
    const gl = Math.min(1.4, glow + flash)
    const tc = target(); col = col.map((v, i) => v + (tc[i] - v) * .06)
    const rgb = col.map(Math.round).join(',')
    const speed = reduce ? 0 : ({ idle: .15, boot: .08, verify: .7, think: .9, error: .05 }[state] ?? .4)
    ctx.clearRect(0, 0, W, H)

    const g = ctx.createRadialGradient(cx, cy, s * .05, cx, cy, s * .5)
    g.addColorStop(0, `rgba(${rgb},${.28 * gl})`); g.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, s * .5, 0, Math.PI * 2); ctx.fill()

    // graduación de 360° (marca larga cada 30°)
    const rT = s * .44
    for (let i = 0; i < 72; i++) {
      const a = i / 72 * Math.PI * 2 + t * speed * .2, long = i % 6 === 0
      const r1 = rT - (long ? s * .035 : s * .018)
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)
      ctx.lineTo(cx + Math.cos(a) * rT, cy + Math.sin(a) * rT)
      ctx.strokeStyle = `rgba(${rgb},${(long ? .7 : .3) * (.5 + glow * .6)})`
      ctx.lineWidth = Math.max(1, s * (long ? .006 : .003)); ctx.stroke()
    }
    const r2 = s * .36 + shown * s * .02
    for (let k = 0; k < 3; k++) {
      const a = t * speed * (k % 2 ? -1 : 1) * (1 + k * .3) + k * 2.1
      ring(cx, cy, r2, s * .012, a, a + 1.1 + shown * .8, rgb, .35 + glow * .5)
    }
    const r3 = s * .27
    for (let k = 0; k < 6; k++) {
      const a = -t * speed * 1.4 + k * Math.PI / 3
      ring(cx, cy, r3, s * .022, a, a + .62, rgb, .18 + glow * .45)
    }
    // anillo de voz
    ctx.beginPath()
    const rV = s * .19
    for (let i = 0; i <= 120; i++) {
      const a = i / 120 * Math.PI * 2
      const wob = shown * s * .035 * (Math.sin(a * 6 + t * 7) * .6 + Math.sin(a * 11 - t * 5) * .4)
      const x = cx + Math.cos(a) * (rV + wob), y = cy + Math.sin(a) * (rV + wob)
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
    }
    ctx.strokeStyle = `rgba(${rgb},${.55 + glow * .45})`; ctx.lineWidth = Math.max(1.5, s * .008); ctx.stroke()
    const c = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * .12)
    c.addColorStop(0, `rgba(235,252,255,${Math.min(1, .45 + gl * .5)})`)
    c.addColorStop(.35, `rgba(${rgb},${.45 + glow * .45})`)
    c.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, s * (.11 + shown * .02), 0, Math.PI * 2); ctx.fill()
    if (state === 'think' || state === 'verify' || state === 'boot') {
      const a = t * (state === 'boot' ? 1 : 2.4)
      ctx.fillStyle = `rgba(${rgb},.95)`
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rT, cy + Math.sin(a) * rT, s * .012, 0, Math.PI * 2); ctx.fill()
    }
    // efectos: onda expansiva al activarse, contracción al apagarse, eco breve al confirmar
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i], age = (now - f.t0) / 1000
      const dur = f.kind === 'blip' ? .45 : .9
      if (age > dur) { fx.splice(i, 1); continue }
      const k = age / dur, ease = 1 - Math.pow(1 - k, 3)
      if (f.kind === 'on' || f.kind === 'blip') {
        for (const lag of f.kind === 'on' ? [0, .18, .36] : [0]) {
          const kk = Math.max(0, Math.min(1, (age - lag * dur) / dur)); if (!kk) continue
          const e2 = 1 - Math.pow(1 - kk, 3)
          ring(cx, cy, s * (.12 + e2 * .38), Math.max(1, s * .01 * (1 - kk)), 0, Math.PI * 2, rgb, (1 - kk) * .8)
        }
      } else {
        ring(cx, cy, s * (.5 - ease * .38), Math.max(1, s * .008), 0, Math.PI * 2, rgb, (1 - k) * .6)
      }
    }
    sigue()
  }
  sigue()
  return {
    setState: v => { state = v },
    setLevel: v => { level = Math.max(0, Math.min(1, v || 0)) },
    burst: kind => { if (reduce) return; fx.push({ kind, t0: performance.now() }); if (kind === 'on') flash = .9; if (kind === 'blip') flash = .35 }
  }
}
