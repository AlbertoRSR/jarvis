// Detalles propios del móvil (después de hud.js, que es el mismo del PC).
'use strict'
;(() => {
  const $ = id => document.getElementById(id)
  const ear = $('btnEar')
  let earOn = (() => { try { return JSON.parse(localStorage.getItem('jarvis.ear')) !== false } catch { return true } })()

  function paintEar() { ear.textContent = earOn ? 'Oído: sí' : 'Oído: no'; ear.classList.toggle('on', earOn) }
  paintEar()
  if (!earOn) window.jarvis.command('wake-off')
  ear.addEventListener('click', () => {
    earOn = !earOn
    try { localStorage.setItem('jarvis.ear', JSON.stringify(earOn)) } catch { /* nada */ }
    window.jarvis.command(earOn ? 'wake-on' : 'wake-off')
    paintEar()
  })

  // Android solo deja reproducir sonido tras un toque: el primer toque desbloquea audio y micro.
  $('unlockBtn').addEventListener('click', async () => {
    try { const a = new AudioContext(); await a.resume(); a.close() } catch { /* nada */ }
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()) } catch { /* lo pedirá luego */ }
    $('unlock').remove()
    arranque()
  })

  // Animación de arranque del HUD 1.0 (las piezas «se dibujan»): al quitar la pantalla de activar.
  function arranque() {
    const b = document.body.classList
    b.remove('arranca'); void document.body.offsetWidth; b.add('arranca')
    setTimeout(() => b.remove('arranca'), 1400)
  }

  // En el móvil no hay versión pequeña ni «grande» ni pestañas acopladas: si la lógica compartida las pide, se
  // ignoran. (Antes se borraban TODAS las clases; eso quitaba también la animación de arranque.)
  new MutationObserver(() => {
    const b = document.body.classList
    if (!b.contains('expanded') || b.contains('compact') || b.contains('grande') || b.contains('con-panel')) {
      b.remove('compact', 'grande', 'con-panel'); b.add('expanded')
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] })

  // Paneles: en el móvil se cargan siempre (no hay versión pequeña).
  document.addEventListener('visibilitychange', () => { if (!document.hidden && typeof refreshPanels === 'function') refreshPanels() })
  setTimeout(() => { if (typeof refreshPanels === 'function') refreshPanels() }, 2500)
})()
