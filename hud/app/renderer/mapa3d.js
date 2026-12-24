// Mapa de documentos de todos los proyectos: burbujas futuristas en ramas (fractal), con brillo de neón.
// Los datos vienen del puente del servidor (window.jarvis.docs.*); nunca toca archivos del PC.
// Jarvis puede mover el mapa: las órdenes llegan por window.jarvis.onMapa.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

const api = window.jarvis.docs
const $ = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const TIPO = { codigo: ['#5fe3ff', 'Código'], documento: ['#e6f5c8', 'Documentos'], datos: ['#ffb547', 'Datos'], imagen: ['#ff6fa8', 'Imágenes'], media: ['#b48cff', 'Audio y vídeo'], otro: ['#6f8f9c', 'Otros'] }
const fmtB = b => b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(1)} GB`
const fmtD = s => s ? new Date(s * 1000).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
$('legend').innerHTML = Object.values(TIPO).map(([c, n]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')

// ---------------------------------------------------------------- escena
const canvas = $('scene')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight)
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x02050a, 0.0035)
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 5000); camera.position.set(0, 12, 150)
const css = new CSS2DRenderer({ element: $('labels') }); css.setSize(innerWidth, innerHeight)
const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.08
controls.minDistance = 1.5; controls.maxDistance = 900; controls.autoRotate = false
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera))
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.22)); composer.addPass(new OutputPass())
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); css.setSize(innerWidth, innerHeight) })

// polvo de datos al fondo
{ const n = 2600, p = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const r = 180 + Math.random() * 700, a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1)
    p.set([r * Math.sin(b) * Math.cos(a), r * Math.cos(b) * 0.6, r * Math.sin(b) * Math.sin(a)], i * 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  const dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x2f6f86, size: 1.3, transparent: true, opacity: 0.7, depthWrite: false }))
  dust.name = 'polvo'; scene.add(dust) }

// material de burbuja: borde luminoso (fresnel) + líneas de barrido
const VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`
const FRAG = `uniform vec3 col; uniform float glow; uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ float f = pow(1. - abs(dot(vN, vV)), 2.4);
  float scan = smoothstep(.92, 1., sin(vP.y*3.2 - time*1.6)*.5+.5)*.35;
  float a = f*.9*glow + scan*f + .025;
  gl_FragColor = vec4(col*(f*1.5*glow + .05 + scan), a); }`
const bubbleMat = (col, glow = 1) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { col: { value: new THREE.Color(col) }, glow: { value: glow }, time: { value: 0 } } })
const SPH = new THREE.SphereGeometry(1, 40, 28), ICO = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.05, 1)), OCT = new THREE.OctahedronGeometry(1), OCTE = new THREE.EdgesGeometry(OCT)
const CORE = new THREE.SphereGeometry(1, 16, 12)

// ---------------------------------------------------------------- nodos
const nodes = new Map()   // id -> nodo
const hits = []           // mallas para el ratón
let root = null, focus = null, hover = null, time = 0
const radio = d => d.id === 'raiz' ? 3.2 : d.mas ? 1 : !d.dir ? 0.42 : (d.proyecto ? 2.4 : 1.2) + (d.proyecto ? 1.5 : 1.05) * Math.log10(1 + (d.n || 1))
function colorDe(d, padre) { return d.color || (d.dir ? (padre?.col || '#5fe3ff') : (TIPO[d.t] || TIPO.otro)[0]) }

function crear(d, padre) {
  const col = colorDe(d, padre), r = radio(d), g = new THREE.Group()
  const n = { id: d.id, d, padre, hijos: [], col, r, g, base: new THREE.Vector3(), cargado: false, pagina: 0, total: 0, aparece: 0, fase: Math.random() * 6.28 }
  if (d.dir || d.mas) {
    const shell = new THREE.Mesh(SPH, bubbleMat(col, d.proyecto ? 1.15 : 0.9)); shell.scale.setScalar(r); g.add(shell)
    const wire = new THREE.LineSegments(ICO, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: d.proyecto ? 0.32 : 0.2, blending: THREE.AdditiveBlending, depthWrite: false }))
    wire.scale.setScalar(r); g.add(wire); n.wire = wire; n.shell = shell
    const core = new THREE.Mesh(CORE, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.6) })); core.scale.setScalar(Math.max(0.12, r * 0.12)); g.add(core); n.core = core
    shell.userData.nodo = n; hits.push(shell); n.hit = shell
  } else {
    const m = new THREE.Mesh(OCT, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.75), transparent: true, opacity: 0.85 })); m.scale.setScalar(r); g.add(m)
    const e = new THREE.LineSegments(OCTE, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 })); e.scale.setScalar(r * 1.02); g.add(e)
    m.userData.nodo = n; hits.push(m); n.hit = m; n.wire = e; n.cristal = m
  }
  const div = document.createElement('div')
  div.className = 'lbl' + (d.proyecto || d.id === 'raiz' ? ' proj' : '') + (!d.dir && !d.mas ? ' file' : '')
  div.innerHTML = esc(d.id === 'raiz' ? 'SERVIDOR' : d.nombre) + (d.dir && d.id !== 'raiz' ? `<small>${(d.n || 0).toLocaleString('es-ES')} archivos · ${fmtB(d.b)}</small>` : d.mas ? '<small>más elementos</small>' : '')
  const lab = new CSS2DObject(div); lab.position.set(0, -(r + (d.proyecto ? 1.6 : 0.7)), 0); g.add(lab); n.lab = lab; n.div = div
  scene.add(g); nodes.set(d.id, n)
  if (padre) {
    padre.hijos.push(n)
    const mat = new THREE.LineBasicMaterial({ color: padre.col, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false })
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3))
    n.rama = new THREE.Line(geo, mat); n.curva = new THREE.Vector3().randomDirection(); scene.add(n.rama)
  }
  return n
}
function quitar(n) {
  for (const h of [...n.hijos]) quitar(h)
  n.hijos = []
  if (n.padre) { n.padre.hijos = n.padre.hijos.filter(x => x !== n) }
  scene.remove(n.g); if (n.rama) { scene.remove(n.rama); n.rama.geometry.dispose() }
  n.g.traverse(o => { if (o.material) o.material.dispose?.() })
  n.lab.element.remove()
  const i = hits.indexOf(n.hit); if (i >= 0) hits.splice(i, 1)
  nodes.delete(n.id)
}
function plegar(n) { for (const h of [...n.hijos]) quitar(h); n.cargado = false }

// colocación tipo fractal: las carpetas salen en abanico hacia fuera; los archivos orbitan cerca de su carpeta
const GOLD = Math.PI * (3 - Math.sqrt(5))
function colocar(p) {
  const dirs = p.hijos.filter(h => h.d.dir || h.d.mas), files = p.hijos.filter(h => !h.d.dir && !h.d.mas)
  let eje
  if (!p.padre) eje = null
  else eje = p.base.clone().sub(p.padre.base).normalize()
  const k = dirs.length
  dirs.forEach((h, i) => {
    let v
    if (!eje) { // proyectos en un anillo de cara a la cámara (así ninguno tapa a otro), con un poco de profundidad
      const a = i / Math.max(1, k) * Math.PI * 2 + Math.PI / 2
      v = new THREE.Vector3(Math.cos(a) * 1.25, Math.sin(a) * 0.78, Math.sin(i * 2.4) * 0.22)
    } else {
      const maxA = Math.min(Math.PI * 0.85, 0.55 + k * 0.09)
      const z = 1 - (i + 0.5) / k * (1 - Math.cos(maxA)), s = Math.sqrt(Math.max(0, 1 - z * z)), t = i * GOLD
      v = new THREE.Vector3(s * Math.cos(t), s * Math.sin(t), z).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), eje))
    }
    const dist = !eje ? 58 : p.r * 2.1 + h.r * 2 + 4 + Math.sqrt(k) * 2.2
    h.base.copy(p.base).addScaledVector(v, dist)
  })
  const m = files.length
  files.forEach((h, i) => {
    const z = 1 - (i + 0.5) / m * 2, s = Math.sqrt(Math.max(0, 1 - z * z)), t = i * GOLD
    const dist = p.r * 1.45 + 1.6 + Math.sqrt(m) * 0.42
    h.base.copy(p.base).add(new THREE.Vector3(s * Math.cos(t), z * 0.8, s * Math.sin(t)).multiplyScalar(dist))
  })
}

async function cargar(n, pagina = 0) {
  const res = await api.lista(n.id, pagina)
  if (res.error) { toast(res.error); return null }
  plegar(n)
  n.cargado = true; n.pagina = res.pagina; n.total = res.total; n.paginas = res.paginas; n.res = res
  for (const d of res.hijos) crear(d, n)
  if (res.paginas > 1 && res.pagina < res.paginas - 1) crear({ id: `${n.id}#mas${res.pagina + 1}`, nombre: `+${res.total - (res.pagina + 1) * 240} más`, mas: true, dir: false, pagina: res.pagina + 1 }, n)
  colocar(n)
  n.hijos.forEach((h, i) => { h.aparece = -i * 0.025; h.g.position.copy(n.base); h.g.scale.setScalar(0.001) })
  return res
}

// ---------------------------------------------------------------- cámara
let vuelo = null
function volarA(n, cerca = false) {
  const hijosR = n.hijos.length ? Math.max(...n.hijos.map(h => h.base.distanceTo(n.base) + h.r)) : 0
  const dist = n.d.id === 'raiz' ? 150 : !n.d.dir ? 13 : cerca ? n.r * 4 : Math.max(n.r * 4, hijosR * 1.7 + 6)
  // para un archivo se mira desde fuera de su carpeta (si no, la cámara queda entre los cristales)
  const dir = (!n.d.dir && n.padre ? n.base.clone().sub(n.padre.base) : camera.position.clone().sub(controls.target)).normalize()
  if (dir.y < 0.15) dir.y = 0.25
  dir.normalize()
  vuelo = { t: 0, dur: reduce ? 0.01 : 1.4, p0: camera.position.clone(), t0: controls.target.clone(), p1: n.base.clone().addScaledVector(dir, dist), t1: n.base.clone() }
  controls.autoRotate = false
  return new Promise(r => { vuelo.fin = r })
}
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

// ---------------------------------------------------------------- selección y panel
function camino(n) { const c = []; while (n) { c.unshift(n); n = n.padre } return c }
function etiquetas() {
  const ruta = new Set(focus ? camino(focus) : [])
  for (const n of nodes.values()) {
    const ver = n.d.proyecto || n.d.id === 'raiz' || ruta.has(n) || n.padre === focus || (focus && !focus.d.dir && n.padre === focus.padre) || n === hover
    n.div.classList.toggle('hide', !ver); n.div.classList.toggle('hot', n === hover || n === focus)
  }
  $('crumbs').innerHTML = (focus ? camino(focus) : [root]).map((n, i, a) => `<button data-id="${esc(n.id)}">${esc(n.d.id === 'raiz' ? 'Todo' : n.d.nombre)}</button>${i < a.length - 1 ? '<span>›</span>' : ''}`).join('')
}
$('crumbs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) seleccionar(nodes.get(b.dataset.id)) })

let editor = null // {id, m, sucio, ta}
async function seleccionar(n, opciones = {}) {
  if (!n) return
  if (editor?.sucio && editor.id !== n.id && !confirm('Tienes cambios sin guardar en ' + editor.nombre + '. ¿Salir sin guardar?')) return
  if (n.d.mas) { const p = n.padre; await cargar(p, n.d.pagina); focus = p; etiquetas(); await volarA(p); return panelCarpeta(p) }
  if (n.d.dir) {
    // solo queda abierto el camino hasta aquí: lo demás se pliega para que el mapa no se sature
    const ruta = new Set(camino(n))
    for (const o of [...nodes.values()]) if (o.cargado && !ruta.has(o) && o !== root && nodes.has(o.id)) plegar(o)
    if (!n.cargado) await cargar(n)
    focus = n; etiquetas(); panelCarpeta(n)
    await volarA(n, opciones.cerca)
  } else {
    focus = n; etiquetas(); volarA(n); await panelArchivo(n)
  }
}

function panel(abrir) { $('panel').classList.toggle('open', abrir) }
function panelCarpeta(n) {
  if (n.d.id === 'raiz') { panel(false); return }
  const res = n.res || { hijos: [] }
  $('pt').textContent = n.d.nombre
  $('pm').textContent = `${(n.d.n || 0).toLocaleString('es-ES')} archivos · ${fmtB(n.d.b)}${n.d.m ? ' · cambiado ' + fmtD(n.d.m) : ''}`
  $('pbtn').innerHTML = `<button class="b" id="bzip">⇩ Descargar carpeta (ZIP)</button>${n.padre && n.padre.d.id !== 'raiz' ? '<button class="b" id="bup">↑ Subir</button>' : ''}`
  $('bzip').onclick = () => descargar(n)
  if ($('bup')) $('bup').onclick = () => seleccionar(n.padre)
  $('pbody').innerHTML = `<div class="kids">${res.hijos.map(h => `<button class="kid" data-id="${esc(h.id)}"><i style="background:${h.dir ? n.col : (TIPO[h.t] || TIPO.otro)[0]};${h.dir ? '' : 'border-radius:1px;transform:rotate(45deg)'}"></i><span>${esc(h.nombre)}</span><span class="r">${h.dir ? (h.n || 0) + ' arch.' : fmtB(h.b)}</span></button>`).join('')}${res.total > res.hijos.length ? `<div class="note">Mostrando ${res.hijos.length} de ${res.total}. Usa «+ más» en el mapa o el buscador.</div>` : ''}</div>`
  $('pbody').querySelector('.kids').onclick = e => { const b = e.target.closest('.kid'); if (b) seleccionar(nodes.get(b.dataset.id)) }
  $('st1').textContent = n.id; $('st2').textContent = ''
  editor = null; panel(true)
}

function md(t) { // Markdown mínimo, siempre escapado
  const out = []; let code = false, list = null
  for (const raw of t.split('\n')) {
    if (raw.startsWith('```')) { if (list) { out.push(`</${list}>`); list = null } out.push(code ? '</code></pre>' : '<pre><code>'); code = !code; continue }
    if (code) { out.push(esc(raw)); continue }
    let l = esc(raw).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\s)\*([^*]+)\*/g, '$1<i>$2</i>')
    const li = /^\s*([-*]|\d+\.)\s+(.*)/.exec(l)
    if (li) { const tag = /\d/.test(li[1]) ? 'ol' : 'ul'; if (list !== tag) { if (list) out.push(`</${list}>`); out.push(`<${tag}>`); list = tag } out.push(`<li>${li[2]}</li>`); continue }
    if (list) { out.push(`</${list}>`); list = null }
    const h = /^(#{1,4})\s+(.*)/.exec(l)
    out.push(h ? `<h${h[1].length}>${h[2]}</h${h[1].length}>` : l.trim() ? `<p>${l}</p>` : '')
  }
  if (list) out.push(`</${list}>`); if (code) out.push('</code></pre>')
  return out.join('\n')
}

async function panelArchivo(n) {
  $('pt').textContent = n.d.nombre
  $('pm').textContent = `${fmtB(n.d.b)} · cambiado ${fmtD(n.d.m)} · ${(TIPO[n.d.t] || TIPO.otro)[1]}`
  $('pbtn').innerHTML = '<span class="b" style="border-style:dashed">Abriendo…</span>'
  $('pbody').innerHTML = ''; panel(true); $('st1').textContent = n.id
  const r = await api.leer(n.id)
  const comunes = '<button class="b" id="bdl">⇩ Descargar</button><button class="b" id="bpc">↗ Abrir en el PC</button>'
  if (r.error) { $('pbtn').innerHTML = comunes; $('pbody').innerHTML = `<div class="note">${esc(r.error)}</div>` }
  else if (r.tipo === 'texto') {
    const esMd = /\.md$/i.test(n.d.nombre)
    $('pbtn').innerHTML = `<button class="b save" id="bsave" disabled>Guardar (Ctrl+S)</button>${esMd ? '<button class="b" id="bver">Editar</button>' : ''}${comunes}`
    $('pbody').innerHTML = `${esMd ? `<div class="md" id="mdv">${md(r.texto)}</div>` : ''}<div class="ed" id="edw"${esMd ? ' hidden' : ''}><pre id="gut"></pre><textarea id="ta" spellcheck="false"></textarea></div>`
    const ta = $('ta'); ta.value = r.texto
    editor = { id: n.id, nombre: n.d.nombre, m: r.m, sucio: false, ta, nodo: n }
    const lineas = () => { const k = ta.value.split('\n').length; $('gut').textContent = Array.from({ length: k }, (_, i) => i + 1).join('\n'); ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta.rows = k }
    lineas()
    ta.addEventListener('input', () => { editor.sucio = true; $('bsave').disabled = false; $('st2').textContent = 'sin guardar'; lineas() })
    $('bsave').onclick = guardar
    if (esMd) $('bver').onclick = () => { const ver = !$('edw').hidden; $('edw').hidden = ver; $('mdv').hidden = !ver; $('bver').textContent = ver ? 'Editar' : 'Ver'; if (ver) $('mdv').innerHTML = md(ta.value); else lineas() }
  } else if (r.tipo === 'imagen') {
    $('pbtn').innerHTML = comunes; $('pbody').innerHTML = `<div class="img"><img alt="${esc(n.d.nombre)}" src="data:${r.mime};base64,${r.b64}"></div>`
  } else {
    $('pbtn').innerHTML = comunes
    $('pbody').innerHTML = `<div class="note">${r.tipo === 'grande' ? 'Es demasiado grande para verlo aquí (' + fmtB(r.b) + ').' : 'No es un archivo de texto.'}<br>Puedes descargarlo o abrirlo en el PC con su programa (PDF, Word, audio…).</div>`
  }
  $('bdl').onclick = () => descargar(n)
  $('bpc').onclick = async () => { toast('Abriendo en el PC…'); const x = await api.abrirEnPc(n.id, n.d.nombre); toast(x.ok ? 'Abierto con su programa en el PC (es una copia: los cambios ahí no se guardan en el servidor)' : 'No se pudo abrir: ' + (x.error || '')) }
}

async function guardar() {
  if (!editor?.sucio) return
  $('bsave').disabled = true; $('st2').textContent = 'guardando…'
  const r = await api.guardar(editor.id, editor.ta.value, editor.m)
  if (r.conflicto) { $('st2').textContent = 'conflicto'; toast(r.mensaje); $('bsave').disabled = false; return }
  if (r.error) { $('st2').textContent = 'error'; toast('No se pudo guardar: ' + r.error); $('bsave').disabled = false; return }
  editor.m = r.m; editor.sucio = false; $('st2').textContent = 'guardado ' + new Date().toLocaleTimeString('es-ES')
  toast(r.sin_cambios ? 'No había cambios' : `Guardado (copia de seguridad hecha).${r.avisado ? ` Avisado el chat «${r.avisado}».` : ''}`)
  pulso(editor.nodo)
}
async function descargar(n) {
  toast(n.d.dir ? 'Preparando el ZIP…' : 'Descargando…')
  const r = await api.descargar(n.id, n.d.dir ? n.d.nombre + '.zip' : n.d.nombre)
  toast(r.ok ? 'Guardado en ' + r.ruta : r.cancelado ? 'Descarga cancelada' : 'No se pudo descargar: ' + (r.error || ''))
}
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); guardar() }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('q').focus(); $('q').select() }
  if (e.key === 'Escape') {
    if ($('results').style.display === 'block') { $('results').style.display = 'none'; return }
    if ($('panel').classList.contains('open')) { if (editor?.sucio && !confirm('Hay cambios sin guardar. ¿Cerrar igualmente?')) return; panel(false); editor = null; return }
    window.jarvis.closeMapa()
  }
  if (e.key === 'Backspace' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName) && focus?.padre) seleccionar(focus.d.dir ? focus.padre : focus.padre)
})
$('close').onclick = () => { if (editor?.sucio && !confirm('Hay cambios sin guardar. ¿Cerrar igualmente?')) return; window.jarvis.closeMapa() }

// ---------------------------------------------------------------- ir a un sitio (buscador y Jarvis)
async function irA(id, quien) {
  const info = await api.lista(id, 0)
  if (info.error) { toast(info.error); return }
  const pasos = info.camino.map(c => c.id)
  let actual = root
  for (const pid of pasos.slice(1)) {
    if (!actual.cargado) await cargar(actual)
    let sig = actual.hijos.find(h => h.id === pid)
    for (let p = 1; !sig && actual.paginas && p < actual.paginas && p < 40; p++) { await cargar(actual, p); sig = actual.hijos.find(h => h.id === pid) }
    if (!sig) { toast('No lo encuentro en el mapa (el índice se rehace cada 10 min)'); return }
    if (sig.d.dir) { await seleccionar(sig, { cerca: sig.id !== id }); if (!reduce) await espera(250) }
    else await seleccionar(sig)
    actual = sig
  }
  if (quien) toast(quien, 'jarvis')
}
const espera = ms => new Promise(r => setTimeout(r, ms))
let tq = 0, res = []
$('q').addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(buscar, 180) })
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && res[0]) { e.preventDefault(); elegir(0) } })
async function buscar() {
  const q = $('q').value.trim()
  if (q.length < 2) { $('results').style.display = 'none'; return }
  const r = await api.buscar(q); res = r.resultados || []
  $('results').innerHTML = res.length ? res.map((x, i) => `<button data-i="${i}">${x.dir ? '◯' : '◇'} ${esc(x.nombre)}<small>${esc(x.donde)}</small></button>`).join('') + (r.total > res.length ? `<div class="note">${r.total} en total; afina la búsqueda.</div>` : '') : '<div class="note">Nada con ese nombre.</div>'
  $('results').style.display = 'block'
}
$('results').addEventListener('click', e => { const b = e.target.closest('button'); if (b) elegir(+b.dataset.i) })
function elegir(i) { $('results').style.display = 'none'; irA(res[i].id) }

async function ordenJarvis(c) {
  if (c.accion === 'ir' && c.id) { toast(c.texto || 'Jarvis te lleva…', 'jarvis'); await irA(c.id, c.texto) }
  else if (c.accion === 'buscar' && c.q) { $('q').value = c.q; await buscar(); toast(c.texto || `Jarvis busca «${c.q}»`, 'jarvis') }
  else if (c.accion === 'inicio') { panel(false); for (const p of root.hijos) plegar(p); focus = root; etiquetas(); volarA(root); toast(c.texto || 'Vista general', 'jarvis') }
}
window.jarvis.onMapa?.(ordenJarvis)

// ---------------------------------------------------------------- avisos y efectos
let tt = 0
function toast(t, cls = '') { const el = $('toast'); el.textContent = t; el.className = 'on ' + cls; clearTimeout(tt); tt = setTimeout(() => { el.className = '' }, 4200) }
const pulsos = []
function pulso(n) { pulsos.push({ n, t: 0 }) }

// ---------------------------------------------------------------- ratón
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2()
let down = null
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY] })
canvas.addEventListener('pointermove', e => {
  ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera)
  const h = ray.intersectObjects(hits, false)[0]?.object.userData.nodo || null
  if (h !== hover) { hover = h; canvas.style.cursor = h ? 'pointer' : 'grab'; etiquetas() }
})
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return
  if (hover) seleccionar(hover)
})

// ---------------------------------------------------------------- bucle de animación
const tmp = new THREE.Vector3(), clock = new THREE.Clock()
const pulseGeo = new THREE.BufferGeometry(), MAXP = 600
pulseGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3))
const pulsePts = new THREE.Points(pulseGeo, new THREE.PointsMaterial({ color: 0xbff6ff, size: 0.55, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }))
scene.add(pulsePts)
function frame() {
  const dt = Math.min(0.05, clock.getDelta()); time += dt
  if (vuelo) {
    vuelo.t += dt / vuelo.dur; const k = ease(Math.min(1, vuelo.t))
    camera.position.lerpVectors(vuelo.p0, vuelo.p1, k); controls.target.lerpVectors(vuelo.t0, vuelo.t1, k)
    if (vuelo.t >= 1) { const f = vuelo.fin; vuelo = null; f?.() }
  }
  controls.update()
  let ip = 0; const pa = pulseGeo.attributes.position.array
  for (const n of nodes.values()) {
    if (n.aparece < 1) { n.aparece = Math.min(1, n.aparece + dt * 1.8); const a = Math.max(0, n.aparece); n.g.scale.setScalar(ease(a) || 0.001) }
    const a = Math.max(0, n.aparece), flot = reduce ? 0 : 0.18 * Math.sin(time * 0.7 + n.fase)
    tmp.copy(n.padre ? n.padre.g.position : n.base).lerp(n.base, ease(a)); tmp.y += flot
    n.g.position.copy(tmp)
    if (n.wire) { n.wire.rotation.y += dt * (n.d.dir ? 0.12 : 0.6); n.wire.rotation.x += dt * 0.05 }
    if (n.cristal) n.cristal.rotation.y += dt * 0.6
    if (n.shell) { n.shell.material.uniforms.time.value = time; n.shell.material.uniforms.glow.value = (n === hover || n === focus) ? 1.7 : n.d.proyecto ? 1.15 : 0.9 }
    if (n.rama) {
      const p0 = n.padre.g.position, p1 = n.g.position, mid = tmp.copy(p0).lerp(p1, 0.5).addScaledVector(n.curva, p0.distanceTo(p1) * 0.12)
      const arr = n.rama.geometry.attributes.position.array, vis = Math.max(0, a)
      for (let i = 0; i < 26; i++) {
        const t = i / 25 * vis, u = 1 - t
        arr[i * 3] = u * u * p0.x + 2 * u * t * mid.x + t * t * p1.x; arr[i * 3 + 1] = u * u * p0.y + 2 * u * t * mid.y + t * t * p1.y; arr[i * 3 + 2] = u * u * p0.z + 2 * u * t * mid.z + t * t * p1.z
      }
      n.rama.geometry.attributes.position.needsUpdate = true; n.rama.geometry.computeBoundingSphere()
      n.rama.material.opacity = (n === hover || n === focus || n.padre === focus) ? 0.75 : 0.28
      if (ip < MAXP && (n.d.dir || n.padre === focus) && !reduce) { // dato viajando por la rama
        const t = ((time * 0.35 + n.fase) % 1), u = 1 - t
        pa[ip * 3] = u * u * p0.x + 2 * u * t * mid.x + t * t * p1.x; pa[ip * 3 + 1] = u * u * p0.y + 2 * u * t * mid.y + t * t * p1.y; pa[ip * 3 + 2] = u * u * p0.z + 2 * u * t * mid.z + t * t * p1.z; ip++
      }
    }
  }
  for (let i = ip; i < MAXP; i++) pa[i * 3 + 1] = -99999
  pulseGeo.attributes.position.needsUpdate = true
  for (const p of [...pulsos]) { p.t += dt; const s = 1 + Math.sin(p.t * 12) * 0.4 * (1 - p.t / 1.5); p.n.g.scale.setScalar(s); if (p.t > 1.5) { p.n.g.scale.setScalar(1); pulsos.splice(pulsos.indexOf(p), 1) } }
  const polvo = scene.getObjectByName('polvo'); if (polvo && !reduce) polvo.rotation.y += dt * 0.004
  composer.render(); css.render(scene, camera)
  requestAnimationFrame(frame)
}

// ---------------------------------------------------------------- arranque
;(async () => {
  root = crear({ id: 'raiz', nombre: 'Todo', dir: true, color: '#5fe3ff' }, null); root.aparece = 1
  const r = await cargar(root)
  $('loading').remove()
  if (!r) { toast('No se pudo cargar el mapa: ¿está conectado el servidor?'); }
  if (r && !r.hijos.length) $('hint').textContent = 'Todavía no hay documentos. Aquí salen solas las carpetas de ~/proyectos del servidor, lo que hagan tus agentes y tu carpeta Documentos. Dile a Jarvis: «créame un proyecto para…»'
  focus = root; etiquetas(); requestAnimationFrame(frame)
  for (const c of (await window.jarvis.mapaListo?.()) || []) await ordenJarvis(c) // órdenes que llegaron antes de abrirse
})()
