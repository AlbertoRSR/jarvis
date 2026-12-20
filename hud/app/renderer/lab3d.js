// Laboratorio 3D del Equipo Full (Three.js), con el mismo estilo que la Oficina 3D de Jarvis (mismas figuras: figura3d.js).
// createLab(contenedor, { onBoard, onFocus }) → { setState(S), focusAgent(clave), resetView(), setAutoRotate(bool) }
// S = { puestos: { director|documentalista|modelador-a|modelador-b|modelador-c|biologo|matematico|tecnico|revisor: { estado, tarea, ultimo } } (misión 3 bis), notas: [...], diario: [...] }
// Estados: pensando · leyendo · probando · revisando · esperando (en su puesto) · reunion (en la pizarra) · descanso (café) · fuera.
// Unidades: metros. x = este, z = sur. Sala de 24 × 16 m; pasillo central en z = 8.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { createFigure, poseWalk, poseStand, poseSit, setArm } from './figura3d.js'

export const EQUIPO = [
  { key: 'director', name: 'Director', role: 'Plan y decisiones', color: '#c9a2ff',
    look: { suit: 0xf1f3f2, shirt: 0x2b3a55, pants: 0x1f2633, hair: 0x2b2118, skin: 0xe2b48e, accent: 0xc9a2ff, tie: 0x6a3fa0, hairStyle: 'short', extras: ['shirtFront', 'lapels', 'pin'] } },
  { key: 'documentalista', name: 'Documentalista', role: 'Datos desde la fuente', color: '#5fb8ff',
    look: { build: 'f', suit: 0xf1f3f2, shirt: 0x4a6f8f, pants: 0x3a4250, hair: 0x5b3b26, skin: 0xf0c9a6, eyes: 0x3b6b8a, accent: 0x5fb8ff, extras: ['shirtFront', 'lapels', 'glasses', 'longHair'] } },
  { key: 'modelador-a', name: 'Modelador A', role: 'Full biofísica (canales)', color: '#ffb547',
    look: { suit: 0xf1f3f2, shirt: 0x2f6b4f, pants: 0x2a3340, hair: 0x141414, skin: 0xc99872, accent: 0xffb547, hairStyle: 'normal', extras: ['shirtFront', 'lapels', 'beard'] } },
  { key: 'tecnico', name: 'Técnico', role: 'Andamiaje y simulaciones', color: '#5fe3ff',
    look: { suit: 0xf1f3f2, shirt: 0x24314a, pants: 0x2f3542, hair: 0xc26a2c, skin: 0xf1c9a5, eyes: 0x3b6b8a, accent: 0x5fe3ff, extras: ['shirtFront', 'lapels', 'headset', 'lanyard'] } },
  { key: 'modelador-c', name: 'Modelador C', role: 'Modelo libre, a ciegas', color: '#7fd18a',
    look: { build: 'f', suit: 0xf1f3f2, shirt: 0x2c6e6e, pants: 0x2a2f3a, hair: 0x141414, skin: 0xd9a77f, eyes: 0x3a2a1a, accent: 0x7fd18a, hairStyle: 'bun', extras: ['shirtFront', 'lapels', 'glasses'] } },
  { key: 'modelador-b', name: 'Modelador B', role: 'Modelo reducido (dinámica)', color: '#ffd06b',
    look: { suit: 0xf1f3f2, shirt: 0x3a4a5a, pants: 0x2a3340, hair: 0x6b4423, skin: 0xe0ac69, accent: 0xffd06b, hairStyle: 'short', extras: ['shirtFront', 'lapels', 'headset'] } },
  { key: 'biologo', name: 'Biólogo', role: 'Neurobiología', color: '#9be3b7',
    look: { build: 'f', suit: 0xf1f3f2, shirt: 0x5a3e6b, pants: 0x3b3b45, hair: 0xc26a2c, skin: 0xf1c9a5, eyes: 0x2f6b4f, accent: 0x9be3b7, extras: ['shirtFront', 'lapels', 'longHair'] } },
  { key: 'matematico', name: 'Matemático', role: 'Dinámica y estadística', color: '#b8d8ff',
    look: { suit: 0xf1f3f2, shirt: 0x24314a, pants: 0x1f2633, hair: 0x9a9a9a, skin: 0xd9a77f, accent: 0xb8d8ff, hairStyle: 'short', extras: ['shirtFront', 'lapels', 'glasses', 'beard'] } },
  { key: 'revisor', name: 'Revisor', role: 'Caza parches', color: '#ff7ac0',
    look: { suit: 0xf1f3f2, shirt: 0x7a2e3a, pants: 0x3b3b45, hair: 0xbdbdbd, skin: 0xe7b893, accent: 0xff7ac0, hairStyle: 'short', extras: ['shirtFront', 'lapels', 'glasses', 'beard'] } }
]
const TIPO_COL = { objetivo: '#3fc4ad', idea: '#5fb8ff', hipotesis: '#c9a2ff', prueba: '#ffb547', resultado: '#7fd18a', dato: '#9fb3bb', decision: '#ffffff', descartada: '#55626a' }

export function createLab(container, opts = {}) {
  // ------------------------------------------------------------------ escena (igual que la oficina)
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.25
  container.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x04070c)
  scene.fog = new THREE.Fog(0x04070c, 45, 95)
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 300)
  const HOME = { pos: new THREE.Vector3(12, 21, 30), target: new THREE.Vector3(12, 0, 8) }
  camera.position.copy(HOME.pos)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.copy(HOME.target)
  controls.enableDamping = true; controls.dampingFactor = 0.08
  controls.maxPolarAngle = 1.48; controls.minDistance = 1.2; controls.maxDistance = 60
  controls.autoRotateSpeed = 0.35

  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x2a3140, 0.75); scene.add(hemi)
  const LUCES = [] // luces de techo (se apagan si el equipo se queda sin límite)
  let apagado = false, luzK = 1
  const sun = new THREE.DirectionalLight(0xf4f8ff, 1.4)
  sun.position.set(20, 26, 4); sun.target.position.set(12, 0, 8)
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096)
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 14, bottom: -14, near: 2, far: 70 })
  sun.shadow.bias = -0.0004; sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun, sun.target)

  // ------------------------------------------------------------------ utilidades (mismas que la oficina)
  const MATS = new Map()
  function mat(color, o = {}) {
    const k = [color, o.r, o.m, o.e, o.ei, o.o, o.basic, o.t].join('|')
    if (!MATS.has(k)) {
      const p = { color, roughness: o.r ?? 0.8, metalness: o.m ?? 0, transparent: o.o != null && o.o < 1, opacity: o.o ?? 1 }
      if (o.e != null) { p.emissive = o.e; p.emissiveIntensity = o.ei ?? 1 }
      let m
      if (o.basic) m = new THREE.MeshBasicMaterial({ color, transparent: p.transparent, opacity: p.opacity })
      else if (o.t) m = new THREE.MeshPhysicalMaterial({ ...p, transmission: o.t, thickness: 0.02, ior: 1.45, transparent: true, opacity: o.o ?? 1, depthWrite: false })
      else m = new THREE.MeshStandardMaterial(p)
      MATS.set(k, m)
    }
    return MATS.get(k)
  }
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1), rbox: new RoundedBoxGeometry(1, 1, 1, 3, 0.08),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 28), cyl8: new THREE.CylinderGeometry(1, 1, 1, 10),
    sph: new THREE.SphereGeometry(1, 24, 16), tor: new THREE.TorusGeometry(1, 0.12, 10, 28)
  }
  function mesh(geo, m, parent = scene, shadow = true) { const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o }
  function box(x, y, z, w, h, d, color, o = {}) {
    const b = mesh(o.round ? G.rbox : G.box, typeof color === 'object' ? color : mat(color, o), o.parent || scene, o.shadow !== false)
    b.scale.set(w, h, d); b.position.set(x, y + h / 2, z); if (o.ry) b.rotation.y = o.ry; return b
  }
  function cyl(x, y, z, r, h, color, o = {}) {
    const c = mesh(o.geo || G.cyl, typeof color === 'object' ? color : mat(color, o), o.parent || scene, o.shadow !== false)
    c.scale.set(r, h, r); c.position.set(x, y + h / 2, z); if (o.rx) c.rotation.x = o.rx; if (o.rz) c.rotation.z = o.rz; return c
  }
  function sph(x, y, z, r, color, o = {}) {
    const s = mesh(G.sph, typeof color === 'object' ? color : mat(color, o), o.parent || scene, o.shadow !== false)
    s.scale.set(r * (o.sx || 1), r * (o.sy || 1), r * (o.sz || 1)); s.position.set(x, y, z); return s
  }
  function grp(x, z, ry = 0, parent = scene, y = 0) { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g }
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    const api = { canvas: c, ctx: c.getContext('2d'), tex: t, redraw: (...a) => { draw(api.ctx, w, h, ...a); t.needsUpdate = true } }
    api.redraw(); return api
  }
  const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  const animators = []
  const WOOD = 0xb08a5e, STEEL = 0x9aa4ab, DARK = 0x22272e, BENCH = 0xe9ecec, EPOXY = 0x2d3438

  // ------------------------------------------------------------------ sala
  const W = 24, D = 16
  { // suelo de vinilo de laboratorio, con baldosas
    const ft = canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#c9d2d0'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const v = 196 + ((i * 7 + j * 13) % 9); g.fillStyle = `rgb(${v - 6},${v + 2},${v})`; g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62) }
      for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(80,90,90,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2) }
    })
    ft.tex.wrapS = ft.tex.wrapT = THREE.RepeatWrapping; ft.tex.repeat.set(W / 8, D / 8)
    const f = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: ft.tex, roughness: 0.55 }))
    f.rotation.x = -Math.PI / 2; f.position.set(W / 2, 0, D / 2); f.receiveShadow = true; scene.add(f)
    // línea de seguridad amarilla alrededor del puesto de registro
    for (const [x, z, w, d] of [[8.6, 10.2, 6.8, 0.06], [8.6, 15.4, 6.8, 0.06], [8.6, 10.2, 0.06, 5.2], [15.4, 10.2, 0.06, 5.26]]) box(x + w / 2, 0.002, z + d / 2, w, 0.004, d, 0xf2c230, { shadow: false, r: 0.6 })
  }
  // paredes: norte y oeste altas; este y sur bajas para ver dentro
  const WALL = 0xdfe5e4
  box(W / 2, 0, -0.1, W + 0.4, 3.2, 0.2, WALL, { r: 0.9 })
  box(-0.1, 0, D / 2, 0.2, 3.2, D, WALL, { r: 0.9 })
  box(W + 0.1, 0, D / 2, 0.2, 1.0, D, WALL, { r: 0.9 })
  box(7, 0, D + 0.1, 14, 1.0, 0.2, WALL, { r: 0.9 }); box(20.5, 0, D + 0.1, 7.4, 1.0, 0.2, WALL, { r: 0.9 }) // puerta en x 14–16.8
  box(W / 2, 3.05, 0.05, W, 0.15, 0.12, 0x3a6f7f, { r: 0.6 }) // remate
  box(W / 2, 0, 0.02, W, 0.12, 0.06, 0x5e6b70) ; box(0.02, 0, D / 2, 0.06, 0.12, D, 0x5e6b70) // rodapié
  function sign(text, x, y, z, ry = 0, col = '#5fe3ff', w = 2.2) {
    const c = canvasTex(512, 96, (g, Wd, H) => { g.fillStyle = '#0b1117'; g.fillRect(0, 0, Wd, H); g.strokeStyle = col; g.lineWidth = 4; g.strokeRect(4, 4, Wd - 8, H - 8); g.fillStyle = col; g.font = '600 44px "Oxanium","IBM Plex Mono",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, Wd / 2, H / 2 + 2) })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 96 / 512), new THREE.MeshBasicMaterial({ map: c.tex })); p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); return p
  }
  sign('LABORATORIO · EQUIPO FULL', 3.4, 2.8, 0.03, 0, '#5fe3ff', 2.4)
  sign('ZONA DE MOSCAS', 17.2, 2.55, 0.03, 0, '#ffb547', 2.0)
  // luces de techo (paneles que brillan + luces puntuales)
  for (const [x, z] of [[4, 4], [12, 4], [20, 4], [4, 12], [12, 12], [20, 12]]) {
    const p = new THREE.PointLight(0xeef6ff, 9, 13, 1.6); p.position.set(x, 3.4, z); scene.add(p); LUCES.push(p)
  }

  // ------------------------------------------------------------------ mobiliario
  function bench(x, z, w, d, ry = 0, o = {}) { // mesa de laboratorio con tablero negro de resina y armarios
    const g = grp(x, z, ry)
    box(0, 0.88, 0, w, 0.04, d, EPOXY, { parent: g, r: 0.35 })
    box(0, 0, 0, w - 0.04, 0.88, d - 0.06, o.cab ?? 0xd9dfe0, { parent: g, r: 0.7 })
    for (let k = 0; k < Math.floor(w / 0.6); k++) { const cx = -w / 2 + 0.3 + k * 0.6; box(cx, 0.1, d / 2 - 0.02, 0.56, 0.7, 0.01, 0xcfd6d8, { parent: g, shadow: false }); box(cx, 0.68, d / 2 + 0.005, 0.18, 0.02, 0.02, STEEL, { parent: g, m: 0.8, r: 0.3 }) }
    box(0, 0.02, d / 2 - 0.06, w - 0.06, 0.08, 0.02, 0x3a4248, { parent: g, shadow: false })
    if (o.shelf) { for (const s of [-1, 1]) box(s * (w / 2 - 0.05), 0.92, -d / 2 + 0.1, 0.04, 0.8, 0.04, STEEL, { parent: g, m: 0.8 }); box(0, 1.55, -d / 2 + 0.15, w - 0.1, 0.03, 0.28, 0xe8eded, { parent: g }) }
    return g
  }
  function desk(x, z, w, d, ry = 0) {
    const g = grp(x, z, ry)
    box(0, 0.72, 0, w, 0.05, d, WOOD, { parent: g, r: 0.5, round: true })
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0.05, 0.72, 0.05, DARK, { parent: g, m: 0.6, r: 0.4 })
    box(w / 2 - 0.25, 0.05, 0, 0.42, 0.62, d - 0.1, 0xd8dcdc, { parent: g, round: true })
    return g
  }
  function chair(x, z, ry, color = 0x222a33, stool = false) {
    const g = grp(x, z, ry)
    if (stool) { cyl(0, 0.62, 0, 0.2, 0.06, color, { parent: g, r: 0.5 }); cyl(0, 0.08, 0, 0.025, 0.54, STEEL, { parent: g, m: 0.8 }); cyl(0, 0.25, 0, 0.17, 0.02, STEEL, { parent: g, m: 0.8, geo: G.tor }) }
    else { box(0, 0.44, 0, 0.5, 0.08, 0.5, color, { parent: g, round: true }); box(0, 0.5, 0.23, 0.48, 0.6, 0.07, color, { parent: g, round: true }); cyl(0, 0.08, 0, 0.03, 0.36, 0x3a3f46, { parent: g, m: 0.8 }) }
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; box(Math.sin(a) * 0.18, 0.02, Math.cos(a) * 0.18, 0.05, 0.04, 0.36, 0x3a3f46, { parent: g, ry: a, m: 0.8 }); sph(Math.sin(a) * 0.34, 0.03, Math.cos(a) * 0.34, 0.03, 0x111111, { parent: g }) }
    return { x, z, ry, seatY: stool ? 0.68 : 0.5 }
  }
  function monitor(parent, x, y, z, w, tex, tilt = 0) {
    box(x, y, z + 0.05, 0.06, 0.2, 0.06, DARK, { parent, m: 0.6 }); box(x, y, z + 0.05, 0.24, 0.015, 0.18, DARK, { parent, m: 0.6 })
    box(x, y + 0.16, z, w, w * 0.6, 0.035, 0x0b0f14, { parent, r: 0.3 })
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, w * 0.56), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }))
    face.position.set(x, y + 0.16 + w * 0.3, z + 0.019); face.rotation.x = tilt; parent.add(face); return face
  }
  function bookshelf(x, z, w, ry, h = 2.2) {
    const g = grp(x, z, ry), d = 0.36
    box(0, 0, 0, w, h, 0.03, WOOD, { parent: g }); for (const s of [-1, 1]) box(s * w / 2, 0, d / 2, 0.04, h, d, WOOD, { parent: g })
    const cols = [0x2b4a7a, 0x8b1a1a, 0x2f6b4f, 0xd9b35a, 0x5a3e6b, 0xf2f2f2, 0x1f6fb2, 0xc2571a]
    for (let sh = 0; sh < 5; sh++) {
      const y = 0.06 + sh * (h - 0.1) / 5; box(0, y - 0.03, d / 2, w - 0.06, 0.03, d - 0.02, WOOD, { parent: g })
      let px = -w / 2 + 0.06
      while (px < w / 2 - 0.1) { const bw = 0.03 + rnd() * 0.05, bh = 0.24 + rnd() * 0.14, b = box(px + bw / 2, y, d / 2 + 0.02, bw, bh, 0.22, cols[(rnd() * cols.length) | 0], { parent: g, r: 0.7 }); if (rnd() < 0.08) b.rotation.z = 0.2; px += bw + 0.004 }
    }
    return g
  }
  function plant(x, z, s = 1) {
    cyl(x, 0, z, 0.22 * s, 0.4 * s, 0xd8d2c4, { r: 0.6 }); cyl(x, 0.38 * s, z, 0.2 * s, 0.03 * s, 0x3a2a1c, { r: 1 })
    const leaves = new THREE.Group(); leaves.position.set(x, 0.4 * s, z); scene.add(leaves)
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2 + rnd(), r = 0.16 * s; sph(Math.cos(a) * r, 0.3 * s + rnd() * 0.5 * s, Math.sin(a) * r, 0.2 * s, k % 2 ? 0x3f9a5b : 0x2c7a45, { parent: leaves, sx: 0.8, sy: 1.4, sz: 0.8 }) }
    const ph = rnd() * 6; animators.push(t => { leaves.rotation.z = Math.sin(t * 0.8 + ph) * 0.02 })
  }
  function poster(x, y, z, w, h, ry, draw) {
    const c = canvasTex(Math.round(512 * w / h), 512, draw)
    box(x, y - h / 2 - 0.02, z, w + 0.05, h + 0.05, 0.02, 0x222222, { ry, shadow: false })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: c.tex, roughness: 0.6 }))
    p.position.set(x + Math.sin(ry) * 0.012, y, z + Math.cos(ry) * 0.012); p.rotation.y = ry; scene.add(p)
  }
  // vial de moscas (cristal, comida amarilla, tapón de espuma); instanciado para muchos
  const vialGlass = new THREE.CylinderGeometry(0.0125, 0.0125, 0.095, 14), vialFood = new THREE.CylinderGeometry(0.0118, 0.0118, 0.025, 12), vialPlug = new THREE.CylinderGeometry(0.0128, 0.0128, 0.018, 10)
  const vialMats = [mat(0xdfeff2, { r: 0.05, o: 0.35 }), mat(0xe8c24a, { r: 0.7 }), mat(0xf0e6cf, { r: 1 })]
  function vialRack(x, y, z, nx, nz, ry = 0, parent = scene) {
    const g = grp(x, z, ry, parent, y)
    box(0, 0, 0, nx * 0.03 + 0.02, 0.03, nz * 0.03 + 0.02, 0x3a78c2, { parent: g, r: 0.6 })
    const n = nx * nz, I = [new THREE.InstancedMesh(vialGlass, vialMats[0], n), new THREE.InstancedMesh(vialFood, vialMats[1], n), new THREE.InstancedMesh(vialPlug, vialMats[2], n)]
    const m4 = new THREE.Matrix4(); let k = 0
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++, k++) {
      const vx = (i - (nx - 1) / 2) * 0.03, vz = (j - (nz - 1) / 2) * 0.03
      m4.makeTranslation(vx, 0.0475 + 0.01, vz); I[0].setMatrixAt(k, m4)
      m4.makeTranslation(vx, 0.0125 + 0.012, vz); I[1].setMatrixAt(k, m4)
      m4.makeTranslation(vx, 0.105 + 0.006, vz); I[2].setMatrixAt(k, m4)
    }
    I.forEach(im => { im.castShadow = true; g.add(im) }); return g
  }
  // mosca (Drosophila): tórax, abdomen con bandas, ojos rojos, alas que aletean
  const flyGeo = { th: new THREE.SphereGeometry(1, 14, 10), ab: new THREE.SphereGeometry(1, 14, 10), eye: new THREE.SphereGeometry(1, 10, 8), wing: new THREE.CircleGeometry(1, 12) }
  const flyMats = { th: mat(0x9a7442, { r: 0.6 }), ab: mat(0x6b4a24, { r: 0.55 }), eye: mat(0xb3121e, { r: 0.35, e: 0x3a0005, ei: 0.4 }), wing: new THREE.MeshStandardMaterial({ color: 0xd8e8ef, transparent: true, opacity: 0.45, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false }) }
  function makeFly(s = 1) {
    const f = new THREE.Group(); f.scale.setScalar(s)
    const th = new THREE.Mesh(flyGeo.th, flyMats.th); th.scale.set(0.006, 0.0055, 0.0075); f.add(th)
    const ab = new THREE.Mesh(flyGeo.ab, flyMats.ab); ab.scale.set(0.0055, 0.005, 0.009); ab.position.set(0, -0.001, 0.009); f.add(ab)
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(flyGeo.eye, flyMats.eye); e.scale.setScalar(0.0032); e.position.set(sx * 0.0035, 0.0015, -0.0075); f.add(e) }
    const wings = [-1, 1].map(sx => { const p = new THREE.Group(); p.position.set(sx * 0.002, 0.004, 0.002); const w = new THREE.Mesh(flyGeo.wing, flyMats.wing); w.scale.set(0.004, 0.0105, 1); w.rotation.x = -Math.PI / 2; w.position.set(sx * 0.003, 0, 0.008); p.add(w); f.add(p); return p })
    f.userData.wings = wings; return f
  }

  // ------------------------------------------------------------------ PIZARRA (pared norte; pulsable)
  let notasCache = []
  const board = canvasTex(2048, 820, (g, w, h) => {
    g.fillStyle = '#f6f8f8'; g.fillRect(0, 0, w, h)
    g.fillStyle = '#0f3b44'; g.font = '700 64px "Oxanium","IBM Plex Mono",monospace'; g.fillText('PIZARRA DEL EQUIPO', 40, 80)
    g.fillStyle = '#6a7a80'; g.font = '500 30px "IBM Plex Mono",monospace'; g.fillText('Misión: la Full idéntica a una real, sin parches · pulsa para abrir el mapa', 40, 124)
    const ns = notasCache.slice(-24)
    if (!ns.length) { g.fillStyle = '#9aa7ab'; g.font = '500 44px "IBM Plex Mono",monospace'; g.fillText('(todavía sin notas)', 40, 260); return }
    ns.forEach((n, i) => {
      const cx = 40 + (i % 6) * 330, cy = 160 + Math.floor(i / 6) * 160, col = TIPO_COL[n.tipo] || '#9fb3bb'
      g.save(); g.translate(cx + 150, cy + 65); g.rotate(((i * 37) % 7 - 3) * 0.006); g.translate(-150, -65)
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(6, 8, 300, 130)
      g.fillStyle = n.tipo === 'descartada' ? '#e4e8e9' : '#fffdf3'; g.fillRect(0, 0, 300, 130)
      g.fillStyle = col; g.fillRect(0, 0, 300, 16)
      g.fillStyle = '#4b5a60'; g.font = '600 20px "IBM Plex Mono",monospace'; g.fillText(String(n.tipo || '').toUpperCase(), 12, 42)
      g.fillStyle = '#1d2624'; g.font = '600 25px "IBM Plex Sans",sans-serif'
      const words = String(n.titulo || '').split(' '); let line = '', y = 74
      for (const wd of words) { if (g.measureText(line + wd).width > 276) { g.fillText(line, 12, y); line = ''; y += 28; if (y > 125) break } line += wd + ' ' }
      if (y <= 125) g.fillText(line, 12, y)
      g.restore()
    })
  })
  const boardG = grp(12, 0.08, 0)
  box(0, 0.72, 0, 6.3, 2.06, 0.06, 0xb9c2c7, { parent: boardG, m: 0.5, r: 0.4 })
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 1.9), new THREE.MeshStandardMaterial({ map: board.tex, roughness: 0.35 }))
  boardFace.position.set(0, 1.75, 0.035); boardG.add(boardFace)
  box(0, 0.68, 0.1, 6.0, 0.04, 0.16, 0xb9c2c7, { parent: boardG, m: 0.5 }) // repisa de rotuladores
  ;['#c0392b', '#1f6fb2', '#2f7d3a', '#222'].forEach((c, i) => cyl(-2.4 + i * 0.16, 0.73, 0.1, 0.012, 0.12, new THREE.Color(c).getHex(), { parent: boardG, rz: Math.PI / 2 }))
  const boardGlow = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 2.3), new THREE.MeshBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0, depthWrite: false }))
  boardGlow.position.set(0, 1.75, 0.032); boardG.add(boardGlow)
  const BOARD_SPOTS = [9.1, 9.8, 10.5, 11.2, 11.9, 12.6, 13.3, 14.0, 14.7].map(x => ({ x, z: 2.1, ry: 0, stand: true }))

  // ------------------------------------------------------------------ DESPACHO DEL DIRECTOR (noroeste)
  const planTex = canvasTex(512, 300, (g, w, h) => {
    g.fillStyle = '#0d1520'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9a2ff'; g.font = '700 26px "Oxanium",monospace'; g.fillText('PLAN', 18, 36)
    g.font = '500 17px "IBM Plex Mono",monospace'; ['1 datos desde la fuente', '2 examen antes', '3 ajuste ≠ comprobación', '4 torneo A · B · C', '5 PDF → Tony'].forEach((s, i) => { g.fillStyle = i < 1 ? '#7fd18a' : '#cfe9f2'; g.fillText(s, 18, 80 + i * 40) })
  })
  { const d = desk(3.4, 2.4, 1.8, 0.85); monitor(d, -0.3, 0.77, -0.1, 0.62, planTex.tex); monitor(d, 0.45, 0.77, -0.05, 0.5, planTex.tex)
    box(0.55, 0.77, 0.2, 0.25, 0.02, 0.32, 0xf4f4ee, { parent: d }); cyl(-0.75, 0.77, 0.15, 0.04, 0.09, 0xffffff, { parent: d, r: 0.4 })
    bookshelf(1.2, 0.3, 1.6, 0); plant(5.6, 0.7, 1.1)
    // tabique de cristal con marco
    box(6.4, 0, 2.6, 0.06, 2.4, 5.0, mat(0xcfe7ef, { t: 0.9, r: 0.05, o: 0.3 }), { shadow: false })
    box(6.4, 2.38, 2.6, 0.1, 0.06, 5.0, STEEL, { m: 0.8 }); box(6.4, 0, 2.6, 0.1, 0.06, 5.0, STEEL, { m: 0.8 })
    poster(3.4, 1.9, 0.02, 1.4, 0.9, 0, (g, w, h) => { // lóbulo antenal
      g.fillStyle = '#0b1117'; g.fillRect(0, 0, w, h); g.fillStyle = '#5fe3ff'; g.font = '600 34px "Oxanium",monospace'; g.fillText('ANTENNAL LOBE', 30, 52)
      const r0 = () => rnd(); for (let k = 0; k < 52; k++) { const a = r0() * 6.28, rr = 40 + r0() * 160; g.beginPath(); g.arc(w / 2 + Math.cos(a) * rr * 1.3, 290 + Math.sin(a) * rr, 18 + r0() * 14, 0, 7); g.fillStyle = `hsla(${180 + r0() * 120},70%,${45 + r0() * 20}%,.75)`; g.fill() }
      g.strokeStyle = '#ffb547'; g.lineWidth = 4; g.beginPath(); for (let k = 0; k < 14; k++) { g.moveTo(w / 2, 290); const a = k / 14 * 6.28; g.lineTo(w / 2 + Math.cos(a) * 230, 290 + Math.sin(a) * 180) } g.stroke()
      g.fillStyle = '#ffb547'; g.font = '500 22px "IBM Plex Mono",monospace'; g.fillText('lLN2F · Full', 30, h - 24)
    })
  }
  const SEAT_DIRECTOR = chair(3.4, 3.25, 0, 0x2b2140)

  // ------------------------------------------------------------------ BIBLIOTECA DEL INVESTIGADOR (suroeste)
  const paperTex = canvasTex(512, 300, (g, w, h) => {
    g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = '700 20px Georgia,serif'; g.fillText('Barth-Maron et al. 2023', 20, 34)
    g.font = '400 13px Georgia,serif'; for (let i = 0; i < 15; i++) { g.fillStyle = '#555'; g.fillRect(20, 54 + i * 15, 300 + ((i * 53) % 150), 6) }
    g.strokeStyle = '#1f6fb2'; g.lineWidth = 2; g.strokeRect(340, 60, 150, 110); g.beginPath(); g.moveTo(345, 150); for (let x = 0; x < 140; x++) g.lineTo(345 + x, 150 - (x % 30 < 3 ? 70 : 40 + Math.sin(x * 0.3) * 3)); g.stroke()
    g.fillStyle = '#c0392b'; g.font = '600 12px "IBM Plex Mono",monospace'; g.fillText('Fig. 3C', 345, 188)
  })
  for (let k = 0; k < 4; k++) bookshelf(0.3, 9.6 + k * 1.55, 1.5, Math.PI / 2)
  { const d = desk(3.6, 14.4, 1.8, 0.85, Math.PI); monitor(d, 0, 0.77, -0.1, 0.65, paperTex.tex)
    for (let k = 0; k < 6; k++) box(-0.6 + (k % 2) * 0.05, 0.77 + k * 0.012, 0.1, 0.23, 0.012, 0.31, k % 2 ? 0xf4f4ee : 0xe9e5d6, { parent: d, ry: (k - 3) * 0.05 })
    cyl(0.7, 0.77, 0.2, 0.04, 0.09, 0x1f6fb2, { parent: d, r: 0.4 })
    plant(5.6, 15.2, 0.9)
    poster(0.03, 1.9, 12.0, 1.2, 0.8, Math.PI / 2, (g, w, h) => { g.fillStyle = '#f4efe2'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a1f1f'; g.font = 'italic 700 46px Georgia,serif'; g.fillText('Drosophila', 40, 90); g.font = 'italic 400 36px Georgia,serif'; g.fillText('melanogaster', 40, 140)
      g.save(); g.translate(w * 0.62, h * 0.62); g.fillStyle = '#9a7442'; g.beginPath(); g.ellipse(0, 0, 60, 46, 0, 0, 7); g.fill(); g.fillStyle = '#6b4a24'; g.beginPath(); g.ellipse(0, 95, 50, 80, 0, 0, 7); g.fill(); g.fillStyle = '#b3121e'; g.beginPath(); g.arc(-42, -38, 26, 0, 7); g.arc(42, -38, 26, 0, 7); g.fill(); g.fillStyle = 'rgba(200,220,230,.6)'; g.beginPath(); g.ellipse(-90, 80, 40, 120, 0.5, 0, 7); g.ellipse(90, 80, 40, 120, -0.5, 0, 7); g.fill(); g.restore() })
  }
  const SEAT_INVESTIGADOR = chair(3.6, 13.55, Math.PI, 0x1d2f45)

  // ------------------------------------------------------------------ MESA DEL LECTOR DE FIGURAS (oeste): mesa de luz, escáner y figura digitalizada
  const figTex = canvasTex(512, 300, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8e0de'; g.lineWidth = 1
    for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() } for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    g.strokeStyle = '#222'; g.lineWidth = 2.2; g.beginPath()
    for (let x = 20; x < w - 20; x++) { const s = (x - 60) / 60; let y = x < 60 ? 230 : 120 + 10 * Math.sin(x * 0.3) + 40 * Math.exp(-s * 3); if ([95, 140, 170, 185, 300, 360].some(q => Math.abs(q - x) < 2)) y = 40; x > 20 ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke()
    g.fillStyle = '#c0392b'; for (const x of [95, 140, 170, 185, 300, 360]) { g.beginPath(); g.arc(x, 40, 5, 0, 7); g.fill() }
    g.fillStyle = '#0f7d6c'; g.font = '600 15px "IBM Plex Mono",monospace'; g.fillText('px → mV · px → s', 20, 285)
  })
  { const d = desk(2.4, 6.4, 1.8, 0.85, 0); monitor(d, -0.35, 0.77, -0.12, 0.66, figTex.tex)
    const lb = box(0.45, 0.77, 0.05, 0.6, 0.04, 0.42, mat(0xf6fbff, { e: 0xe8f4ff, ei: 0.9 }), { parent: d }) // mesa de luz
    box(0.45, 0.815, 0.05, 0.42, 0.003, 0.3, 0xffffff, { parent: d, shadow: false }) // figura impresa sobre la luz
    for (let k = 0; k < 6; k++) box(0.3 + k * 0.05, 0.818, 0.05 + Math.sin(k) * 0.08, 0.012, 0.002, 0.012, 0xc0392b, { parent: d, shadow: false }) // marcas rojas de lectura
    box(-0.72, 0.77, 0.15, 0.32, 0.07, 0.44, 0x2b3035, { parent: d, round: true, m: 0.4 }) // escáner
    cyl(0.8, 0.77, 0.25, 0.008, 0.16, 0x222222, { parent: d, rz: Math.PI / 2 - 0.4 }) // lápiz
    poster(0.03, 1.75, 6.4, 1.0, 0.7, Math.PI / 2, (g, w, h) => { g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); g.moveTo(40, 40); g.lineTo(40, h - 40); g.lineTo(w - 30, h - 40); g.stroke()
      g.fillStyle = '#1f6fb2'; for (let k = 0; k < 12; k++) { g.beginPath(); g.arc(60 + k * 40, h - 70 - k * k * 2.2, 7, 0, 7); g.fill() } g.fillStyle = '#111'; g.font = '600 26px "IBM Plex Mono",monospace'; g.fillText('calibrar ejes antes de leer', 60, 34) })
  }
  const SEAT_LECTOR = chair(2.4, 7.25, 0, 0x1f3a2a)

  // ------------------------------------------------------------------ PUESTO DE REGISTRO DEL TÉCNICO (sur centro): mesa antivibración, jaula de Faraday, microscopio
  let TECH_SCREEN = null
  let MON = null, SIMS = null // MON: { real, modelo, etiqueta, resumen, hora } · SIMS: simulaciones del PC de Tony (sincronizar.py)
  // dibuja la traza real (Fig. 3C) y la última del modelo en un rectángulo
  function dibujaTraza(g, x0, y0, w, h, t) {
    g.fillStyle = '#050c11'; g.fillRect(x0, y0, w, h); g.strokeStyle = '#123039'; g.lineWidth = 1
    const X = s => x0 + 6 + (s + 0.5) / 8 * (w - 12), Y = v => y0 + 24 + (25 - v) / 85 * (h - 32)
    for (let v = 20; v >= -60; v -= 20) { g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x0 + w, Y(v)); g.stroke() }
    const linea = (pts, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([s, v], k) => { const x = X(s), y = Y(Math.max(-60, Math.min(25, v))); k ? g.lineTo(x, y) : g.moveTo(x, y) }); g.stroke() }
    g.font = '600 15px "IBM Plex Mono",monospace'
    if (MON && MON.real && MON.real.length) {
      linea(MON.real, 'rgba(207,233,242,.8)', 1.6); if (MON.modelo && MON.modelo.length) linea(MON.modelo, '#ffb547', 1.4)
      g.fillStyle = '#cfe9f2'; g.fillText('REAL (Fig. 3C)', x0 + 8, y0 + 17); g.fillStyle = '#ffb547'; g.fillText('MODELO · ' + (MON.hora || '').slice(5), x0 + 160, y0 + 17)
    } else { g.fillStyle = '#5d7a84'; g.fillText('Fig. 3C · sin traza del modelo todavía', x0 + 8, y0 + 17) }
    const sx = X(((t * 0.4) % 8) - 0.5); g.fillStyle = 'rgba(95,227,255,.16)'; g.fillRect(sx, y0 + 22, 2, h - 26)
  }
  const fmtSeg = s => s == null ? '—' : s < 60 ? s + ' s' : s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' h'
  const traceTex = canvasTex(1280, 720, (g, w, h, t = 0) => { // panel de simulaciones (en vivo) + última traza
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#08141b'); bg.addColorStop(1, '#040a0e'); g.fillStyle = bg; g.fillRect(0, 0, w, h)
    const S = SIMS || {}, pc = S.pc || {}, ec = S.en_curso || [], vivo = !!pc.conectado
    // cabecera
    g.fillStyle = '#0d2029'; g.fillRect(0, 0, w, 64)
    g.fillStyle = '#5fe3ff'; g.font = '700 30px "Oxanium","IBM Plex Mono",monospace'; g.fillText('SIMULACIONES · PC DE TONY', 24, 43)
    const pul = 0.55 + 0.45 * Math.sin(t * 4)
    g.fillStyle = vivo ? `rgba(46,230,140,${pul})` : '#ff5d5d'; g.beginPath(); g.arc(w - 300, 32, 11, 0, 7); g.fill()
    g.fillStyle = vivo ? '#9ff5c8' : '#ffb0b0'; g.font = '600 22px "IBM Plex Mono",monospace'; g.fillText(vivo ? 'CONECTADO' : (SIMS ? 'SIN CONEXIÓN' : 'SIN DATOS'), w - 278, 40)
    // cifras grandes
    const cif = [['EN MARCHA', ec.length, '#ffb547'], ['EN COLA', S.cola ?? 0, '#5fb8ff'], ['HECHAS HOY', S.hoy ?? 0, '#7fd18a'], ['TARDAN DE MEDIA', fmtSeg(S.media_seg), '#c9a2ff']]
    cif.forEach(([l, v, c], i) => { const x = 24 + i * 310; g.fillStyle = '#0b1a22'; g.fillRect(x, 80, 292, 104); g.fillStyle = c; g.fillRect(x, 80, 5, 104)
      g.font = '600 17px "IBM Plex Mono",monospace'; g.fillStyle = '#8fb0bb'; g.fillText(l, x + 20, 108); g.font = '700 50px "Oxanium","IBM Plex Mono",monospace'; g.fillStyle = c; g.fillText(String(v), x + 20, 166) })
    // núcleos del procesador
    const nuc = +pc.nucleos || 16, act = +pc.activos || 0
    g.font = '600 17px "IBM Plex Mono",monospace'; g.fillStyle = '#8fb0bb'; g.fillText(`NÚCLEOS DEL PROCESADOR · ${act} de ${nuc} simulando`, 24, 222)
    for (let k = 0; k < nuc; k++) { const x = 24 + k * 38, on = k < act; g.fillStyle = on ? `rgba(255,181,71,${0.6 + 0.4 * Math.sin(t * 6 + k)})` : '#13262f'; g.fillRect(x, 232, 30, 22) }
    // lista de simulaciones en marcha
    g.fillStyle = '#8fb0bb'; g.fillText('EN MARCHA AHORA', 24, 290)
    const media = S.media_seg || 600
    if (!ec.length) { g.font = '500 20px "IBM Plex Mono",monospace'; g.fillStyle = '#5d7a84'; g.fillText(vivo ? 'Ninguna: el PC espera a que el equipo pida simulaciones.' : 'El PC no está conectado: lo pedido espera en cola.', 24, 324) }
    ec.slice(0, 9).forEach((j, i) => { const y = 302 + i * 34, k = Math.min(1, (j.seg || 0) / Math.max(60, media))
      g.fillStyle = '#0b1a22'; g.fillRect(24, y, 700, 28); g.fillStyle = 'rgba(255,181,71,.35)'; g.fillRect(24, y, 700 * k, 28)
      g.fillStyle = 'rgba(255,255,255,.18)'; const bx = 24 + ((t * 120 + i * 50) % 700); g.fillRect(bx, y, 3, 28)
      g.font = '600 16px "IBM Plex Mono",monospace'; g.fillStyle = '#ffd9a0'; g.fillText((j.script || '').replace(/\.js$/, ''), 34, y + 20)
      g.fillStyle = '#cfe9f2'; g.font = '500 15px "IBM Plex Mono",monospace'; g.fillText((j.env || '').slice(0, 40), 200, y + 20)
      g.fillStyle = '#ffb547'; g.font = '600 16px "IBM Plex Mono",monospace'; g.textAlign = 'right'; g.fillText(fmtSeg(j.seg), 716, y + 20); g.textAlign = 'left' })
    if (ec.length > 9) { g.fillStyle = '#8fb0bb'; g.font = '500 16px "IBM Plex Mono",monospace'; g.fillText(`… y ${ec.length - 9} más`, 24, 622) }
    // últimas 24 h
    const ph = S.por_hora || [], mx = Math.max(1, ...ph)
    g.fillStyle = '#8fb0bb'; g.font = '600 17px "IBM Plex Mono",monospace'; g.fillText('TERMINADAS POR HORA · ÚLTIMAS 24 H', 760, 290)
    ph.forEach((n, i) => { const bh = n / mx * 120; g.fillStyle = i === 23 ? '#7fd18a' : 'rgba(127,209,138,.55)'; g.fillRect(760 + i * 20.5, 430 - bh, 16, bh) })
    g.strokeStyle = '#1d3a44'; g.beginPath(); g.moveTo(760, 431); g.lineTo(1256, 431); g.stroke()
    g.font = '500 14px "IBM Plex Mono",monospace'; g.fillStyle = '#5d7a84'; g.fillText('hace 24 h', 760, 450); g.textAlign = 'right'; g.fillText('ahora', 1256, 450); g.textAlign = 'left'
    // última traza
    dibujaTraza(g, 760, 470, 496, 230, t)
    // últimas terminadas (una línea)
    const r = (S.recientes || [])[0]
    g.font = '500 16px "IBM Plex Mono",monospace'; g.fillStyle = '#7fd18a'
    if (r) g.fillText(`Última terminada: ${r.hora} · ${fmtSeg(r.seg)} · ${r.cancelada ? 'cancelada' : r.codigo === 0 ? 'bien' : 'con error'}`, 24, 700)
  })
  { const g = grp(12, 12.9, Math.PI)
    // mesa antivibración (tablero de acero perforado + patas neumáticas)
    const tab = box(0, 0.78, 0, 1.6, 0.1, 1.1, 0x8d969c, { parent: g, m: 0.7, r: 0.35 })
    const holes = canvasTex(512, 352, (c, w, h) => { c.fillStyle = '#8d969c'; c.fillRect(0, 0, w, h); c.fillStyle = '#4a5156'; for (let i = 8; i < w; i += 16) for (let j = 8; j < h; j += 16) { c.beginPath(); c.arc(i, j, 3, 0, 7); c.fill() } })
    const top = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), new THREE.MeshStandardMaterial({ map: holes.tex, metalness: 0.6, roughness: 0.35 })); top.rotation.x = -Math.PI / 2; top.position.y = 0.881; g.add(top)
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { cyl(sx * 0.68, 0, sz * 0.43, 0.09, 0.78, 0x3a4248, { parent: g, m: 0.5, r: 0.4 }); cyl(sx * 0.68, 0.6, sz * 0.43, 0.1, 0.06, 0x1d2226, { parent: g }) }
    // jaula de Faraday (marco y malla)
    const meshTex = canvasTex(256, 256, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = 'rgba(190,200,205,.9)'; c.lineWidth = 2; for (let i = 0; i < w; i += 12) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke() } })
    meshTex.tex.wrapS = meshTex.tex.wrapT = THREE.RepeatWrapping; meshTex.tex.repeat.set(6, 4)
    const mm = new THREE.MeshStandardMaterial({ map: meshTex.tex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, metalness: 0.7, roughness: 0.4 })
    for (const [px, pz, ry, w] of [[0, -0.6, 0, 1.7], [-0.85, 0, Math.PI / 2, 1.2], [0.85, 0, Math.PI / 2, 1.2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), mm); p.position.set(px, 1.48, pz); p.rotation.y = ry; g.add(p) }
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.2), mm); roof.rotation.x = -Math.PI / 2; roof.position.set(0, 2.08, 0); g.add(roof)
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * 0.85, 0.88, sz * 0.6, 0.03, 1.2, 0.03, STEEL, { parent: g, m: 0.8 })
    // microscopio vertical
    const ms = grp(0, -0.05, Math.PI, g, 0.88)
    box(0, 0, 0.05, 0.36, 0.08, 0.42, 0x1f2428, { parent: ms, round: true, r: 0.3 })
    box(0, 0.08, 0.17, 0.12, 0.55, 0.14, 0x1f2428, { parent: ms, round: true, r: 0.3 })
    box(0, 0.24, -0.02, 0.26, 0.03, 0.22, 0x2b3035, { parent: ms, m: 0.4 }) // platina
    cyl(0, 0.3, -0.02, 0.06, 0.08, 0x9aa4ab, { parent: ms, m: 0.9, r: 0.2 }) // revólver
    for (let k = 0; k < 3; k++) cyl(Math.cos(k * 2.1) * 0.04, 0.24, -0.02 + Math.sin(k * 2.1) * 0.04, 0.014, 0.07, k ? 0xc8ccd0 : 0xd4af37, { parent: ms, m: 0.9, r: 0.2 })
    box(0, 0.6, 0.05, 0.14, 0.1, 0.26, 0x1f2428, { parent: ms, round: true })
    for (const sx of [-1, 1]) cyl(sx * 0.035, 0.64, -0.12, 0.018, 0.12, 0x111111, { parent: ms, rx: -0.6 })
    cyl(0, 0.68, 0.12, 0.035, 0.18, 0x2b3035, { parent: ms }); box(0, 0.86, 0.12, 0.1, 0.08, 0.1, 0x111111, { parent: ms }) // cámara
    for (const sx of [-1, 1]) cyl(sx * 0.19, 0.03, 0.1, 0.035, 0.03, 0xd0d4d8, { parent: ms, rz: Math.PI / 2, m: 0.8 }) // mandos de foco
    // la mosca montada bajo el objetivo (soporte + mosca)
    box(0, 0.255, -0.02, 0.06, 0.01, 0.04, 0xc0c4c8, { parent: ms, m: 0.6 }); const fm = makeFly(1.4); fm.position.set(0, 0.272, -0.02); fm.rotation.x = Math.PI; ms.add(fm)
    // micromanipuladores y pipeta
    for (const sx of [-1, 1]) { const mp = grp(sx * 0.5, 0.05, 0, g, 0.88); box(0, 0, 0, 0.12, 0.25, 0.18, 0x4a5258, { parent: mp, m: 0.5, round: true }); box(-sx * 0.08, 0.2, -0.05, 0.16, 0.05, 0.05, 0x6a7278, { parent: mp, m: 0.6 }); cyl(-sx * 0.2, 0.2, -0.06, 0.006, 0.28, mat(0xe0f0f5, { r: 0.05, o: 0.6 }), { parent: mp, rz: sx * 1.2 }) }
    // perfusión: botellas en soporte
    for (let k = 0; k < 3; k++) { cyl(-0.6 + k * 0.12, 1.75, 0.45, 0.04, 0.16, mat(0xcfe7ef, { r: 0.05, o: 0.45 }), { parent: g }); cyl(-0.6 + k * 0.12, 1.75, 0.45, 0.037, 0.09, k ? 0x9fd6ea : 0xffd2e0, { parent: g, o: 0.7 }) }
    box(-0.48, 1.72, 0.45, 0.45, 0.02, 0.1, STEEL, { parent: g, m: 0.8 })
    // rack de electrónica: amplificador, digitalizador, estimulador (con LEDs)
    const rk = grp(1.15, 0, 0, g); box(0, 0, 0, 0.55, 1.5, 0.5, 0x1d2226, { parent: rk, round: true })
    const leds = []
    for (let k = 0; k < 4; k++) { box(0, 0.25 + k * 0.3, -0.255, 0.5, 0.24, 0.01, [0x2b3a4a, 0x3a3a3a, 0x24314a, 0x2b2b2b][k], { parent: rk, m: 0.4 })
      for (let q = 0; q < 4; q++) cyl(-0.17 + q * 0.09, 0.36 + k * 0.3, -0.27, 0.02, 0.02, 0xd0d4d8, { parent: rk, rx: Math.PI / 2, m: 0.8 })
      const l = sph(0.2, 0.33 + k * 0.3, -0.262, 0.012, 0x00ff88, { parent: rk, e: 0x00ff88, ei: 2 }); l.material = l.material.clone(); leds.push(l) }
    animators.push(t => leds.forEach((l, i) => { l.material.emissiveIntensity = (Math.sin(t * (3 + i) + i) > 0.2 || i === 0) ? 2.5 : 0.1 }))
    // monitor del registro (voltaje en vivo)
    const mon = grp(-1.15, 0.1, 0.3, g); box(0, 0, 0, 0.5, 0.88, 0.5, 0xd9dfe0, { parent: mon, round: true }); TECH_SCREEN = monitor(mon, 0, 0.88, 0, 1.05, traceTex.tex)
    let last = 0; animators.push(t => { if (t - last > 0.1) { last = t; traceTex.redraw(t) } })
  }
  const SEAT_TECNICO = chair(12, 11.85, Math.PI, 0x5a3a1a, true)

  // ------------------------------------------------------------------ BANCO DE PRUEBAS (noreste): servidores, osciloscopio, monitores con la puntuación
  const scoreTex = canvasTex(640, 360, (g, w, h, rows = []) => {
    g.fillStyle = '#0b1117'; g.fillRect(0, 0, w, h); g.fillStyle = '#5fe3ff'; g.font = '700 26px "Oxanium",monospace'; g.fillText('PUNTUACIÓN · FULL vs REAL', 18, 38)
    const r = rows.length ? rows : [['disparos', '7', '—'], ['1.er disparo', '0,18 s', '—'], ['último', '4,03 s', '—'], ['meseta', '−24,4 mV', '—'], ['tras disparo', '−0,3 mV', '—']]
    g.font = '500 19px "IBM Plex Mono",monospace'
    r.forEach((q, i) => { const y = 84 + i * 50; g.fillStyle = '#13303a'; g.fillRect(14, y - 28, w - 28, 40); g.fillStyle = '#cfe9f2'; g.fillText(q[0], 26, y); g.fillStyle = '#9fb3bb'; g.fillText('real ' + q[1], 250, y); g.fillStyle = q[2] === '✔' ? '#7fd18a' : q[2] === '✘' ? '#ff7a7a' : '#ffb547'; g.fillText(q[2], 560, y) })
  })
  const scopeTex = canvasTex(400, 260, (g, w, h, t = 0) => {
    g.fillStyle = '#04140f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#0f3b30'; for (let x = 0; x < w; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() } for (let y = 0; y < h; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
    g.strokeStyle = '#3cff9a'; g.lineWidth = 2.5; g.shadowColor = '#3cff9a'; g.shadowBlur = 8; g.beginPath()
    for (let x = 0; x < w; x++) { const p = (x + t * 120) % 130; const y = h / 2 + (p < 6 ? -90 + p * 15 : Math.sin(x * 0.12 + t * 4) * 6 + 20 * Math.exp(-p / 40)); x ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke(); g.shadowBlur = 0
  })
  { const b = bench(20.5, 1.1, 3.4, 0.9, 0)
    const sc = grp(-0.6, -0.05, 0, b, 0.92); box(0, 0, 0, 0.5, 0.3, 0.36, 0x2b3035, { parent: sc, round: true })
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.17), new THREE.MeshBasicMaterial({ map: scopeTex.tex, toneMapped: false })); scr.position.set(-0.08, 0.15, 0.181); sc.add(scr)
    for (let q = 0; q < 6; q++) cyl(0.12 + (q % 2) * 0.07, 0.07 + Math.floor(q / 2) * 0.07, 0.19, 0.016, 0.02, 0xd0d4d8, { parent: sc, rx: Math.PI / 2, m: 0.8 })
    monitor(b, 0.35, 0.92, -0.15, 0.7, scoreTex.tex); monitor(b, 1.15, 0.92, -0.1, 0.55, scopeTex.tex)
    let last = 0; animators.push(t => { if (t - last > 0.05) { last = t; scopeTex.redraw(t) } })
    // armarios de servidores contra la pared este
    const blinks = []
    for (let r = 0; r < 2; r++) { const sv = grp(23.45, 3.2 + r * 0.75, -Math.PI / 2); box(0, 0, 0, 0.62, 2.0, 0.7, 0x15191d, { parent: sv, round: true, m: 0.3 })
      for (let u = 0; u < 12; u++) { box(0, 0.12 + u * 0.15, 0.352, 0.56, 0.12, 0.01, 0x22282e, { parent: sv, m: 0.4 }); for (let q = 0; q < 3; q++) { const l = sph(-0.22 + q * 0.04, 0.18 + u * 0.15, 0.36, 0.008, 0x5fe3ff, { parent: sv, e: 0x5fe3ff, ei: 2 }); l.material = l.material.clone(); blinks.push(l) } } }
    animators.push(t => blinks.forEach((l, i) => { l.material.emissiveIntensity = Math.sin(t * (2 + (i % 7)) + i * 1.7) > 0.3 ? 3 : 0.15; l.material.emissive.setHex(i % 11 === 0 ? 0xffb547 : 0x5fe3ff) }))
  }
  const SEAT_BANCO = chair(20.4, 2.15, 0, 0x14323a)

  // ------------------------------------------------------------------ MESA DEL REVISOR (sureste)
  const reviewTex = canvasTex(512, 300, (g, w, h) => {
    g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = '700 20px "IBM Plex Sans",sans-serif'; g.fillText('Revisión · ¿parche o dato?', 18, 34)
    for (let i = 0; i < 12; i++) { g.fillStyle = '#666'; g.fillRect(18, 56 + i * 19, 280 + ((i * 71) % 170), 6) }
    g.strokeStyle = '#d0312d'; g.lineWidth = 3; g.beginPath(); g.ellipse(160, 117, 120, 16, 0, 0, 7); g.stroke(); g.fillStyle = '#d0312d'; g.font = '700 18px "IBM Plex Mono",monospace'; g.fillText('¿origen? ⚪', 300, 122)
    g.strokeStyle = '#2f7d3a'; g.beginPath(); g.moveTo(30, 230); g.lineTo(44, 244); g.lineTo(70, 214); g.stroke()
  })
  { const d = desk(20.5, 14.4, 1.9, 0.9, Math.PI); monitor(d, 0.2, 0.77, -0.1, 0.65, reviewTex.tex)
    for (let s = 0; s < 3; s++) for (let k = 0; k < 8; k++) box(-0.7 + s * 0.08, 0.77 + k * 0.012, 0.12 - s * 0.05, 0.23, 0.012, 0.31, k % 2 ? 0xf4f4ee : 0xe9e5d6, { parent: d, ry: (k - 4) * 0.03 + s * 0.2 })
    const lp = grp(0.75, 0.15, 0, d, 0.77); cyl(0, 0, 0, 0.08, 0.02, 0x2b3035, { parent: lp }); cyl(0, 0.02, 0, 0.012, 0.35, STEEL, { parent: lp, m: 0.8 })
    const ring = mesh(G.tor, mat(0xeeeeee, { e: 0xfff4d6, ei: 1.2 }), lp); ring.scale.setScalar(0.075); ring.position.set(0, 0.4, -0.08); ring.rotation.x = Math.PI / 2
    const lens = mesh(new THREE.CircleGeometry(0.07, 24), mat(0xdfeff6, { t: 0.95, r: 0.02, o: 0.3 }), lp); lens.position.set(0, 0.4, -0.08); lens.rotation.x = -Math.PI / 2
    cyl(-0.3, 0.77, 0.25, 0.006, 0.15, 0xd0312d, { parent: d, rz: Math.PI / 2 })
    bookshelf(23.7, 12.5, 1.5, -Math.PI / 2, 1.0); plant(22.9, 15.1, 0.9)
  }
  const SEAT_REVISOR = chair(20.5, 13.5, Math.PI, 0x3a1a2a)

  // ------------------------------------------------------------------ ZONA DE MOSCAS (norte, junto a la pizarra): incubadora, caja de población, lupa y CO2
  { // incubadora con puerta de cristal, luz interior y bandejas de viales
    const inc = grp(15.75, 0.45, 0); box(0, 0, 0, 1.0, 1.9, 0.75, 0xe8ecec, { parent: inc, round: true, r: 0.5 })
    box(0, 0.05, 0.38, 0.86, 1.7, 0.02, mat(0xbfe2ee, { t: 0.85, r: 0.05, o: 0.35 }), { parent: inc, shadow: false })
    const li = new THREE.PointLight(0xfff0c8, 1.6, 1.6); li.position.set(0, 1.6, 0.1); inc.add(li)
    for (let s = 0; s < 4; s++) { box(0, 0.25 + s * 0.4, 0.05, 0.86, 0.02, 0.6, 0xc8ced0, { parent: inc, m: 0.6 }); vialRack(-0.2, 0.27 + s * 0.4, 0.05, 8, 6, 0, inc); vialRack(0.2, 0.27 + s * 0.4, 0.05, 8, 6, 0, inc) }
    box(0.42, 1.5, 0.39, 0.06, 0.25, 0.02, 0x0b1117, { parent: inc }); sph(0.42, 1.68, 0.4, 0.012, 0x00ff88, { parent: inc, e: 0x00ff88, ei: 2 })
    const lab = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#0b1117'; g.fillRect(0, 0, w, h); g.fillStyle = '#7fd18a'; g.font = '600 34px "IBM Plex Mono",monospace'; g.fillText('25,0 °C', 30, 44) })
    const lp = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: lab.tex })); lp.position.set(0, 1.82, 0.385); inc.add(lp)
  }
  const FLY_BENCH = bench(17.55, 0.55, 2.2, 0.85, 0, { shelf: true })
  { // caja de población de moscas (metacrilato) con moscas volando
    const cage = grp(-0.65, 0, 0, FLY_BENCH, 0.92)
    const cw = 0.42, ch = 0.36
    box(0, 0, 0, cw, ch, cw, mat(0xd8eef5, { t: 0.9, r: 0.03, o: 0.22 }), { parent: cage, shadow: false })
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * cw / 2, 0, sz * cw / 2, 0.012, ch, 0.012, 0xcfd6d8, { parent: cage })
    cyl(0, 0.0, cw / 2 + 0.01, 0.08, 0.02, 0xf0e6cf, { parent: cage, rx: Math.PI / 2 }) // manga de tela
    cyl(0, 0, 0, 0.1, 0.02, 0xe8c24a, { parent: cage }) // placa de comida
    const flies = []
    for (let k = 0; k < 46; k++) { const f = makeFly(1.3); cage.add(f); flies.push({ f, a: rnd() * 6, b: rnd() * 6, c: rnd() * 6, s: 0.6 + rnd() * 1.4, rest: rnd() < 0.35 }) }
    animators.push(t => flies.forEach((q, i) => {
      if (q.rest) { // posadas en las paredes o en la comida, se limpian las patas
        const side = i % 5; q.f.position.set(side < 2 ? (side ? 1 : -1) * cw / 2 * 0.97 : Math.sin(q.a) * 0.15, side < 2 ? 0.05 + (q.b % 1) * 0.25 : 0.025, side < 2 ? Math.cos(q.c) * 0.15 : Math.cos(q.a) * 0.15)
        q.f.rotation.set(side < 2 ? 0 : 0, q.a + Math.sin(t * 2 + i) * 0.3, side < 2 ? (side ? -1 : 1) * Math.PI / 2 : 0); q.f.userData.wings.forEach((w, j) => w.rotation.y = (j ? -1 : 1) * 0.15)
        if (Math.sin(t * 0.3 + i * 1.3) > 0.97) q.rest = false
      } else {
        const tt = t * q.s, x = Math.sin(tt * 1.3 + q.a) * 0.17, y = 0.18 + Math.sin(tt * 0.9 + q.b) * 0.13, z = Math.sin(tt * 1.1 + q.c) * 0.17
        const nx = Math.sin((tt + 0.05) * 1.3 + q.a) * 0.17, nz = Math.sin((tt + 0.05) * 1.1 + q.c) * 0.17
        q.f.position.set(x, y, z); q.f.rotation.set(0, Math.atan2(-(nx - x), -(nz - z)), 0)
        const fl = Math.sin(t * 90 + i) * 0.9; q.f.userData.wings.forEach((w, j) => w.rotation.z = (j ? -1 : 1) * (0.4 + fl))
        if (Math.sin(t * 0.25 + i * 2.1) > 0.985) q.rest = true
      }
    }))
    // lupa estereoscópica con plataforma de CO2 y moscas dormidas
    const st = grp(0.35, 0.05, 0, FLY_BENCH, 0.92)
    box(0, 0, 0, 0.3, 0.04, 0.3, 0xe8ecec, { parent: st, round: true }); cyl(0, 0.04, 0.1, 0.02, 0.4, 0xe8ecec, { parent: st })
    box(0, 0.32, 0.02, 0.1, 0.12, 0.18, 0xe8ecec, { parent: st, round: true }); for (const sx of [-1, 1]) cyl(sx * 0.03, 0.42, 0.02, 0.015, 0.1, 0x222222, { parent: st, rx: 0.5 })
    box(0, 0.04, -0.02, 0.2, 0.012, 0.14, 0xffffff, { parent: st }) // almohadilla de CO2 (porosa)
    for (let k = 0; k < 9; k++) { const f = makeFly(1.3); f.position.set(-0.07 + rnd() * 0.14, 0.057, -0.08 + rnd() * 0.12); f.rotation.set(0, rnd() * 6, rnd() < 0.4 ? Math.PI : 0); st.add(f) }
    cyl(0.18, 0.04, -0.05, 0.012, 0.15, 0x6a7278, { parent: st, rz: Math.PI / 2 }); const pb = mesh(G.sph, mat(0xd2b48c, { r: 0.9 }), st); pb.scale.set(0.012, 0.012, 0.012); pb.position.set(-0.12, 0.06, 0.06) // pincel
    // gradillas de viales en la mesa y en la repisa
    vialRack(18.35, 0.92, 0.7, 8, 8)
    for (let k = 0; k < 3; k++) vialRack(16.75 + k * 0.8, 1.58, 0.28, 12, 6)
    // escapadas: dos moscas dando vueltas a la lámpara del techo
    const esc = [makeFly(2.2), makeFly(2.2)]; esc.forEach(f => scene.add(f))
    animators.push(t => esc.forEach((f, i) => { const a = t * (1.6 + i * 0.4) + i * 3; f.position.set(20 + Math.cos(a) * 0.5, 2.6 + Math.sin(t * 2 + i) * 0.15, 4 + Math.sin(a) * 0.5); f.rotation.y = -a; const fl = Math.sin(t * 95 + i) * 0.9; f.userData.wings.forEach((w, j) => w.rotation.z = (j ? -1 : 1) * (0.4 + fl)) }))
  }
  // otra mesa de moscas en la pared oeste-norte: cultivo y nevera
  { bench(7.85, 0.55, 1.9, 0.85, 0, { shelf: true }); for (let k = 0; k < 2; k++) vialRack(7.3 + k * 1.0, 0.92, 0.55, 10, 9)
    for (let k = 0; k < 3; k++) { cyl(7.68 + k * 0.12, 0.92, 0.45, 0.045, 0.14, mat(0xdfeff2, { r: 0.05, o: 0.35 })); cyl(7.68 + k * 0.12, 0.92, 0.45, 0.043, 0.04, 0xe8c24a) } // botellas de comida
    cyl(8.65, 0.92, 0.5, 0.06, 0.28, 0x3a78c2, { r: 0.4 }) // botella de CO2 pequeña
  }

  // ------------------------------------------------------------------ CAFÉ (sur, junto a la puerta)
  { const c = bench(7.4, 15.45, 2.2, 0.7, Math.PI)
    box(-0.6, 0.92, 0, 0.36, 0.45, 0.34, 0x1d2226, { parent: c, round: true, m: 0.4 }); cyl(-0.6, 0.98, -0.12, 0.04, 0.08, 0xffffff, { parent: c })
    for (let k = 0; k < 5; k++) cyl(0.1 + k * 0.11, 0.92, 0.05, 0.035, 0.09, [0xffffff, 0x5fe3ff, 0xffb547, 0xc9a2ff, 0xff7ac0][k], { parent: c, r: 0.4 })
    const steam = []; for (let k = 0; k < 6; k++) { const s = sph(7.9, 1.2, 15.2, 0.04, mat(0xffffff, { o: 0.25, basic: true }), { shadow: false }); steam.push(s) }
    animators.push(t => steam.forEach((s, i) => { const p = (t * 0.5 + i / 6) % 1; s.position.set(8.0 + Math.sin(t * 2 + i) * 0.03, 1.38 + p * 0.5, 15.45); s.scale.setScalar(0.03 + p * 0.06); s.material.opacity = 0.3 * (1 - p) }))
    plant(9.4, 15.3, 1.0)
  }
  const CAFE = [{ x: 6.8, z: 14.4, ry: Math.PI, stand: true }, { x: 7.5, z: 14.2, ry: Math.PI * 0.9, stand: true }, { x: 8.2, z: 14.4, ry: Math.PI * 1.1, stand: true }, { x: 6.4, z: 13.6, ry: Math.PI * 0.6, stand: true }, { x: 8.6, z: 13.6, ry: -Math.PI * 0.6, stand: true }, { x: 9.0, z: 14.3, ry: -Math.PI * 0.8, stand: true }, { x: 10.0, z: 14.4, ry: Math.PI, stand: true }, { x: 10.8, z: 14.2, ry: Math.PI * 0.9, stand: true }, { x: 11.6, z: 14.4, ry: Math.PI * 1.1, stand: true }]
  const DOOR = { x: 15.4, z: 15.2, ry: Math.PI, stand: true }

  // ------------------------------------------------------------------ AGENTES (mismas figuras que la oficina)
  // ------------------------------------------------------------------ MESAS DEL INGENIERO, EL BIÓLOGO Y EL MATEMÁTICO (zona central-norte)
  function pantalla(dibujo) { return canvasTex(512, 300, dibujo).tex }
  const texIng = pantalla((g, w, h) => { g.fillStyle = '#0b1117'; g.fillRect(0, 0, w, h); g.strokeStyle = '#33414d'; g.lineWidth = 1; g.beginPath(); g.moveTo(40, 260); g.lineTo(490, 260); g.moveTo(40, 260); g.lineTo(40, 60); g.stroke()
    g.lineWidth = 3; g.strokeStyle = '#ffd06b'; g.beginPath(); for (let x = 0; x <= 440; x += 4) { const y = 230 - 120 * Math.exp(-((x - 260) ** 2) / 9000) + 40 * Math.sin(x / 60); x ? g.lineTo(40 + x, y) : g.moveTo(40, y) } g.stroke()
    g.strokeStyle = '#5fb8ff'; g.beginPath(); g.moveTo(60, 250); g.lineTo(480, 90); g.stroke()
    g.strokeStyle = '#ff7ac0'; g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 220; k++) { const r = 70 * Math.exp(-k / 120), a = k / 9; const x = 300 + r * Math.cos(a) * 1.6, y = 160 + r * Math.sin(a); k ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke()
    g.fillStyle = '#cfe9f2'; g.font = '500 18px "IBM Plex Mono",monospace'; g.fillText('plano de fases · θ(V)', 40, 40); g.fillText('V', 470, 285) })
  const texBio = pantalla((g, w, h) => { g.fillStyle = '#05080a'; g.fillRect(0, 0, w, h); for (let k = 0; k < 40; k++) { g.fillStyle = `hsla(${120 + k * 3},70%,55%,.5)`; g.beginPath(); g.arc(256 + Math.cos(k) * k * 4, 150 + Math.sin(k * 1.7) * k * 2.5, 8 + (k % 5), 0, 7); g.fill() }
    g.strokeStyle = '#9be3b7'; g.lineWidth = 3; g.beginPath(); g.moveTo(256, 150); for (let k = 0; k < 60; k++) g.lineTo(256 + k * 3, 150 - Math.sin(k * 0.3) * 20 - k); g.stroke(); g.fillStyle = '#9be3b7'; g.font = '600 18px "IBM Plex Mono",monospace'; g.fillText('Na⁺ · K⁺ · Ca²⁺ · SK/BK', 20, 280) })
  const texMat = pantalla((g, w, h) => { g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d2624'; g.font = 'italic 24px Georgia,serif'; ['C dV/dt = −g(V−E) + I', 'dh/dt = (h∞(V) − h)/τ', 'P(cumple) = 0,95 ?', 'σ²/n · n = 30'].forEach((t, i) => g.fillText(t, 24, 50 + i * 60))
    g.strokeStyle = '#1f6fb2'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x < 160; x++) { const y = 240 - 60 * Math.exp(-((x - 80) ** 2) / 800); x ? g.lineTo(330 + x, y) : g.moveTo(330, y) } g.stroke() })
  const SEAT_EXTRA = {}
  ;[['modelador-b', 7.6, texIng, 0x2a3340], ['biologo', 16.0, texBio, 0x2f4f3f], ['matematico', 17.7, texMat, 0x24314a]].forEach(([k, x, tex, col]) => {
    const d = desk(x, 4.8, 1.4, 0.8, 0); monitor(d, -0.15, 0.77, -0.1, 0.6, tex)
    for (let q = 0; q < 4; q++) box(0.45, 0.77 + q * 0.012, 0.12, 0.22, 0.012, 0.3, q % 2 ? 0xf4f4ee : 0xe9e5d6, { parent: d, ry: (q - 2) * 0.06 })
    if (k === 'biologo') { cyl(-0.55, 0.77, 0.15, 0.05, 0.03, 0x2b3035, { parent: d }); cyl(-0.55, 0.8, 0.15, 0.012, 0.25, 0xe8ecec, { parent: d }); cyl(-0.55, 1.05, 0.12, 0.022, 0.1, 0x111111, { parent: d, rx: 0.6 }) } // microscopio pequeño
    if (k === 'modelador-b') { box(-0.5, 0.77, 0.1, 0.25, 0.08, 0.18, 0x3a4a5a, { parent: d, round: true }); for (let q = 0; q < 3; q++) sph(-0.58 + q * 0.07, 0.86, 0.2, 0.01, [0xff3b3b, 0x3cff9a, 0xffd06b][q], { parent: d, e: [0xff3b3b, 0x3cff9a, 0xffd06b][q], ei: 1.5 }) } // fuente de alimentación
    if (k === 'matematico') { box(-0.5, 0.77, 0.12, 0.3, 0.02, 0.22, 0xf4f4ee, { parent: d }); cyl(-0.45, 0.79, 0.12, 0.006, 0.14, 0xd4af37, { parent: d, rz: Math.PI / 2 }) } // cuaderno y lápiz
    SEAT_EXTRA[k] = chair(x, 5.6, 0, col) })
  const SEATS = { ...SEAT_EXTRA, 'modelador-c': SEAT_LECTOR, director: SEAT_DIRECTOR, documentalista: SEAT_INVESTIGADOR, 'modelador-a': SEAT_TECNICO, tecnico: SEAT_BANCO, revisor: SEAT_REVISOR }
  function textSprite(text, o) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true })); sp.renderOrder = 10
    sp.userData.set = (txt) => { const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); if (!txt) return
      const t = txt.length > 44 ? txt.slice(0, 43) + '…' : txt; let fs = 60
      do { g.font = `600 ${fs}px "IBM Plex Mono", Consolas, monospace`; fs -= 2 } while (g.measureText(t).width > c.width - 80 && fs > 26)
      const w = Math.min(c.width - 8, g.measureText(t).width + 56), x = (c.width - w) / 2
      g.fillStyle = o.bg; g.strokeStyle = o.border || 'transparent'; g.lineWidth = 6; g.beginPath(); g.roundRect(x, 20, w, 110, 26); g.fill(); if (o.border) g.stroke()
      g.fillStyle = o.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, c.width / 2, 77); tex.needsUpdate = true }
    sp.userData.set(text); sp.scale.set(o.size * 6.4, o.size, 1); return sp
  }
  const agents = {}
  EQUIPO.forEach((def, i) => {
    const fig = createFigure({ shirt: 0xf3f3f3, ...def.look, name: def.name })
    scene.add(fig.root)
    const label = textSprite(def.name, { size: 0.3, color: '#cfe9f2', bg: 'rgba(4,7,12,.6)' }); label.position.y = 2.15; fig.root.add(label)
    const bubble = textSprite('', { size: 0.4, color: '#cfe9f2', bg: 'rgba(8,17,26,.92)', border: def.color }); bubble.position.y = 2.5; bubble.visible = false; fig.root.add(bubble)
    const alert = textSprite('!', { size: 0.7, color: '#04070c', bg: '#ffb547', border: '#fff1d6' }); alert.scale.set(0.7, 0.7, 1); alert.position.y = 3.05; alert.visible = false; alert.userData.key = def.key; fig.root.add(alert)
    const a = agents[def.key] = { key: def.key, def, fig, root: fig.root, label, bubble, alert, x: 0, z: 0, ry: 0, pose: 'sit', sitY: 0.5, path: [], final: null, state: 'fuera', task: '', phase: rnd() * 6, walkT: 0, i, spot: null }
    place(a, SEATS[def.key])
  })
  const SPEED = 1.35
  function place(a, s) { a.x = s.x; a.z = s.z; a.ry = s.ry; a.pose = s.stand ? 'stand' : 'sit'; a.sitY = s.seatY ?? 0.5; a.final = null; a.spot = s }
  function access(s) { // punto de acceso (un paso delante del sitio, hacia el pasillo)
    return [s.x, s.z + (s.z < 8 ? 0.7 : -0.7)]
  }
  function goTo(a, s) {
    if (!s || a.spot === s) return
    const AISLE = 8, [ax, az] = access(s), [cx, cz] = a.spot ? access(a.spot) : [a.x, a.z]
    a.path = [[cx, cz], [cx, AISLE], [ax, AISLE], [ax, az]]; a.final = s; a.pose = 'walk'; a.spot = null
  }
  function targetFor(a) {
    if (apagado) return DOOR
    const e = a.state
    if (e === 'reunion') return BOARD_SPOTS[a.i]
    if (e === 'descanso') return CAFE[a.i]
    if (e === 'fuera') return SEATS[a.key]
    return SEATS[a.key]
  }
  function animateAgent(a, t, dt) {
    const want = targetFor(a); if (want !== a.spot && want !== a.final) goTo(a, want)
    if (a.pose === 'walk') {
      if (a.path.length) { const [tx, tz] = a.path[0], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), sp = SPEED * dt; if (d > 0.01) a.tr = Math.atan2(-dx, -dz); if (d <= sp) { a.x = tx; a.z = tz; a.path.shift() } else { a.x += dx / d * sp; a.z += dz / d * sp } }
      else if (a.final) place(a, a.final)
      a.walkT += dt * 6.2
    }
    if (a.pose !== 'walk') a.tr = a.ry
    let diff = ((a.tr ?? a.ry) - a.root.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI
    a.root.rotation.y += diff * Math.min(1, dt * 8); a.root.position.set(a.x, 0, a.z)
    const A = a.fig.arms, f = a.fig, walking = a.pose === 'walk', sitting = a.pose === 'sit'
    f.props.cup.visible = false; f.props.papers.visible = false; f.props.tray.visible = false
    const e = a.state
    if (walking) { poseWalk(f, a.walkT); if (e === 'leyendo' || e === 'revisando') { f.props.papers.visible = true; setArm(A[0], 0.5, 1.2, -0.1) } }
    else if (sitting) {
      const work = e === 'pensando' || e === 'probando' || e === 'revisando' || e === 'leyendo'
      poseSit(f, a.sitY, work ? 0.12 : -0.06)
      if (e === 'probando' && a.key === 'modelador-a') { const k = Math.sin(t * 2.2 + a.phase) * 0.08; setArm(A[0], 1.0 + k, 0.6, -0.25); setArm(A[1], 1.0 - k, 0.6, 0.25) } // ajustando los micromanipuladores
      else if (e === 'leyendo' || e === 'revisando') { f.props.papers.visible = true; setArm(A[0], 0.85, 1.25, -0.1); setArm(A[1], 0.7 + Math.sin(t * 1.5) * 0.05, 0.9, 0.14) }
      else if (work) { const k = Math.sin(t * 13 + a.phase) * 0.06; setArm(A[0], 0.7 + k, 0.85, -0.14); setArm(A[1], 0.7 - k, 0.85, 0.14) }
      else { setArm(A[0], 0.3, 0.95, -0.1); setArm(A[1], 0.3, 0.95, 0.1) }
    } else {
      poseStand(f)
      if (e === 'reunion') { const talk = (Math.floor(t / 3) % 5) === a.i; if (talk) setArm(A[1], 1.4 + Math.sin(t * 3) * 0.2, 0.3, 0.1); else setArm(A[1], 0.05, 0.1, 0.06); setArm(A[0], 0.05, 0.1, -0.06) }
      else { const sp = (t + a.phase * 3) % 9, k = sp < 1.4 ? Math.sin(Math.PI * sp / 1.4) : 0; setArm(A[0], 0.03 * Math.sin(t + a.phase), 0.08, -0.06); setArm(A[1], 0.55 + k * 0.55, 1.45 + k * 0.55, 0.12 + k * 0.1); f.props.cup.visible = true }
    }
    f.tick(t, dt)
    f.head.rotation.x = sitting && e !== 'esperando' ? -0.15 : 0
    f.head.rotation.y = walking ? 0 : Math.sin(t * 0.35 + a.phase) * 0.3
    a.root.visible = !(apagado && a.spot === DOOR)
    a.bubble.visible = !!a.task && !walking && e !== 'fuera' && !apagado
    a.bubble.position.y = sitting ? 2.05 : 2.5; a.label.position.y = sitting ? 1.72 : 2.15
    a.alert.visible = !!a.duda; if (a.duda) { a.alert.position.y = (sitting ? 2.6 : 3.05) + Math.abs(Math.sin(t * 3)) * 0.12 }
  }

  // ------------------------------------------------------------------ estado desde los datos del equipo
  function setState(S) {
    const pu = S.puestos || {}
    apagado = !!(S.limite && S.limite.activo)
    const abiertas = (Array.isArray(S.dudas) ? S.dudas : []).filter(d => d.estado === 'abierta')
    for (const k in agents) { const a = agents[k], p = pu[k] || {}; a.state = p.estado || 'fuera'; a.task = p.tarea || ''; a.bubble.userData.set(a.task); a.root.visible = true; a.duda = abiertas.find(d => d.rol === k) || null }
    notasCache = Array.isArray(S.notas) ? S.notas : []; board.redraw()
    const rows = Array.isArray(S.puntuacion) ? S.puntuacion : []; scoreTex.redraw(rows)
    MON = S.monitor && S.monitor.real ? S.monitor : null; SIMS = S.sims || null
  }

  // ------------------------------------------------------------------ cámara e interacción
  let fly = null
  function flyTo(target, distance = 6) { const dir = camera.position.clone().sub(controls.target).normalize(); fly = { t0: performance.now(), from: { p: camera.position.clone(), t: controls.target.clone() }, to: { t: target.clone(), p: target.clone().add(dir.multiplyScalar(distance)).setY(Math.max(target.y + 2.2, 3)) } } }
  function focusAgent(k) { const a = agents[k]; if (a) flyTo(new THREE.Vector3(a.x, 1, a.z), 5) }
  function resetView() { fly = { t0: performance.now(), from: { p: camera.position.clone(), t: controls.target.clone() }, to: { p: HOME.pos.clone(), t: HOME.target.clone() } } }
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2()
  function pick(e) { const r = renderer.domElement.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera) }
  let down = null
  renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY } })
  renderer.domElement.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; pick(e)
    const al = ray.intersectObjects(Object.values(agents).filter(a => a.alert.visible).map(a => a.alert), false)[0]; if (al) return opts.onDuda?.(al.object.userData.key)
    if (ray.intersectObject(boardFace, false)[0]) return opts.onBoard?.()
    if (TECH_SCREEN && ray.intersectObject(TECH_SCREEN, false)[0]) opts.onMonitor?.() })
  renderer.domElement.addEventListener('pointermove', e => { pick(e); const h = !!ray.intersectObject(boardFace, false)[0], hm = !!(TECH_SCREEN && ray.intersectObject(TECH_SCREEN, false)[0]); renderer.domElement.style.cursor = h || hm ? 'pointer' : ''; boardGlow.material.opacity = h ? 0.18 : 0 })
  renderer.domElement.addEventListener('dblclick', e => { pick(e)
    const hit = ray.intersectObjects(Object.values(agents).map(a => a.root), true)[0]
    if (hit) { const k = Object.keys(agents).find(k => { let o = hit.object; while (o) { if (o === agents[k].root) return true; o = o.parent } return false }); if (k) { focusAgent(k); opts.onFocus?.(k) } }
    else { const fl = ray.intersectObjects(scene.children.filter(o => o.isMesh), false)[0]; if (fl) flyTo(fl.point.clone().setY(0.9), 4) } })

  function resize() { const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight; renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'; camera.aspect = w / h; camera.updateProjectionMatrix() }
  new ResizeObserver(resize).observe(container); resize()
  const clock = new THREE.Clock()
  function loop() {
    requestAnimationFrame(loop)
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime
    if (fly) { const k = Math.min(1, (performance.now() - fly.t0) / 900), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; camera.position.lerpVectors(fly.from.p, fly.to.p, e); controls.target.lerpVectors(fly.from.t, fly.to.t, e); if (k >= 1) fly = null }
    luzK += ((apagado ? 0.08 : 1) - luzK) * Math.min(1, dt * 1.5); hemi.intensity = 0.75 * luzK + 0.05; sun.intensity = 1.4 * luzK; LUCES.forEach(l => { l.intensity = 9 * luzK })
    for (const k in agents) animateAgent(agents[k], t, dt)
    animators.forEach(f => f(t, dt))
    controls.update(); renderer.render(scene, camera)
  }
  loop()
  return { setState, focusAgent, resetView, setAutoRotate: v => { controls.autoRotate = v }, agents }
}
