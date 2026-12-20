// Ventana «Oficina 3D» de la app: oficina + mosca con su conectoma real, conectada al Kanban real.
// Orden de arranque (v0.5): oficina → controles → tablero → mosca. La mosca es un extra: si falla su carga,
// la oficina sigue funcionando y se avisa en su panel. (Cerrar/Escape están en office.html y van siempre.)
import { createOffice } from './office3d.js'

const $ = id => document.getElementById(id)
const office = createOffice($('world'))
$('loading').remove()
let fly = null

// ------------------------------------------------------------------ Kanban real → estado de cada agente
// en marcha / revisión / lista → en su mesa · bloqueada → mano levantada
// CEO con tarea «todo» (esperando al equipo) → sala de reuniones · sin tareas → sala de estar
const PRIORITY = { blocked: 4, running: 3, review: 3, ready: 2, todo: 1 }
let agentState = {}
function fromKanban(items) {
  const best = {}
  for (const t of items || []) {
    const p = PRIORITY[t.status] || 0
    if (!p || (t.status === 'todo' && t.who !== 'ceo')) continue
    if (!best[t.who] || p > best[t.who].p) best[t.who] = { p, t }
  }
  const map = {}
  for (const k of new Set([...office.list().map(a => a.key), ...Object.keys(best)])) {
    const b = best[k]
    if (!b) { map[k] = { state: 'idle' }; continue }
    const st = b.t.status === 'blocked' ? 'blocked' : b.t.status === 'todo' ? 'meeting' : 'working'
    map[k] = { state: st, task: b.t.title }
  }
  return map
}
let tableroOk = false // false = todavía no se ha podido leer el tablero (no se inventa que están libres)
async function refreshKanban() {
  try {
    const st = await window.jarvis.status()
    if (!st?.team?.ok) { // la consulta falló: se mantiene lo último conocido y se avisa
      if (!tableroOk) { renderAgents() }
      window.jarvis.log('oficina: sin datos del tablero (' + (st?.team?.error || 'sin respuesta') + ')')
      return
    }
    tableroOk = true
    agentState = fromKanban(st?.team?.items)
    office.setAgents(agentState)
    renderAgents()
  } catch (e) { window.jarvis.log('oficina: ' + e) }
}

// ------------------------------------------------------------------ lista de agentes (solo lectura)
const LABEL = { idle: 'en la sala', working: 'trabajando', blocked: 'te necesita', meeting: 'en reunión', sin_datos: 'sin datos' }
function renderAgents() {
  const side = $('side'); side.innerHTML = ''
  for (const a of office.list()) {
    const s = tableroOk ? (agentState[a.key] || { state: 'idle' }) : { state: 'sin_datos' }
    const el = document.createElement('div'); el.className = 'card agent'
    el.innerHTML = '<div class="top" title="Acercar la cámara"><span class="dot"></span><b></b><span class="st"></span></div><div class="task"></div>'
    el.querySelector('.dot').style.background = (s.state === 'idle' || s.state === 'sin_datos') ? '#2a3a47' : s.state === 'blocked' ? '#ffb547' : s.state === 'meeting' ? '#c9a2ff' : '#5fe3ff'
    el.querySelector('b').textContent = a.name
    const stEl = el.querySelector('.st'); stEl.textContent = LABEL[s.state]; stEl.classList.add(s.state)
    el.querySelector('.task').textContent = s.state === 'idle' ? 'Sin tareas en marcha' : s.state === 'sin_datos' ? 'No se ha podido leer el tablero' : (s.task || '')
    el.querySelector('.top').addEventListener('click', () => office.focusAgent(a.key))
    side.appendChild(el)
  }
}

// ------------------------------------------------------------------ mosca con su cerebro real
const IN_LBL = { sugar: 'dulce', bitter: 'amargo', or56a: 'olor a tierra', lc4: 'algo se acerca', jo: 'antenas', p9L: 'explorar izq.', p9R: 'explorar der.' }
const OUT_LBL = { fwd: 'andar', dnaL: 'girar izq.', dnaR: 'girar der.', mdn: 'atrás', gf: 'huida', mn9: 'comer', adn1: 'limpiarse' }
const MODE_LBL = { dead: 'Muerta de hambre (renace en unos segundos)', stand: 'Quieta', walk: 'Andando', back: 'Andando hacia atrás', feed: 'Comiendo (trompa fuera)', groom: 'Limpiándose las antenas', fly: 'Volando', bonk: '¡Choque con un cristal!' }
function meters(id, labels, cls) {
  const box = $(id), m = {}
  for (const [k, l] of Object.entries(labels)) { const d = document.createElement('div'); d.className = 'meter ' + cls; d.innerHTML = `<span>${l}</span><i><u></u></i><em>0</em>`; box.appendChild(d); m[k] = d }
  return (vals, max) => { for (const k in m) { const v = vals[k] || 0; m[k].querySelector('u').style.width = Math.min(100, v / max * 100) + '%'; m[k].querySelector('em').textContent = v < 10 ? v.toFixed(1) : Math.round(v) } }
}
const setIn = meters('bIn', IN_LBL, 'in'), setOut = meters('bOut', OUT_LBL, 'out')
function createRunner(onMsg) {
  const w = new Worker('/flyworker.js')
  w.onmessage = e => onMsg(e.data)
  w.onerror = e => onMsg({ type: 'error', message: 'el hilo del cerebro falló: ' + (e.message || '') })
  return { send: m => w.postMessage(m), stop: () => w.terminate() }
}
let lastUi = 0, lastSeizureLogged = null
async function startFly() {
  const { addFly } = await import('./fly3d.js')
  const r = await fetch('/fly/groups.json')
  if (!r.ok) throw new Error('no se encuentra el mapa de neuronas (HTTP ' + r.status + ')')
  const groups = await r.json()
  return addFly(office, {
  createRunner, groups, parts: [location.origin + '/fly/conectoma.bin.gz'], onBrainMsg: toViewer,
  memory: window.jarvis.flyMemory ? { load: () => window.jarvis.flyMemory.load('mosca-1'), save: d => window.jarvis.flyMemory.save('mosca-1', d) } : null,
  onState: s => {
    const now = performance.now(); if (now - lastUi < 150) return; lastUi = now
    const b = s.brain
    $('bStatus').textContent = b.status === 'activo' ? `${Math.round(b.ratio * 100)} % del tiempo real` : b.status
    $('bDoing').firstChild.textContent = MODE_LBL[s.mode] || s.mode
    let dbg = $('bDbg'); if (!dbg) { dbg = document.createElement('div'); dbg.id = 'bDbg'; dbg.style.cssText = 'font: 10px "IBM Plex Mono", Consolas, monospace; color: #6f8f9c; margin: 2px 0 4px'; $('bDoing').after(dbg) }
    dbg.textContent = 'diagnóstico: ' + (s.dbg || '')
    $('bWhere').textContent = (s.mode === 'fly' ? s.reason : 'en ' + s.spot) + ` · hambre ${Math.round(s.hunger * 100)} %` + (s.lives > 1 ? ` · vida n.º ${s.lives}` : '')
    setIn(s.inputs, 300); setOut(s.outputs, 150)
    if (b.lastSeizure && b.lastSeizure !== lastSeizureLogged) { // crisis: aviso en pantalla + todos los detalles en un archivo aparte
      const sz = lastSeizureLogged = b.lastSeizure, hora = new Date(sz.when).toLocaleTimeString('es-ES'), id = 'crisis-' + new Date(sz.when).toISOString().replace(/[^0-9]/g, '').slice(0, 14)
      window.jarvis.flyMemory?.save(id, sz)
      window.jarvis.log(`mosca: CRISIS del cerebro n.º ${sz.n} a las ${hora} (${sz.hot} neuronas activas, ${sz.spikesPerSec} disparos/s); se reinicia su estado neuronal; detalles en mosca/${id}.json`)
      const toast = document.createElement('div'); toast.textContent = `⚠ Crisis del cerebro de la mosca (n.º ${sz.n}) a las ${hora}: se ha reiniciado su actividad neuronal. Detalles guardados en mosca/${id}.json`
      toast.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:9;background:rgba(40,24,6,.95);color:#ffd06b;border:1px solid #ffb547;border-radius:8px;padding:8px 14px;font:12px "IBM Plex Mono",Consolas,monospace'
      document.body.appendChild(toast); setTimeout(() => toast.remove(), 15000)
    }
    $('bFoot').innerHTML = b.N ? `<b>${b.N.toLocaleString('es-ES')}</b> neuronas · <b>${b.E.toLocaleString('es-ES')}</b> conexiones (FlyWire v783) · <b>${Math.round(b.spikesPerSec).toLocaleString('es-ES')}</b> disparos/s · ${b.hot} cerca del umbral` + (b.seizures ? ` · <b style="color:#ffb547">crisis del cerebro: ${b.seizures}</b>` : '')
      : 'Conectoma real: FlyWire v783 · modelo de Shiu et al. (Nature 2024)'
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
// Con la ventana del cerebro abierta la mosca sigue viva aunque la oficina quede tapada (el proceso principal
// desactiva además la congelación de esta ventana mientras tanto).
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!viewerPort) { office.pause(); fly?.pause() } } else { office.resume(); fly?.resume() } })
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

// ------------------------------------------------------------------ ventana del cerebro (E3.0)
// El proceso principal nos da un MessagePort conectado con la ventana del cerebro. Por él van los fotogramas de
// disparos (del hilo del cerebro a la ventana) y las órdenes de la ventana (velocidad, pedir conexiones).
let viewerPort = null, viewerReady = false // listo = la ventana ya ha cargado y ha dicho «hola»
function toViewer(m) {
  if (!viewerPort) return
  if (m.type === 'frame') viewerPort.postMessage(m, [(m.list || m.bits).buffer])
  else if (m.type === 'seizure') viewerPort.postMessage({ type: 'seizure', n: m.n, hotIds: m.hotIds, hot: m.hot, spikesPerSec: m.spikesPerSec })
  else viewerPort.postMessage(m)
}
window.addEventListener('message', e => {
  if (e.source !== window || !e.data) return
  if (e.data.type === 'fly-port' && e.ports && e.ports[0]) {
    try { viewerPort?.close() } catch { /* ya cerrado */ }
    viewerPort = e.ports[0]
    viewerPort.onmessage = ev => {
      const m = ev.data || {}
      if (m.type === 'hola') viewerReady = true
      if (!fly) return viewerPort.postMessage({ type: 'sin-mosca' })
      if (m.type === 'speed') fly.setSpeed(m.k)
      else if (m.type === 'conexiones') fly.brainSend({ type: 'conexiones', i: m.i | 0, req: m.req })
      else if (m.type === 'hola') { viewerPort.postMessage({ type: 'hola', speed: fly.speed }); fly.brainSend({ type: 'viewer', on: true }) }
    }
    viewerPort.start(); viewerReady = false
    $('brainBtn')?.setAttribute('aria-pressed', 'true')
  } else if (e.data.type === 'fly-viewer-off') {
    try { viewerPort?.close() } catch { /* ya cerrado */ }
    viewerPort = null; viewerReady = false
    if (fly) { fly.brainSend({ type: 'viewer', on: false }); if (fly.speed !== 1) fly.setSpeed(1) } // al cerrar, la mosca vuelve a su ritmo
    $('brainBtn')?.setAttribute('aria-pressed', 'false')
  }
})
function setupBrainButton() {
  const b = document.createElement('button'); b.className = 'btn'; b.id = 'brainBtn'; b.textContent = 'Cerebro'; b.setAttribute('aria-pressed', 'false')
  b.title = 'Abre la ventana del cerebro de la mosca (sus 138 639 neuronas en 3D)'
  ;($('mindBtn') || $('followFly')).after(b)
  b.onclick = () => window.jarvis.openBrain?.()
}

// La mosca, al final y por separado: si falla, la oficina sigue (botón «Seguir a la mosca» desactivado).
startFly().then(f => { fly = f; setupMind(f); setupBrainButton(); if (viewerPort && viewerReady) { f.brainSend({ type: 'viewer', on: true }); viewerPort.postMessage({ type: 'hola', speed: f.speed }) } }).catch(e => {
  window.jarvis.log('oficina: la mosca no ha podido cargar: ' + (e?.message || e))
  $('bStatus').textContent = 'no disponible'
  $('bDoing').firstChild.textContent = 'La mosca no ha podido cargar'
  $('bWhere').textContent = ' · la oficina funciona igual'
  ff.disabled = true; ff.title = 'La mosca no ha podido cargar'
})
