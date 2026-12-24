// Ventana «Oficina 3D» de la app: la oficina con quien trabaja de verdad para ti y su mosca.
// Orden de arranque (v0.5): oficina → controles → tablero → mosca. La mosca es un extra: si falla su carga,
// la oficina sigue funcionando y se avisa en su panel. (Cerrar/Escape están en office.html y van siempre.)
import { createOffice } from './office3d.js'
import { crearCerebroSimple } from './mosca-simple.js'

const $ = id => document.getElementById(id)
// Quién hay de verdad: con la suscripción de Claude, tus agentes; con Hermes, además, su equipo
let gente = await window.jarvis.oficina().catch(() => null)
if (!Array.isArray(gente?.personas)) gente = null
const mia = gente?.oficina ?? null
const leeMia = async () => gente?.ok ? gente.oficina ?? null : undefined   // llega con el tablero
const office = createOffice($('world'), { mia, ...(gente ? { solo: gente.personas.filter(p => !p.decorativo).map(p => p.id) } : {}) })
$('loading').remove()
let fly = null

// ------------------------------------------------------------------ Kanban real → estado de cada agente
// en marcha / revisión / lista → en su mesa · bloqueada → mano levantada
// CEO con tarea «todo» (esperando al equipo) → sala de reuniones · sin tareas → sala de estar
let agentState = {}
let tableroOk = false // false = todavía no se ha podido leer el tablero (no se inventa que están libres)
async function refreshKanban() {
  try {
    const d = await window.jarvis.oficina()
    if (!Array.isArray(d?.personas) || !d.ok) { // la consulta falló: se mantiene lo último conocido y se avisa
      if (!tableroOk) renderAgents()
      window.jarvis.log('oficina: sin datos (' + (d?.error || 'sin respuesta') + ')')
      if (!Array.isArray(d?.personas) || !d.personas.length) return
    }
    tableroOk = true; gente = d
    const ST = { trabajando: 'working', bloqueado: 'blocked', reunion: 'meeting' }
    agentState = Object.fromEntries(d.personas.filter(p => !p.decorativo).map(p => [p.id, { state: ST[p.estado] || 'idle', task: p.tarea, name: p.nombre }]))
    office.setAgents(agentState)
    renderAgents()
  } catch (e) { window.jarvis.log('oficina: ' + e) }
}

// ------------------------------------------------------------------ lista de agentes (solo lectura)
const LABEL = { idle: 'en la sala', working: 'trabajando', blocked: 'te necesita', meeting: 'en reunión', sin_datos: 'sin datos', decorativo: 'no trabaja' }
function renderAgents() {
  const side = $('side'); side.innerHTML = ''
  for (const a of office.list()) {
    const s = a.decorativo ? { state: 'decorativo' } : tableroOk ? (agentState[a.key] || { state: 'idle' }) : { state: 'sin_datos' }
    const el = document.createElement('div'); el.className = 'card agent'
    el.innerHTML = '<div class="top" title="Acercar la cámara"><span class="dot"></span><b></b><span class="st"></span></div><div class="task"></div>'
    el.querySelector('.dot').style.background = (s.state === 'idle' || s.state === 'sin_datos' || a.decorativo) ? '#2a3a47' : s.state === 'blocked' ? '#ffb547' : s.state === 'meeting' ? '#c9a2ff' : '#5fe3ff'
    el.querySelector('b').textContent = a.name
    const stEl = el.querySelector('.st'); stEl.textContent = LABEL[s.state]; stEl.classList.add(s.state)
    el.querySelector('.task').textContent = a.decorativo ? a.role : s.state === 'idle' ? 'Sin tareas en marcha' : s.state === 'sin_datos' ? 'No se ha podido leer el tablero' : (s.task || '')
    el.querySelector('.top').addEventListener('click', () => office.focusAgent(a.key))
    side.appendChild(el)
  }
}

// ------------------------------------------------------------------ mosca con su cerebro real
const MODE_LBL = { dead: 'Muerta de hambre (renace en unos segundos)', stand: 'Quieta', walk: 'Andando', back: 'Andando hacia atrás', feed: 'Comiendo (trompa fuera)', groom: 'Limpiándose las antenas', fly: 'Volando', bonk: '¡Choque con un cristal!' }
const createRunner = responde => crearCerebroSimple(responde)
let lastUi = 0, lastSeizureLogged = null
async function startFly() {
  const { addFly } = await import('./fly3d.js')
  return addFly(office, {
  createRunner, groups: null, parts: [],
  memory: window.jarvis.flyMemory ? { load: () => window.jarvis.flyMemory.load('mosca-1'), save: d => window.jarvis.flyMemory.save('mosca-1', d) } : null,
  onState: s => {
    const now = performance.now(); if (now - lastUi < 150) return; lastUi = now
    const b = s.brain
    $('bStatus').textContent = ''
    $('bDoing').firstChild.textContent = MODE_LBL[s.mode] || s.mode
    $('bWhere').textContent = (s.mode === 'fly' ? s.reason : 'en ' + s.spot) + ` · hambre ${Math.round(s.hunger * 100)} %` + (s.lives > 1 ? ` · vida n.º ${s.lives}` : '')
  }
  })
}

// ------------------------------------------------------------------ controles
$('home').onclick = () => office.resetView()
const spin = $('spin'); spin.onclick = () => { office.setAutoRotate(!office.autoRotate); spin.setAttribute('aria-pressed', String(office.autoRotate)) }
const ff = $('followFly'); ff.onclick = () => { if (!fly) return; fly.follow(!fly.following); ff.setAttribute('aria-pressed', String(fly.following)) }
const pn = $('panels'); pn.onclick = () => {
  const on = pn.getAttribute('aria-pressed') !== 'true'; pn.setAttribute('aria-pressed', String(on))
  for (const s of ['.side', '.brain', '.title']) document.querySelector(s).style.display = on ? '' : 'none'
}
window.jarvis.onJarvisTalking(v => office.setJarvisTalking(v))
document.addEventListener('visibilitychange', () => { if (document.hidden) { office.pause(); fly?.pause() } else { office.resume(); fly?.resume() } })
const fmt = new Intl.DateTimeFormat('es-ES', { weekday: 'long', hour: '2-digit', minute: '2-digit' })
const tick = () => { $('clock').textContent = fmt.format(new Date()) }; tick(); setInterval(tick, 15000)
refreshKanban(); setInterval(refreshKanban, 20000)

// ------------------------------------------------------------------ «Lo que sabe la mosca»: su mapa propio (E2)
function setupMind(f) {
  const css = document.createElement('style'); css.textContent = `
    .mind { position: fixed; left: 12px; top: 64px; z-index: 3; width: 372px; }
    .mind .card { padding: 10px 12px; }
    .mind h2 { margin: 0 0 6px; font: 600 12px var(--f-display); letter-spacing: .12em; color: var(--ion); display: flex; justify-content: space-between; align-items: center }
    .mind canvas { display: block; width: 348px; height: 261px; border: 1px solid var(--line); border-radius: 6px; background: #04070c }
    .mind .st { font: 11px var(--f-data); color: var(--muted); margin-top: 6px; line-height: 1.5 }
    .mind .st b { color: var(--text); font-weight: 600 }
    .mind .lg { display: flex; flex-wrap: wrap; gap: 4px 10px; font: 10px var(--f-data); color: var(--muted); margin-top: 4px }
    .mind .lg i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; vertical-align: -1px }
    .mind button { font: 10px var(--f-data); background: transparent; color: var(--muted); border: 1px solid var(--line); border-radius: 5px; padding: 3px 8px; cursor: pointer }
    .mind button.warn { color: #ffb547; border-color: #ffb547 }`
  document.head.appendChild(css)
  const box = document.createElement('div'); box.className = 'hud mind'; box.hidden = true
  box.innerHTML = `<div class="card"><h2>LO QUE SABE LA MOSCA <button id="mindReset" title="Borra todo lo que ha aprendido">Reiniciar su memoria</button></h2>
    <canvas id="mindMap" width="696" height="522"></canvas>
    <div class="lg"><span><i style="background:#2b5f86"></i>libre (más claro = más visitado)</span><span><i style="background:#cfd8de"></i>pared</span><span><i style="background:#a77a3a"></i>mueble</span><span><i style="background:#5fe3ff"></i>cristal (tras chocar)</span><span><i style="background:#2ecc71"></i>comida</span><span><i style="background:#e74c3c"></i>amargo</span><span><i style="background:#ff8c3c"></i>susto</span><span><i style="background:#c9a2ff"></i>personas</span><span><i style="background:#ffd06b"></i>ruta que sigue ahora (hacia comida que recuerda)</span></div>
    <div class="st" id="mindStats">—</div></div>`
  document.body.appendChild(box)
  const btn = document.createElement('button'); btn.className = 'btn'; btn.id = 'mindBtn'; btn.textContent = 'Lo que sabe'; btn.setAttribute('aria-pressed', 'false')
  $('followFly').after(btn)
  btn.onclick = () => { box.hidden = !box.hidden; btn.setAttribute('aria-pressed', String(!box.hidden)); if (!box.hidden) draw() }
  const reset = $('mindReset'); let armed = 0
  reset.onclick = () => {
    if (Date.now() - armed < 4000) { f.resetMemory(); armed = 0; reset.textContent = 'Memoria borrada'; reset.classList.remove('warn'); setTimeout(() => { reset.textContent = 'Reiniciar su memoria' }, 2500); draw(); return }
    armed = Date.now(); reset.textContent = '¿Seguro? Pulsa otra vez'; reset.classList.add('warn')
    setTimeout(() => { if (Date.now() - armed >= 3900) { reset.textContent = 'Reiniciar su memoria'; reset.classList.remove('warn') } }, 4000)
  }
  const cv = $('mindMap'), ctx = cv.getContext('2d')
  function draw() {
    if (box.hidden) return
    f.mind.draw(ctx, cv.width, cv.height, { x0: 0, x1: 56, z0: 3, z1: 45, fly: f.pose(), route: f.memRoute })
    const s = f.mindStats(), days = (Date.now() - s.since) / 86400000
    $('mindStats').innerHTML = `Conoce el <b>${Math.round(s.known * 100)} %</b> de la oficina · <b>${s.food}</b> sitios con comida · <b>${s.glass}</b> cristales descubiertos a golpes · <b>${s.danger}</b> sustos recientes · <b>${s.bad}</b> sitios amargos<br>`
      + `${s.flights} vuelos · ${s.landings} aterrizajes · ${s.deaths} muertes · aprendiendo desde hace ${days < 1 ? Math.round(days * 24) + ' h' : days.toFixed(1) + ' días'}`
      + (f.memGoal && f.memRoute ? ` · <b style="color:#ffd06b">va hacia comida que recuerda</b>` : '')
  }
  setInterval(draw, 1000)
  addEventListener('beforeunload', () => f.saveMemory())
  document.addEventListener('visibilitychange', () => { if (document.hidden) f.saveMemory() })
}

// La oficina a tu gusto: si cambia lo guardado (se lo has pedido a Jarvis), se vuelve a dibujar.
for (const a of office.avisosMia) window.jarvis.log('oficina: ' + a)
setInterval(async () => { const d = await leeMia(); if (d !== undefined && JSON.stringify(d) !== JSON.stringify(mia)) location.reload() }, 8000)

// La mosca, al final y por separado: si falla, la oficina sigue (botón «Seguir a la mosca» desactivado).
if (mia?.mosca === false) { document.querySelector('.brain').replaceChildren(); $('followFly').remove() } else startFly().then(f => { fly = f; setupMind(f) }).catch(e => {
  window.jarvis.log('oficina: la mosca no ha podido cargar: ' + (e?.message || e))
  $('bStatus').textContent = 'no disponible'
  $('bDoing').firstChild.textContent = 'La mosca no ha podido cargar'
  $('bWhere').textContent = ' · la oficina funciona igual'
  ff.disabled = true; ff.title = 'La mosca no ha podido cargar'
})
