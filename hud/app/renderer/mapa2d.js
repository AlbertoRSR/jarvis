// Mapa de documentos en 2D (modo ligero): las mismas carpetas, búsqueda, edición y órdenes de Jarvis que el 3D, sin tarjeta gráfica.
'use strict'
{
const J = window.jarvis, api = J.docs, $ = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const TIPO = { codigo: ['#5fe3ff', 'Código'], documento: ['#e6f5c8', 'Documento'], datos: ['#ffb547', 'Datos'], imagen: ['#ff6fa8', 'Imagen'], media: ['#b48cff', 'Audio o vídeo'], otro: ['#7d9dab', 'Otro'] }
const fmtB = b => b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(1)} GB`
const fmtD = s => s ? new Date(s * 1000).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
let aqui = null, color = '#5fe3ff', editor = null   // aqui: última respuesta de la carpeta abierta

let tt = 0
function toast(t, cls = '') { $('toast').textContent = t; $('toast').className = 'on ' + cls; clearTimeout(tt); tt = setTimeout(() => { $('toast').className = '' }, 4500) }
const sucio = () => editor?.sucio && !confirm('Tienes cambios sin guardar en ' + editor.nombre + '. ¿Salir sin guardar?')
function cerrarArchivo() { if (sucio()) return false; editor = null; $('der').hidden = true; $('todo').className = ''; for (const e of document.querySelectorAll('.arch.sel')) e.classList.remove('sel'); return true }

async function carpeta(id, pagina = 0, mas = false) {
  if (!cerrarArchivo()) return null
  const r = await api.lista(id, pagina)
  if (r.error) { toast(/no existe/.test(r.error) ? 'Todavía no lo veo: el mapa se rehace cada 10 minutos' : r.error); return null }
  if (mas) r.hijos = [...aqui.hijos, ...r.hijos]
  aqui = r; if (r.nodo.color) color = r.nodo.color; else if (id === 'raiz') color = '#5fe3ff'
  $('mig').innerHTML = r.camino.map((c, i, a) => `<button data-id="${esc(c.id)}">${esc(c.id === 'raiz' ? 'Todo' : c.nombre)}</button>${i < a.length - 1 ? '<span>›</span>' : ''}`).join('')
  const dirs = r.hijos.filter(h => h.dir), archs = r.hijos.filter(h => !h.dir)
  $('burb').innerHTML = dirs.map(h => { const t = Math.round(46 + 16 * Math.log10(1 + (h.n || 0))); return `<button class="burbuja" data-id="${esc(h.id)}" style="--c:${esc(h.color || color)}"><i style="width:${t}px;height:${t}px">${(h.n || 0).toLocaleString('es-ES')}</i><b>${esc(h.nombre)}</b></button>` }).join('')
  $('archs').innerHTML = archs.map(h => `<button class="arch" data-id="${esc(h.id)}"><i style="background:${(TIPO[h.t] || TIPO.otro)[0]}"></i><span>${esc(h.nombre)}</span><small>${fmtB(h.b)} · ${fmtD(h.m)}</small></button>`).join('')
    + (r.pagina < r.paginas - 1 ? `<p><button class="b" id="mas">Ver más (${r.total - r.hijos.length})</button></p>` : '')
    + (id !== 'raiz' && r.hijos.length ? '<p><button class="b" id="zip">⇩ Descargar esta carpeta (ZIP)</button></p>' : '')
  if (!r.hijos.length) $('archs').innerHTML = `<div class="nota">${id === 'raiz' ? 'Todavía no hay documentos.<br><br>Aquí salen solas las carpetas de <b>~/proyectos</b> de tu servidor, lo que hagan tus agentes y tu carpeta <b>Documentos</b>. Para estrenarlo, dile a Jarvis: <b>«créame un proyecto para las reformas de casa y guarda ahí el presupuesto»</b>.' : 'Esta carpeta está vacía.'}</div>`
  $('izq').scrollTop = 0
  return r
}

function md(t) { // Markdown mínimo, siempre escapado
  const out = []; let code = false, list = null
  const lineas = t.split('\n')
  for (let i = 0; i < lineas.length; i++) {
    const raw = lineas[i]
    if (raw.startsWith('```')) { if (list) { out.push(`</${list}>`); list = null } out.push(code ? '</code></pre>' : '<pre><code>'); code = !code; continue }
    if (code) { out.push(esc(raw)); continue }
    if (/^\s*\|.*\|\s*$/.test(raw) && /^\s*\|[\s:|-]+\|\s*$/.test(lineas[i + 1] || '')) { // tabla
      const fila = (x, c) => '<tr>' + x.trim().slice(1, -1).split('|').map(y => `<${c}>${esc(y.trim())}</${c}>`).join('') + '</tr>'
      out.push('<table>' + fila(raw, 'th')); i += 2; while (/^\s*\|.*\|\s*$/.test(lineas[i] || '')) out.push(fila(lineas[i++], 'td')); i--; out.push('</table>'); continue
    }
    const l = esc(raw).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    const li = /^\s*([-*]|\d+\.)\s+(.*)/.exec(l)
    if (li) { const tag = /\d/.test(li[1]) ? 'ol' : 'ul'; if (list !== tag) { if (list) out.push(`</${list}>`); out.push(`<${tag}>`); list = tag } out.push(`<li>${li[2]}</li>`); continue }
    if (list) { out.push(`</${list}>`); list = null }
    const h = /^(#{1,4})\s+(.*)/.exec(l); out.push(h ? `<h${h[1].length}>${h[2]}</h${h[1].length}>` : l.trim() ? `<p>${l}</p>` : '')
  }
  if (list) out.push(`</${list}>`); if (code) out.push('</code></pre>')
  return out.join('\n')
}

async function archivo(h) {
  if (sucio()) return
  editor = null; $('der').hidden = false; $('todo').className = 'con'
  for (const e of document.querySelectorAll('.arch')) e.classList.toggle('sel', e.dataset.id === h.id)
  $('pt').textContent = h.nombre; $('pm').textContent = `${(TIPO[h.t] || TIPO.otro)[1]} · ${fmtB(h.b)} · cambiado ${fmtD(h.m)}`
  $('pb').innerHTML = ''; $('pc').innerHTML = '<div class="nota">Abriendo…</div>'; $('e1').textContent = aqui.camino.slice(1).map(c => c.nombre).join(' › '); $('e2').textContent = ''
  const r = await api.leer(h.id), esMd = /\.md$/i.test(h.nombre), texto = r.tipo === 'texto'
  $('pb').innerHTML = (texto ? '<button class="b ok" id="guarda" disabled>Guardar (Ctrl+S)</button>' : '') + (texto && esMd ? '<button class="b" id="ver">Editar</button>' : '') + '<button class="b" id="baja">⇩ Descargar</button><button class="b" id="enpc">↗ Abrir en el PC</button><button class="b" id="fuera">Cerrar</button>'
  if (r.error) $('pc').innerHTML = `<div class="nota">${esc(r.error)}</div>`
  else if (texto) {
    const ta = document.createElement('textarea'); ta.value = r.texto; ta.spellcheck = false; ta.setAttribute('aria-label', 'Contenido')
    const ver = document.createElement('div'); ver.className = 'md'; if (esMd) { ver.innerHTML = md(r.texto); ta.hidden = true } else ver.hidden = true
    $('pc').replaceChildren(ver, ta); editor = { id: h.id, nombre: h.nombre, m: r.m, sucio: false, ta }
    ta.addEventListener('input', () => { editor.sucio = true; $('guarda').disabled = false; $('e2').textContent = 'sin guardar' })
    $('guarda').onclick = guardar
    if (esMd) $('ver').onclick = () => { const e = ta.hidden; ta.hidden = !e; ver.hidden = e; if (!e) ver.innerHTML = md(ta.value); $('ver').textContent = e ? 'Ver' : 'Editar' }
  } else if (r.tipo === 'imagen') { const im = new Image(); im.alt = h.nombre; im.src = `data:${r.mime};base64,${r.b64}`; const d = document.createElement('div'); d.className = 'img'; d.append(im); $('pc').replaceChildren(d) }
  else $('pc').innerHTML = `<div class="nota">${r.tipo === 'grande' ? 'Es demasiado grande para verlo aquí.' : 'No es un archivo de texto.'} Puedes descargarlo o abrirlo en el PC con su programa.</div>`
  $('baja').onclick = () => descargar(h); $('fuera').onclick = cerrarArchivo
  $('enpc').onclick = async () => { toast('Abriendo en el PC…'); const x = await api.abrirEnPc(h.id, h.nombre); toast(x.ok ? 'Abierto en el PC (es una copia: lo que cambies ahí no se guarda en el servidor)' : 'No se pudo abrir: ' + (x.error || '')) }
}
async function guardar() {
  if (!editor?.sucio) return
  $('guarda').disabled = true; $('e2').textContent = 'guardando…'
  const r = await api.guardar(editor.id, editor.ta.value, editor.m)
  if (r.conflicto || r.error) { $('e2').textContent = 'sin guardar'; $('guarda').disabled = false; toast(r.conflicto ? r.mensaje : 'No se pudo guardar: ' + r.error); return }
  editor.m = r.m; editor.sucio = false; $('e2').textContent = 'guardado ' + new Date().toLocaleTimeString('es-ES')
  toast(r.sin_cambios ? 'No había cambios' : 'Guardado, con copia de la versión anterior' + (r.avisado ? `. Avisado el chat «${r.avisado}»` : ''))
}
async function descargar(h) {
  toast(h.dir ? 'Preparando el ZIP…' : 'Descargando…')
  const r = await api.descargar(h.id, h.dir ? h.nombre + '.zip' : h.nombre)
  toast(r.ok ? 'Guardado en ' + r.ruta : r.cancelado ? 'Descarga cancelada' : 'No se pudo descargar: ' + (r.error || ''))
}

async function irA(id, texto) {
  let r = await api.lista(id, 0)
  if (r.error) { toast('No lo encuentro en el mapa (se rehace cada 10 minutos)'); return }
  if (r.nodo.dir) await carpeta(id)
  else {
    const padre = r.camino.at(-2)?.id || 'raiz'; r = await carpeta(padre)
    for (let p = 1; r && !r.hijos.some(h => h.id === id) && p < r.paginas && p < 40; p++) r = await carpeta(padre, p, true)
    const h = r?.hijos.find(x => x.id === id); if (h) { await archivo(h); document.querySelector('.arch.sel')?.scrollIntoView({ block: 'center' }) }
  }
  if (texto) toast(texto, 'jarvis')
}
let tq = 0
async function buscar() {
  const q = $('q').value.trim(); if (q.length < 2) { $('res').hidden = true; return }
  const r = await api.buscar(q), l = r.resultados || []
  $('res').innerHTML = l.length ? l.map(x => `<button data-id="${esc(x.id)}">${x.dir ? '◯' : '◇'} ${esc(x.nombre)}<small>${esc(x.donde)}</small></button>`).join('') + (r.total > l.length ? `<div class="nota">${r.total} en total: afina la búsqueda.</div>` : '') : '<div class="nota">Nada con ese nombre.</div>'
  $('res').hidden = false
}
$('q').addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(buscar, 200) })
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('res').querySelector('button')?.click() } })
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-id]')
  if (!e.target.closest('#res, #q')) $('res').hidden = true
  if (e.target.id === 'mas') return carpeta(aqui.nodo.id, aqui.pagina + 1, true)
  if (e.target.id === 'zip') return descargar(aqui.nodo)
  if (!b) return
  if (b.closest('#res')) { $('res').hidden = true; return irA(b.dataset.id) }
  if (b.classList.contains('arch')) { const h = aqui.hijos.find(x => x.id === b.dataset.id); if (h) archivo(h); return }
  carpeta(b.dataset.id)
})
$('cerrar').onclick = () => { if (!sucio()) J.closeMapa() }
$('en3d').onclick = () => J.pide3d?.('El mapa en 3D')
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); guardar() }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('q').focus(); $('q').select() }
  if (e.key === 'Escape') { if (!$('res').hidden) { $('res').hidden = true; return } if (!$('der').hidden) return cerrarArchivo(); J.closeMapa() }
  if (e.key === 'Backspace' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName) && aqui?.camino.length > 1) carpeta(aqui.camino.at(-2).id)
})
async function orden(c) { // Jarvis lleva el mapa a un sitio, igual que en 3D
  if (c.accion === 'ir' && c.id) await irA(c.id, c.texto || 'Jarvis te lo enseña')
  else if (c.accion === 'buscar' && c.q) { $('q').value = c.q; await buscar(); toast(c.texto || `Jarvis busca «${c.q}»`, 'jarvis') }
  else if (c.accion === 'inicio') { await carpeta('raiz'); toast(c.texto || 'Vista general', 'jarvis') }
}
J.onMapa?.(orden)
carpeta('raiz').then(async () => { for (const c of (await J.mapaListo?.()) || []) await orden(c) })
}
