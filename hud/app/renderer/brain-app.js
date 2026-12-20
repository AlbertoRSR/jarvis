// Ventana del cerebro de la mosca (fase E3.0).
// Las 138 639 neuronas del conectoma (FlyWire v783) como puntos en su posición real; se encienden al disparar.
// Datos: /fly/atlas.json.gz (ficha de cada neurona) y /fly/regiones.json.gz (contornos), generados en el servidor
// con ~/jarvis-hud/fly/atlas. Los disparos llegan del hilo del cerebro (que vive en la oficina) por un MessagePort.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const $ = id => document.getElementById(id)
const fmtN = n => Math.round(n).toLocaleString('es-ES')
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// ------------------------------------------------------------------ etiquetas (iguales que en la oficina)
const IN_LBL = { sugar: 'dulce', bitter: 'amargo', or56a: 'olor a tierra', lc4: 'algo se acerca', jo: 'antenas', p9L: 'explorar izq.', p9R: 'explorar der.' }
const OUT_LBL = { fwd: 'andar', dnaL: 'girar izq.', dnaR: 'girar der.', mdn: 'atrás', gf: 'huida', mn9: 'comer', adn1: 'limpiarse' }
const CLASE_COL = { optic: '#3d8bff', central: '#b48cff', sensory: '#5fe38a', visual_projection: '#5fe3ff', ascending: '#ffd06b',
  descending: '#ff7a59', sensory_ascending: '#b6f06a', visual_centrifugal: '#7a6bff', motor: '#ff4f9a', endocrine: '#ffffff', '': '#56707c' }
const NT_COL = { acetylcholine: '#52d68f', glutamate: '#ff9a4f', gaba: '#ff4f6a', dopamine: '#c77dff', serotonin: '#ffe14f', octopamine: '#4fc3ff', '': '#56707c' }
const ACT_COL = '#3f5f6d'

// El puerto con el cerebro puede llegar mientras aún se carga la ficha: se guarda desde el primer instante.
let portArrived = null, onPort = null
window.addEventListener('message', e => {
  if (e.source !== window || !e.data || e.data.type !== 'fly-port' || !e.ports?.[0]) return
  portArrived = e.ports[0]; if (onPort) onPort(portArrived)
})

// ------------------------------------------------------------------ carga
async function loadGz(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`no se encuentra ${url} (HTTP ${r.status})`)
  return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text())
}
const overlay = $('overlay'), ovMsg = $('ovMsg')
let A, R, G
try {
  ;[A, R, G] = await Promise.all([loadGz('/fly/atlas.json.gz'), loadGz('/fly/regiones.json.gz'), fetch('/fly/groups.json').then(r => r.json())])
} catch (e) {
  ovMsg.textContent = 'No se ha podido cargar la ficha del cerebro: ' + (e.message || e)
  window.jarvis?.log?.('cerebro: error de carga: ' + (e.message || e))
  throw e
}
const N = A.n
const campo = k => { const c = A.campos[k]; return i => c.valores[c.idx[i]] }
const tipo = campo('tipo'), clase = campo('clase'), subclase = campo('subclase'), nt = campo('nt'), lado = campo('lado')
const etq = (k, v) => (A.etiquetas[k] && A.etiquetas[k][v]) || v
const LADO_CORTO = { left: 'izq.', right: 'der.', center: 'centro', na: '' }
const nombreNeurona = i => (tipo(i) || 'sin tipo') + (LADO_CORTO[lado(i)] ? ' ' + LADO_CORTO[lado(i)] : '')

// Ejes: FlyWire x → derecha de la mosca, y → hacia abajo, z → hacia atrás. Escena: X derecha, Y arriba, Z atrás
// (sistema de la propia mosca, sin efecto espejo). 1 unidad = 100 µm.
const S = 0.01, CEN = [530, 230, 135]
function toScene(flat, fallback) {
  const out = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) {
    let x = flat[3 * i], y = flat[3 * i + 1], z = flat[3 * i + 2]
    if (x == null && fallback) { x = fallback[3 * i]; y = fallback[3 * i + 1]; z = fallback[3 * i + 2] }
    if (x == null) continue
    out[3 * i] = (x - CEN[0]) * S; out[3 * i + 1] = -(y - CEN[1]) * S; out[3 * i + 2] = (z - CEN[2]) * S
  }
  return out
}
const posCuerpo = toScene(A.pos.cuerpo, A.pos.trabajo), posTrabajo = toScene(A.pos.trabajo, A.pos.cuerpo)
const hidden = new Uint8Array(N); for (const i of A.sin_ficha) if (A.pos.trabajo[3 * i] == null && A.pos.cuerpo[3 * i] == null) hidden[i] = 1

// ------------------------------------------------------------------ escena
const view = $('view')
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight); renderer.setClearColor(0x03060a)
view.appendChild(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 200)
const controls = new OrbitControls(camera, renderer.domElement)
controls.addEventListener('start', () => { camGoal = null })
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 0.6; controls.maxDistance = 40; controls.autoRotateSpeed = 0.6
function homeView() { camera.position.set(-2.7, 2.2, -9.8); controls.target.set(0, 0.2, 0); controls.update() } // de frente, algo por encima
homeView()

// --- neuronas: un punto por neurona; brillo según el tiempo desde su último disparo (en ms de cerebro)
const geo = new THREE.BufferGeometry()
const aCol = new Float32Array(N * 3), aLast = new Float32Array(N).fill(-1e9), aFlag = new Float32Array(N)
for (let i = 0; i < N; i++) if (hidden[i]) aFlag[i] = 2
geo.setAttribute('position', new THREE.BufferAttribute(posTrabajo, 3)) // solo para el cálculo de límites de three.js
geo.setAttribute('pA', new THREE.BufferAttribute(posCuerpo, 3))
geo.setAttribute('pB', new THREE.BufferAttribute(posTrabajo, 3))
const colAttr = new THREE.BufferAttribute(aCol, 3), lastAttr = new THREE.BufferAttribute(aLast, 1), flagAttr = new THREE.BufferAttribute(aFlag, 1)
lastAttr.setUsage(THREE.DynamicDrawUsage)
geo.setAttribute('col', colAttr); geo.setAttribute('last', lastAttr); geo.setAttribute('flag', flagAttr)
const U = { uMix: { value: 1 }, uTime: { value: 0 }, uTau: { value: 45 }, uSize: { value: 0.022 }, uBase: { value: 0.12 }, uHasSel: { value: 0 }, uScale: { value: 1 } }
const pointsMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `
    uniform float uMix, uTime, uTau, uSize, uBase, uHasSel, uScale;
    attribute vec3 pA; attribute vec3 pB; attribute vec3 col; attribute float last; attribute float flag;
    varying vec3 vCol; varying float vGlow; varying float vA;
    void main() {
      vec3 p = mix(pA, pB, uMix);
      float age = uTime - last;
      float g = age >= 0.0 ? exp(-age / uTau) : 0.0;
      float hl = flag > 0.5 && flag < 1.5 ? 1.0 : 0.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float sz = uSize * (1.0 + 2.2 * g) * (1.0 + 2.0 * hl);
      gl_PointSize = flag > 1.5 ? 0.0 : max(1.5, sz * uScale / -mv.z);
      vCol = hl > 0.5 ? mix(col, vec3(1.0, 0.9, 0.6), 0.35) : col; vGlow = g;
      float base = uHasSel > 0.5 ? (hl > 0.5 ? max(0.9, uBase * 6.0) : uBase * 0.12) : uBase;
      vA = base + (uHasSel > 0.5 && hl < 0.5 ? 0.3 : 1.0) * g;
    }`,
  fragmentShader: `
    varying vec3 vCol; varying float vGlow; varying float vA;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float soft = 1.0 - d * 2.0;
      vec3 c = mix(vCol, vec3(1.0, 0.96, 0.84), 0.6 * vGlow);
      gl_FragColor = vec4(c * soft * vA, 1.0);
    }`
})
const points = new THREE.Points(geo, pointsMat); points.frustumCulled = false; scene.add(points)

// --- regiones (neuropilos): relleno muy tenue + aristas
const regGroup = new THREE.Group(); scene.add(regGroup)
const regBase = [...new Set(Object.values(R.regiones).map(r => r.grupo))].sort()
const regHue = Object.fromEntries(regBase.map((g, k) => [g, new THREE.Color().setHSL((k * 0.618034) % 1, 0.55, 0.6)]))
function meshFrom(m) {
  const v = new Float32Array(m.v.length)
  for (let k = 0; k < m.v.length; k += 3) { v[k] = (m.v[k] - CEN[0]) * S; v[k + 1] = -(m.v[k + 1] - CEN[1]) * S; v[k + 2] = (m.v[k + 2] - CEN[2]) * S }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(m.f); return g
}
const regLabels = [], regMats = []
const regMat = (M, op) => { M.userData.op = op; regMats.push(M); return M }
for (const [code, r] of Object.entries(R.regiones)) {
  const g = meshFrom(r), c = regHue[r.grupo]
  regGroup.add(new THREE.Mesh(g, regMat(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.03, depthWrite: false, side: THREE.DoubleSide }), 0.03)))
  regGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), regMat(new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.09, depthWrite: false }), 0.09)))
  regLabels.push({ code, grupo: r.grupo, name: r.nombre.replace(/ \((izquierda|derecha)\)$/, ''), title: r.nombre + ' — ' + r.funcion,
    p: new THREE.Vector3((r.centro[0] - CEN[0]) * S, -(r.centro[1] - CEN[1]) * S, (r.centro[2] - CEN[2]) * S) })
}
{ const g = meshFrom(R.cerebro); regGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 35), new THREE.LineBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.07, depthWrite: false }))) }

// --- etiquetas HTML (orientación y nombres de regiones)
const labelsBox = $('labels')
const AXES = [{ t: 'delante (cara)', p: [0, -0.4, -2.0] }, { t: 'detrás', p: [0, -0.4, 2.0] }, { t: 'arriba', p: [0, 2.0, 0.2] },
  { t: 'izquierda de la mosca', p: [-4.3, 0.9, 0] }, { t: 'derecha de la mosca', p: [4.3, 0.9, 0] }]
const labelEls = []
for (const a of AXES) { const s = document.createElement('span'); s.className = 'axis'; s.textContent = a.t; labelsBox.appendChild(s); labelEls.push({ el: s, p: new THREE.Vector3(...a.p), axis: true }) }
// Nombres: las regiones principales, una de cada par (la del lado izquierdo de la mosca), por orden de importancia
const NAME_PRI = ['AL', 'MB_CA', 'LH', 'ME', 'LO', 'LOP', 'LA', 'EB', 'FB', 'PB', 'GNG', 'AMMC', 'MB_VL', 'MB_ML', 'OCG', 'AOTU', 'LAL', 'SMP', 'SLP', 'AVLP', 'PVLP', 'PLP', 'VES', 'WED', 'SAD', 'SPS', 'IPS', 'NO', 'BU', 'PRW', 'FLA']
for (const r of regLabels.filter(r => NAME_PRI.includes(r.grupo) && !/_R$/.test(r.code)).sort((a, b) => NAME_PRI.indexOf(a.grupo) - NAME_PRI.indexOf(b.grupo))) {
  const s = document.createElement('span'); s.textContent = r.name; s.title = r.title; s.hidden = true; labelsBox.appendChild(s); labelEls.push({ el: s, p: r.p, axis: false })
}
let showNames = false
const tmpV = new THREE.Vector3()
function placeLabels() {
  const boxes = [] // rectángulos ya ocupados: si un nombre pisaría otro más importante, no se pone
  for (const L of labelEls) {
    if (!L.axis && !showNames) { L.el.hidden = true; continue }
    tmpV.copy(L.p).project(camera)
    let vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.1 && Math.abs(tmpV.y) < 1.1
    const x = (tmpV.x * 0.5 + 0.5) * innerWidth, y = (-tmpV.y * 0.5 + 0.5) * innerHeight
    if (vis && !L.axis) {
      const w = (L.w ||= L.el.textContent.length * 6.2 + 8) / 2, h = 8
      if (boxes.some(b => Math.abs(b.x - x) < b.w + w && Math.abs(b.y - y) < h * 2)) vis = false
      else boxes.push({ x, y, w })
    }
    L.el.hidden = !vis
    if (vis) { L.el.style.left = x + 'px'; L.el.style.top = y + 'px' }
  }
}

// --- neurona elegida (anillo) y sus conexiones (líneas)
const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#ffd06b'; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 24, 0, 7); g.stroke(); return new THREE.CanvasTexture(c) })()
const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, depthTest: false, transparent: true, sizeAttenuation: false })); ring.scale.set(0.045, 0.045, 1); ring.visible = false; ring.renderOrder = 5; scene.add(ring)
const linkGeo = new THREE.BufferGeometry()
const links = new THREE.LineSegments(linkGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); links.visible = false; scene.add(links)

// ------------------------------------------------------------------ colores
let scheme = 'clase'
const hex = h => new THREE.Color(h)
function applyColors() {
  const counts = new Map()
  const regIdx = A.regiones_escucha
  for (let i = 0; i < N; i++) {
    let c, key
    if (scheme === 'clase') { key = clase(i); c = CLASE_COL[key] || CLASE_COL[''] }
    else if (scheme === 'nt') { key = nt(i); c = NT_COL[key] || NT_COL[''] }
    else if (scheme === 'region') {
      const top = regIdx[i].length ? A.regiones[regIdx[i][0]].codigo : ''
      key = top.replace(/_[LR]$/, ''); c = regHue[key] || hex('#56707c')
    } else { key = ''; c = ACT_COL }
    const col = typeof c === 'string' ? hex(c) : c
    aCol[3 * i] = col.r; aCol[3 * i + 1] = col.g; aCol[3 * i + 2] = col.b
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  colAttr.needsUpdate = true
  // leyenda
  const lg = $('legend'); lg.innerHTML = ''
  const add = (col, txt, n) => { const s = document.createElement('span'); s.innerHTML = `<i style="background:${col}"></i>${esc(txt)}${n != null ? ` <b>${fmtN(n)}</b>` : ''}`; lg.appendChild(s) }
  if (scheme === 'clase') for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1])) add(CLASE_COL[k] || CLASE_COL[''], k ? etq('clase', k) : 'sin ficha', v)
  else if (scheme === 'nt') for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1])) add(NT_COL[k] || NT_COL[''], k ? etq('nt', k) : 'sin dato', v)
  else if (scheme === 'region') {
    const top = [...counts].filter(([k]) => k && regHue[k]).sort((a, b) => b[1] - a[1])
    for (const [k, v] of top.slice(0, 14)) { const r = Object.values(R.regiones).find(x => x.grupo === k); add('#' + regHue[k].getHexString(), r ? r.nombre.replace(/ \((izquierda|derecha)\)$/, '') : k, v) }
    if (top.length > 14) add('transparent', `… y ${top.length - 14} regiones más (color = región donde más escucha)`)
  } else add('#fff3d0', 'brillo = acaba de disparar (se apaga en unos 45 ms de cerebro)')
}
applyColors()

// ------------------------------------------------------------------ resaltar grupos
let highlight = null // { label, ids }
function setHighlight(ids, label) {
  aFlag.fill(0); for (let i = 0; i < N; i++) if (hidden[i]) aFlag[i] = 2
  highlight = ids && ids.length ? { ids, label } : null
  if (highlight) for (const i of ids) if (!hidden[i]) aFlag[i] = 1
  U.uHasSel.value = highlight ? 1 : 0; flagAttr.needsUpdate = true
  for (const m of regMats) m.opacity = m.userData.op * (highlight ? 0.4 : 1) // regiones más tenues para que destaque lo resaltado
  $('selRow').hidden = !highlight
  $('selInfo').textContent = highlight ? `${label}: ${fmtN(ids.length)} neuronas resaltadas` : ''
  if (highlight) focusOn(ids)
}
$('clearSel').onclick = () => { setHighlight(null); clearLinks() }
const posOf = (i, out = new THREE.Vector3()) => { const m = U.uMix.value; return out.set(
  posCuerpo[3 * i] * (1 - m) + posTrabajo[3 * i] * m, posCuerpo[3 * i + 1] * (1 - m) + posTrabajo[3 * i + 1] * m, posCuerpo[3 * i + 2] * (1 - m) + posTrabajo[3 * i + 2] * m) }
let camGoal = null
function focusOn(ids) {
  const c = new THREE.Vector3(), p = new THREE.Vector3(); let n = 0
  for (const i of ids) { if (hidden[i]) continue; c.add(posOf(i, p)); n++ }
  if (!n) return
  c.divideScalar(n)
  let r = 0; for (const i of ids) if (!hidden[i]) r = Math.max(r, posOf(i, p).distanceTo(c))
  const dir = camera.position.clone().sub(controls.target).normalize()
  camGoal = { target: c, pos: c.clone().add(dir.multiplyScalar(Math.max(1.6, Math.min(12, r * 3.2)))) }
}

// ------------------------------------------------------------------ búsqueda
const GRP_ES = {
  sugar: 'gusto dulce (azúcar)', bitter: 'gusto amargo', lc4: 'LC4: algo se acerca', jo: 'antenas (órgano de Johnston)', or56a: 'olor a tierra (Or56a)',
  p9L: '«explorar izq.» (DNp09)', p9R: '«explorar der.» (DNp09)', fwd: 'andar (oDN1)', dnaL: '«girar izq.» (DNa01/02)', dnaR: '«girar der.» (DNa01/02)',
  mdn: 'marcha atrás (MDN)', gf: 'huida: fibra gigante', mn9: 'comer: MN9', adn1: 'limpiarse: aDN1' }
const SEARCH_SYN = { 'fibra gigante': ['gf'], 'giant fiber': ['gf'], 'huida': ['gf'], 'comer': ['mn9'], 'limpiar': ['adn1'], 'atras': ['mdn'], 'moonwalker': ['mdn'],
  'azucar': ['sugar'], 'dulce': ['sugar'], 'amargo': ['bitter'], 'antena': ['jo'], 'johnston': ['jo'], 'girar': ['dnaL', 'dnaR'], 'explorar': ['p9L', 'p9R'], 'andar': ['fwd'] }
const groupIds = {}; for (const [k, v] of Object.entries({ ...G.inputs, ...G.outputs })) groupIds[k] = v
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
let searchIndex = null
function buildIndex() {
  const idx = [] // { label, kind, ids }
  const byVal = (k, kind) => { const c = A.campos[k], m = new Map(); c.idx.forEach((v, i) => { if (v) (m.get(v) || m.set(v, []).get(v)).push(i) }); for (const [v, ids] of m) idx.push({ label: c.valores[v], kind, ids, n: norm(c.valores[v]) }) }
  byVal('tipo', 'tipo'); byVal('tipo_hemibrain', 'tipo hemibrain')
  { const c = A.campos.sinonimos, m = new Map(); c.idx.forEach((v, i) => { if (!v) return; for (const s of c.valores[v].split(/[;,]/).map(x => x.trim()).filter(Boolean)) (m.get(s) || m.set(s, []).get(s)).push(i) }); for (const [s, ids] of m) idx.push({ label: s, kind: 'otro nombre', ids, n: norm(s) }) }
  for (const k of ['clase', 'subclase', 'nt', 'linaje', 'nervio']) {
    const c = A.campos[k], m = new Map(); c.idx.forEach((v, i) => { if (v) (m.get(v) || m.set(v, []).get(v)).push(i) })
    for (const [v, ids] of m) { const l = etq(k, c.valores[v]); idx.push({ label: l, kind: { clase: 'clase', subclase: 'subclase', nt: 'sustancia', linaje: 'linaje', nervio: 'nervio' }[k], ids, n: norm(l + ' ' + c.valores[v]) }) }
  }
  { const m = new Map(); A.regiones_escucha.forEach((L, i) => { if (!L.length) return; const code = A.regiones[L[0]].codigo; (m.get(code) || m.set(code, []).get(code)).push(i) })
    const byGroup = new Map(); for (const [code, ids] of m) { const g = code.replace(/_[LR]$/, ''); (byGroup.get(g) || byGroup.set(g, []).get(g)).push(...ids) }
    for (const [g, ids] of byGroup) { const r = Object.values(R.regiones).find(x => x.grupo === g); const name = r ? r.nombre.replace(/ \((izquierda|derecha)\)$/, '') : g; idx.push({ label: name + ` (${g})`, kind: 'región (donde más escucha)', ids, n: norm(name + ' ' + g) }) } }
  for (const [k, ids] of Object.entries(groupIds)) idx.push({ label: GRP_ES[k] || k, kind: 'grupo de la app', ids, n: norm((GRP_ES[k] || k) + ' ' + k), grp: k })
  return idx
}
function search(q) {
  const box = $('results'); box.innerHTML = ''
  q = q.trim(); if (!q) return
  if (/^\d{15,20}$/.test(q)) { const i = A.ids.indexOf(q); if (i >= 0) select(i); else box.innerHTML = '<div class="hint">No hay ninguna neurona con ese identificador.</div>'; return }
  if (/^#\d+$/.test(q)) { const i = +q.slice(1); if (i >= 0 && i < N) select(i); return }
  searchIndex ||= buildIndex()
  const nq = norm(q), extra = new Set(Object.entries(SEARCH_SYN).filter(([k]) => nq.includes(k) || k.includes(nq) && nq.length > 3).flatMap(([, v]) => v))
  const hits = searchIndex.map(e => {
    let s = -1
    if (e.grp && extra.has(e.grp)) s = 100
    else if (e.n === nq) s = 90
    else if (e.n.startsWith(nq)) s = 70 - Math.min(20, e.n.length - nq.length)
    else if (e.n.includes(nq)) s = 40 - Math.min(20, e.n.length - nq.length)
    return { e, s }
  }).filter(h => h.s > 0).sort((a, b) => b.s - a.s || b.e.ids.length - a.e.ids.length).slice(0, 30)
  if (!hits.length) { box.innerHTML = '<div class="hint">Nada encontrado. Prueba con un tipo (LC4, DNa02, MBON01) o una región.</div>'; return }
  for (const { e } of hits) {
    const b = document.createElement('button')
    b.innerHTML = `<span>${esc(e.label)}</span> <em>${esc(e.kind)}</em><small>${fmtN(e.ids.length)} ${e.ids.length === 1 ? 'neurona' : 'neuronas'}</small>`
    b.onclick = () => { clearLinks(); setHighlight(e.ids, e.label); if (e.ids.length === 1) select(e.ids[0], false); else if (e.ids.length <= 12) select(e.ids[0], false) }
    box.appendChild(b)
  }
}
let qT = 0
$('q').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => search(e.target.value), 160) })
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { search(e.target.value); $('results').querySelector('button')?.click() } if (e.key === 'Escape') { e.stopPropagation(); e.target.value = ''; $('results').innerHTML = '' } })

// ------------------------------------------------------------------ ficha de una neurona
let selected = -1, selSpikes = [], connReq = 0, conn = null
const grpOf = i => Object.entries(groupIds).filter(([, ids]) => ids.includes(i)).map(([k]) => GRP_ES[k] || k)
function regList(L) { const out = []; for (let k = 0; k < L.length; k += 2) { const r = A.regiones[L[k]]; out.push(`<span title="${esc(r.funcion)}">${esc(r.nombre)}</span> <small>${fmtN(L[k + 1])}</small>`) } return out.join('<br>') || '—' }
const LINAJE_ES = { putative_primary: 'probablemente primaria (de las primeras en nacer, sin linaje claro)', primary: 'primaria (de las primeras en nacer)', no_lineage: 'sin linaje asignado' }
const DIMORF_ES = { isomorphic: 'igual en machos y hembras', 'sexually dimorphic': 'distinta en machos y hembras', 'potentially sexually dimorphic': 'quizá distinta en machos y hembras', 'female-specific': 'solo en hembras', 'potentially female-specific': 'quizá solo en hembras' }
const FRU_ES = { fru: 'expresa fruitless (circuitos del cortejo)', dsx: 'expresa doublesex (diferencias de sexo)', coexpress: 'expresa fruitless y doublesex' }
function select(i, focus = true) {
  selected = i; selSpikes = []; conn = null; clearLinks()
  ring.visible = true; posOf(i, ring.position)
  if (focus) focusOn([i])
  const v = k => A.campos[k].valores[A.campos[k].idx[i]]
  const ntv = v('nt'), known = v('nt_conocido'), sin = v('sinonimos'), grps = grpOf(i)
  const f = $('ficha'); f.hidden = false
  f.innerHTML = `<div class="head"><b>${esc(tipo(i) || 'sin tipo')}</b><span>${esc(etq('lado', lado(i)) || '')} · n.º ${i}</span></div>
    ${grps.length ? `<div class="hint" style="color:var(--amber)">En la app: ${esc(grps.join(' · '))}</div>` : ''}
    <div class="live"><span>Disparos</span><i><u id="liveBar"></u></i><b id="liveHz">0 Hz</b></div>
    <dl>
      <dt>Clase</dt><dd>${esc(etq('clase', clase(i)) || '—')}${subclase(i) ? ` <small>· ${esc(subclase(i))}</small>` : ''}</dd>
      <dt>Recorrido</dt><dd>${esc(etq('flujo', v('flujo')) || '—')}</dd>
      <dt>Sustancia</dt><dd>${ntv ? esc(etq('nt', ntv)) + ` <small>(previsión, ${A.nt_conf[i]} % de seguridad)</small>` : '—'}${known ? `<br><small>medida en laboratorio: ${esc(known)}${v('nt_fuente') ? ' · ' + esc(v('nt_fuente')) : ''}</small>` : ''}</dd>
      <dt>Escucha en</dt><dd>${regList(A.regiones_escucha[i])}</dd>
      <dt>Habla en</dt><dd>${regList(A.regiones_habla[i])}</dd>
      <dt>Sinapsis</dt><dd>${fmtN(A.sinapsis.entrada[i])} de entrada · ${fmtN(A.sinapsis.salida[i])} de salida</dd>
      ${v('tipo_hemibrain') && v('tipo_hemibrain') !== tipo(i) ? `<dt>Tipo hemibrain</dt><dd>${esc(v('tipo_hemibrain'))}</dd>` : ''}
      ${v('supertipo') ? `<dt>Supertipo</dt><dd>${esc(v('supertipo'))}</dd>` : ''}
      ${sin ? `<dt>Otros nombres</dt><dd>${esc(sin)}</dd>` : ''}
      ${v('linaje') ? `<dt>Linaje</dt><dd>${esc(LINAJE_ES[v('linaje')] || v('linaje'))} <small>(familia de origen en el desarrollo)</small></dd>` : ''}
      ${v('nervio') ? `<dt>Nervio</dt><dd>${esc(v('nervio'))}</dd>` : ''}
      ${v('dimorfismo') ? `<dt>Dimorfismo</dt><dd>${esc(DIMORF_ES[v('dimorfismo')] || v('dimorfismo'))}${v('fru_dsx') ? ` <small>· ${esc(FRU_ES[v('fru_dsx')] || v('fru_dsx'))}</small>` : ''}</dd>` : ''}
      <dt>Su cuerpo</dt><dd>${A.pos.cuerpo_es_soma[i] ? 'soma (cuerpo celular)' : 'fuera del cerebro: se usa un punto de la neurona'}</dd>
      <dt>FlyWire</dt><dd><small>${esc(A.ids[i])}</small></dd>
    </dl>
    <div class="row"><button class="btn small" id="fConn">Ver conexiones</button>${tipo(i) ? `<button class="btn small" id="fType">Resaltar todas las ${esc(tipo(i))}</button>` : ''}<button class="btn small" id="fFocus">Centrar</button><button class="btn small" id="fClose">Cerrar ficha</button></div>
    <div class="list" id="fList"></div>`
  $('fConn').onclick = () => askConnections(i)
  if ($('fType')) $('fType').onclick = () => { const t = tipo(i), ids = []; for (let k = 0; k < N; k++) if (tipo(k) === t) ids.push(k); setHighlight(ids, t) }
  $('fFocus').onclick = () => focusOn([i])
  $('fClose').onclick = () => { selected = -1; ring.visible = false; clearLinks(); f.hidden = true }
}
function askConnections(i) {
  if (!port) { $('fList').innerHTML = '<div class="hint">Hace falta la oficina abierta (el cerebro vive allí).</div>'; return }
  connReq++; port.postMessage({ type: 'conexiones', i, req: connReq })
  $('fList').innerHTML = '<div class="hint">Buscando sus conexiones entre 15 millones…</div>'
}
function clearLinks() { links.visible = false; conn = null }
function showConnections(m) {
  if (m.i !== selected) return
  conn = m
  const ins = [], outs = []
  for (let k = 0; k < m.inPre.length; k++) ins.push([m.inPre[k], m.inW[k]])
  for (let k = 0; k < m.outPost.length; k++) outs.push([m.outPost[k], m.outW[k]])
  ins.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])); outs.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  drawLinks()
  const row = ([j, w]) => `<button data-j="${j}"><span>${esc(nombreNeurona(j))}</span> <em>${esc(etq('clase', clase(j)) || '')}</em><small class="${w >= 0 ? 'sign-p' : 'sign-n'}">${w >= 0 ? '+' : '−'}${Math.abs(w)} sinapsis</small></button>`
  const sum = L => L.reduce((s, x) => s + Math.abs(x[1]), 0)
  $('fList').innerHTML = `<h3 class="in">Escucha de ${fmtN(ins.length)} neuronas (${fmtN(sum(ins))} sinapsis)</h3>${ins.slice(0, 12).map(row).join('')}
    <h3 class="out">Habla a ${fmtN(outs.length)} neuronas (${fmtN(sum(outs))} sinapsis)</h3>${outs.slice(0, 12).map(row).join('')}
    <div class="hint">+ excita · − inhibe (según su sustancia). Líneas: <span style="color:var(--ion)">azul = le habla a ella</span>, <span style="color:var(--amber)">ámbar = ella le habla</span> (las 150 más fuertes de cada lado).</div>
    <div class="row"><button class="btn small" id="fAll">Resaltar todas sus conexiones</button></div>`
  $('fList').querySelectorAll('button[data-j]').forEach(b => { b.onclick = () => select(+b.dataset.j) })
  $('fAll').onclick = () => { const s = new Set([selected, ...ins.map(x => x[0]), ...outs.map(x => x[0])]); setHighlight([...s], 'conexiones de ' + nombreNeurona(selected)); drawLinks() }
}
function drawLinks() {
  if (!conn || selected < 0) return
  const ins = [], outs = []
  for (let k = 0; k < conn.inPre.length; k++) ins.push([conn.inPre[k], conn.inW[k]])
  for (let k = 0; k < conn.outPost.length; k++) outs.push([conn.outPost[k], conn.outW[k]])
  ins.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])); outs.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  const L = [...ins.slice(0, 150).map(x => [x, 0]), ...outs.slice(0, 150).map(x => [x, 1])]
  const maxW = Math.max(1, ...L.map(([x]) => Math.abs(x[1])))
  const pos = new Float32Array(L.length * 6), col = new Float32Array(L.length * 6), a = posOf(selected), b = new THREE.Vector3()
  const cIn = hex('#5fe3ff'), cOut = hex('#ffd06b')
  L.forEach(([[j, w], dir], k) => {
    posOf(j, b); pos.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6)
    const c = dir ? cOut : cIn, s = 0.25 + 0.75 * Math.sqrt(Math.abs(w) / maxW)
    col.set([c.r * s, c.g * s, c.b * s, c.r * s * 0.5, c.g * s * 0.5, c.b * s * 0.5], k * 6)
  })
  linkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); linkGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  linkGeo.computeBoundingSphere(); links.visible = true
}

// --- elegir una neurona con un clic (la más cercana al puntero en pantalla)
const pv = new THREE.Vector4(), pm = new THREE.Matrix4()
function pick(px, py) {
  pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const e = pm.elements, m = U.uMix.value
  const W = innerWidth, H = innerHeight, onlyHl = !!highlight
  let best = -1, bestD = 81, bestZ = Infinity
  for (let i = 0; i < N; i++) {
    if (hidden[i] || (onlyHl && aFlag[i] !== 1)) continue
    const x = posCuerpo[3 * i] * (1 - m) + posTrabajo[3 * i] * m, y = posCuerpo[3 * i + 1] * (1 - m) + posTrabajo[3 * i + 1] * m, z = posCuerpo[3 * i + 2] * (1 - m) + posTrabajo[3 * i + 2] * m
    const w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w <= 0) continue
    const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * 0.5 + 0.5) * W, sy = (-(e[1] * x + e[5] * y + e[9] * z + e[13]) / w * 0.5 + 0.5) * H
    const d = (sx - px) ** 2 + (sy - py) ** 2
    if (d < bestD - 4 || (d < bestD + 4 && w < bestZ)) { best = i; bestD = d; bestZ = w }
  }
  return best
}
let down = null
renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY } })
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0) return
  const i = pick(e.clientX, e.clientY); if (i >= 0) select(i, false)
})

// ------------------------------------------------------------------ medidores en vivo
function meters(id, labels, cls, onClick) {
  const box = $(id), m = {}
  for (const [k, l] of Object.entries(labels)) {
    const d = document.createElement('div'); d.className = 'meter click ' + cls; d.title = 'Resaltar estas neuronas'
    d.innerHTML = `<span>${l}</span><i><u></u></i><em>0</em>`; d.onclick = () => onClick(k); box.appendChild(d); m[k] = d
  }
  return (vals, max) => { for (const k in m) { const v = vals[k] || 0; m[k].querySelector('u').style.width = Math.min(100, v / max * 100) + '%'; m[k].querySelector('em').textContent = v < 10 ? v.toFixed(1) : Math.round(v) } }
}
const hlGroup = k => { clearLinks(); setHighlight(groupIds[k], GRP_ES[k] || k) }
const setIn = meters('mIn', IN_LBL, 'in', hlGroup), setOut = meters('mOut', OUT_LBL, 'out', hlGroup)

// ------------------------------------------------------------------ conexión con el cerebro (vive en la oficina)
let port = null, tOrigin = null, lastT = -1, frameT = 0, frameWall = 0, speed = 1, ratio = 1, last = null, lastUi = 0
const recent = [] // [tiempo de cerebro, nº de disparos] del último segundo
let crisisSession = null
function onFrame(m) {
  if (tOrigin == null || m.t < lastT - 1) { tOrigin = m.t; aLast.fill(-1e9); selSpikes = [] } // inicio o reinicio del cerebro (crisis)
  lastT = m.t
  const tt = m.t - tOrigin
  if (m.list) { const L = m.list; for (let k = 0; k < L.length; k++) aLast[L[k]] = tt; if (selected >= 0 && L.includes(selected)) selSpikes.push(tt) }
  else { const b = m.bits; for (let k = 0; k < b.length; k++) { const v = b[k]; if (!v) continue; for (let q = 0; q < 8; q++) if (v & (1 << q)) aLast[k * 8 + q] = tt }
    if (selected >= 0 && (b[selected >> 3] & (1 << (selected & 7)))) selSpikes.push(tt) }
  if (m.n) lastAttr.needsUpdate = true
  recent.push([tt, m.n]); while (recent.length && recent[0][0] < tt - 1000) recent.shift()
  frameT = tt; frameWall = performance.now(); speed = m.speed; ratio = m.ratio; last = m
  if (overlay.isConnected && !overlay.hidden) overlay.hidden = true
  const now = performance.now(); if (now - lastUi < 150) return; lastUi = now
  setIn(m.inputs || {}, 300); setOut(m.rates || {}, 150)
  while (selSpikes.length && selSpikes[0] < tt - 1000) selSpikes.shift()
  if (selected >= 0 && $('liveHz')) { const hz = selSpikes.length; $('liveHz').textContent = hz + ' Hz'; $('liveBar').style.width = Math.min(100, hz / 1.5) + '%' }
  markSpeed(speed)
  const st = speed === 0 ? 'en pausa' : `${Math.round(m.ratio * 100)} % del tiempo real${speed < 1 ? ` · cámara lenta ${String(speed).replace('.', ',')}×` : ''}`
  $('status').innerHTML = `<b>${fmtN(N)}</b> neuronas · <b>${fmtN(A.campos.tipo.valores.length - 1)}</b> tipos · FlyWire v783 · ${st}`
  $('stats').innerHTML = `Disparos: <b>${fmtN(m.spikesPerSec)}</b> por segundo<br>Cerca del umbral: <b>${fmtN(m.hot)}</b> neuronas<br>`
    + `Tiempo de cerebro: <b>${(m.t / 1000).toFixed(1)} s</b>${m.seizures ? `<br><span style="color:var(--warn)">Crisis en esta sesión: <b>${m.seizures}</b></span>` : ''}`
    + `<br><span class="hint">Cada punto que se enciende es un disparo (potencial de acción). ${speed > 0 && speed < 1 ? 'En cámara lenta se ven las cadenas de disparos más claras.' : ''}</span>`
}
onPort = p => {
  try { port?.close() } catch { /* ya cerrado */ }
  port = p
  port.onmessage = ev => {
    const m = ev.data || {}
    if (m.type === 'frame') onFrame(m)
    else if (m.type === 'conexiones' && m.req === connReq) showConnections(m)
    else if (m.type === 'hola') markSpeed(m.speed)
    else if (m.type === 'sin-mosca') ovMsg.textContent = 'La mosca de la oficina aún está cargando…'
    else if (m.type === 'seizure') {
      crisisSession = { ids: m.hotIds || [], n: m.n }
      const t = document.createElement('div'); t.className = 'toast'; t.textContent = `⚠ Crisis del cerebro n.º ${m.n}: ${fmtN(m.hot)} neuronas en bucle. Se reinicia su actividad. «Núcleo de crisis» las resalta.`
      document.body.appendChild(t); setTimeout(() => t.remove(), 12000)
    }
  }
  port.start(); port.postMessage({ type: 'hola' }) // la oficina empieza a mandar fotogramas al recibir esto
  ovMsg.textContent = 'conectando con el cerebro de la mosca…'
}
if (portArrived) onPort(portArrived)
setTimeout(() => { if (!port) ovMsg.innerHTML = 'Esperando al cerebro de la mosca.<br>Esta ventana se abre desde la oficina (botón «Cerebro»).' }, 4000)

// ------------------------------------------------------------------ controles
function segment(id, onPick) {
  const seg = $(id)
  seg.querySelectorAll('button').forEach(b => { b.onclick = () => { seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); onPick(b.dataset.v) } })
}
let mixGoal = 1
segment('posSeg', v => { mixGoal = +v })
segment('colSeg', v => { scheme = v; applyColors() })
segment('speedSeg', v => { if (port) port.postMessage({ type: 'speed', k: +v }) })
function markSpeed(k) { $('speedSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.v - k) < 1e-6))) }
$('regBtn').onclick = () => { regGroup.visible = !regGroup.visible; $('regBtn').setAttribute('aria-pressed', String(regGroup.visible)) }
$('namesBtn').onclick = () => { showNames = !showNames; $('namesBtn').setAttribute('aria-pressed', String(showNames)) }
$('spin').onclick = () => { controls.autoRotate = !controls.autoRotate; $('spin').setAttribute('aria-pressed', String(controls.autoRotate)) }
$('home').onclick = () => { camGoal = null; homeView() }
$('base').oninput = e => { U.uBase.value = 0.02 + (e.target.value / 100) * 0.3 }
U.uBase.value = 0.02 + 0.35 * 0.3
$('crisisBtn').onclick = async () => {
  clearLinks()
  if (crisisSession?.ids.length) return setHighlight(crisisSession.ids, `núcleo de la crisis n.º ${crisisSession.n}`)
  const c = await window.jarvis?.lastCrisis?.().catch(() => null)
  if (c?.hotIds?.length) setHighlight(c.hotIds, `núcleo de la última crisis guardada (${new Date(c.when || Date.now()).toLocaleString('es-ES')})`)
  else { const t = document.createElement('div'); t.className = 'toast'; t.textContent = 'No hay ninguna crisis guardada todavía.'; document.body.appendChild(t); setTimeout(() => t.remove(), 4000) }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.activeElement !== $('q')) $('close').click() })
function placeLegend() { $('legend').style.bottom = (document.querySelector('.bar').offsetHeight + 22) + 'px' }
placeLegend()
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); placeLegend() })

// ------------------------------------------------------------------ bucle de dibujo
function loop() {
  requestAnimationFrame(loop)
  const H = renderer.domElement.height
  U.uScale.value = H * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  // tiempo de cerebro entre fotogramas: se avanza al ritmo al que va el cerebro (para que el brillo se apague suave)
  U.uTime.value = frameT + Math.min(60, (performance.now() - frameWall) * speed * Math.max(0.05, ratio))
  if (Math.abs(U.uMix.value - mixGoal) > 1e-3) {
    U.uMix.value += (mixGoal - U.uMix.value) * 0.08
    if (selected >= 0) posOf(selected, ring.position)
    if (links.visible) drawLinks()
  }
  if (camGoal) {
    controls.target.lerp(camGoal.target, 0.08); camera.position.lerp(camGoal.pos, 0.08)
    if (camera.position.distanceTo(camGoal.pos) < 0.01) camGoal = null
  }
  controls.update()
  renderer.render(scene, camera)
  placeLabels()
}
loop()
ovMsg.textContent = 'esperando al cerebro de la mosca…'
window.jarvis?.log?.('cerebro: ventana lista')
