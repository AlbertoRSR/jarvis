// Oficina en 2D (modo ligero): quién hay, qué hace cada uno y el tablero, con los mismos datos que la oficina 3D. Solo se dibuja cuando algo cambia.
'use strict'
{
const J = window.jarvis, $ = id => document.getElementById(id)
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e }   // siempre texto: nada de lo que llega se ejecuta
const ESTADO = { trabajando: 'trabajando', bloqueado: 'te necesita', reunion: 'en reunión', pausa: 'en pausa', libre: 'libre' }
const COLUMNAS = [['blocked', 'Te necesita', '#ffb547'], ['running', 'En marcha', '#5fe3ff'], ['todo', 'Por hacer', '#7d9dab'], ['scheduled', 'Programado', '#c9a2ff'], ['done', 'Hecho hace poco', '#7fd1a8']]
const GRUPO = { review: 'running', ready: 'todo', triage: 'todo' }
let datos = null, firma = '', elegido = null

function aspecto(clave) { // siempre el mismo para la misma persona
  let h = 2166136261; for (const c of clave) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 }
  const de = (a, s) => a[(h >>> s) % a.length]
  return { ropa: de(['#3a6ea5', '#8a5a2b', '#2c6e6e', '#6b3fa0', '#9a3b3b', '#4a5d23', '#a0522d', '#24314a'], 1), piel: de(['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'], 9), pelo: de(['#141414', '#3b2a1e', '#6b4423', '#c26a2c', '#9a9a9a'], 3) }
}
const NS = 'http://www.w3.org/2000/svg'
function svg(t, a, ...h) { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); e.append(...h); return e }
function dibujo(p) {
  const a = { ...aspecto(p.id), ...(p.aspecto || {}) }, act = p.estado === 'trabajando', luz = { trabajando: '#5fe3ff', bloqueado: '#ffb547', reunion: '#c9a2ff' }[p.estado] || '#24485a'
  const s = svg('svg', { viewBox: '0 0 124 86', 'aria-hidden': 'true' },
    svg('path', { d: 'M40 66 q0-22 22-22 q22 0 22 22 z', fill: a.ropa }),
    svg('circle', { cx: 62, cy: 32, r: 13, fill: a.piel }), svg('path', { d: 'M49 31 q0-15 13-15 q13 0 13 15 q-5-8-13-8 q-8 0-13 8z', fill: a.pelo }),
    svg('rect', { class: 'mesa', x: 14, y: 64, width: 96, height: 7, fill: '#17303d', stroke: '#2a5566' }), svg('path', { d: 'M22 71v12M102 71v12', stroke: '#2a5566', 'stroke-width': 3 }),
    svg('rect', { x: 78, y: 45, width: 27, height: 18, fill: act ? '#0d3a49' : '#0a1720', stroke: luz, 'stroke-width': 1.5 }))
  if (act) s.append(svg('path', { d: 'M82 50h14M82 54h18M82 58h10', stroke: '#5fe3ff', 'stroke-width': 1.5 }))
  if (p.estado === 'bloqueado') s.append(svg('circle', { cx: 24, cy: 24, r: 11, fill: '#ffb547' }), Object.assign(svg('text', { x: 24, y: 29, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#1a1206' }), { textContent: '?' }))
  return s
}
function puesto(p) {
  const b = el('button', 'puesto'); b.dataset.id = p.id; b.append(dibujo(p), el('b', '', p.nombre))
  if (p.decorativo) b.append(el('span', 'deco', 'decorativo'))
  else b.append(el('span', 'es ' + p.estado, ESTADO[p.estado] || p.estado))
  if (p.tarea) b.append(el('span', 'ta', p.tarea))
  b.title = p.rol || ''; b.onclick = () => { elegido = elegido === p.id ? null : p.id; lado() }
  return b
}
function salas(d) {
  if (d.oficina?.salas?.length) return d.oficina.salas.map(s => ({ ...s, gente: d.personas.filter(p => p.sala === s.id) })).filter(s => s.gente.length || s.fija)
  const en = f => d.personas.filter(f), mercados = new Set(['periodista', 'economista', 'revisor', 'mauricio', 'becario_mauricio'])
  return [{ nombre: 'Tus agentes', gente: en(p => p.propio) }, { nombre: 'Equipo', gente: en(p => !p.propio && !mercados.has(p.id)) }, { nombre: 'Mercados', gente: en(p => mercados.has(p.id)) }].filter(s => s.gente.length)
}
function plano() {
  const m = $('plano'), mosca = $('mosca'); m.replaceChildren()
  for (const s of salas(datos)) {
    const c = el('section', 'sala'); c.append(el('h2', '', s.nombre)); if (s.color) { c.style.setProperty('--sala', s.color); c.style.setProperty('--sala-t', s.color) }
    c.append(...s.gente.map(puesto)); m.append(c)
  }
  if (!datos.personas.length) { const n = el('div', 'nota'); n.append('Todavía no trabaja nadie aquí.', el('br'), el('br'), 'Cuando Jarvis cree un agente para ti, aparecerá en su mesa con lo que esté haciendo. Prueba a decirle: ', el('b', '', '«quiero una IA que me lleve las facturas»'), ' o ', el('b', '', '«crea el programador»'), '.'); m.append(n) }
  if (datos.oficina?.mosca !== false) m.append(mosca || crearMosca())
}
const hace = t => { const m = Math.round((Date.now() / 1000 - t) / 60); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : (d => `hace ${d} ${d === 1 ? 'día' : 'días'}`)(Math.round(m / 1440)) }
function lado() {
  const l = $('lado'); l.replaceChildren(); const p = datos.personas.find(x => x.id === elegido), nombre = id => id === 'jarvis' ? 'Jarvis' : datos.personas.find(x => x.id === id)?.nombre || id
  if (p) {
    const f = el('div'); f.id = 'ficha'; f.append(el('h2', '', p.nombre)); if (p.rol) f.append(el('p', '', p.rol))
    if (p.decorativo) f.append(el('p', '', 'Es un personaje decorativo: no hace tareas ni gasta. Si quieres que trabaje de verdad, pídeselo a Jarvis.'))
    else { f.append(el('p', '', `${(ESTADO[p.estado] || p.estado).replace(/^./, c => c.toUpperCase())}${p.tarea ? ': ' + p.tarea : ''}`)); if (p.ultima) f.append(el('p', '', 'Lo último que dijo: ' + p.ultima)); if (p.horario) f.append(el('p', '', 'Trabaja solo a su hora: ' + p.horario)) }
    const b = el('div', 'bts'), c = el('button', 'b', 'Cerrar ficha'); c.onclick = () => { elegido = null; lado() }
    if (p.propio) { const h = el('button', 'b ok', 'Hablar con él'); h.onclick = () => J.abrirChat?.(p.id); b.append(h) }
    b.append(c); f.append(b); l.append(f)
  }
  if (!datos.ok) l.append(el('div', 'nota', 'No he podido leer el tablero de tareas: ' + (datos.error || 'sin respuesta')))
  let algo = false
  for (const [k, titulo, color] of COLUMNAS) {
    const ts = datos.tablero.filter(t => (GRUPO[t.status] || t.status) === k && (!p || t.who === p.id)); if (!ts.length) continue
    algo = true; const h = el('h2', '', titulo + ' '); h.append(el('small', '', ts.length)); l.append(h)
    for (const t of ts.slice(0, k === 'done' ? 8 : 30)) { const d = el('div', 'tarea', t.title); d.style.setProperty('--c', color); const cuando = t.until ? hace(t.until) : t.since ? 'desde ' + hace(t.since) : ''; d.append(el('small', '', [nombre(t.who), cuando, t.status === 'scheduled' || t.status === 'blocked' ? t.nota : ''].filter(Boolean).join(' · '))); l.append(d) }
  }
  if (!algo && datos.ok) l.append(el('h2', '', 'Tablero'), el('div', '', p ? 'No tiene tareas.' : 'Sin tareas. Aquí verás lo que está en marcha, lo que te necesita y lo hecho hace poco.'))
}
// La mosca: se posa en un sitio y de vez en cuando se va a otro. Entre vuelo y vuelo no se dibuja nada.
function crearMosca() {
  const m = svg('svg', { id: 'mosca', viewBox: '0 0 22 18', 'aria-label': 'La mosca de la oficina' },
    svg('ellipse', { cx: 6, cy: 6, rx: 6, ry: 3, fill: '#9fd8e6', opacity: .55, transform: 'rotate(25 6 6)' }), svg('ellipse', { cx: 16, cy: 6, rx: 6, ry: 3, fill: '#9fd8e6', opacity: .55, transform: 'rotate(-25 16 6)' }),
    svg('path', { d: 'M4 12l5-2M4 16l5-4M18 12l-5-2M18 16l-5-4', stroke: '#6f8f9c' }), svg('ellipse', { cx: 11, cy: 11, rx: 3.4, ry: 5, fill: '#2b3b45', stroke: '#6f8f9c' }), svg('circle', { cx: 9, cy: 5.4, r: 1.7, fill: '#c0392b' }), svg('circle', { cx: 13, cy: 5.4, r: 1.7, fill: '#c0392b' }))
  return m
}
function vuela() {
  const m = $('mosca'), p = $('plano')
  if (m && !document.hidden) {
    const s = [...p.querySelectorAll('.puesto svg, .sala, .nota')], d = s[Math.floor(Math.random() * s.length)]
    if (d) { const a = p.getBoundingClientRect(), r = d.getBoundingClientRect(); m.style.transform = `translate(${Math.round(r.x - a.x + p.scrollLeft + r.width * (d.tagName === 'svg' ? .2 + Math.random() * .6 : .5 + Math.random() * .45))}px, ${Math.round(r.y - a.y + p.scrollTop + (d.tagName === 'svg' ? r.height * .62 : 2))}px) rotate(${Math.round(Math.random() * 60 - 30)}deg)` }
  }
  setTimeout(vuela, 12000 + Math.random() * 20000)
}
async function trae() {
  if (document.hidden) return
  const d = await J.oficina().catch(e => ({ error: String(e?.message || e) }))
  if (!d || !Array.isArray(d.personas)) { if (!datos) $('plano').replaceChildren(el('div', 'nota', 'No llego al servidor de Jarvis. Lo vuelvo a intentar solo.')); return }
  const { at, ...x } = d, f = JSON.stringify(x); if (f === firma) return
  firma = f; datos = d; plano(); lado()
  const n = d.personas.filter(p => p.estado === 'trabajando').length, q = d.personas.filter(p => p.estado === 'bloqueado').length
  $('sub').textContent = [n ? `${n} trabajando` : 'nadie trabajando ahora', q ? `${q} te ${q === 1 ? 'necesita' : 'necesitan'}` : ''].filter(Boolean).join(' · ')
}
$('cerrar').onclick = () => J.closeOffice(); $('en3d').onclick = () => J.pide3d?.('La oficina en 3D')
addEventListener('keydown', e => { if (e.key === 'Escape') { if (elegido) { elegido = null; lado() } else J.closeOffice() } })
document.addEventListener('visibilitychange', trae)
trae().then(() => setTimeout(vuela, 1500)); setInterval(trae, 8000)
}
