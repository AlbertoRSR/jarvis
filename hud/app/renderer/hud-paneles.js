// HUD 1.0.0: pestañas (mapa, chats, oficina, qué sé hacer) acopladas DENTRO de la ventana de Jarvis o en su propia
// ventana, modo GRANDE (todo el ordenador, transparente encima) y cifras del PC. El proceso principal manda el estado.
'use strict'
;(function () {
  const J = window.jarvis
  if (!J?.paneles) return // móvil u otra versión: nada que hacer
  const $ = id => document.getElementById(id)
  const PANELES = [['mapa', 'Mapa'], ['chats', 'Chats'], ['oficina', 'Oficina'], ['capacidades', 'Qué sé hacer']].filter(([id]) => !window.LIGERO || !['mapa', 'oficina'].includes(id))   // las de 3D, con los efectos activados
  let estado = { abiertos: [], prefs: {} }

  function pintar() {
    const nav = $('pestanas'); nav.innerHTML = ''
    for (const [id, nombre] of PANELES) {
      const ab = estado.abiertos.find(p => p.id === id)
      const dentro = ab ? ab.dentro : (estado.prefs[id] || 'dentro') === 'dentro'
      const b = document.createElement('button')
      b.className = 'tab' + (ab ? ' abierta' : '') + (ab?.activo ? ' activa' : '')
      b.title = ab ? (ab.dentro ? 'Abierta aquí dentro' : 'Abierta en su propia ventana') : (dentro ? 'Se abrirá aquí dentro' : 'Se abrirá en otra ventana')
      b.append(nombre)
      const mover = document.createElement('span'); mover.className = 'mini'; mover.textContent = dentro ? '⧉' : '⇲'
      mover.title = dentro ? 'Sacar a su propia ventana' : 'Meter dentro de Jarvis'
      mover.addEventListener('click', e => { e.stopPropagation(); J.paneles.mover(id, dentro ? 'fuera' : 'dentro') })
      b.append(mover)
      if (ab) { const x = document.createElement('span'); x.className = 'mini'; x.textContent = '×'; x.title = 'Cerrar'; x.addEventListener('click', e => { e.stopPropagation(); J.paneles.cerrar(id) }); b.append(x) }
      b.addEventListener('click', () => (ab?.activo && ab.dentro ? J.paneles.ocultar(id) : J.paneles.abrir(id)))
      nav.append(b)
    }
    const activo = estado.abiertos.some(p => p.dentro && p.activo)
    document.body.classList.toggle('con-panel', activo)
    if (activo && document.body.classList.contains('compact')) window.ponerModo?.('expanded')
    requestAnimationFrame(medir)
  }
  // el hueco del muelle: el proceso principal pone ahí la pestaña acoplada
  let ultimo = ''
  function medir() {
    const r = $('muelle').getBoundingClientRect()
    const rect = document.body.classList.contains('con-panel') && r.width > 10 ? { x: Math.round(r.x) + 1, y: Math.round(r.y) + 1, width: Math.round(r.width) - 2, height: Math.round(r.height) - 2 } : null
    const k = JSON.stringify(rect); if (k !== ultimo) { ultimo = k; J.paneles.muelle(rect) }
  }
  new ResizeObserver(medir).observe($('muelle')); addEventListener('resize', medir)
  J.paneles.onEstado(e => { estado = e; pintar() })
  J.paneles.estado().then(e => { estado = e; pintar() }).catch(() => {})

  // ------------------------------------------------ modo grande
  const grande = () => document.body.classList.contains('grande')
  $('btnGrande').addEventListener('click', () => window.ponerModo(grande() ? 'expanded' : 'grande'))
  addEventListener('hud-modo', e => { $('btnGrande').setAttribute('aria-pressed', String(e.detail === 'grande')); raton(true); requestAnimationFrame(medir) })
  J.onCommand(c => {
    if (c === 'grande') window.ponerModo('grande')
    if (c === 'normal') window.ponerModo('expanded')
    if (c === 'pequeno') window.ponerModo('compact')
    if (c === 'toggle-grande') window.ponerModo(grande() ? 'expanded' : 'grande')
  })
  // En grande la ventana cubre todo: el ratón «atraviesa» salvo encima de las piezas del HUD
  let sobre = true
  function raton(v) { if (v !== sobre) { sobre = v; J.raton(v) } }
  addEventListener('mousemove', e => {
    if (!grande() || document.body.classList.contains('con-panel')) return raton(true)
    const el = document.elementFromPoint(e.clientX, e.clientY)
    raton(!!el?.closest('.bar, .panel, #log, canvas, .btn, .tab, #labelBig'))
  })

  // ------------------------------------------------ cifras del PC y relojes
  const fmt = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' })
  setInterval(async () => {
    const h = fmt.format(new Date()); $('clockMini').textContent = h; $('sReloj').textContent = h
    if (!grande()) return
    try { const s = await J.sistema(); $('sCpu').textContent = s.cpu + '%'; $('bCpu').style.width = s.cpu + '%'; $('sRam').textContent = s.ram + '%'; $('bRam').style.width = s.ram + '%' } catch { /* sin datos */ }
  }, 2000)
  $('coreDock')?.addEventListener('click', () => $('coreBig').click())

  // ------------------------------------------------ 1.0.1: núcleo grande con datos que salen y entran (modo grande)
  const rectDe = el => el.getBoundingClientRect()
  const nucleoEl = document.querySelector('.nucleo')
  const cielo = $('cielo') && window.createCore($('cielo'), {
    completo: true,
    callar: () => !grande() || document.body.classList.contains('con-panel'),
    centro: () => { const r = rectDe($('coreBig')); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width * .36 } : null },
    destinos: () => [...document.querySelectorAll('.panel'), $('log')].map(el => {
      const r = rectDe(el), c = rectDe($('coreBig')), izq = r.x + r.width / 2 < c.x + c.width / 2
      return { el, x: izq ? r.right - 6 : r.left + 6, y: r.top + 20 + Math.random() * Math.max(10, r.height - 40) }
    }),
    alLlegar: d => { d.el.classList.remove('recibe'); void d.el.offsetWidth; d.el.classList.add('recibe') }
  })
  if (cielo && typeof cores !== 'undefined') cores.push(cielo)
  // el fondo de pantalla (Wallpaper Engine) se entera del estado de Jarvis a través de la app
  let ultNivel = 0
  if (typeof cores !== 'undefined' && J.nucleo) cores.push({ setState: e => J.nucleo({ estado: e }), setLevel: v => { const t = performance.now(); if (t - ultNivel > 60) { ultNivel = t; J.nucleo({ nivel: v }) } }, burst() {}, flujo() {} })
  addEventListener('hud-linea', e => J.nucleo?.({ linea: e.detail }))
  const destinoDe = sel => { const el = document.querySelector(sel); if (!el) return null; const r = rectDe(el), c = rectDe($('coreBig')); const izq = r.x + r.width / 2 < c.x + c.width / 2; return { el, x: izq ? r.right - 6 : r.left + 6, y: r.top + r.height / 2 } }
  addEventListener('hud-linea', e => {
    if (!cielo || !grande()) return
    const k = e.detail
    if (k === 'heard') cielo.flujo('entra', { x: innerWidth / 2, y: innerHeight - 10 }, 3)      // tu voz entra desde abajo
    else if (k === 'think' || k === 'exec') cielo.flujo('sale', destinoDe('#log'), 4)          // encargos que salen
    else if (k === 'ok') cielo.flujo('entra', destinoDe('#log'), 4)                              // resultados que vuelven
    else if (k === 'say') cielo.flujo('sale', null, 5)                                           // respuesta: estallido
    else if (k === 'err') cielo.flujo('sale', destinoDe('#log'), 2)
  })
  addEventListener('hud-modo', e => { if (e.detail === 'grande' && cielo) setTimeout(() => document.querySelectorAll('.panel').forEach((p, i) => setTimeout(() => cielo.flujo('entra', destinoDe(`.panel:nth-child(${i + 1})`), 2), i * 250)), 700) })
})()
