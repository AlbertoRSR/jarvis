// Ventana de chats de Claude Code: lista, conversación con artefactos y caja para escribirles.
'use strict'
{
const api = window.jarvis.chats
const $ = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const COLOR = { programador: '#5fe3ff' }
const QUIEN = { dueno: 'Tony', jarvis: 'Jarvis (de tu parte)', companero: 'Otro chat', chat: '' }
let chats = [], sel = null, ultimo = '', abiertos = new Set()

function md(t) { // Markdown mínimo, siempre escapado
  const out = []; let code = false, list = null
  for (const raw of String(t).split('\n')) {
    if (raw.trim().startsWith('```')) { if (list) { out.push(`</${list}>`); list = null } out.push(code ? '</code></pre>' : '<pre><code>'); code = !code; continue }
    if (code) { out.push(esc(raw)); continue }
    let l = esc(raw).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    const li = /^\s*([-*]|\d+\.)\s+(.*)/.exec(l)
    if (li) { const tag = /\d/.test(li[1]) ? 'ol' : 'ul'; if (list !== tag) { if (list) out.push(`</${list}>`); out.push(`<${tag}>`); list = tag } out.push(`<li>${li[2]}</li>`); continue }
    if (list) { out.push(`</${list}>`); list = null }
    const h = /^(#{1,4})\s+(.*)/.exec(l)
    out.push(h ? `<h${h[1].length}>${h[2]}</h${h[1].length}>` : l.trim() ? `<p>${l}</p>` : '')
  }
  if (list) out.push(`</${list}>`); if (code) out.push('</code></pre>')
  return out.join('\n')
}

async function cargarLista() {
  const r = await api.listar()
  if (r.error) { $('list').innerHTML = `<div class="empty">${esc(r.error)}</div>`; return }
  chats = r.chats || []
  if (!chats.length) { $('list').innerHTML = '<div class="empty">Todavía no tienes chats.</div>'; $('conv').innerHTML = '<div class="empty">Aquí salen solos tus chats de Claude Code del servidor y los agentes que cree Jarvis. Para empezar, dile a Jarvis: «crea el programador» o «quiero una IA que me lleve las facturas».</div>'; $('sub').textContent = 'servidor'; return }
  $('list').innerHTML = chats.map(c => `<button class="chat${c.chat === sel ? ' sel' : ''}" data-c="${esc(c.chat)}" style="--c:${COLOR[c.chat] || '#5fe3ff'}">
    <b><span class="dot ${!c.abierto ? 'off' : c.ocupado ? 'busy' : 'idle'}"></span>${esc(c.nombre)}</b>
    <div class="st">${!c.abierto ? (c.agente ? 'listo para tus encargos' : 'cerrado') : c.ocupado ? 'trabajando…' : 'esperando'}${c.minutos_desde_ultimo_mensaje != null ? ' · le escribiste hace ' + tiempo(c.minutos_desde_ultimo_mensaje) : ''}</div>
    ${c.ultima_respuesta ? `<div class="last">${esc(c.ultima_respuesta)}</div>` : ''}</button>`).join('')
  $('sub').textContent = `servidor · ${chats.filter(c => c.ocupado).length} trabajando ahora`
  if (sel) { const c = chats.find(x => x.chat === sel); if (c) { $('cpara').textContent = (c.ocupado ? '● trabajando · ' : '') + c.para_que } }
}
const tiempo = m => m < 1 ? 'un momento' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} días`
$('list').addEventListener('click', e => { const b = e.target.closest('.chat'); if (b) abrir(b.dataset.c) })

async function abrir(c) {
  sel = c; ultimo = ''; abiertos = new Set()
  for (const b of document.querySelectorAll('.chat')) b.classList.toggle('sel', b.dataset.c === c)
  const info = chats.find(x => x.chat === c) || {}
  $('cname').textContent = info.nombre || c; $('cpara').textContent = info.para_que || ''
  $('conv').innerHTML = '<div class="empty">Cargando…</div>'; $('go').disabled = !(info.abierto || info.agente); $('arts').innerHTML = ''; titulos = {}
  await cargarArtefactos(); ultimo = ''
  await cargarConv(true)
}
// Artefactos del chat: tira arriba (el más reciente primero) y títulos para las tarjetas de la conversación.
let titulos = {}
function ver(url, titulo) { window.jarvis.verArtefacto(url, titulo); toast('Abriendo «' + (titulo || 'artefacto') + '» en el visor…') }
async function cargarArtefactos() {
  if (!sel) return
  const c = sel, r = await api.artefactos(c)
  if (c !== sel) return
  const lista = r.artefactos || []
  titulos = Object.fromEntries(lista.map(a => [a.url, a]))
  $('arts').innerHTML = lista.length ? '<span class="lbl">Artefactos</span>' + lista.map(a => `<span class="chip" data-u="${esc(a.url)}" data-t="${esc(a.titulo)}" title="${esc(a.url)}">◈ ${esc(a.titulo)} <small>${esc(a.tipo)}</small><button class="ext" data-x="${esc(a.url)}" title="Abrir en el navegador" aria-label="Abrir en el navegador">↗</button></span>`).join('') : ''
}
$('arts').addEventListener('click', e => {
  const x = e.target.closest('.ext'); if (x) { e.stopPropagation(); window.jarvis.abrirEnlace(x.dataset.x); toast('Abriendo en el navegador…'); return }
  const c = e.target.closest('.chip'); if (c) ver(c.dataset.u, c.dataset.t)
})
async function cargarConv(abajo) {
  if (!sel) return
  const r = await api.conversacion(sel, 50)
  if (r.error) { $('conv').innerHTML = `<div class="empty">${esc(r.error)}</div>`; return }
  const firma = JSON.stringify(r.turnos.map(t => [t.t, t.texto.length]))
  if (firma === ultimo) return
  const cerca = $('conv').scrollHeight - $('conv').scrollTop - $('conv').clientHeight < 120
  ultimo = firma
  $('conv').innerHTML = r.turnos.length ? r.turnos.map((t, i) => {
    const largo = t.texto.length > 2500 && !abiertos.has(i)
    const quien = t.quien === 'chat' ? (r.nombre || 'Chat') : QUIEN[t.quien] || t.quien
    return `<div class="msg ${esc(t.quien)}"><div class="who"><span>${esc(quien)}</span><span>${esc(t.hora)}</span></div>
      <div class="txt">${md(largo ? t.texto.slice(0, 2500) + '…' : t.texto)}</div>${largo ? `<button class="more" data-i="${i}">Ver entero</button>` : ''}
      ${t.artefactos.length ? `<div class="arts">${t.artefactos.map(u => { const a = titulos[u] || {}; return `<button class="art" data-u="${esc(u)}" data-t="${esc(a.titulo || '')}"><span class="ic">◈</span><span>${esc(a.titulo || 'Abrir artefacto')}<br><small>${esc(a.tipo || u.split('/').pop())}</small></span></button>` }).join('')}</div>` : ''}</div>`
  }).join('') : '<div class="empty">Todavía no hay nada que mostrar.</div>'
  if (abajo || cerca) $('conv').scrollTop = $('conv').scrollHeight
}
$('conv').addEventListener('click', e => {
  const a = e.target.closest('.art'); if (a) { ver(a.dataset.u, a.dataset.t); return }
  const m = e.target.closest('.more'); if (m) { abiertos.add(+m.dataset.i); ultimo = ''; cargarConv(false) }
})

$('send').addEventListener('submit', async e => {
  e.preventDefault()
  const t = $('msg').value.trim(); if (!t || !sel) return
  $('go').disabled = true
  const r = await api.enviar(sel, t)
  $('go').disabled = false
  if (r.error) { toast('No se pudo enviar: ' + r.error); return }
  $('msg').value = ''; toast(`Enviado al ${r.nombre || sel}${r.estaba_ocupado ? ' (estaba trabajando: lo leerá al terminar)' : ''}`)
  setTimeout(() => cargarConv(true), 1200)
})
$('msg').addEventListener('input', () => { $('go').disabled = !$('msg').value.trim() || !sel })
$('msg').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('send').requestSubmit() } })
addEventListener('keydown', e => { if (e.key === 'Escape' && document.activeElement !== $('msg')) window.jarvis.closeChats() })
$('close').onclick = () => window.jarvis.closeChats()
let tt = 0
function toast(t) { $('toast').textContent = t; $('toast').className = 'on'; clearTimeout(tt); tt = setTimeout(() => { $('toast').className = '' }, 3500) }

cargarLista().then(async () => {
  const pedido = await window.jarvis.chatsListo?.()
  const primero = pedido || chats.slice().sort((a, b) => (a.minutos_desde_ultimo_mensaje ?? 1e9) - (b.minutos_desde_ultimo_mensaje ?? 1e9))[0]?.chat
  if (primero) abrir(primero)
})
window.jarvis.onChatsAbrir?.(c => abrir(c))
setInterval(cargarLista, 6000)
setInterval(() => cargarConv(false), 4000)
setInterval(cargarArtefactos, 30000)
}
