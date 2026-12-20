// «Qué sé hacer» (0.9.18): la chuleta de Jarvis. Los datos vienen del servidor (/app/capacidades), que los genera de
// las definiciones de sus herramientas: si Jarvis aprende algo nuevo, aparece aquí sin tocar la app.
'use strict'
const $ = id => document.getElementById(id)
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
let datos = { grupos: [] }

function el(tag, cls, texto) { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e }

function pintar() {
  const q = norm($('q').value.trim())
  const lista = $('lista'); lista.querySelectorAll('section').forEach(s => s.remove())
  let n = 0
  for (const g of datos.grupos || []) {
    const items = (g.items || []).filter(i => !q || norm([g.titulo, i.nombre, i.que, ...(i.ejemplos || [])].join(' ')).includes(q))
    if (!items.length) continue
    const sec = el('section'); sec.append(el('h2', null, g.titulo))
    const rej = el('div', 'rejilla')
    items.forEach((i, k) => {
      const f = el('div', 'ficha'); f.style.animationDelay = `${Math.min(k, 12) * 25}ms`
      f.append(el('b', null, i.nombre), el('p', null, i.que))
      if (i.ejemplos?.length) { const ej = el('div', 'ej'); i.ejemplos.forEach(x => ej.append(el('span', null, x))); f.append(ej) }
      rej.append(f); n++
    })
    sec.append(rej); lista.append(sec)
  }
  $('vacio').style.display = n ? 'none' : 'block'
}

async function cargar() {
  const r = await window.jarvis.capacidades?.()
  if (!r || r.error) { $('nota').textContent = 'No puedo conectar con el servidor: ' + (r?.error || 'sin respuesta'); return }
  datos = r
  const total = (r.grupos || []).reduce((s, g) => s + (g.items?.length || 0), 0)
  $('nota').textContent = `${total} cosas · actualizado ${String(r.generado || '').slice(11)}`
  pintar()
}

$('q').addEventListener('input', pintar)
$('cerrar').addEventListener('click', () => window.jarvis.closeCapacidades?.())
document.addEventListener('keydown', e => { if (e.key === 'Escape') window.jarvis.closeCapacidades?.() })
cargar()
