// El «cerebro» de la mosca de la oficina: unas pocas reglas (hambre, sustos, limpiarse, pasear). Sin datos ni descargas: casi no gasta.
// Habla el mismo idioma que espera el cuerpo de la mosca (fly3d.js): recibe lo que siente y contesta lo que hace, en impulsos por segundo.
export function crearCerebroSimple(responde) {
  let siente = {}, pausa = false, susto = 0, aseo = 0
  const r = { fwd: 0, dnaL: 0, dnaR: 0, mdn: 0, gf: 0, mn9: 0, adn1: 0 }
  const hacia = (k, v, a) => { r[k] += (v - r[k]) * a }
  function paso() {
    if (pausa) return
    const s = siente, izq = s.p9L || 0, der = s.p9R || 0
    susto = (s.lc4 || 0) > 150 ? 1 : susto * .5
    if ((s.jo || 0) > 200) aseo = 12; else if (aseo > 0) aseo--
    hacia('gf', susto > .9 ? 12 : 0, .7)
    hacia('mn9', Math.max(0, (s.sugar || 0) - (s.bitter || 0) * 2) * .35, .4)
    hacia('adn1', aseo > 0 ? 14 : 0, .5)
    hacia('mdn', (s.bitter || 0) > 120 || (s.or56a || 0) > 150 ? 16 : 0, .4)
    hacia('fwd', (izq + der) * .28, .35)
    const azar = (Math.random() - .5) * 6
    hacia('dnaL', izq * .3 + azar, .4); hacia('dnaR', der * .3 - azar, .4)
    responde({ type: 'state', ratio: 1, rates: { ...r }, spikesPerSec: 0, hot: 0, seizures: 0 })
  }
  let reloj = 0
  return {
    send(m) {
      if (m.type === 'init') { responde({ type: 'ready', N: 0, E: 0 }); reloj = setInterval(paso, 120) }
      else if (m.type === 'inputs') siente = m.rates || {}
      else if (m.type === 'pause') pausa = true
      else if (m.type === 'resume') pausa = false
    },
    stop() { clearInterval(reloj) }
  }
}
