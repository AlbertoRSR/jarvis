// Modo ligero (de serie): sin 3D ni animaciones continuas. Lo decide la app (main.js) y llega en la dirección: /?ligero=1
// Con los efectos 3D activados, carga la librería 3D y mide los primeros segundos: si va mal, la app vuelve sola al modo ligero.
'use strict'
if (new URLSearchParams(location.search).get('ligero') === '1') {
  window.LIGERO = true
  document.documentElement.classList.add('ligero')
  const s = document.createElement('style')
  s.textContent = `html.ligero *, html.ligero *::before, html.ligero *::after { animation: none !important; transition: none !important; backdrop-filter: none !important; }
html.ligero #cielo { display: none !important; }
/* sobre un fondo de pantalla claro, el círculo y los textos necesitan algo oscuro detrás */
html.ligero #coreSmall { background: radial-gradient(circle, rgba(3,12,20,.8) 0 58%, rgba(3,12,20,.45) 66%, transparent 71%); }
html.ligero #labelSmall { background: rgba(3,12,20,.8); padding: 2px 10px; border-radius: 9px; }
html.ligero #labelSmall:empty { display: none; }
html.ligero body.grande #coreBig { background: radial-gradient(circle, rgba(3,12,20,.62) 0 58%, rgba(3,12,20,.3) 66%, transparent 71%); border-radius: 50%; }
html.ligero body.grande #labelBig { background: rgba(3,12,20,.75); padding: 3px 12px; border-radius: 9px; }
html.ligero body.grande .panel, html.ligero body.grande #log, html.ligero body.grande.sin-voz #chat { background: rgba(2,7,12,.86); }`
  if (new URLSearchParams(location.search).get('opaco') === '1') s.textContent += 'html.ligero, html.ligero body { background: #04080d; }'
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
