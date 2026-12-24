// Oficina 3D del equipo de Jarvis (Three.js). Solo dibujo: no gasta tokens.
// createOffice(contenedor) → { setAgents({ clave: { state, task } }), setJarvisTalking(bool),
//                              focusAgent(clave), resetView(), setAutoRotate(bool), agents }
// Estados: idle (sala de estar) · working / review (su mesa) · blocked (su mesa, mano levantada)
//          · meeting (sala de reuniones). Unidades: metros. x = este, z = sur.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createFigure, poseWalk, poseStand, poseSit, setArm } from './figura3d.js'
import { buildTradingRoom } from './salamercados3d.js'
import { montar as montarMia, rotulo as rotuloMio } from './oficina-mia.js'

// =========================================================================== CÓMO AMPLIAR
// · Agente nuevo SIN despacho propio: no hay que tocar nada. Si aparece en el Kanban un perfil
//   desconocido, entra por recepción con un aspecto generado y ocupa una mesa libre de la
//   «Zona de trabajo» (8 mesas). También se puede añadir aquí para darle un aspecto concreto.
// · Agente nuevo CON despacho propio: añádelo a AGENTS y crea su despacho en la sección
//   «despachos» con SEATS['su-clave'] = chair(...).
// · Muebles y salas: catálogo desk, chair, simpleChair, sofa, armchair, bookshelf, plant, lamp,
//   frame, whiteboard, monitor, rug, wall… y block() para que los personajes no los atraviesen.
// · Accesorios de ropa (look.extras): shirtFront, lapels, pin, hood, scarf, beret, glasses,
//   beard, longHair · look.tie = color de corbata · look.hairStyle = 'short' | 'normal'.
export const AGENTS = [
  { key: 'ceo', name: 'CEO', role: 'Dirige el equipo',
    look: { suit: 0x24314a, shirt: 0xf3f3f3, pants: 0x1b2333, hair: 0x2b2118, skin: 0xe7b893, accent: 0xe8c46b, tie: 0xe8c46b, extras: ['shirtFront', 'lapels', 'pin'] } },
  { key: 'programador', name: 'Programador', role: 'Código y webs',
    look: { suit: 0x2f6b4f, pants: 0x2a3340, hair: 0x141414, skin: 0xc99872, accent: 0x9be3b7, extras: ['hood'] } },
  { key: 'disenador', name: 'Diseñador', role: 'Identidad visual',
    look: { suit: 0x7a3e8a, shirt: 0xf5e6f7, pants: 0x3b3b45, hair: 0xc26a2c, skin: 0xf0c9a6, accent: 0xff7ac0, extras: ['shirtFront', 'beret', 'longHair'] } },
  { key: 'marketing', name: 'Marketing', role: 'Estrategia y ventas',
    look: { suit: 0xb84a3a, pants: 0x2f3542, hair: 0x3b2a1e, skin: 0xd9a77f, accent: 0xffd06b, extras: ['scarf', 'longHair'] } },
  { key: 'investigador', name: 'Investigador', role: 'Datos y mercado',
    look: { suit: 0x6b7a88, shirt: 0xdfe8ef, pants: 0x4a4436, hair: 0x9a9a9a, skin: 0xe2b48e, accent: 0xb8d8ff, hairStyle: 'short', extras: ['shirtFront', 'glasses', 'beard'] } },
  { key: 'abogado', name: 'Abogado', role: 'Normativa y contratos',
    look: { suit: 0x16181f, shirt: 0xf3f3f3, pants: 0x16181f, hair: 0x5b3b26, skin: 0xe9c09b, accent: 0xc0392b, tie: 0xc0392b, extras: ['shirtFront', 'lapels'] } },
  // El becario de Jarvis (subagente): trabaja en una mesa de la zona común cuando Jarvis le pasa algo de varios pasos.
  // Su estado no viene del Kanban sino de los encargos reales al becario (el puente los mira en state.db).
  { key: 'becario', name: 'Becario de Jarvis', role: 'Encargos de varios pasos', desk: 'comun',
    look: { suit: 0x4f7cac, shirt: 0xffffff, pants: 0xa8916a, shoes: 0x5a3b26, hair: 0x6b4423, skin: 0xf1c9a5, eyes: 0x3b6b8a, accent: 0x5fe3ff, hairStyle: 'normal', extras: ['shirtFront', 'lanyard'] } },
  // Sala de mercados (salamercados3d.js). Periodista, economista y revisor: estado por el Kanban.
  // Mauricio y su becario: estado real desde el perfil de Mauricio (el puente lo mira en su state.db).
  { key: 'periodista', name: 'Periodista', role: 'Noticias de los mercados', idlePool: 'mercados',
    look: { build: 'f', suit: 0x7a2e3a, shirt: 0xf5f0e6, pants: 0x2a2f3a, hair: 0x2b1a12, skin: 0xe9c09b, eyes: 0x4a3222, accent: 0xffd06b, extras: ['shirtFront', 'lapels', 'longHair'] } },
  { key: 'economista', name: 'Economista', role: 'Ideas de inversión', idlePool: 'mercados',
    look: { suit: 0xe8eef5, shirt: 0xffffff, pants: 0x3a4250, hair: 0x8a8a8a, skin: 0xe2b48e, accent: 0x3a4250, tie: 0x2b4a7a, hairStyle: 'short', extras: ['shirtFront', 'vest', 'glasses'] } },
  { key: 'revisor', name: 'Revisor', role: 'Revisa el trabajo de trading', idlePool: 'mercados',
    look: { suit: 0x5a4a3a, shirt: 0xf0ece4, pants: 0x3b3b45, hair: 0xbdbdbd, skin: 0xe7b893, accent: 0x8a6a3a, hairStyle: 'short', extras: ['shirtFront', 'cardigan', 'glasses', 'beard'] } },
  { key: 'mauricio', name: 'Mauricio', role: 'Trader: aprende de tus operaciones', idlePool: 'mauricio',
    look: { suit: 0xf6f6f4, shirt: 0xffffff, pants: 0x1b2333, hair: 0x1a1410, skin: 0xe0b48e, eyes: 0x3a2a1a, accent: 0xb3242c, tie: 0x8b1a1a, hairStyle: 'short', extras: ['shirtFront', 'suspenders'] } },
  { key: 'becario_mauricio', name: 'Becario de Mauricio', role: 'Encargos de Mauricio (y su café)', idlePool: 'mercados', coffee: true,
    look: { suit: 0xdfe7ef, shirt: 0xffffff, pants: 0x2f3542, shoes: 0x3a2a1e, hair: 0xd2a35a, skin: 0xf1c9a5, eyes: 0x3b6b8a, accent: 0xc9a227, tie: 0x3a4a6a, extras: ['shirtFront', 'lanyard'] } }
]
export const ROLES = Object.fromEntries(AGENTS.map(a => [a.key, a]))
export const ORDER = AGENTS.map(a => a.key)

// Aspecto automático y estable (siempre el mismo para la misma clave) para agentes futuros.
export function lookFor(key) {
  let h = 2166136261; for (const ch of key) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 }
  const pick = (arr, salt) => arr[(((h >>> salt) ^ Math.imul(h, salt + 3)) >>> 0) % arr.length]
  const suits = [0x3a6ea5, 0x8a5a2b, 0x2c6e6e, 0x6b3fa0, 0x9a3b3b, 0x4a5d23, 0x2f4f6f, 0xa0522d, 0x445566]
  const skins = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xd9a77f]
  const hairs = [0x141414, 0x3b2a1e, 0x6b4423, 0xc26a2c, 0x9a9a9a, 0xe6c35c]
  const accents = [0xffd06b, 0x5fe3ff, 0xff7ac0, 0x9be3b7, 0xc9a2ff, 0xff8a5b]
  const styles = [['shirtFront', 'lapels'], ['hood'], ['scarf'], ['glasses', 'shirtFront'], ['beret'], ['shirtFront'], ['glasses', 'beard', 'shirtFront']]
  const extras = pick(styles, 7).slice()
  if ((h >>> 11) % 3 === 0) extras.push('longHair')
  const suit = pick(suits, 1)
  return { suit, shirt: 0xf3f3f3, pants: pick([0x2a3340, 0x1b2333, 0x3b3b45, 0x4a4436], 5), hair: pick(hairs, 3), skin: pick(skins, 9),
    accent: pick(accents, 13), tie: extras.includes('lapels') ? pick(accents, 17) : undefined, hairStyle: (h >>> 19) % 4 === 0 ? 'short' : 'normal', extras }
}

export function createOffice(container, opts = {}) {
  // ------------------------------------------------------------------ escena
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.3
  container.appendChild(renderer.domElement)
  renderer.domElement.style.display = 'block'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x04070c)
  scene.fog = new THREE.Fog(0x04070c, 70, 140)

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400)
  const HOME = { pos: new THREE.Vector3(64, 42, 70), target: new THREE.Vector3(30, 0, 22) }
  camera.position.copy(HOME.pos)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.copy(HOME.target)
  controls.enableDamping = true; controls.dampingFactor = 0.08
  controls.maxPolarAngle = 1.48; controls.minDistance = 3; controls.maxDistance = 115
  controls.screenSpacePanning = false
  controls.autoRotateSpeed = 0.35

  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2a3140, 0.85))
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.6)
  sun.position.set(44, 44, 6)
  sun.target.position.set(30, 0, 23)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 36, bottom: -36, near: 5, far: 140 })
  sun.shadow.bias = -0.0004
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun, sun.target)

  // ------------------------------------------------------------------ utilidades
  const MATS = new Map()
  function mat(color, o = {}) {
    const k = [color, o.r, o.m, o.e, o.ei, o.o, o.basic].join('|')
    if (!MATS.has(k)) {
      const p = { color, roughness: o.r ?? 0.8, metalness: o.m ?? 0, transparent: o.o != null && o.o < 1, opacity: o.o ?? 1 }
      if (o.e != null) { p.emissive = o.e; p.emissiveIntensity = o.ei ?? 1 }
      MATS.set(k, o.basic ? new THREE.MeshBasicMaterial({ color, transparent: p.transparent, opacity: p.opacity }) : new THREE.MeshStandardMaterial(p))
    }
    return MATS.get(k)
  }
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
    sph: new THREE.SphereGeometry(1, 20, 14)
  }
  function mesh(geo, m, parent = scene, shadow = true) {
    const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o
  }
  // caja con la base en y, centrada en (x, z)
  function box(x, y, z, w, h, d, color, o = {}) {
    const b = mesh(G.box, typeof color === 'object' ? color : mat(color, o), o.parent || scene, o.shadow !== false)
    b.scale.set(w, h, d); b.position.set(x, y + h / 2, z)
    if (o.ry) b.rotation.y = o.ry
    return b
  }
  function cyl(x, y, z, r, h, color, o = {}) {
    const c = mesh(o.geo || G.cyl, typeof color === 'object' ? color : mat(color, o), o.parent || scene, o.shadow !== false)
    c.scale.set(r, h, r); c.position.set(x, y + h / 2, z); return c
  }
  function sph(x, y, z, r, color, o = {}) {
    const s = mesh(G.sph, typeof color === 'object' ? color : mat(color, o), o.parent || scene, o.shadow !== false)
    s.scale.set(r * (o.sx || 1), r * (o.sy || 1), r * (o.sz || 1)); s.position.set(x, y, z); return s
  }
  // grupo colocado y girado (para muebles compuestos)
  function grp(x, z, ry = 0, parent = scene) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(g); return g }
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    const api = { canvas: c, ctx: c.getContext('2d'), tex: t, redraw: (...a) => { draw(api.ctx, w, h, ...a); t.needsUpdate = true } }
    api.redraw(); return api
  }
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  const animators = [] // funciones (t, dt) que animan detalles
  let meetingScreen = null
  const foosball = []

  // ------------------------------------------------------------------ navegación (rejilla de 0,5 m)
  const CELL = 0.5, NW = opts.mia?.salas?.length ? 180 : 116, NH = 92 // hasta z 46 (sala de mercados); más ancha si hay ala nueva (oficina-mia.js)
  const blocked = new Uint8Array(NW * NH)   // paredes + muebles: no se puede pisar
  const wallBlocked = new Uint8Array(NW * NH) // solo paredes: nunca se cruzan
  function block(x1, z1, x2, z2, isWall = false) {
    const a = Math.floor(Math.min(x1, x2) / CELL), b = Math.ceil(Math.max(x1, x2) / CELL)
    const c = Math.floor(Math.min(z1, z2) / CELL), d = Math.ceil(Math.max(z1, z2) / CELL)
    for (let i = Math.max(0, a); i < Math.min(NW, b); i++) for (let j = Math.max(0, c); j < Math.min(NH, d); j++) { blocked[j * NW + i] = 1; if (isWall) wallBlocked[j * NW + i] = 1 }
  }
  function blockRot(x, z, w, d, ry) { // huella de un mueble girado 0/90/180/270
    const q = Math.round(ry / (Math.PI / 2)) % 2 !== 0
    const hw = (q ? d : w) / 2, hd = (q ? w : d) / 2
    block(x - hw, z - hd, x + hw, z + hd)
  }
  const cellOf = (x, z) => [Math.max(0, Math.min(NW - 1, Math.floor(x / CELL))), Math.max(0, Math.min(NH - 1, Math.floor(z / CELL)))]
  // Casilla libre más cercana SIN cruzar paredes (se puede «salir» de un sofá o una silla,
  // pero nunca aparecer al otro lado de un tabique).
  function nearestFree(i, j) {
    const s0 = j * NW + i
    if (!blocked[s0]) return [i, j]
    const seen = new Uint8Array(NW * NH), q = [s0]; seen[s0] = 1
    for (let h = 0; h < q.length && h < 3000; h++) {
      const n = q[h], ci = n % NW, cj = (n / NW) | 0
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = ci + di, b = cj + dj
        if (a < 0 || b < 0 || a >= NW || b >= NH) continue
        const m = b * NW + a
        if (seen[m] || wallBlocked[m]) continue
        seen[m] = 1
        if (!blocked[m]) return [a, b]
        q.push(m)
      }
    }
    return [i, j]
  }
  function findPath(x1, z1, x2, z2) {
    const [si, sj] = nearestFree(...cellOf(x1, z1)), [ti, tj] = nearestFree(...cellOf(x2, z2))
    const start = sj * NW + si, goal = tj * NW + ti
    const prev = new Int32Array(NW * NH).fill(-1), dist = new Float32Array(NW * NH).fill(Infinity)
    dist[start] = 0
    const open = [start], inOpen = new Uint8Array(NW * NH); inOpen[start] = 1
    const h = n => Math.hypot((n % NW) - ti, Math.floor(n / NW) - tj)
    while (open.length) {
      let bi = 0
      for (let k = 1; k < open.length; k++) if (dist[open[k]] + h(open[k]) < dist[open[bi]] + h(open[bi])) bi = k
      const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop(); inOpen[cur] = 0
      if (cur === goal) break
      const ci = cur % NW, cj = Math.floor(cur / NW)
      for (const [di, dj, c] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]) {
        const ni = ci + di, nj = cj + dj
        if (ni < 0 || nj < 0 || ni >= NW || nj >= NH) continue
        const n = nj * NW + ni
        if (blocked[n]) continue
        if (di && dj && (blocked[cj * NW + ni] || blocked[nj * NW + ci])) continue // no cortar esquinas
        const nd = dist[cur] + c
        if (nd < dist[n]) { dist[n] = nd; prev[n] = cur; if (!inOpen[n]) { inOpen[n] = 1; open.push(n) } }
      }
    }
    if (prev[goal] === -1 && goal !== start) return null // sin camino: nunca atajar por las paredes
    const out = []; let n = goal
    while (n !== start && n !== -1) { out.unshift([(n % NW + 0.5) * CELL, (Math.floor(n / NW) + 0.5) * CELL]); n = prev[n] }
    // simplificar: quitar puntos intermedios alineados
    const simp = []
    for (let k = 0; k < out.length; k++) {
      const a = simp.at(-1), b = out[k], c = out[k + 1]
      if (a && c && Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-6) continue
      simp.push(b)
    }
    return simp
  }

  // ------------------------------------------------------------------ suelos y paredes
  const WALL_H = 2.7, T = 0.16
  box(22, -0.3, 15, 140, 0.3, 120, 0x070b11, { shadow: false }) // terreno exterior
  function floor(x1, z1, x2, z2, color, o = {}) {
    const f = box((x1 + x2) / 2, 0, (z1 + z2) / 2, x2 - x1, 0.02 + (o.lift || 0), z2 - z1, color, { r: o.r ?? 0.85, shadow: false })
    f.castShadow = false; return f
  }
  const wallSegments = [] // para la mosca: { minX, minZ, maxX, maxZ, kind: 'wall' | 'glass' | 'outer' }
  function wall(x1, z1, x2, z2, o = {}) { // segmento recto (horizontal o vertical) con huecos de puerta
    const horiz = z1 === z2, len = horiz ? x2 - x1 : z2 - z1
    const doors = (o.doors || []).slice().sort((a, b) => a[0] - b[0])
    let pos = 0
    const segs = []
    for (const [a, b] of doors) { if (a > pos) segs.push([pos, a]); pos = b }
    if (pos < len) segs.push([pos, len])
    const h = o.h ?? WALL_H
    for (const [a, b] of segs) {
      const L = b - a, cx = horiz ? x1 + (a + b) / 2 : x1, cz = horiz ? z1 : z1 + (a + b) / 2
      const w = horiz ? L : T, d = horiz ? T : L
      if (o.glass) {
        box(cx, 0, cz, w, 0.12, d, 0x1b2a35)                                                    // zócalo
        box(cx, 0.12, cz, w, h - 0.17, d, mat(0x9fdcff, { o: 0.16, r: 0.05, m: 0.2 }), { shadow: false })
        box(cx, h - 0.05, cz, w, 0.05, d, 0x2a3a47)                                             // perfil superior
        for (let p = a; p <= b + 0.01; p += Math.max(1.2, L / Math.ceil(L / 2.4))) {             // montantes
          box(horiz ? x1 + p : x1, 0, horiz ? z1 : z1 + p, horiz ? 0.05 : T + 0.02, h, horiz ? T + 0.02 : 0.05, 0x2a3a47)
        }
      } else if (o.windows) { // fachada en corte de maqueta: antepecho bajo con cristal corto encima
        box(cx, 0, cz, w, 0.85, d, o.color ?? 0x1d2a35)
        box(cx, 0.85, cz, w, 0.35, d, mat(0x1e4f7a, { o: 0.3, e: 0x0b2a44, ei: 0.5, r: 0.1 }), { shadow: false })
        box(cx, 1.2, cz, w, 0.04, d, 0x2a3a47)
        for (let p = a; p <= b + 0.01; p += 2) box(horiz ? x1 + p : x1, 0.85, horiz ? z1 : z1 + p, horiz ? 0.06 : T + 0.02, 0.35, horiz ? T + 0.02 : 0.06, 0x2a3a47)
      } else {
        box(cx, 0, cz, w, h, d, o.color ?? 0x24323e, { r: 0.9 })
      }
      block(cx - w / 2 - 0.05, cz - d / 2 - 0.05, cx + w / 2 + 0.05, cz + d / 2 + 0.05, true)
      wallSegments.push({ minX: cx - w / 2, minZ: cz - d / 2, maxX: cx + w / 2, maxZ: cz + d / 2, kind: o.glass ? 'glass' : (o.windows || (o.h ?? WALL_H) < 2) ? 'outer' : 'wall', top: o.windows ? 1.24 : h })
    }
  }
  // Planta (metros): recepción 0-8 · pasillo z 13-17 · despachos norte z 3-13 · sur z 17-27
  floor(0, 3, 56, 27, 0x182633)                                   // base
  floor(44, 3, 56, 27, 0x26313d, { lift: 0.003 })                // zona de trabajo (open space)
  floor(8, 13, 44, 17, 0x223241, { lift: 0.006 })                 // pasillo (hormigón pulido)
  floor(0, 8, 8, 22, 0x1f2c38, { lift: 0.006 })                   // recepción
  const WOOD = 0x6b4a32, WOOD_D = 0x3d2a1c, WOOD_L = 0xa7835b
  floor(8, 3, 18, 13, 0x4a3324, { lift: 0.003, r: 0.6 })          // CEO: parqué oscuro
  floor(18, 3, 26, 13, 0x1d2430, { lift: 0.003 })                 // programador: moqueta gris
  floor(26, 3, 34, 13, 0xd9d2c5, { lift: 0.003, r: 0.7 })         // diseñador: suelo claro
  floor(34, 3, 44, 13, 0x2a3442, { lift: 0.003 })                 // reuniones: moqueta
  floor(8, 17, 16, 27, 0x30353f, { lift: 0.003 })                 // marketing
  floor(16, 17, 24, 27, 0x5a4330, { lift: 0.003, r: 0.65 })       // investigador: madera
  floor(24, 17, 32, 27, 0x3a281b, { lift: 0.003, r: 0.55 })       // abogado: madera noble
  floor(32, 17, 44, 27, 0x2b3a3a, { lift: 0.003 })                // sala de estar: moqueta cálida
  floor(39, 17, 44, 21, 0xcfd4d6, { lift: 0.014, r: 0.4 })        // cocina: baldosa

  // paredes exteriores (con ventanas) y entrada
  wall(0, 3, 56, 3, { windows: true, doors: [[0, 8]] })
  wall(8, 3, 8, 13, { h: 1.2, color: 0x1d2a35 })
  wall(0, 8, 8, 8, { windows: true })
  wall(0, 22, 8, 22, { windows: true })
  wall(8, 17, 8, 27, { h: 1.2, color: 0x1d2a35 })
  wall(0, 27, 32, 27, { windows: true, doors: [[0, 8]] }) // de x 32 a 56 la pared sur es la de la sala de mercados
  wall(44, 3, 44, 13); wall(44, 17, 44, 27)                      // separa reuniones/estar de la zona de trabajo
  wall(56, 3, 56, 27, { windows: true, doors: opts.mia?.salas?.length ? [[10.6, 13.4]] : [] }) // con ala nueva, su puerta
  wall(0, 8, 0, 22, { windows: true, doors: [[5.5, 8.5]] })     // puerta principal
  // fachada al pasillo: cristal con puertas
  wall(8, 13, 44, 13, { glass: true, doors: [[4.2, 5.6], [13.2, 14.6], [21.2, 22.6], [29.5, 31.5]] })
  wall(8, 17, 44, 17, { glass: true, doors: [[3.2, 4.6], [11.2, 12.6], [19.2, 20.6], [26.5, 29.5]] })
  // tabiques entre despachos
  for (const x of [18, 26, 34]) wall(x, 3, x, 13)   // norte: CEO | programación | diseño | reuniones
  for (const x of [16, 24, 32]) wall(x, 17, x, 27)  // sur: marketing | investigación | legal | sala de estar

  // rótulos de puerta (vistos desde el pasillo)
  function sign(text, x, z, ry, color = '#5fe3ff') {
    if (opts.mia) [text, color] = rotuloMio(opts.mia, text, color)
    const c = canvasTex(512, 96, (g, w, h) => {
      g.fillStyle = '#0a1219'; g.fillRect(0, 0, w, h)
      g.strokeStyle = color; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8)
      g.fillStyle = color; g.font = '600 46px Oxanium, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(text, w / 2, h / 2 + 2)
    })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.36), new THREE.MeshBasicMaterial({ map: c.tex }))
    p.position.set(x, 2.3, z); p.rotation.y = ry; scene.add(p)
  }
  sign('CEO', 13, 13.1, 0); sign('PROGRAMACIÓN', 22, 13.1, 0); sign('DISEÑO', 30, 13.1, 0); sign('SALA DE REUNIONES', 39, 13.1, 0)
  sign('MARKETING', 12, 16.9, Math.PI); sign('INVESTIGACIÓN', 20, 16.9, Math.PI); sign('ASESORÍA LEGAL', 28, 16.9, Math.PI); sign('SALA DE ESTAR', 38, 16.9, Math.PI)

  // ------------------------------------------------------------------ catálogo de muebles
  function rug(x, z, w, d, color, ry = 0) { const r = box(x, 0.03, z, w, 0.012, d, color, { shadow: false, r: 1 }); r.rotation.y = ry; return r }
  function desk(x, z, w, d, ry, color = WOOD, o = {}) {
    const g = grp(x, z, ry)
    box(0, 0.72, 0, w, 0.05, d, color, { parent: g, r: 0.5 })
    if (o.panel) box(0, 0.05, d / 2 - 0.04, w - 0.1, 0.62, 0.04, color, { parent: g })
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0.05, 0.72, 0.05, o.legs ?? 0x2b2f36, { parent: g, m: 0.6, r: 0.4 })
    if (o.drawers) box(w / 2 - 0.25, 0.05, 0, 0.42, 0.62, d - 0.1, color, { parent: g })
    blockRot(x, z, w + 0.1, d + 0.1, ry)
    return g
  }
  function chair(x, z, ry, color = 0x222a33, o = {}) { // silla de oficina; devuelve el sitio para sentarse
    const g = grp(x, z, ry)
    box(0, 0.44, 0, 0.5, 0.08, 0.5, color, { parent: g })
    box(0, 0.5, 0.23, 0.48, o.tall ? 0.85 : 0.55, 0.07, color, { parent: g })
    cyl(0, 0.08, 0, 0.03, 0.36, 0x3a3f46, { parent: g, m: 0.8 })
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; box(Math.sin(a) * 0.18, 0.02, Math.cos(a) * 0.18, 0.05, 0.04, 0.36, 0x3a3f46, { parent: g, ry: a, m: 0.8 }) }
    if (o.arms) for (const s of [-1, 1]) box(s * 0.27, 0.6, 0, 0.05, 0.05, 0.4, color, { parent: g })
    return { x, z, ry, seatY: 0.5 }
  }
  function simpleChair(x, z, ry, color = WOOD) {
    const g = grp(x, z, ry)
    box(0, 0.44, 0, 0.44, 0.05, 0.44, color, { parent: g })
    box(0, 0.49, 0.2, 0.44, 0.45, 0.04, color, { parent: g })
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * 0.19, 0, sz * 0.19, 0.04, 0.44, 0.04, 0x2b2f36, { parent: g })
    return { x, z, ry, seatY: 0.49 }
  }
  function monitor(parent, x, y, z, w = 0.6, tex = null, ry = 0) {
    box(x, y, z + 0.05, 0.06, 0.18, 0.06, 0x2b2f36, { parent, m: 0.6 })
    box(x, y, z + 0.05, 0.22, 0.015, 0.16, 0x2b2f36, { parent, m: 0.6 })
    const scr = box(x, y + 0.16, z, w, w * 0.58, 0.035, 0x0b0f14, { parent, r: 0.3 })
    scr.rotation.y = ry
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.94, w * 0.54), tex ? new THREE.MeshBasicMaterial({ map: tex }) : mat(0x16232e, { e: 0x0b1820, ei: 1 }))
    face.position.set(x, y + 0.16 + w * 0.29, z - 0.019); face.rotation.y = Math.PI + ry; parent.add(face)
    return face
  }
  function plant(x, z, s = 1, pot = 0xd8d2c4) {
    cyl(x, 0, z, 0.22 * s, 0.4 * s, pot, { r: 0.6 })
    cyl(x, 0.38 * s, z, 0.2 * s, 0.03 * s, 0x3a2a1c, { r: 1 })                               // tierra
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * s, 0.035 * s, 0.75 * s, 10), mat(0x6b4a2e, { r: 0.9 }))
    trunk.position.set(x, 0.4 * s + 0.37 * s, z); trunk.castShadow = true; scene.add(trunk)       // tronco hasta la copa
    for (const [a, h] of [[0.6, 0.45], [2.4, 0.6], [4.3, 0.5]]) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.01 * s, 0.016 * s, 0.3 * s, 6), mat(0x6b4a2e, { r: 0.9 })); br.position.set(x + Math.cos(a) * 0.07 * s, 0.4 * s + h * s, z + Math.sin(a) * 0.07 * s); br.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); scene.add(br) } // ramas
    const leaves = new THREE.Group(); leaves.position.set(x, 0.4 * s, z); scene.add(leaves)
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2 + rnd(), r = 0.18 * s
      sph(Math.cos(a) * r, 0.35 * s + rnd() * 0.45 * s, Math.sin(a) * r, 0.22 * s, k % 2 ? 0x3f9a5b : 0x2c7a45, { parent: leaves, sx: 0.8, sy: 1.4, sz: 0.8 })
    }
    const ph = rnd() * 6; animators.push(t => { leaves.rotation.z = Math.sin(t * 0.8 + ph) * 0.02 })
    block(x - 0.3 * s, z - 0.3 * s, x + 0.3 * s, z + 0.3 * s)
  }
  function bookshelf(x, z, w, ry, h = 2.0, color = WOOD) {
    const g = grp(x, z, ry), d = 0.35
    box(0, 0, 0, w, h, 0.04, color, { parent: g }) // fondo
    for (const s of [-1, 1]) box(s * (w / 2 - 0.02), 0, d / 2, 0.04, h, d, color, { parent: g })
    const shelves = Math.round(h / 0.4)
    const books = new THREE.InstancedMesh(G.box, new THREE.MeshStandardMaterial({ roughness: 0.8 }), shelves * Math.ceil(w / 0.05))
    books.castShadow = true; let n = 0
    const tmp = new THREE.Object3D(), cols = [0xb84a3a, 0x3a6ea5, 0xe8c46b, 0x2f6b4f, 0x7a3e8a, 0xd9d2c5, 0x5a3b26, 0x224466]
    for (let s = 0; s < shelves; s++) {
      const y = s * (h / shelves)
      box(0, y, d / 2, w - 0.06, 0.03, d, color, { parent: g })
      let px = -w / 2 + 0.06
      while (px < w / 2 - 0.08 && n < books.count) {
        const bw = 0.03 + rnd() * 0.04, bh = 0.2 + rnd() * 0.12
        if (rnd() < 0.08) { px += 0.12; continue }
        tmp.position.set(px + bw / 2, y + 0.03 + bh / 2, d / 2 + 0.02); tmp.scale.set(bw, bh, 0.22); tmp.rotation.set(0, 0, rnd() < 0.06 ? 0.25 : 0); tmp.updateMatrix()
        books.setMatrixAt(n, tmp.matrix); books.setColorAt(n, new THREE.Color(cols[Math.floor(rnd() * cols.length)])); n++; px += bw + 0.004
      }
    }
    books.count = n; g.add(books)
    blockRot(x + Math.sin(ry) * d / 2, z + Math.cos(ry) * d / 2, w, d + 0.1, ry)
    return g
  }
  function sofa(x, z, w, ry, color, o = {}) { // devuelve los sitios para sentarse
    const g = grp(x, z, ry), d = 0.9
    box(0, 0.1, 0, w, 0.32, d, color, { parent: g, r: 0.95 })
    box(0, 0.1, d / 2 - 0.12, w, 0.8, 0.24, color, { parent: g, r: 0.95 })
    for (const s of [-1, 1]) box(s * (w / 2 - 0.1), 0.1, 0, 0.2, 0.55, d, color, { parent: g, r: 0.95 })
    const seats = Math.max(1, Math.round((w - 0.4) / 0.75))
    for (let k = 0; k < seats; k++) {
      const cx = -w / 2 + 0.2 + (k + 0.5) * (w - 0.4) / seats
      box(cx, 0.42, -0.06, (w - 0.4) / seats - 0.04, 0.12, d - 0.3, o.cushion ?? color, { parent: g, r: 1 })
      if (rnd() < 0.5) box(cx + 0.1, 0.5, 0.18, 0.32, 0.3, 0.1, o.pillow ?? 0xe8c46b, { parent: g, ry: 0.2, r: 1 })
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08), 0.06, 0.1, 0.06, 0x222222, { parent: g })
    blockRot(x, z, w, d, ry)
    const out = []
    for (let k = 0; k < seats; k++) {
      const lx = -w / 2 + 0.2 + (k + 0.5) * (w - 0.4) / seats, lz = -0.08
      const c = Math.cos(ry), s = Math.sin(ry)
      const sxw = x + lx * c + lz * s, szw = z - lx * s + lz * c
      out.push({ x: sxw, z: szw, ry, seatY: 0.48, ax: x + lx * c - 0.85 * s, az: z - lx * s - 0.85 * c })
    }
    return out
  }
  function armchair(x, z, ry, color) { return sofa(x, z, 1.0, ry, color)[0] }
  function lamp(x, z, color = 0xffd9a0, intensity = 6, dist = 7) {
    cyl(x, 0, z, 0.16, 0.03, 0x2b2f36, { m: 0.6 }); cyl(x, 0.03, z, 0.02, 1.5, 0x2b2f36, { m: 0.6 })
    const shade = cyl(x, 1.45, z, 0.2, 0.28, mat(0xf5e9d0, { e: color, ei: 0.8 }))
    shade.castShadow = false
    block(x - 0.2, z - 0.2, x + 0.2, z + 0.2)
  }
  function wallLight(x, z, color = 0xffd6a0, intensity = 10, dist = 9) {
    const l = new THREE.PointLight(color, intensity, dist, 2); l.position.set(x, 2.4, z); scene.add(l)
  }
  function frame(x, y, z, w, h, ry, draw) {
    const c = canvasTex(256, Math.round(256 * h / w), draw)
    box(x, y, z, w + 0.08, h + 0.08, 0.04, 0x1a1a1a, { ry, shadow: false })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: c.tex, roughness: 0.7 }))
    p.position.set(x + Math.sin(ry) * 0.025, y + h / 2 + 0.04, z + Math.cos(ry) * 0.025); p.rotation.y = ry; scene.add(p)
    return c
  }
  const tzFmt = {}
  function wallClock(x, y, z, ry, tz) {
    const g = grp(x, z, ry); g.position.y = y
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 32), mat(0xf2f2f2))
    face.rotation.x = Math.PI / 2; g.add(face)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.02, 8, 32), mat(0x222222, { m: 0.5 })); g.add(rim)
    const mk = (len, w, c) => { const p = new THREE.Group(); const b = new THREE.Mesh(G.box, mat(c)); b.scale.set(w, len, 0.01); b.position.y = len / 2; p.add(b); p.position.z = 0.03; g.add(p); return p }
    const hh = mk(0.13, 0.025, 0x111111), mm = mk(0.2, 0.016, 0x111111), ss = mk(0.21, 0.006, 0xc0392b)
    animators.push(() => {
      let d = new Date()
      if (tz) { const f = tzFmt[tz] ||= new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', minute: 'numeric', hour12: false })
        const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value])); const ms = d.getSeconds() * 1000 + d.getMilliseconds(); d = { getHours: () => +p.hour, getMinutes: () => +p.minute, getSeconds: () => Math.floor(ms / 1000), getMilliseconds: () => ms % 1000 } }
      const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = d.getHours() % 12 + m / 60
      ss.rotation.z = -s / 60 * Math.PI * 2; mm.rotation.z = -m / 60 * Math.PI * 2; hh.rotation.z = -h / 12 * Math.PI * 2
    })
  }
  function whiteboard(x, z, ry, w = 2.2, draw) {
    const c = canvasTex(512, 256, draw || ((g, W, H) => {
      g.fillStyle = '#f4f6f7'; g.fillRect(0, 0, W, H)
      g.strokeStyle = '#2b6cb0'; g.lineWidth = 5; g.beginPath(); g.moveTo(30, 200); g.lineTo(140, 150); g.lineTo(240, 170); g.lineTo(360, 80); g.lineTo(470, 50); g.stroke()
      g.fillStyle = '#c0392b'; g.font = 'bold 30px "Segoe UI", sans-serif'; g.fillText('Objetivos Q4', 30, 50)
      g.fillStyle = '#222'; g.font = '22px "Segoe UI", sans-serif'; ['✓ Proyecto beta', '• Clientes', '• Robótica'].forEach((s, i) => g.fillText(s, 300, 140 + i * 30))
    }))
    const g = grp(x, z, ry)
    box(0, 0.9, 0, w + 0.06, 1.16, 0.04, 0xbfc5ca, { parent: g, m: 0.4 })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.1), new THREE.MeshStandardMaterial({ map: c.tex, roughness: 0.4 }))
    p.position.set(0, 1.48, 0.025); g.add(p)
    return c
  }

  // ------------------------------------------------------------------ texturas animadas
  const codeTex = canvasTex(320, 184, (g, W, H, off = 0) => {
    g.fillStyle = '#0b1117'; g.fillRect(0, 0, W, H)
    const cols = ['#5fe3ff', '#9be3b7', '#ffd06b', '#ff7ac0', '#cfe9f2']
    for (let i = 0; i < 12; i++) {
      const y = 12 + i * 14, n = (i + off) % 17
      g.fillStyle = '#2a3a47'; g.fillRect(6, y - 7, 14, 8)
      let x = 26 + (n % 4) * 12
      for (let k = 0; k < 3 + (n % 4); k++) { const w = 12 + ((n * 7 + k * 13) % 50); g.fillStyle = cols[(n + k) % cols.length]; g.fillRect(x, y - 7, w, 7); x += w + 6 }
    }
  })
  const chartTex = canvasTex(320, 184, (g, W, H, t = 0) => {
    g.fillStyle = '#0d1520'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#ffd06b'; g.font = 'bold 16px "Segoe UI", sans-serif'; g.fillText('Captación · leads', 12, 22)
    for (let i = 0; i < 8; i++) { const h = 30 + i * 12 + Math.sin(t + i) * 10; g.fillStyle = i === 7 ? '#5fe3ff' : '#ffb547'; g.fillRect(16 + i * 36, H - 16 - h, 24, h) }
  })
  const designTex = canvasTex(320, 184, (g, W, H) => {
    g.fillStyle = '#f7f3ee'; g.fillRect(0, 0, W, H)
    ;['#ff5d8f', '#ffd166', '#5fe3ff', '#7fd1a8', '#7a3e8a'].forEach((c, i) => { g.fillStyle = c; g.fillRect(16 + i * 58, 120, 48, 46) })
    g.fillStyle = '#222'; g.font = 'bold 34px "Segoe UI", sans-serif'; g.fillText('ARS·WEB', 22, 70)
    g.strokeStyle = '#ff5d8f'; g.lineWidth = 4; g.beginPath(); g.arc(255, 60, 34, 0, 7); g.stroke()
  })
  const docTex = canvasTex(320, 184, (g, W, H) => {
    g.fillStyle = '#eef2f5'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#16181f'; g.font = 'bold 15px "Segoe UI", sans-serif'; g.fillText('AVISO LEGAL · art. 10 LSSI', 14, 26)
    g.fillStyle = '#8a95a0'; for (let i = 0; i < 9; i++) g.fillRect(14, 42 + i * 14, 180 + ((i * 37) % 110), 6)
  })
  const dataTex = canvasTex(320, 184, (g, W, H) => {
    g.fillStyle = '#0f1820'; g.fillRect(0, 0, W, H)
    g.strokeStyle = '#b8d8ff'; g.lineWidth = 2
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(70 + (i * 41) % 200, 60 + (i * 29) % 90, 6 + (i % 3) * 5, 0, 7); g.stroke() }
    g.fillStyle = '#7fd1a8'; g.font = '13px "IBM Plex Mono", monospace'; g.fillText('n = 427 · p < 0.05', 160, 170)
  })
  const ceoTex = canvasTex(320, 184, (g, W, H) => {
    g.fillStyle = '#101826'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#e8c46b'; g.font = 'bold 15px "Segoe UI", sans-serif'; g.fillText('Plan del equipo', 14, 24)
    ;['Investigar', 'Diseñar', 'Programar', 'Revisar'].forEach((s, i) => { g.fillStyle = '#26324a'; g.fillRect(14 + i * 76, 50, 68, 110); g.fillStyle = '#cfe9f2'; g.font = '12px "Segoe UI"'; g.fillText(s, 18 + i * 76, 66) })
  })
  let codeOff = 0, chartT = 0
  animators.push((t, dt) => {
    codeOff += dt * 6; if (agents.programador?.state !== 'idle' && Math.floor(codeOff) !== codeTex._last) { codeTex._last = Math.floor(codeOff); codeTex.redraw(codeTex._last) }
    chartT += dt; if (Math.floor(chartT * 4) !== chartTex._last) { chartTex._last = Math.floor(chartT * 4); chartTex.redraw(chartT * 1.5) }
  })

  // ------------------------------------------------------------------ despachos
  const SEATS = {}, IDLE = [], MEETING = []

  // CEO (8-18 × 3-13)
  rug(13, 7.5, 5, 3.6, 0x6b2f2f)
  { const g = desk(13, 6.2, 2.6, 1.1, 0, WOOD_D, { panel: true, drawers: true })
    monitor(g, -0.5, 0.77, -0.1, 0.62, ceoTex.tex); monitor(g, 0.4, 0.77, -0.1, 0.5)
    box(0.95, 0.77, 0.1, 0.08, 0.22, 0.08, 0xe8c46b, { parent: g, m: 0.8, r: 0.3 }) // trofeo
    box(-1.0, 0.77, 0.2, 0.25, 0.04, 0.3, 0x1a1a1a, { parent: g })                   // agenda
  }
  SEATS.ceo = chair(13, 5.3, Math.PI, 0x2a1d14, { tall: true, arms: true })
  simpleChair(12.3, 7.4, 0, 0x5a3b26); simpleChair(13.7, 7.4, 0, 0x5a3b26)
  bookshelf(10, 3.2, 2.2, 0, 2.2, WOOD_D); bookshelf(16, 3.2, 2.2, 0, 2.2, WOOD_D)
  whiteboard(8.2, 8.5, Math.PI / 2)
  IDLE.push(...sofa(15.8, 11.6, 2.2, 0, 0x3a2a22, { cushion: 0x4a352b })) // mira hacia el despacho
  plant(9, 12.2, 1.2); plant(17.3, 4.2, 0.9); lamp(17.2, 9.3)
  frame(13, 1.6, 3.12, 1.4, 0.9, 0, (g, W, H) => { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#1b2a44'); gr.addColorStop(1, '#e8c46b'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.beginPath(); g.arc(W * .7, H * .35, 18, 0, 7); g.fill() })
  { const globe = new THREE.Group(); globe.position.set(9.4, 0, 10.4); scene.add(globe)
    cyl(0, 0, 0, 0.2, 0.05, WOOD_D, { parent: globe }); cyl(0, 0.05, 0, 0.025, 0.7, 0xb08d57, { parent: globe, m: 0.7 })
    const ball = sph(0, 1.0, 0, 0.3, 0x2b6cb0, { parent: globe, r: 0.5 }); sph(0.05, 1.05, 0.2, 0.17, 0x3f9a5b, { parent: ball.parent, sx: 1.2 })
    animators.push(t => { ball.rotation.y = t * 0.3 }); block(9.1, 10.1, 9.7, 10.7) }
  wallLight(13, 8)

  // Programador (18-26 × 3-13)
  rug(22, 7, 3.4, 2.6, 0x1c3a2c)
  { const g = desk(22, 5.6, 2.4, 0.9, 0, 0x1c2128, { legs: 0x111111 })
    monitor(g, -0.68, 0.77, -0.05, 0.56, codeTex.tex, -0.35); monitor(g, 0, 0.77, -0.12, 0.62, codeTex.tex); monitor(g, 0.68, 0.77, -0.05, 0.56, codeTex.tex, 0.35)
    box(0, 0.77, 0.22, 0.48, 0.03, 0.16, 0x111111, { parent: g })                       // teclado mecánico
    for (let k = 0; k < 3; k++) cyl(-1.0 + k * 0.08, 0.77, 0.25, 0.03, 0.12, [0x3ee08f, 0xff5d5d, 0x5fe3ff][k], { parent: g }) // latas
    const kb = box(0, 0.8, 0.22, 0.46, 0.005, 0.14, mat(0x5fe3ff, { e: 0x5fe3ff, ei: 0.6 }), { parent: g, shadow: false })
    animators.push(t => { kb.material.emissiveIntensity = 0.35 + 0.3 * Math.sin(t * 2) })
  }
  SEATS.programador = chair(22, 4.75, Math.PI, 0x161616, { tall: true, arms: true })
  { // rack de servidores con LEDs
    box(25.4, 0, 3.6, 0.7, 2.0, 0.8, 0x14181e, { m: 0.4, r: 0.4 }); block(25, 3.2, 25.8, 4)
    const leds = []
    for (let r = 0; r < 8; r++) for (let k = 0; k < 4; k++) { const l = box(25.18 + k * 0.08, 0.3 + r * 0.2, 4.01, 0.03, 0.02, 0.01, mat(0x3ee08f, { e: 0x3ee08f, ei: 1.2 }).clone(), { shadow: false }); leds.push(l) }
    animators.push(t => leds.forEach((l, i) => { l.material.emissiveIntensity = Math.sin(t * (3 + i % 5) + i * 1.7) > 0.2 ? 1.6 : 0.1 }))
  }
  IDLE.push({ ...armchair(19.4, 11.4, Math.PI * 0.85, 0x3b2b55), seatY: 0.35 })
  sph(24.6, 0.28, 11.5, 0.5, 0xe25d3a, { sx: 1, sy: 0.6, sz: 1, r: 1 }); block(24.1, 11, 25.1, 12) // puf
  frame(20, 1.4, 12.88, 1.0, 1.4, Math.PI, (g, W, H) => { g.fillStyle = '#0b1117'; g.fillRect(0, 0, W, H); g.fillStyle = '#3ee08f'; g.font = 'bold 40px monospace'; g.fillText('</>', 70, 200); g.font = '16px monospace'; g.fillText('git push --force', 40, 260) })
  frame(24, 1.4, 12.88, 1.0, 1.4, Math.PI, (g, W, H) => { g.fillStyle = '#1a0f2e'; g.fillRect(0, 0, W, H); g.fillStyle = '#ff5d8f'; g.beginPath(); g.moveTo(128, 60); g.lineTo(200, 260); g.lineTo(56, 260); g.fill(); g.fillStyle = '#5fe3ff'; g.font = 'bold 22px monospace'; g.fillText('DEPLOY', 84, 310) })
  plant(18.6, 4, 0.8); lamp(25.4, 9.6, 0x9fdcff, 5)
  wallLight(22, 8, 0xbfe6ff, 8)

  // Diseñador (26-34 × 3-13)
  rug(30, 7.5, 3.4, 3.0, 0xf2c6d8)
  { const g = desk(30, 5.6, 2.2, 0.9, 0, 0xf2efe9, { legs: 0xd8d2c4 })
    monitor(g, -0.2, 0.77, -0.08, 0.72, designTex.tex)
    box(0.6, 0.77, 0.15, 0.38, 0.02, 0.26, 0x222222, { parent: g })                     // tableta
    for (let k = 0; k < 5; k++) cyl(-0.95 + k * 0.05, 0.77, 0.2, 0.012, 0.16, [0xff5d8f, 0xffd166, 0x5fe3ff, 0x7fd1a8, 0x7a3e8a][k], { parent: g })
  }
  SEATS.disenador = chair(30, 4.75, Math.PI, 0xf2efe9, { arms: true })
  { const g = grp(33, 9.5, -Math.PI / 2) // caballete con lienzo
    for (const s of [-1, 1]) box(s * 0.35, 0, 0.1, 0.04, 1.8, 0.04, WOOD_L, { parent: g, ry: s * 0.05 })
    box(0, 0, -0.3, 0.04, 1.7, 0.04, WOOD_L, { parent: g })
    const c = canvasTex(256, 200, (x, W, H) => { const gr = x.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#ffd166'); gr.addColorStop(.5, '#ff5d8f'); gr.addColorStop(1, '#5fe3ff'); x.fillStyle = gr; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.arc(170, 80, 40, 0, 7); x.fill() })
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.03), [mat(0xeeeeee), mat(0xeeeeee), mat(0xeeeeee), mat(0xeeeeee), new THREE.MeshStandardMaterial({ map: c.tex }), mat(0xeeeeee)])
    p.position.set(0, 1.25, 0.12); p.castShadow = true; g.add(p); block(32.6, 9.1, 33.4, 9.9) }
  { // muro de muestras de color
    const cols = [0xff5d8f, 0xffd166, 0x5fe3ff, 0x7fd1a8, 0x7a3e8a, 0xff8a5b, 0x3a6ea5, 0xf2c6d8, 0x2f6b4f, 0xe8c46b, 0xb84a3a, 0x9be3b7]
    cols.forEach((c, i) => box(26.12, 1.1 + Math.floor(i / 4) * 0.35, 8 + (i % 4) * 0.35, 0.02, 0.28, 0.28, c, { shadow: false }))
  }
  bookshelf(27.6, 12.8, 2.2, Math.PI, 1.2, 0xe8e2d6) // lejos de la puerta (x 29,2-30,6)
  IDLE.push({ ...armchair(32.6, 11.4, Math.PI * 0.9, 0xf29fc0) })
  plant(33.2, 4, 1.1, 0xf2c6d8); plant(26.8, 3.9, 0.7, 0xf2c6d8); lamp(27, 7.5, 0xffe2f0, 5)
  wallLight(30, 8, 0xfff0f6, 9)

  // Sala de reuniones (34-44 × 3-13)
  rug(39, 8, 7.5, 4.6, 0x223042)
  { const g = desk(39, 8, 5.6, 1.6, 0, 0x2a2420, { legs: 0x111111 })
    for (let k = 0; k < 4; k++) { cyl(-2 + k * 1.3, 0.77, 0, 0.05, 0.1, 0xd8d2c4, { parent: g }); box(-2.2 + k * 1.3, 0.77, 0.45, 0.22, 0.01, 0.3, 0xf4f4f4, { parent: g }) }
    { const l = new THREE.PointLight(0xffe6c0, 9, 8, 2); l.position.set(0, 2.4, 0); g.add(l) }
  }
  for (let k = 0; k < 5; k++) {
    const x = 36.6 + k * 1.2
    MEETING.push(chair(x, 6.75, Math.PI, 0x2c3e50)); MEETING.push(chair(x, 9.25, 0, 0x2c3e50))
  }
  MEETING.unshift(chair(36.0 - 0.2 - 0.35 - 0.45, 8, -Math.PI / 2, 0x1f2a36, { tall: true, arms: true })) // cabecera (CEO)
  { // pantalla grande de pared
    const scr = canvasTex(512, 288, (g, W, H, n = 0) => {
      g.fillStyle = '#05090e'; g.fillRect(0, 0, W, H)
      g.strokeStyle = '#5fe3ff'; g.lineWidth = 3; g.beginPath(); g.arc(90, 144, 50, 0, 7); g.stroke(); g.beginPath(); g.arc(90, 144, 30, 0.5, 4); g.stroke()
      g.fillStyle = '#cfe9f2'; g.font = '600 34px Oxanium, "Segoe UI"'; g.fillText('JARVIS · EQUIPO', 170, 120)
      g.fillStyle = '#6f8f9c'; g.font = '22px "IBM Plex Mono", monospace'; g.fillText(`tareas en marcha: ${n}`, 170, 165)
    })
    meetingScreen = scr
    box(43.86, 0.9, 8, 0.06, 1.25, 2.3, 0x0b0f14, { shadow: false })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.18), new THREE.MeshBasicMaterial({ map: scr.tex }))
    p.position.set(43.82, 1.53, 8); p.rotation.y = -Math.PI / 2; scene.add(p)
  }
  whiteboard(36.5, 3.25, 0, 2.4, (g, W, H) => {
    g.fillStyle = '#f4f6f7'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#2b6cb0'; g.font = 'bold 28px "Segoe UI"'; g.fillText('Roadmap', 24, 44)
    ;[['Beta', '#7fd1a8'], ['Web', '#ffd06b'], ['Robótica', '#5fe3ff']].forEach(([s, c], i) => { g.fillStyle = c; g.fillRect(24 + i * 160, 90, 140, 90); g.fillStyle = '#222'; g.font = '20px "Segoe UI"'; g.fillText(s, 32 + i * 160, 140) })
  })
  plant(43.3, 3.8, 1.0); plant(43.3, 12.2, 1.0); wallClock(34.12, 2.1, 8, Math.PI / 2)
  box(41.6, 0, 3.5, 1.2, 0.85, 0.5, 0x2a2420); box(41.3, 0.85, 3.5, 0.18, 0.28, 0.18, 0x111111, { m: 0.6 }); block(40.9, 3.2, 42.3, 3.9) // aparador y termo

  // Marketing (8-16 × 17-27)
  rug(12, 22.5, 3.4, 3, 0x6b2f2f)
  { const g = desk(12, 24.4, 2.2, 0.9, Math.PI, 0xf2f2f2, { legs: 0x888888 })
    monitor(g, -0.3, 0.77, -0.08, 0.6, chartTex.tex); monitor(g, 0.45, 0.77, -0.05, 0.42, chartTex.tex, 0.25)
    box(-0.9, 0.77, 0.2, 0.18, 0.18, 0.12, 0xffd06b, { parent: g })
  }
  SEATS.marketing = chair(12, 25.25, 0, 0xb84a3a, { arms: true })
  { const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.07), new THREE.MeshBasicMaterial({ map: chartTex.tex })) // pantalla de pared
    box(8.1, 1.0, 21.5, 0.06, 1.15, 2.0, 0x0b0f14, { shadow: false }); scr.position.set(8.15, 1.58, 21.5); scr.rotation.y = Math.PI / 2; scene.add(scr) }
  { const cork = canvasTex(256, 160, (g, W, H) => { g.fillStyle = '#b8895a'; g.fillRect(0, 0, W, H); ['#ffd06b', '#ff7ac0', '#9be3b7', '#5fe3ff', '#ffd06b', '#ff8a5b'].forEach((c, i) => { g.fillStyle = c; g.save(); g.translate(20 + (i % 3) * 80, 20 + Math.floor(i / 3) * 70); g.rotate((i % 2 ? -1 : 1) * 0.08); g.fillRect(0, 0, 60, 50); g.restore() }) })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ map: cork.tex })); p.position.set(14, 1.6, 26.88); p.rotation.y = Math.PI; scene.add(p) }
  box(15.3, 0, 18, 0.5, 1.1, 0.5, 0x1d1d1d); cyl(15.3, 1.1, 18, 0.12, 0.35, 0xe8c46b, { m: 0.9, r: 0.25 }); block(15, 17.7, 15.6, 18.3) // trofeo grande
  IDLE.push({ ...armchair(9.4, 18.6, Math.PI * 0.25, 0xffd06b) })
  plant(15.3, 26.2, 1.0); plant(8.8, 26.2, 0.8); lamp(15.2, 21, 0xffe0b0, 5)
  wallLight(12, 22, 0xffe0b0, 9)

  // Investigador (16-24 × 17-27)
  rug(20, 22.5, 3.2, 3, 0x2c3e50)
  { const g = desk(20, 24.4, 2.2, 0.9, Math.PI, WOOD, { drawers: true })
    monitor(g, 0, 0.77, -0.08, 0.6, dataTex.tex)
    for (let k = 0; k < 4; k++) box(-0.8, 0.77 + k * 0.03, 0.15, 0.3, 0.025, 0.22, k % 2 ? 0xf4f4f4 : 0xe9e4d8, { parent: g, ry: k * 0.1 })
    sph(0.85, 0.85, 0.15, 0.06, 0xb8d8ff, { parent: g, r: 0.1, m: 0.3 }) // lupa
  }
  SEATS.investigador = chair(20, 25.25, 0, 0x4a4436, { arms: true })
  bookshelf(16.2, 21, 3.6, Math.PI / 2, 2.4, WOOD); bookshelf(23.8, 21, 3.6, -Math.PI / 2, 2.4, WOOD)
  { const map = canvasTex(320, 200, (g, W, H) => { g.fillStyle = '#d9e6ea'; g.fillRect(0, 0, W, H); g.fillStyle = '#9fbfa0'; [[40, 40, 90, 60], [150, 50, 60, 90], [220, 30, 70, 50], [100, 120, 80, 50]].forEach(r => g.fillRect(...r)); g.fillStyle = '#c0392b'; [[80, 70], [175, 95], [250, 60], [130, 140]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill() }) })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshStandardMaterial({ map: map.tex })); p.position.set(20, 1.6, 26.88); p.rotation.y = Math.PI; scene.add(p) }
  IDLE.push({ ...armchair(22.4, 18.7, Math.PI * 1.8, 0x7a5634) }); lamp(16.9, 18.0, 0xffd9a0, 6)
  plant(23.3, 26.2, 0.8)
  wallLight(20, 22, 0xffd9a0, 8)

  // Abogado (24-32 × 17-27)
  rug(28, 22.5, 3.6, 3, 0x4a1f1f)
  { const g = desk(28, 24.3, 2.4, 1.0, Math.PI, WOOD_D, { panel: true, drawers: true })
    monitor(g, 0.3, 0.77, -0.1, 0.55, docTex.tex)
    box(-0.7, 0.77, 0.1, 0.4, 0.05, 0.3, 0x4a2a1a, { parent: g }); cyl(-0.3, 0.77, 0.2, 0.012, 0.14, 0x111111, { parent: g }) // carpeta y pluma
    box(-0.95, 0.77, -0.2, 0.12, 0.25, 0.12, 0x2e5d3a, { parent: g }) // lámpara de banquero
    const shd = box(-0.95, 1.02, -0.2, 0.28, 0.06, 0.14, mat(0x2e7d4a, { e: 0x2e7d4a, ei: 0.6 }), { parent: g, shadow: false })
  }
  SEATS.abogado = chair(28, 25.25, 0, 0x2a140c, { tall: true, arms: true })
  simpleChair(27.3, 22.6, Math.PI, 0x4a2a1a); simpleChair(28.7, 22.6, Math.PI, 0x4a2a1a)
  for (let k = 0; k < 3; k++) { box(24.5, 0, 18.2 + k * 0.62, 0.6, 1.3, 0.6, 0x59616b, { m: 0.5, r: 0.4 }); for (let d = 0; d < 3; d++) box(24.82, 0.2 + d * 0.4, 18.2 + k * 0.62, 0.02, 0.05, 0.2, 0xb8c0c8, { m: 0.8 }) }
  block(24.1, 17.8, 25, 20)
  bookshelf(31.8, 21.5, 3.2, -Math.PI / 2, 2.4, WOOD_D)
  { const sc = new THREE.Group(); sc.position.set(30.8, 0, 18.2); scene.add(sc) // balanza de la justicia
    box(0, 0, 0, 0.5, 0.9, 0.5, 0x1d1d1d, { parent: sc }); cyl(0, 0.9, 0, 0.02, 0.55, 0xd4b35c, { parent: sc, m: 0.9, r: 0.3 })
    const beam = new THREE.Group(); beam.position.y = 1.43; sc.add(beam)
    box(0, 0, 0, 0.5, 0.02, 0.02, 0xd4b35c, { parent: beam, m: 0.9, r: 0.3 })
    const pans = [-1, 1].map(s => { const p = new THREE.Group(); p.position.x = s * 0.24; beam.add(p); cyl(0, -0.2, 0, 0.08, 0.015, 0xd4b35c, { parent: p, m: 0.9, r: 0.3 }); return p })
    animators.push(t => { beam.rotation.z = Math.sin(t * 0.9) * 0.12; pans.forEach(p => { p.rotation.z = -beam.rotation.z }) })
    block(30.5, 17.9, 31.1, 18.5) }
  frame(28, 1.5, 26.88, 0.8, 0.6, Math.PI, (g, W, H) => { g.fillStyle = '#f5efe0'; g.fillRect(0, 0, W, H); g.fillStyle = '#7a1f1f'; g.font = 'bold 20px serif'; g.textAlign = 'center'; g.fillText('LICENCIATURA', W / 2, 60); g.fillText('EN DERECHO', W / 2, 90); g.strokeStyle = '#c9a227'; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, 150, 22, 0, 7); g.stroke() })
  plant(31.3, 26.2, 0.9); wallLight(28, 22, 0xffd2a0, 8)

  // Sala de estar (32-44 × 17-27)
  rug(35.2, 22.6, 5.0, 4.8, 0x4b6b6b)
  const lounge = []
  lounge.push(...sofa(37.0, 22.6, 3.4, Math.PI / 2, 0x3c5a73, { cushion: 0x46698a, pillow: 0xffd06b }))   // mira a la tele (oeste)
  lounge.push(...sofa(34.6, 25.9, 2.6, 0, 0x3c5a73, { cushion: 0x46698a, pillow: 0xff7ac0 }))         // en L, mira al norte
  lounge.push({ ...armchair(34.0, 19.4, Math.PI * 1.75, 0xe8c46b) })
  box(35.2, 0, 22.6, 0.8, 0.42, 1.6, WOOD_L, { r: 0.4 }); block(34.75, 21.75, 35.65, 23.45)
  box(35.2, 0.42, 22.3, 0.22, 0.02, 0.3, 0xffd06b); cyl(35.1, 0.42, 23.0, 0.05, 0.1, 0xf4f4f4)
  { // tele grande en la pared del pasillo... sobre mueble bajo
    box(32.32, 0, 22.6, 0.45, 0.5, 2.4, 0x1d2228); block(32.05, 21.35, 32.6, 23.85)
    const tvTex = canvasTex(400, 225, (g, W, H, t = 0) => {
      const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, `hsl(${200 + Math.sin(t) * 20},60%,18%)`); gr.addColorStop(1, `hsl(${190 + Math.cos(t * .7) * 30},70%,35%)`)
      g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '600 28px Oxanium, sans-serif'; g.fillText('F1 · GP Abu Dabi', 22, 46)
      g.fillStyle = '#ffd06b'; g.fillRect(22, 170, 120 + (t * 20) % 230, 8)
    })
    box(32.15, 0.6, 22.6, 0.06, 1.2, 2.1, 0x0b0f14, { shadow: false })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.12), new THREE.MeshBasicMaterial({ map: tvTex.tex })); p.position.set(32.19, 1.2, 22.6); p.rotation.y = Math.PI / 2; scene.add(p)
    let tt = 0; animators.push((t, dt) => { tt += dt; if (Math.floor(tt * 3) !== tvTex._l) { tvTex._l = Math.floor(tt * 3); tvTex.redraw(tt) } })
    const glow = new THREE.PointLight(0x5fb8ff, 3, 5, 2); glow.position.set(33.2, 1.2, 22.6); scene.add(glow)
  }
  // cocina (39-44 × 17-21)
  box(41.5, 0, 17.45, 5, 0.9, 0.6, 0xf2f2f2); box(41.5, 0.9, 17.45, 5, 0.04, 0.62, 0x2b2f36, { r: 0.3 }); block(39, 17.1, 44, 17.8)
  box(43.6, 0, 18.4, 0.75, 1.9, 0.7, 0xdfe3e6, { m: 0.4, r: 0.3 }); block(43.2, 18, 44, 18.8)            // nevera
  box(40.1, 0.94, 17.4, 0.45, 0.3, 0.35, 0x222222, { m: 0.5 })                                            // microondas
  { const cm = box(41.6, 0.94, 17.4, 0.32, 0.42, 0.32, 0x2b2f36, { m: 0.7, r: 0.3 })                    // cafetera con vapor
    box(41.6, 1.2, 17.6, 0.06, 0.06, 0.02, mat(0xff6b4a, { e: 0xff6b4a, ei: 1.5 }), { shadow: false })
    cyl(41.6, 0.94, 17.62, 0.045, 0.09, 0xf4f4f4)
    const steam = []
    for (let k = 0; k < 6; k++) { const s = sph(41.6, 1.1, 17.62, 0.04, mat(0xffffff, { o: 0.25 }), { shadow: false }); steam.push(s) }
    animators.push(t => steam.forEach((s, i) => { const p = (t * 0.5 + i / 6) % 1; s.position.set(41.6 + Math.sin(t * 2 + i) * 0.03, 1.08 + p * 0.5, 17.62); s.scale.setScalar(0.03 + p * 0.06); s.material.opacity = 0.3 * (1 - p) })) }
  box(41.5, 0, 19.6, 2.4, 1.0, 0.6, WOOD_L); box(41.5, 1.0, 19.6, 2.5, 0.04, 0.7, 0xf2f2f2); block(40.2, 19.2, 42.8, 20)    // barra
  const stools = [40.6, 41.5, 42.4].map(x => { cyl(x, 0, 20.35, 0.04, 0.72, 0x2b2f36, { m: 0.7 }); cyl(x, 0.72, 20.35, 0.18, 0.05, 0x3c5a73); return { x, z: 20.35, ry: 0, seatY: 0.77, ax: x, az: 20.9 } })
  lounge.push(...stools)
  // futbolín
  { const g = grp(41.5, 24.5, 0)
    box(0, 0.75, 0, 1.4, 0.2, 0.8, 0x2f6b4f, { parent: g }); box(0, 0.86, 0, 1.3, 0.01, 0.7, 0x3f9a5b, { parent: g, shadow: false })
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(sx * 0.62, 0, sz * 0.32, 0.08, 0.75, 0.08, 0x1d1d1d, { parent: g })
    const rods = []
    for (let k = 0; k < 6; k++) { const r = cyl(-0.55 + k * 0.22, 0.9, 0, 0.012, 1.3, 0xc8ccd0, { parent: g, m: 0.9 }); r.rotation.x = Math.PI / 2; r.position.y = 0.92; rods.push(r)
      for (let m = 0; m < 2; m++) box(-0.55 + k * 0.22, 0.8, (m - 0.5) * 0.3, 0.05, 0.12, 0.05, k % 2 ? 0xb84a3a : 0x3a6ea5, { parent: g }) }
    const ball = sph(0, 0.89, 0, 0.025, 0xffffff, { parent: g })
    animators.push(t => { if (foosball.length) { ball.position.x = Math.sin(t * 2.3) * 0.5; ball.position.z = Math.sin(t * 3.1) * 0.25 } })
    block(40.7, 24, 42.3, 25)
  }
  lounge.push({ x: 40.35, z: 24.5, ry: -Math.PI / 2, stand: true, foos: true }, { x: 42.65, z: 24.5, ry: Math.PI / 2, stand: true, foos: true })
  // pufs, máquina recreativa, estantería, plantas, lámparas
  ;[[38.8, 26.2, 0xe25d3a], [40, 26.3, 0x5fe3ff]].forEach(([x, z, c]) => { sph(x, 0.28, z, 0.45, c, { sy: 0.6, r: 1 }); block(x - 0.45, z - 0.45, x + 0.45, z + 0.45) })
  { const g = grp(43.5, 22.3, -Math.PI / 2) // recreativa propia: «JARVIS DEFENDER»
    box(0, 0, 0, 0.75, 1.8, 0.7, 0x1a1030, { parent: g }); box(0, 0.95, -0.3, 0.7, 0.18, 0.25, 0x241640, { parent: g })
    const arc = canvasTex(200, 160, (x, W, H, t = 0) => { x.fillStyle = '#05010d'; x.fillRect(0, 0, W, H); x.fillStyle = '#ff5d8f'; x.font = 'bold 18px monospace'; x.fillText('JARVIS', 60, 30); x.fillStyle = '#5fe3ff'; x.fillText('DEFENDER', 52, 52); for (let i = 0; i < 5; i++) { x.fillStyle = '#ffd06b'; x.fillRect((i * 37 + t * 40) % W, 80 + (i * 13) % 50, 8, 8) } })
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.48), new THREE.MeshBasicMaterial({ map: arc.tex })); sc.position.set(0, 1.4, -0.36); sc.rotation.y = Math.PI; g.add(sc)
    let at = 0; animators.push((t, dt) => { at += dt; if (Math.floor(at * 8) !== arc._l) { arc._l = Math.floor(at * 8); arc.redraw(at) } })
    block(43.1, 21.9, 44, 22.7) }
  bookshelf(32.2, 25.6, 1.6, Math.PI / 2, 1.6, WOOD_L)
  plant(43.2, 26.2, 1.3); plant(32.7, 17.7, 0.9); plant(38.5, 17.7, 0.7)
  lamp(36.4, 26.3, 0xffd9a0, 6); lamp(39.2, 23, 0xffd9a0, 5)
  wallLight(36.5, 22, 0xffe2b8, 14, 12)
  wallClock(43.88, 2.0, 19.5, -Math.PI / 2)
  IDLE.push(...lounge)

  // Recepción (0-8 × 8-22) con Jarvis holográfico
  rug(4, 15, 4.5, 5, 0x15303f)
  { box(5.6, 0, 15, 0.8, 1.05, 3.2, 0x16232e, { r: 0.4 }); box(5.6, 1.05, 15, 0.95, 0.05, 3.3, 0x5fe3ff, { r: 0.2 }); block(5.1, 13.3, 6.1, 16.7)
    const strip = box(5.18, 0.4, 15, 0.02, 0.06, 3.1, mat(0x5fe3ff, { e: 0x5fe3ff, ei: 2 }), { shadow: false })
    // logotipo en la pared
    const logo = canvasTex(512, 160, (g, W, H) => { g.fillStyle = '#0a1219'; g.fillRect(0, 0, W, H); g.strokeStyle = '#5fe3ff'; g.lineWidth = 6; g.beginPath(); g.arc(80, 80, 46, 0, 7); g.stroke(); g.beginPath(); g.arc(80, 80, 26, 0.6, 4.2); g.stroke(); g.fillStyle = '#cfe9f2'; g.font = '700 70px Oxanium, "Segoe UI"'; g.fillText('JARVIS', 150, 105) })
    const lp = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ map: logo.tex })); lp.position.set(5.18, 0.74, 15); lp.rotation.y = -Math.PI / 2; scene.add(lp) } // en el frontal del mostrador, mirando a la entrada
  const holo = new THREE.Group(); holo.position.set(5.6, 1.85, 15); scene.add(holo)
  const holoMat = new THREE.MeshBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
  const rings = [0.42, 0.32, 0.22].map((r, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012 + i * 0.004, 8, 64), holoMat); m.rotation.x = Math.PI / 2 + i * 0.5; holo.add(m); return m })
  const coreBall = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), new THREE.MeshBasicMaterial({ color: 0xeafcff })); holo.add(coreBall)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.35, 0.75, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
  beam.position.y = -0.42; holo.add(beam)
  const holoLight = new THREE.PointLight(0x5fe3ff, 6, 8, 2); holo.add(holoLight)
  let jarvisTalking = false
  animators.push(t => {
    const lvl = jarvisTalking ? 0.5 + 0.5 * Math.abs(Math.sin(t * 9)) : 0
    rings.forEach((r, i) => { r.rotation.z = t * (i % 2 ? -0.9 : 0.7) * (jarvisTalking ? 2.2 : 1); r.rotation.y = Math.sin(t * 0.4 + i) * 0.3; r.scale.setScalar(1 + lvl * 0.08) })
    holo.position.y = 1.85 + Math.sin(t * 1.5) * 0.04; coreBall.scale.setScalar(1 + lvl * 0.5)
    holoLight.intensity = jarvisTalking ? 10 + lvl * 8 : 5; holoMat.opacity = jarvisTalking ? 1 : 0.75
  })
  ;[[1.2, 11.2], [2.2, 11.2], [1.2, 18.8], [2.2, 18.8]].forEach(([x, z], i) => IDLE.push(simpleChair(x, z, i < 2 ? Math.PI : 0, 0x3c5a73)))
  box(1.7, 0, 15, 0.6, 0.45, 0.6, WOOD_L); block(1.4, 14.7, 2, 15.3)
  plant(0.8, 9, 1.3); plant(0.8, 21, 1.3); plant(7.2, 9, 0.9); plant(7.2, 21, 0.9)
  wallLight(4, 15, 0xbfe6ff, 10, 9)

  // Zona de trabajo (open space 44-56 × 3-27): 8 mesas libres para agentes futuros
  const SPARE = []
  rug(50, 7.8, 9, 6.4, 0x2a3a4a); rug(50, 22.2, 9, 6.4, 0x2a3a4a)
  ;[[47.5, 6], [52.5, 6], [47.5, 9.6], [52.5, 9.6], [47.5, 20.4], [52.5, 20.4], [47.5, 24], [52.5, 24]].forEach(([x, z], i) => {
    const g = desk(x, z, 1.8, 0.8, 0, 0xe9e4d8, { legs: 0x9aa3ab })
    monitor(g, -0.1, 0.77, -0.08, 0.55)
    const items = [[0x3a6ea5, 0.12], [0xe8c46b, 0.08], [0x7fd1a8, 0.1], [0xff7ac0, 0.06]]
    const [c, hgt] = items[i % items.length]; box(0.6, 0.77, 0.12, 0.14, hgt, 0.14, c, { parent: g })
    if (i % 3 === 0) { cyl(-0.65, 0.77, 0.15, 0.07, 0.12, 0xd8d2c4, { parent: g }); sph(-0.65, 0.98, 0.15, 0.1, 0x3f9a5b, { parent: g }) }
    SPARE.push({ ...chair(x, z - 0.85, Math.PI, 0x3a4652, { arms: true }), owner: null, desk: g })
  })
  { // mesa del becario de Jarvis (la primera de la zona común): placa, papeles, taza, pósits y su libreta
    const g = SPARE[0].desk
    const plate = canvasTex(256, 64, (c, W, H) => { c.fillStyle = '#0b1622'; c.fillRect(0, 0, W, H); c.fillStyle = '#5fe3ff'; c.font = '600 22px "IBM Plex Mono", Consolas, monospace'; c.textAlign = 'center'; c.fillText('BECARIO', W / 2, 28); c.fillStyle = '#9fb8c4'; c.font = '16px "IBM Plex Mono", Consolas, monospace'; c.fillText('de Jarvis', W / 2, 50) })
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.07), new THREE.MeshStandardMaterial({ map: plate.tex, roughness: 0.5 }))
    pm.position.set(0.45, 0.82, -0.36); pm.rotation.set(-0.35, Math.PI, 0); g.add(pm)
    box(0.45, 0.77, -0.33, 0.29, 0.03, 0.05, 0x1a2430, { parent: g })
    for (let k = 0; k < 6; k++) box(-0.55 + (k % 2) * 0.01, 0.77 + k * 0.012, 0.05, 0.21, 0.01, 0.29, k % 3 === 2 ? 0xf1e7c8 : 0xf7f7f2, { parent: g, ry: (k * 0.13) % 0.3 - 0.1 }) // pila de papeles
    cyl(0.18, 0.77, -0.2, 0.04, 0.1, 0x5fe3ff, { parent: g, r: 0.3 }); cyl(0.18, 0.865, -0.2, 0.034, 0.004, 0x3b2412, { parent: g })    // taza
    ;[[0xffe066, -0.32, 1.2], [0xff9ecf, -0.24, 1.1], [0x9be3b7, -0.16, 1.18]].forEach(([c, x, y]) => box(x, y, -0.06, 0.06, 0.06, 0.004, c, { parent: g, shadow: false })) // pósits en el monitor
    box(-0.15, 0.77, -0.22, 0.2, 0.015, 0.26, 0x2b2f36, { parent: g }); box(-0.15, 0.786, -0.22, 0.18, 0.002, 0.24, 0xf7f7f2, { parent: g }) // libreta
    cyl(-0.02, 0.788, -0.22, 0.006, 0.006, 0x5fe3ff, { parent: g }) // boli
  }
  { // cabinas telefónicas acristaladas
    for (const z of [12.2, 17.8]) {
      box(55.2, 0, z, 1.4, 0.06, 1.4, 0x1b2a35)
      for (const [dx, dz, w, d] of [[0, -0.7, 1.4, 0.05], [0, 0.7, 1.4, 0.05], [0.7, 0, 0.05, 1.4]]) box(55.2 + dx, 0.06, z + dz, w, 2.2, d, mat(0x9fdcff, { o: 0.2, r: 0.05 }), { shadow: false })
      box(55.2, 2.26, z, 1.45, 0.06, 1.45, 0x2a3a47)
      box(55.5, 0.06, z, 0.4, 0.42, 0.8, 0x3c5a73)
      block(54.45, z - 0.75, 55.95, z - 0.65); block(54.45, z + 0.65, 55.95, z + 0.75)
      IDLE.push({ x: 55.3, z, ry: -Math.PI / 2, seatY: 0.48, ax: 54.0, az: z })
    }
  }
  { // mesa alta para charlar de pie
    cyl(50, 0, 15, 0.06, 1.05, 0x2b2f36, { m: 0.7 }); cyl(50, 1.05, 15, 0.55, 0.04, WOOD_L); block(49.45, 14.45, 50.55, 15.55)
    IDLE.push({ x: 50, z: 14.15, ry: Math.PI, stand: true }, { x: 50, z: 15.85, ry: 0, stand: true })
  }
  for (let k = 0; k < 6; k++) { box(44.45, 0, 18.4 + k * 0.5, 0.5, 1.9, 0.48, k % 2 ? 0x59616b : 0x4b525a, { m: 0.5, r: 0.4 }); box(44.72, 1.0, 18.4 + k * 0.5, 0.02, 0.15, 0.03, 0xc8ccd0, { m: 0.8 }) }
  block(44.15, 18.1, 44.75, 21.1) // taquillas
  whiteboard(55.85, 23, -Math.PI / 2, 2.2, (g, W, H) => { g.fillStyle = '#f4f6f7'; g.fillRect(0, 0, W, H); g.fillStyle = '#2b6cb0'; g.font = 'bold 26px "Segoe UI"'; g.fillText('Zona de trabajo', 24, 44); g.fillStyle = '#555'; g.font = '20px "Segoe UI"'; g.fillText('Mesas libres para nuevos agentes', 24, 90); for (let i = 0; i < 8; i++) { g.strokeStyle = '#7fd1a8'; g.lineWidth = 3; g.strokeRect(24 + (i % 4) * 110, 120 + Math.floor(i / 4) * 60, 90, 44) } })
  { const post = box(45.2, 0, 15, 0.12, 2.1, 0.12, 0x2a3a47); sign('ZONA DE TRABAJO', 45.2, 15, -Math.PI / 2, '#7fd1a8'); block(45.05, 14.85, 45.35, 15.15) }
  plant(55.3, 3.8, 1.2); plant(55.3, 26.2, 1.2); plant(44.9, 3.8, 0.9); plant(44.9, 26.2, 0.9); plant(50, 12.2, 0.8); plant(50, 17.8, 0.8)
  box(53.5, 0, 15, 0.8, 0.9, 0.6, 0xdfe3e6, { m: 0.2 }); box(53.5, 0.9, 15, 0.7, 0.12, 0.5, 0x3a3f46); block(53.05, 14.65, 53.95, 15.35) // impresora
  wallLight(50, 8, 0xe8f4ff, 10, 11); wallLight(50, 22, 0xe8f4ff, 10, 11)
  wallClock(55.88, 2.0, 7.5, -Math.PI / 2)

  // Pasillo: detalles
  ;[11, 19, 27, 35, 42].forEach((x, i) => { if (i % 2) plant(x, 13.6, 0.8); else plant(x, 16.4, 0.8) })
  box(24, 0, 16.55, 0.5, 1.1, 0.5, 0xeef2f5, { r: 0.3 }); cyl(24, 1.1, 16.55, 0.16, 0.4, mat(0x7fc8ff, { o: 0.6, r: 0.1 })); block(23.7, 16.25, 24.3, 16.85) // fuente de agua
  IDLE.push({ x: 24, z: 15.7, ry: 0, stand: true })
  box(31, 0, 16.5, 0.8, 0.9, 0.6, 0xdfe3e6, { m: 0.2 }); box(31, 0.9, 16.5, 0.7, 0.12, 0.5, 0x3a3f46); block(30.55, 16.15, 31.45, 16.85) // impresora
  cyl(31.95, 0, 16.55, 0.2, 0.45, 0x3a3f46, { m: 0.4, r: 0.5 }); cyl(31.95, 0.45, 16.55, 0.21, 0.02, 0x2b2f36, { m: 0.6 }); sph(31.95, 0.47, 16.55, 0.14, 0xe8e2d0, { sy: 0.4 }); block(31.7, 16.3, 32.2, 16.85) // papelera
  for (const x of [17, 33]) wallLight(x, 15, 0xdde8ff, 8, 10)
  frame(16, 1.3, 13.12, 1.2, 0.8, 0, (g, W, H) => { g.fillStyle = '#0b1424'; g.fillRect(0, 0, W, H); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${(i * 37 % 10) / 10})`; g.fillRect((i * 61) % W, (i * 37) % H, 2, 2) } g.fillStyle = '#ff8a5b'; g.beginPath(); g.moveTo(W * .3, H * .9); g.lineTo(W * .7, H * .3); g.lineTo(W * .74, H * .36); g.fill() })
  frame(34, 1.3, 16.88, 1.2, 0.8, Math.PI, (g, W, H) => { g.fillStyle = '#122'; g.fillRect(0, 0, W, H); g.strokeStyle = '#5fe3ff'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x < W; x++) g.lineTo(x, H / 2 + Math.sin(x / 14) * 30 * Math.sin(x / 70)); g.stroke() })

  // ------------------------------------------------------------------ sala de mercados («Wall Street»)
  const WS = buildTradingRoom({ THREE, scene, mat, G, box, cyl, sph, grp, rug, desk, chair, simpleChair, sofa, armchair, plant, lamp, bookshelf,
    wallLight, whiteboard, sign, wall, block, canvasTex, animators, rnd, SEATS, wallClock })
  const POOLS = { ...WS.pools }

  // ------------------------------------------------------------------ personajes 3D
  const SKIN_MATS = {}
  const defs = Object.fromEntries(AGENTS.map(d => [d.key, d]))
  const MIA = opts.mia ? montarMia(opts.mia, { THREE, scene, box, floor, wall, sign, desk, chair, sofa, armchair, plant, lamp, bookshelf, whiteboard, rug, monitor, canvasTex, blockRot, blocked, NW, NH, cellOf, nearestFree,
    SEATS, MEETING, IDLE, SPARE, POOLS, defs, lookFor }) : null // lo que la persona ha cambiado (sin eso, la oficina de siempre)
  function makeAgent(key) {
    const def = defs[key], r = { shirt: 0xf3f3f3, pants: 0x2a3340, ...def.look, name: def.name }
    const has = x => (r.extras || []).includes(x)
    // cuerpo, ropa, cara y articulaciones: figura3d.js (rodillas y codos que doblan como los de verdad)
    const fig = createFigure(r)
    const root = fig.root; scene.add(root)
    const { body, legs, arms, head } = fig
    // etiquetas (nombre y bocadillo)
    const label = textSprite(r.name, { size: 0.32, color: '#cfe9f2', bg: 'rgba(4,7,12,.55)' }); label.position.y = 2.15; root.add(label)
    const bubble = textSprite('', { size: 0.42, color: '#cfe9f2', bg: 'rgba(8,17,26,.92)', border: '#5fe3ff' }); bubble.position.y = 2.5; bubble.visible = false; root.add(bubble)
    return { key, name: r.name, root, body, legs, arms, head, label, bubble, fig,
      x: 0, z: 0, ry: 0, state: 'idle', task: '', path: [], final: null, pose: 'stand', spot: null, wait: 1 + Math.random() * 3, phase: Math.random() * 6, walkT: 0, sitY: 0.5 }
  }
  function textSprite(text, o) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }))
    sp.renderOrder = 10
    sp.userData.set = (txt, style = {}) => {
      const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height)
      if (!txt) return
      const t = txt.length > 40 ? txt.slice(0, 39) + '…' : txt
      let fs = 64
      do { g.font = `600 ${fs}px "IBM Plex Mono", Consolas, monospace`; fs -= 2 } while (g.measureText(t).width > c.width - 80 && fs > 28)
      const w = Math.min(c.width - 8, g.measureText(t).width + 56), x = (c.width - w) / 2
      g.fillStyle = style.bg || o.bg; g.strokeStyle = style.border || o.border || 'transparent'; g.lineWidth = 6
      g.beginPath(); g.roundRect(x, 20, w, 110, 26); g.fill(); if (style.border || o.border) g.stroke()
      g.fillStyle = style.color || o.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, c.width / 2, 77)
      tex.needsUpdate = true
    }
    sp.userData.set(text); sp.scale.set(o.size * 6.4, o.size, 1)
    return sp
  }

  const agents = {}
  const keys = () => Object.keys(agents)
  ORDER.filter(k => !opts.solo || opts.solo.includes(k)).forEach(k => { agents[k] = makeAgent(k) })   // solo quien exista de verdad
  const taken = new Set()
  const stats = { wallCrossings: 0, unreachable: 0, log: [] }
  // Agente desconocido (p. ej. un perfil nuevo en el Kanban): aspecto automático y mesa libre.
  function ensureAgent(key, name) {
    if (agents[key]) return agents[key]
    defs[key] = { key, name: name || key.charAt(0).toUpperCase() + key.slice(1), role: 'Especialista', look: lookFor(key), ...(MIA ? defs[key] : null) }
    const a = agents[key] = makeAgent(key)
    if (!SEATS[key]) { const s = SPARE.find(x => !x.owner); if (s) { s.owner = key; SEATS[key] = s } }
    place(a, { x: 1.2, z: 15, ry: -Math.PI / 2, stand: true }) // entra por la puerta principal
    pickIdle(a)
    return a
  }
  function place(a, s) { a.x = s.x; a.z = s.z; a.ry = s.ry; a.pose = s.stand ? 'stand' : 'sit'; a.sitY = s.seatY ?? 0.5; a.final = null }
  function goTo(a, s) {
    if (!s) return
    const ax = s.ax ?? s.x, az = s.az ?? s.z
    const p = findPath(a.x, a.z, ax, az)
    if (!p) { // no hay camino (no debería pasar): se coloca directamente antes que cruzar una pared
      stats.unreachable++; stats.log.push(`${a.key}: sin camino a ${ax.toFixed(1)},${az.toFixed(1)}`)
      place(a, s); return
    }
    a.path = p; a.final = s; a.pose = 'walk'
  }
  function pickIdle(a, initial = false) {
    if (a.spot) taken.delete(a.spot)
    if (defs[a.key].coffee) return coffeeStep(a, initial)
    const pool = POOLS[defs[a.key].idlePool] || IDLE
    const free = pool.filter(s => !taken.has(s))
    const s = free[Math.floor(Math.random() * free.length)]
    a.spot = s; taken.add(s); a.wait = 10 + Math.random() * 18
    if (initial) place(a, s); else goTo(a, s)
  }
  // Becario de Mauricio sin encargos: café para Mauricio (barra → bandeja → su mesa) y, a veces, papeles al
  // periodista o al economista; entre viaje y viaje, descansa en su mesa.
  function coffeeStep(a, initial) {
    const c = a.coffee || (a.coffee = { step: 'rest' })
    const rest = SEATS[a.key]
    if (initial) { place(a, rest); a.wait = 5 + Math.random() * 10; return }
    if (c.step === 'rest') {
      if (Math.random() < 0.3) { c.step = 'papers'; c.to = Math.random() < 0.5 ? 'periodista' : 'economista'; a.carry = 'papers'; goTo(a, WS.coffee.errands[c.to]); a.wait = 3 }
      else { c.step = 'bar'; goTo(a, WS.coffee.bar); a.wait = 7 }
    } else if (c.step === 'bar') { c.step = 'deliver'; a.carry = 'tray'; goTo(a, WS.coffee.deliver); a.wait = 3 }
    else if (c.step === 'deliver') { WS.cups.add(); a.carry = null; c.step = 'rest'; goTo(a, rest); a.wait = 20 + Math.random() * 25 }
    else { a.carry = null; c.step = 'rest'; goTo(a, rest); a.wait = 15 + Math.random() * 20 }
  }
  keys().forEach(k => pickIdle(agents[k], true))
  SPARE.forEach(s => { s.owner = null })
  SPARE[0].owner = 'becario'; SEATS.becario = SPARE[0] // la mesa común del becario de Jarvis
  MIA?.entrar(ensureAgent)

  const meetingSeat = new Map() // silla de reunión de cada agente (el CEO, en la cabecera)
  function targetFor(a) {
    if (a.state !== 'meeting') { meetingSeat.delete(a.key); return SEATS[a.key] }
    if (!meetingSeat.has(a.key)) {
      const used = new Set(meetingSeat.values())
      const s = (a.key === 'ceo' && !used.has(MEETING[0])) ? MEETING[0] : MEETING.slice(1).find(m => !used.has(m)) || MEETING[0]
      meetingSeat.set(a.key, s)
    }
    return meetingSeat.get(a.key)
  }
  function setAgents(map) {
    for (const k of new Set([...keys(), ...Object.keys(map)])) {
      const a = ensureAgent(k, map[k]?.name), n = map[k] || { state: 'idle' }
      const state = n.state === 'review' ? 'working' : (n.state || 'idle'), task = n.task || ''
      if (a.state === state && a.task === task) continue
      const was = a.state; a.state = state; a.task = task
      if (state === 'idle') { meetingSeat.delete(k); if (was !== 'idle') { a.coffee = null; pickIdle(a) } }
      else if (was === 'idle' || (was === 'meeting') !== (state === 'meeting')) {
        a.carry = null; a.coffee = null
        if (a.spot) { taken.delete(a.spot); a.spot = null }
        goTo(a, targetFor(a))
      }
      a.bubble.userData.set(state === 'idle' ? '' : state === 'blocked' ? '? ' + (task || 'Necesito algo de ti') : state === 'meeting' ? '◆ ' + (task || 'Coordinando al equipo') : task,
        state === 'blocked' ? { bg: 'rgba(255,181,71,.95)', color: '#1a1206', border: '#ffb547' } : {})
    }
    const busy = keys().filter(k => agents[k].state !== 'idle').length
    if (meetingScreen) meetingScreen.redraw(busy)
  }

  // ------------------------------------------------------------------ animación de personajes
  const SPEED = 1.35
  function animateAgent(a, t, dt) {
    if (a.pose === 'walk') {
      if (a.path.length) {
        const [tx, tz] = a.path[0], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), sp = SPEED * dt
        a.tr = Math.atan2(-dx, -dz)
        if (d <= sp) { a.x = tx; a.z = tz; a.path.shift() } else { a.x += dx / d * sp; a.z += dz / d * sp }
      } else if (a.final) { // último tramo: del punto de acceso al sitio exacto
        const s = a.final, dx = s.x - a.x, dz = s.z - a.z, d = Math.hypot(dx, dz), sp = SPEED * 0.7 * dt
        if (d > 0.02) a.tr = Math.atan2(-dx, -dz)
        if (d <= sp) { place(a, s) } else { a.x += dx / d * sp; a.z += dz / d * sp }
      } else a.pose = 'stand'
      a.walkT += dt * 6.2
    } else if (a.state === 'idle' && !a.path.length) {
      a.wait -= dt; if (a.wait <= 0) pickIdle(a)
    }
    { const ci = Math.floor(a.x / CELL), cj = Math.floor(a.z / CELL), n = cj * NW + ci
      if (a.pose === 'walk' && n !== a.lastCell && wallBlocked[n]) { stats.wallCrossings++; if (stats.log.length < 30) stats.log.push(`${a.key} pisa pared en ${a.x.toFixed(2)},${a.z.toFixed(2)}`) }
      a.lastCell = n }
    if (a.pose !== 'walk') a.tr = a.ry
    // giro suave
    let diff = ((a.tr ?? a.ry) - a.root.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI
    a.root.rotation.y += diff * Math.min(1, dt * 8)
    a.root.position.set(a.x, 0, a.z)

    const A = a.arms, f = a.fig, walking = a.pose === 'walk', sitting = a.pose === 'sit'
    const working = sitting && a.state !== 'idle' && !a.path.length && !a.final
    f.props.cup.visible = false
    if (walking) {
      poseWalk(f, a.walkT)
    } else if (sitting) {
      poseSit(f, a.sitY, working ? 0.1 : -0.06)
      if (working && a.state === 'blocked') { setArm(A[1], Math.PI * 0.95 + Math.sin(t * 4) * 0.08, 0.05, 0.1); setArm(A[0], 0.6, 1.1, -0.1) }
      else if (working) { const k = Math.sin(t * 13 + a.phase) * 0.06; setArm(A[0], 0.7 + k, 0.85, -0.14); setArm(A[1], 0.7 - k, 0.85, 0.14) }
      else { setArm(A[0], 0.3, 0.95, -0.1); setArm(A[1], 0.3, 0.95, 0.1) }
    } else { // de pie
      poseStand(f)
      const foos = a.spot?.foos
      if (foos) { const k = Math.sin(t * 9 + a.phase); setArm(A[0], 1.0 + k * 0.1, 0.4, -0.1); setArm(A[1], 1.0 - k * 0.1, 0.4, 0.1) }
      else { const sp = (t + a.phase * 3) % 9, k = sp < 1.4 ? Math.sin(Math.PI * sp / 1.4) : 0 // de vez en cuando, un sorbo
        setArm(A[0], 0.03 * Math.sin(t + a.phase), 0.08, -0.06); setArm(A[1], 0.55 + k * 0.55, 1.45 + k * 0.55, 0.12 + k * 0.1); f.props.cup.visible = true } // taza en la mano
    }
    // llevar cosas (becario de Mauricio): bandeja con cafés o papeles
    f.props.tray.visible = a.carry === 'tray'; f.props.papers.visible = a.carry === 'papers'
    if (a.carry === 'tray') { setArm(A[0], 0.6, 0.9, -0.12); setArm(A[1], 0.6, 0.9, 0.12); f.props.cup.visible = false }
    else if (a.carry === 'papers') { setArm(A[0], 0.5, 1.2, -0.1); f.props.cup.visible = false }
    f.tick(t, dt)
    a.head.rotation.y = (walking ? 0 : Math.sin(t * 0.35 + a.phase) * 0.35)
    a.head.rotation.x = working ? -0.12 : 0
    a.bubble.visible = a.state !== 'idle' && !walking && !a.final
    a.bubble.position.y = sitting ? 2.05 : 2.5; a.label.position.y = sitting ? 1.72 : 2.15
  }
  // ¿quién juega al futbolín? (la bola solo se mueve si hay alguien)
  function updateFoos() { foosball.length = 0; keys().forEach(k => { if (agents[k].spot?.foos && agents[k].pose === 'stand') foosball.push(k) }) }

  // ------------------------------------------------------------------ cámara: enfocar, vista inicial, giro automático
  let fly = null
  function flyTo(target, distance = 7) {
    const dir = camera.position.clone().sub(controls.target).normalize()
    fly = { t0: performance.now(), from: { p: camera.position.clone(), t: controls.target.clone() }, to: { t: target.clone(), p: target.clone().add(dir.multiplyScalar(distance)).setY(Math.max(target.y + 2.5, 3.5)) } }
  }
  function focusAgent(k) { const a = agents[k]; if (a) flyTo(new THREE.Vector3(a.x, 1, a.z), 6) }
  function resetView() { fly = { t0: performance.now(), from: { p: camera.position.clone(), t: controls.target.clone() }, to: { p: HOME.pos.clone(), t: HOME.target.clone() } } }
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2()
  renderer.domElement.addEventListener('dblclick', e => {
    const r = renderer.domElement.getBoundingClientRect()
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ptr, camera)
    const hit = ray.intersectObjects(keys().map(k => agents[k].root), true)[0]
    if (hit) { const k = keys().find(k => { let o = hit.object; while (o) { if (o === agents[k].root) return true; o = o.parent } return false }); if (k) { focusAgent(k); opts.onFocus?.(k) } }
    else { const fl = ray.intersectObjects(scene.children.filter(o => o.isMesh), false)[0]; if (fl) flyTo(fl.point.setY(0), 10) }
  })

  // ------------------------------------------------------------------ bucle
  function resize() {
    const w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px'
    camera.aspect = w / h; camera.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(container); resize()
  const clock = new THREE.Clock()
  let raf = 0, running = true
  function loop() {
    if (!running) return
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.t0) / 900), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
      camera.position.lerpVectors(fly.from.p, fly.to.p, e); controls.target.lerpVectors(fly.from.t, fly.to.t, e)
      if (k >= 1) fly = null
    }
    controls.update()
    for (const k of keys()) animateAgent(agents[k], t, dt)
    updateFoos()
    for (const f of animators) f(t, dt)
    renderer.render(scene, camera)
  }
  loop()

  return {
    agents, setAgents, focusAgent, resetView, camera, controls, stats, scene, THREE, flyTo: (v, d) => flyTo(v, d),
    addAnimator: fn => animators.push(fn), avisosMia: MIA?.avisos || [],
    wallSegments,
    agentRoots: () => keys().map(k => agents[k].root),
    advance: (() => { let mt = 1000; return dt => { mt += dt; for (const k of keys()) animateAgent(agents[k], mt, dt); updateFoos(); for (const f of animators) f(mt, dt) } })(), // sin dibujar (pruebas)
    agentPositions: () => keys().map(k => ({ key: k, x: agents[k].x, z: agents[k].z, moving: agents[k].pose === 'walk' })),
    validate: () => { // ¿todos los sitios son alcanzables desde el pasillo? (lista de los que no)
      const seen = new Uint8Array(NW * NH), [i0, j0] = cellOf(20, 15), q = [j0 * NW + i0]; seen[q[0]] = 1
      for (let h = 0; h < q.length; h++) { const n = q[h], ci = n % NW, cj = (n / NW) | 0
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= NW || b >= NH) continue
          const m = b * NW + a; if (!seen[m] && !blocked[m]) { seen[m] = 1; q.push(m) } } }
      const all = [...Object.entries(SEATS).map(([k, s]) => ['mesa ' + k, s]), ...MEETING.map((s, i) => ['reunión ' + i, s]), ...IDLE.map((s, i) => ['descanso ' + i, s]), ...SPARE.map((s, i) => ['libre ' + i, s]), ...Object.entries(POOLS).flatMap(([n, l]) => l.map((s, i) => [n + ' ' + i, s])), ...Object.entries(WS.coffee).flatMap(([n, s]) => s.x != null ? [['café ' + n, s]] : Object.entries(s).map(([m, q]) => ['recado ' + m, q]))]
      return all.filter(([, s]) => { const [i, j] = nearestFree(...cellOf(s.ax ?? s.x, s.az ?? s.z)); return !seen[j * NW + i] }).map(([n, s]) => `${n} (${(s.ax ?? s.x).toFixed(1)}, ${(s.az ?? s.z).toFixed(1)})`)
    },
    list: () => keys().map(k => ({ key: k, name: defs[k].name, role: defs[k].role, decorativo: !!defs[k].decorativo, state: agents[k].state, task: agents[k].task })),
    simulate: secs => { let t = clock.elapsedTime; for (let k = 0; k < secs / 0.05; k++) { t += 0.05; for (const key of keys()) animateAgent(agents[key], t, 0.05) } }, // solo para pruebas
    setJarvisTalking: v => { jarvisTalking = !!v },
    setAutoRotate: v => { controls.autoRotate = !!v },
    get autoRotate() { return controls.autoRotate },
    pause: () => { running = false; cancelAnimationFrame(raf) },
    resume: () => { if (!running) { running = true; clock.getDelta(); loop() } },
    renderer
  }
}
