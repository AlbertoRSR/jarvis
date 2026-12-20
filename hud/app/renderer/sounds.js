// Sonidos del HUD, sintetizados con Web Audio (sin archivos). Cortos y a volumen bajo.
//  wake  — eco breve al confirmar «Hey Jarvis»
//  on    — encendido: dos notas ascendentes con brillo
//  off   — apagado: dos notas descendentes
//  error — tono grave corto
'use strict'

window.Sfx = (() => {
  let ctx = null
  let enabled = true
  const VOL = 0.11

  function ac() {
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    return ctx
  }

  // Una nota con ataque suave y caída exponencial; "shimmer" añade un armónico leve.
  function note(freq, start, dur, { type = 'sine', gain = 1, shimmer = 0, slideTo = null } = {}) {
    const c = ac(), t = c.currentTime + start
    const out = c.createGain()
    out.gain.setValueAtTime(0.0001, t)
    out.gain.exponentialRampToValueAtTime(VOL * gain, t + 0.012)
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200
    out.connect(lp).connect(c.destination)
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t)
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur * .8)
    o.connect(out); o.start(t); o.stop(t + dur + .05)
    if (shimmer) {
      const g2 = c.createGain(); g2.gain.value = shimmer; g2.connect(out)
      const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.setValueAtTime(freq * 3.01, t)
      o2.connect(g2); o2.start(t); o2.stop(t + dur + .05)
    }
  }

  const sounds = {
    wake: () => { note(1318.5, 0, .12, { gain: .55 }); note(1975.5, .07, .16, { gain: .4 }) },
    on: () => { note(659.3, 0, .22, { shimmer: .25 }); note(987.8, .11, .38, { shimmer: .3 }); note(1318.5, .2, .5, { gain: .5, shimmer: .2 }) },
    off: () => { note(987.8, 0, .2, { gain: .8, shimmer: .2 }); note(659.3, .1, .35, { gain: .7, slideTo: 520 }) },
    error: () => { note(220, 0, .28, { type: 'triangle', gain: .9 }); note(196, .16, .32, { type: 'triangle', gain: .7 }) }
  }

  return {
    play(name) { if (!enabled || !sounds[name]) return; try { sounds[name]() } catch { /* sin audio no pasa nada */ } },
    setEnabled(v) { enabled = !!v },
    get enabled() { return enabled }
  }
})()
