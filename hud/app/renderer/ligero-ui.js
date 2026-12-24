// Modo ligero (de serie): sin 3D ni animaciones continuas. Lo decide la app (main.js) y llega en la dirección: /?ligero=1
// Con los efectos 3D activados, carga la librería 3D y mide los primeros segundos: si va mal, la app vuelve sola al modo ligero.
'use strict'
if (new URLSearchParams(location.search).get('ligero') === '1') {
  window.LIGERO = true
  document.documentElement.classList.add('ligero')
  const s = document.createElement('style')
  s.textContent = `html.ligero, html.ligero body { background: #04080d; }
html.ligero *, html.ligero *::before, html.ligero *::after { animation: none !important; transition: none !important; backdrop-filter: none !important; }
html.ligero #cielo { display: none !important; }`
  document.head.append(s)
} else {
  document.write('<script src="/three/build/three.min.js"><\/script>')
  addEventListener('load', () => setTimeout(() => {
    let grafica = 'sin 3D'
    try { const gl = document.createElement('canvas').getContext('webgl'), x = gl.getExtension('WEBGL_debug_renderer_info'); grafica = gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER); gl.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* sin 3D */ }
    let n = 0, peor = 0, ult = performance.now(); const t0 = ult
    const mide = t => {
      n++; peor = Math.max(peor, t - ult); ult = t
      if (t - t0 < 8000) return requestAnimationFrame(mide)
      window.jarvis?.efectos?.({ fps: Math.round(n / ((t - t0) / 1000)), peor: Math.round(peor), grafica })
    }
    requestAnimationFrame(mide)
  }, 2000))
}
