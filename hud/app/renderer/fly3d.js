import { createFlyMap } from './flymap.js'
// Mosca 3D controlada por su conectoma real (ver flybrain.js / flyworker-glue.js).
// LO QUE DECIDE EL CEREBRO (neuronas de salida reales):
//   fibra gigante → despegue de huida · MN9 → sacar la trompa y comer · aDN1 → limpiarse las antenas
//   MDN → andar hacia atrás · oDN1 (P9_oDN1) → velocidad al andar · DNa01/DNa02 izq./der. → giros
// LO QUE SIENTE (entradas a neuronas sensoriales reales, en Hz):
//   azúcar (receptores gustativos de azúcar) · amargo · Or56a (olor a tierra, geosmina) · LC4 (algo se acerca)
//   órgano de Johnston (aire/roce en las antenas) · P9 (impulso de explorar, entrada externa como en el artículo)
// LO QUE ES «CUERPO» (programado, no sale del conectoma): vuelo hasta otro sitio, hambre, ganas de explorar,
//   no salirse de la superficie. El tamaño de la mosca está exagerado para poder verla.
export const FLY_GROUPS_SPEC = {
  inputs: { sugar: ['sugar_GRNs'], bitter: ['bitter_GRNs'], lc4: ['LC_4s'], or56a: ['Or56a'], p9L: ['P9_left'], p9R: ['P9_right'],
    jo: ['JO_EV', 'JO_EDC', 'JO_EDM', 'JO_EDP', 'JO_EVL', 'JO_EVM', 'JO_EVP', 'JO_CA', 'JO_CL', 'JO_CM'] },
  outputs: { fwd: ['P9_oDN1_left', 'P9_oDN1_right'], dnaL: ['DNa01_left', 'DNa02_left'], dnaR: ['DNa01_right', 'DNa02_right'],
    mdn: ['MDN_1', 'MDN_2', 'MDN_3', 'MDN_4'], gf: ['Giant_Fiber_1', 'Giant_Fiber_2'], mn9: ['MN9_left', 'MN9_right'], adn1: ['aDN1_left', 'aDN1_right'] }
}
export function groupsFromNeurons(neuronas) { // neuronas.json → { inputs: {nombre: índices}, outputs: {...} }
  const pick = names => names.flatMap(n => neuronas[n].index)
  const out = { inputs: {}, outputs: {} }
  for (const side of ['inputs', 'outputs']) for (const [k, names] of Object.entries(FLY_GROUPS_SPEC[side])) out[side][k] = pick(names)
  return out
}

// Sitios donde se posa: y = altura de la superficie, r = radio por el que puede andar
const SPOTS = [ // hx, hz: medio ancho y medio fondo de la superficie por la que puede andar
  { name: 'taza (reuniones)', x: 37, y: 0.87, z: 8, hx: 0.04, hz: 0.04, sugar: 1 },
  { name: 'taza (reuniones)', x: 39.6, y: 0.87, z: 8, hx: 0.04, hz: 0.04, sugar: 1 },
  { name: 'mesa de reuniones', x: 39, y: 0.77, z: 8, hx: 2.6, hz: 0.7 },
  { name: 'encimera de la cocina', x: 42.7, y: 0.94, z: 17.45, hx: 0.5, hz: 0.22, sugar: 0.5 },
  { name: 'cafetera', x: 41.6, y: 1.36, z: 17.4, hx: 0.1, hz: 0.1, sugar: 1 },
  { name: 'barra', x: 41.5, y: 1.04, z: 19.6, hx: 1.1, hz: 0.28, sugar: 0.4 },
  { name: 'mesa baja (sala de estar)', x: 35.2, y: 0.44, z: 22.4, hx: 0.32, hz: 0.5 },
  { name: 'taza (sala de estar)', x: 35.1, y: 0.52, z: 23.0, hx: 0.035, hz: 0.035, sugar: 1 },
  { name: 'latas del programador', x: 21.1, y: 0.77, z: 5.85, hx: 0.2, hz: 0.15, sugar: 0.8 },
  { name: 'mesa del CEO', x: 13, y: 0.77, z: 6.2, hx: 1.2, hz: 0.45 },
  { name: 'mesa de diseño', x: 30, y: 0.77, z: 5.6, hx: 1.0, hz: 0.38 },
  { name: 'mostrador de recepción', x: 5.6, y: 1.1, z: 15, hx: 0.4, hz: 1.5 },
  { name: 'papelera', x: 31.95, y: 0.52, z: 16.55, hx: 0.1, hz: 0.1, bitter: 1 },
  { name: 'maceta (sala de estar)', x: 43.2, y: 0.52, z: 26.2, hx: 0.15, hz: 0.15, odor: 1 },
  { name: 'maceta (pasillo)', x: 11, y: 0.32, z: 16.4, hx: 0.1, hz: 0.1, odor: 1 },
  { name: 'mesa del programador', x: 22, y: 0.77, z: 5.65, hx: 1.1, hz: 0.38 },
  { name: 'mesa de marketing', x: 12, y: 0.77, z: 24.4, hx: 1.0, hz: 0.38 },
  { name: 'mesa del investigador', x: 20, y: 0.77, z: 24.4, hx: 1.0, hz: 0.38 },
  { name: 'mesa del abogado', x: 28, y: 0.77, z: 24.3, hx: 1.1, hz: 0.45 },
  { name: 'nevera', x: 43.6, y: 1.9, z: 18.4, hx: 0.3, hz: 0.28 },
  { name: 'futbolín', x: 41.5, y: 0.86, z: 24.5, hx: 0.6, hz: 0.3 },
  { name: 'mesa alta', x: 50, y: 1.09, z: 15, hx: 0.38, hz: 0.38 },
  { name: 'impresora', x: 31, y: 1.02, z: 16.5, hx: 0.3, hz: 0.22 },
  { name: 'fuente de agua', x: 24, y: 1.5, z: 16.55, hx: 0.12, hz: 0.12 },
  { name: 'respaldo del sofá', x: 37.35, y: 0.92, z: 22.6, hx: 0.08, hz: 1.5 },
  { name: 'mesa de la zona de trabajo', x: 47.5, y: 0.77, z: 6, hx: 0.85, hz: 0.33 },
  { name: 'mesa de la zona de trabajo', x: 52.5, y: 0.77, z: 20.4, hx: 0.85, hz: 0.33 },
  { name: 'mesa baja de recepción', x: 1.7, y: 0.45, z: 15, hx: 0.28, hz: 0.28 },
  { name: 'sofá del CEO', x: 15.8, y: 0.54, z: 11.55, hx: 0.85, hz: 0.25 },
  { name: 'puf del programador', x: 24.6, y: 0.58, z: 11.5, hx: 0.25, hz: 0.25 },
  { name: 'sillón de diseño', x: 32.6, y: 0.54, z: 11.4, hx: 0.3, hz: 0.25 },
  // sala de mercados
  { name: 'barra de café (mercados)', x: 55.4, y: 0.97, z: 31.2, hx: 0.3, hz: 1.4, sugar: 0.8 },
  { name: 'mesa de Mauricio', x: 36, y: 0.77, z: 41.1, hx: 1.2, hz: 0.3 },
  { name: 'mesa de operaciones (fila 1)', x: 47, y: 0.77, z: 31.85, hx: 5.2, hz: 0.25 },
  { name: 'mesa de operaciones (fila 2)', x: 47, y: 0.77, z: 35.25, hx: 5.2, hz: 0.25 },
  { name: 'mesa baja de los sofás', x: 51.3, y: 0.45, z: 42.3, hx: 0.7, hz: 0.35 },
  { name: 'taza (sofás de mercados)', x: 51.6, y: 0.545, z: 42.1, hx: 0.035, hz: 0.035, sugar: 1 },
  { name: 'mesa de estrategia', x: 36.2, y: 0.76, z: 34.0, hx: 0.45, hz: 0.45 },
  { name: 'taza (mesa de estrategia)', x: 36.5, y: 0.855, z: 34.2, hx: 0.035, hz: 0.035, sugar: 1 },
  { name: 'mesa del becario de Mauricio', x: 36, y: 0.77, z: 29.4, hx: 0.7, hz: 0.3 }
]

export function addFly(office, { createRunner, parts, groups, onState = () => {}, memory = null, onBrainMsg = () => {} }) {
  const THREE = office.THREE, scene = office.scene
  // ------------------------------------------------------------------ modelo 3D (mirando a −z, escala ≈ 23× real)
  const root = new THREE.Group(); scene.add(root); root.scale.setScalar(1.35)
  const body = new THREE.Group(); root.add(body)
  const mats = {}
  const M = (c, o = {}) => (mats[c + JSON.stringify(o) + (o.map ? o.map.uuid : '')] ||= new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.55, metalness: o.m ?? 0.05,
    transparent: !!o.o, opacity: o.o ?? 1, side: o.side ?? THREE.FrontSide, map: o.map || null, depthWrite: o.o ? false : true }))
  const SPH = new THREE.SphereGeometry(1, 22, 16), CYL = new THREE.CylinderGeometry(1, 0.8, 1, 8)
  const blob = (parent, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(SPH, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m }
  const seg = (parent, mat, r, len, x = 0, y = 0, z = 0) => { // segmento articulado: pivote arriba, crece hacia −y
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g)
    const m = new THREE.Mesh(CYL, mat); m.scale.set(r, len, r); m.position.y = -len / 2; m.castShadow = true; g.add(m); g.userData.len = len; return g }
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t }
  const eyeTex = tex(128, 128, (g, W, H) => { g.fillStyle = '#7d1014'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 5) for (let x = (y / 5) % 2 * 2.5; x < W; x += 5) { g.fillStyle = 'rgba(255,95,80,.6)'; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill() } })
  const abdTex = tex(32, 128, (g, W, H) => { for (let y = 0; y < H; y++) { const band = Math.floor(y / (H / 9)); g.fillStyle = band === 0 || band === 8 ? '#4a3c2c' : (y % (H / 9)) > (H / 9) * 0.62 ? '#3b2f22' : '#a3895f'; g.fillRect(0, y, W, 1) } })
  const wingTex = tex(256, 96, (g, W, H) => {
    g.fillStyle = 'rgba(225,238,248,0.42)'; g.fillRect(0, 0, W, H)
    g.strokeStyle = 'rgba(70,58,44,.85)'; g.lineWidth = 2.2
    ;[[0, 46, 252, 44], [0, 30, 236, 20], [0, 62, 246, 70], [10, 78, 220, 88], [0, 18, 190, 8]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(W / 2, (b + d) / 2 - 5, c, d); g.stroke() })
    ;[[118, 32, 128, 66], [172, 26, 178, 74]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke() })
  })
  const DARK = M(0x2b241b), LEG = M(0x3a3025, { r: 0.7 })
  // tórax con rayas dorsales y escutelo
  blob(body, M(0x6e6252), 0, 0.024, -0.004, 0.019, 0.017, 0.022)
  for (const x of [-0.007, 0, 0.007]) blob(body, DARK, x, 0.039, -0.005, 0.0022, 0.0018, 0.016)
  blob(body, M(0x86765e), 0, 0.036, 0.016, 0.007, 0.004, 0.006)
  // abdomen con bandas
  { const ab = blob(body, M(0xffffff, { map: abdTex }), 0, 0.021, 0.033, 0.0175, 0.027, 0.0145); ab.rotation.x = Math.PI / 2 }
  // pelillos (quetas)
  { const n = 46, inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0004, 0.0001, 0.007, 4), DARK, n), o = new THREE.Object3D()
    for (let k = 0; k < n; k++) {
      const onAb = k > 28, th = 0.3 + Math.random() * 1.0, ph = Math.random() * Math.PI * 2
      const c = onAb ? [0, 0.021, 0.033] : [0, 0.024, -0.004], r = onAb ? [0.0175, 0.0145, 0.027] : [0.019, 0.017, 0.022]
      const nrm = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph))
      o.position.set(c[0] + nrm.x * r[0], c[1] + nrm.y * r[1], c[2] + nrm.z * r[2]); o.lookAt(o.position.clone().add(nrm)); o.rotateX(Math.PI / 2); o.updateMatrix(); inst.setMatrixAt(k, o.matrix)
    }
    body.add(inst) }
  // cabeza: ojos compuestos, cara, ocelos, antenas con arista, trompa
  const head = new THREE.Group(); head.position.set(0, 0.027, -0.027); body.add(head)
  blob(head, M(0x5a4e40), 0, 0, -0.007, 0.015, 0.014, 0.011)
  blob(head, M(0xc9a96a), 0, -0.002, -0.016, 0.0075, 0.009, 0.004)
  for (const s of [-1, 1]) blob(head, M(0xffffff, { map: eyeTex, r: 0.28 }), s * 0.011, 0.001, -0.009, 0.0095, 0.0125, 0.0105)
  for (const [x, z] of [[0, -0.005], [-0.002, -0.002], [0.002, -0.002]]) blob(head, M(0xd03a2a, { r: 0.2 }), x, 0.0135, z, 0.0013, 0.0008, 0.0013)
  const antennae = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(s * 0.0035, 0.004, -0.0185); g.rotation.x = -0.6; head.add(g)
    blob(g, M(0x6b5640), 0, 0, -0.001, 0.0016, 0.0016, 0.0018)                // escapo
    blob(g, M(0x7d6448), 0, -0.002, -0.0025, 0.0019, 0.0021, 0.0019)         // pedicelo
    blob(g, M(0x9a7a50), 0, -0.006, -0.0035, 0.0024, 0.0042, 0.0022)         // funículo
    const ar = seg(g, DARK, 0.00035, 0.009, s * 0.0015, -0.004, -0.004); ar.rotation.set(-0.9, 0, -s * 0.5) // arista plumosa
    for (let k = 1; k < 6; k++) { const h = seg(ar, DARK, 0.0002, 0.0025, 0, -k * 0.0015, 0); h.rotation.z = (k % 2 ? 1 : -1) * 1.2 }
    return g
  })
  const prob = new THREE.Group(); prob.position.set(0, -0.009, -0.014); head.add(prob)    // trompa (probóscide)
  const rostrum = seg(prob, M(0x6a5236), 0.003, 0.009)
  const haust = seg(rostrum, M(0x8a6a44), 0.0024, 0.012, 0, -0.009, 0)
  const labellum = new THREE.Group(); labellum.position.y = -0.012; haust.add(labellum)
  for (const s of [-1, 1]) blob(labellum, M(0xd9a96a, { r: 0.4 }), s * 0.0034, -0.0012, 0, 0.0048, 0.003, 0.0056)
  // alas con venas y balancines
  const wingGeo = (() => { const sh = new THREE.Shape(); sh.moveTo(0, 0.002); sh.bezierCurveTo(0.02, 0.012, 0.055, 0.014, 0.066, 0.004); sh.bezierCurveTo(0.068, -0.004, 0.05, -0.013, 0.025, -0.011); sh.bezierCurveTo(0.012, -0.009, 0.003, -0.004, 0, 0.002)
    const g = new THREE.ShapeGeometry(sh, 16), uv = g.attributes.uv, pos = g.attributes.position
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.068, (pos.getY(i) + 0.014) / 0.028)
    return g })()
  const wings = [-1, 1].map(s => {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.006, 0.037, -0.008); body.add(pivot)
    const flap = new THREE.Group(); pivot.add(flap)
    const w = new THREE.Mesh(wingGeo, M(0xffffff, { map: wingTex, o: 0.85, r: 0.15, side: THREE.DoubleSide })); w.rotation.x = -Math.PI / 2; if (s < 0) w.scale.y = -1; flap.add(w)
    const halt = seg(body, LEG, 0.0006, 0.006, s * 0.009, 0.03, 0.008); halt.rotation.z = s * 0.6; blob(halt, M(0x8a785c), 0, -0.006, 0, 0.0015, 0.0015, 0.0015)
    return { pivot, flap, s }
  })
  // patas articuladas: cadera → fémur → tibia → tarso
  const legs = []
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.008, 0.014, -0.013 + k * 0.011); body.add(hip)
    const femur = seg(hip, LEG, 0.0016, 0.02)
    const tibia = seg(femur, LEG, 0.0012, 0.019, 0, -0.02, 0)
    const tarsus = seg(tibia, DARK, 0.0009, 0.012, 0, -0.019, 0)
    blob(tarsus, DARK, 0, -0.012, 0, 0.0014, 0.001, 0.0018)
    legs.push({ hip, femur, tibia, tarsus, s, k, phase: (k + (s > 0 ? 1 : 0)) % 2 }) // trípode alterno
  }
  // etiqueta: qué está haciendo (visible de cerca)
  const label = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d')
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, transparent: true, sizeAttenuation: false }))
    sp.scale.set(0.2, 0.0375, 1); sp.position.y = 0.07; sp.renderOrder = 11; root.add(sp)
    let last = ''
    sp.userData.set = txt => { if (txt === last) return; last = txt; g.clearRect(0, 0, 512, 96); g.font = '600 40px "IBM Plex Mono", monospace'; const w = g.measureText(txt).width + 44
      g.fillStyle = 'rgba(4,7,12,.72)'; g.beginPath(); g.roundRect((512 - w) / 2, 14, w, 66, 18); g.fill(); g.fillStyle = '#ffd06b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 256, 48); t.needsUpdate = true }
    return sp
  })()
  const ACT = { dead: 'mosca · muerta de hambre', stand: 'mosca · quieta', walk: 'mosca · andando', back: 'mosca · marcha atrás', feed: 'mosca · comiendo', groom: 'mosca · limpiándose', fly: 'mosca · volando', bonk: '¡choque con el cristal!' }

  // ------------------------------------------------------------------ cerebro
  let rates = { fwd: 0, dnaL: 0, dnaR: 0, mdn: 0, gf: 0, mn9: 0, adn1: 0 }, brainInfo = { status: 'cargando', ratio: 0, spikesPerSec: 0, hot: 0, N: 0, E: 0 }
  const runner = createRunner(m => {
    if (m.type === 'state') { rates = m.rates; Object.assign(brainInfo, { status: 'activo', ratio: m.ratio, spikesPerSec: m.spikesPerSec, hot: m.hot, seizures: m.seizures || 0 }) }
    else if (m.type === 'seizure') { brainInfo.seizures = m.n; brainInfo.lastSeizure = { ...m, when: Date.now() }; mind.info.seizures = (mind.info.seizures || 0) + 1 }
    else if (m.type === 'ready') Object.assign(brainInfo, { status: 'activo', N: m.N, E: m.E })
    else if (m.type === 'progress') brainInfo.status = m.step === 'descarga' ? `descargando conectoma ${m.done}/${m.total}` : 'descomprimiendo conectoma…'
    else if (m.type === 'error') brainInfo.status = 'error: ' + m.message
    if (m.type === 'frame' || m.type === 'conexiones' || m.type === 'seizure') onBrainMsg(m) // ventana del cerebro
  })
  runner.send({ type: 'init', parts, groups })

  // ------------------------------------------------------------------ superficies de verdad (rayos contra la escena)
  // Se puede posar en todo lo que tenga superficie: suelo, paredes, muebles, el canto de una mesa o debajo de ella.
  // Los cristales no los ve (no cuentan como superficie): solo los nota al chocar (mapa de vuelo, kind 2).
  let colliders = null
  const rc = new THREE.Raycaster(), tmpV = new THREE.Vector3()
  function buildColliders() {
    colliders = []
    const skip = new Set(); office.agentRoots().forEach(r => r.traverse(o => skip.add(o))); root.traverse(o => skip.add(o))
    scene.updateMatrixWorld(true)
    scene.traverse(o => {
      if (!o.isMesh || skip.has(o)) return
      const m = o.material; if (!m || Array.isArray(m)) return
      if ((m.transparent && m.opacity < 0.5) || m.blending === THREE.AdditiveBlending) return // cristal, hologramas
      const box = new THREE.Box3().setFromObject(o)
      if (box.max.x - box.min.x > 60 || box.max.z - box.min.z > 60) return // terreno exterior
      colliders.push({ o, box })
    })
  }
  function cast(origin, dir, far) { // primer punto de superficie en esa dirección → { p, n } (normal hacia la mosca)
    if (!colliders) buildColliders()
    rc.set(origin, dir); rc.far = far
    const list = []
    for (const c of colliders) if (rc.ray.intersectBox(c.box, tmpV) && tmpV.distanceTo(origin) <= far) list.push(c.o)
    if (!list.length) return null
    for (const h of rc.intersectObjects(list, false)) {
      if (!h.face) continue
      const M = h.object.matrixWorld.clone()
      if (h.object.isInstancedMesh && h.instanceId != null) { const im = new THREE.Matrix4(); h.object.getMatrixAt(h.instanceId, im); M.multiply(im) }
      const n = h.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(M)).normalize()
      if (n.dot(dir) > 0) n.negate()
      return { p: h.point.clone(), n }
    }
    return null
  }
  const UP = new THREE.Vector3(0, 1, 0)
  function surfaceName(p, n) { if (n.y > 0.8) return p.y < 0.12 ? 'el suelo' : 'encima de algo'; if (n.y < -0.7) return 'boca abajo, debajo de algo'; return p.y > 0.3 ? 'una pared o un lateral' : 'el canto de algo' }
  function spotHere() { // comida u olor bajo las patas (solo sobre superficies horizontales)
    if (!fly.surf || fly.surf.n.y < 0.8) return null
    return SPOTS.find(s => Math.abs(fly.x - s.x) <= s.hx + 0.01 && Math.abs(fly.z - s.z) <= s.hz + 0.01 && Math.abs(fly.y - s.y) < 0.06) || null
  }

  // ------------------------------------------------------------------ cuerpo y conducta
  const fly = { x: SPOTS[9].x, y: SPOTS[9].y, z: SPOTS[9].z, heading: Math.random() * 6.28, spot: SPOTS[9], mode: 'walk', hunger: 0.5, turnBias: 0, bump: 0, steer: 0,
    surf: { n: new THREE.Vector3(0, 1, 0), name: 'encima de algo' }, fwd: new THREE.Vector3(0, 0, -1), dead: 0, lives: 1,
    onSpot: 0, flight: null, explore: true, exploreT: 6, dust: 0, nextDust: 15 + Math.random() * 20, lastEscape: -99, t: 0, gfHold: 0 }
  const inputs = { sugar: 0, bitter: 0, lc4: 0, jo: 0, or56a: 0, p9L: 0, p9R: 0 }
  const prevDist = new Map()
  let lastSend = 0, follow = false

  // ---------------------------------------------------------------- mapa de vuelo (rejilla de 0,25 m)
  // hmap: altura de lo que hay en cada celda (muebles, paredes) · kind: 1 pared/fachada, 2 cristal
  // La mosca VE las paredes y los objetos (los rodea o pasa por encima), pero NO ve los cristales: se choca.
  const FC = 0.25, FW = Math.ceil(58 / FC), FH = Math.ceil(46 / FC), CRUISE = 1.9, CLEAR = CRUISE - 0.25
  // ---- lo que ELLA sabe (fase E2): su propio mapa, solo con lo que perciben sus sentidos; se guarda en el PC
  const mind = createFlyMap({ FC, FW, FH })
  let insideCells = null, memRoute = null, memRouteT = -99, memGoal = null
  const syncGlass = () => { for (let c = 0; c < mind.know.length; c++) if (mind.know[c] === mind.GLASS) learned[c] = Infinity }
  if (memory) memory.load().then(o => { if (o && mind.decode(o)) { syncGlass(); fly.lives = Math.max(fly.lives, (o.info?.deaths || 0) + 1) } }).catch(() => {})
  let saveT = 0
  function saveMemory() { if (memory) memory.save(mind.encode()).catch?.(() => {}) }
  const hmap = new Float32Array(FW * FH), kind = new Uint8Array(FW * FH), learned = new Float64Array(FW * FH)
  const outsideCell = new Uint8Array(FW * FH) // fuera del edificio (no lo «ve»: simplemente no se puede ir)
  const wallTop = new Float32Array(FW * FH) // altura real de la pared o el cristal de cada celda (los tabiques bajos se sobrevuelan)
  let solidInfl = null
  const cellAt = (x, z) => { const i = Math.floor(x / FC), j = Math.floor(z / FC); return i < 0 || j < 0 || i >= FW || j >= FH ? -1 : j * FW + i }
  function raster(x1, z1, x2, z2, fn) {
    const i1 = Math.max(0, Math.floor(x1 / FC)), i2 = Math.min(FW - 1, Math.floor((x2 - 1e-6) / FC))
    const j1 = Math.max(0, Math.floor(z1 / FC)), j2 = Math.min(FH - 1, Math.floor((z2 - 1e-6) / FC))
    for (let j = j1; j <= j2; j++) for (let i = i1; i <= i2; i++) fn(j * FW + i)
  }
  function buildMap() {
    const skip = new Set(); office.agentRoots().forEach(r => r.traverse(o => skip.add(o))); root.traverse(o => skip.add(o))
    const box = new THREE.Box3(); scene.updateMatrixWorld(true)
    scene.traverse(o => {
      if (!o.isMesh || skip.has(o)) return
      const m = o.material
      if (m && !Array.isArray(m) && (m.blending === THREE.AdditiveBlending || (m.transparent && m.opacity < 0.5))) return // luz, holograma, cristal (los cristales van aparte)
      box.setFromObject(o)
      if (box.max.y < 0.06 || box.min.y > CRUISE + 0.2) return // suelos, alfombras y lo que queda por encima del vuelo (rótulos)
      if (box.max.x - box.min.x > 25 || box.max.z - box.min.z > 25) return // terreno
      raster(box.min.x, box.min.z, box.max.x, box.max.z, c => { if (box.max.y > hmap[c]) hmap[c] = box.max.y })
    })
    for (const w of office.wallSegments) raster(w.minX - 0.03, w.minZ - 0.03, w.maxX + 0.03, w.maxZ + 0.03, c => { kind[c] = w.kind === 'glass' ? (kind[c] === 1 ? 1 : 2) : 1; wallTop[c] = Math.max(wallTop[c], w.kind === 'outer' ? 99 : (w.top ?? 2.7)) }) // medias paredes de la periferia: pared invisible hasta arriba
    for (let c = 0; c < kind.length; c++) { const x = ((c % FW) + 0.5) * FC, z = (((c / FW) | 0) + 0.5) * FC
      if (!((x > 8.0 && x < 55.9 && z > 3.1 && z < 26.9) || (x > 0.1 && x <= 8.0 && z > 8.0 && z < 22.0) || (x > 32.1 && x < 55.9 && z > 26.5 && z < 44.9))) { kind[c] = 1; wallTop[c] = 99; outsideCell[c] = 1 } } // fuera del edificio: a ninguna altura
    // lo que ella ve como obstáculo (paredes y objetos altos), con un margen de una celda
    const solid = new Uint8Array(FW * FH)
    for (let c = 0; c < solid.length; c++) solid[c] = kind[c] === 1 || (kind[c] !== 2 && hmap[c] > CLEAR) ? 1 : 0
    solidInfl = new Uint8Array(FW * FH)
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
      let v = 0; for (let dj = -1; dj <= 1 && !v; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < FW && b < FH && solid[b * FW + a]) { v = 1; break } }
      solidInfl[j * FW + i] = v
    }
  }
  // un cristal ya aprendido se evita con el mismo margen que una pared; cerca del despegue y del aterrizaje
  // (1 m) puede acercarse a objetos altos (hojas de una planta, el holograma) pero nunca cruzar una pared
  let exemptA = null, exemptB = null
  const nearEnd = c => { const x = ((c % FW) + 0.5) * FC, z = (((c / FW) | 0) + 0.5) * FC; return (exemptA && Math.hypot(x - exemptA[0], z - exemptA[1]) < 1.0) || (exemptB && Math.hypot(x - exemptB[0], z - exemptB[1]) < 1.0) }
  const learnedNear = (c, now) => { const ci = c % FW, cj = (c / FW) | 0
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = ci + di, b = cj + dj; if (a >= 0 && b >= 0 && a < FW && b < FH && kind[b * FW + a] === 2 && learned[b * FW + a] > now) return true }
    return false }
  const planBlocked = (c, now) => (solidInfl[c] && (kind[c] === 1 || !nearEnd(c))) || learnedNear(c, now)
  function astar(s, g, now) {
    const N = FW * FH, dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), closed = new Uint8Array(N)
    const heap = [], hx = g % FW, hz = (g / FW) | 0
    const h = n => Math.hypot((n % FW) - hx, ((n / FW) | 0) - hz)
    const push = (n, f) => { heap.push([f, n]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p } }
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m } } return top }
    dist[s] = 0; push(s, h(s))
    while (heap.length) {
      const [, cur] = pop(); if (closed[cur]) continue; closed[cur] = 1; if (cur === g) break
      const ci = cur % FW, cj = (cur / FW) | 0
      for (const [di, dj, w] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]) {
        const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= FW || b >= FH) continue
        const n = b * FW + a
        if (n !== g && planBlocked(n, now)) continue
        if (di && dj && (planBlocked(cj * FW + a, now) || planBlocked(b * FW + ci, now))) continue
        const nd = dist[cur] + w; if (nd < dist[n]) { dist[n] = nd; prev[n] = cur; push(n, nd + h(n)) }
      }
    }
    if (s !== g && prev[g] < 0) return null
    const out = []; for (let n = g; n !== -1; n = prev[n]) { out.unshift(n); if (n === s) break }
    return out
  }
  const centre = c => [((c % FW) + 0.5) * FC, (((c / FW) | 0) + 0.5) * FC]
  function visible(a, b, now) { // ¿línea recta libre de lo que ella ve?
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.08)
    for (let k = 1; k < n; k++) { const c = cellAt(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); if (c >= 0 && planBlocked(c, now)) return false }
    return true
  }
  // ruta: subir a altura de crucero, volar por tramos rectos, bajar al destino
  function plan(fromX, fromY, fromZ, to, now) {
    if (!solidInfl) buildMap()
    const s = cellAt(fromX, fromZ), g = cellAt(to.x, to.z)
    exemptA = [fromX, fromZ]; exemptB = [to.x, to.z]
    const cells = astar(s, g, now); exemptA = exemptB = null; if (!cells) return null
    const pts = cells.map(centre); pts[0] = [fromX, fromZ]; pts[pts.length - 1] = [to.x, to.z]
    exemptA = [fromX, fromZ]; exemptB = [to.x, to.z]
    const pulled = [pts[0]]; let k = 0
    while (k < pts.length - 1) { let j = pts.length - 1; while (j > k + 1 && !visible(pts[k], pts[j], now)) j--; pulled.push(pts[j]); k = j }
    exemptA = exemptB = null
    const way = [new THREE.Vector3(fromX, fromY, fromZ), new THREE.Vector3(fromX, CRUISE, fromZ)]
    for (let i = 1; i < pulled.length - 1; i++) way.push(new THREE.Vector3(pulled[i][0], CRUISE, pulled[i][1]))
    way.push(new THREE.Vector3(to.x, CRUISE, to.z), new THREE.Vector3(to.x, to.y, to.z))
    return way
  }
  const flightStats = { reflexLog: [], flights: 0, glassBonks: 0, objectHits: 0, wallHits: 0, glassThrough: 0, noRoute: 0, log: [] }
  function hop(to, target, reason) {
    const d = Math.hypot(to.x - fly.x, to.z - fly.z), n = Math.max(2, Math.ceil(d / 0.08))
    let top = Math.max(fly.y, to.y) + 0.25
    for (let k = 0; k <= n; k++) {
      const c = cellAt(fly.x + (to.x - fly.x) * k / n, fly.z + (to.z - fly.z) * k / n); if (c < 0) return false
      if (kind[c]) return false // pared o cristal en medio: mejor un vuelo planificado
      top = Math.max(top, hmap[c] + 0.12)
    }
    if (top > CRUISE) return false
    const way = [new THREE.Vector3(fly.x, fly.y, fly.z), new THREE.Vector3(fly.x, top, fly.z), new THREE.Vector3(to.x, top, to.z), new THREE.Vector3(to.x, to.y, to.z)]
    flightStats.flights++
    fly.flight = { way, seg: 0, segT: 0, target, to, reason, from: { x: fly.x, z: fly.z } }
    fly.mode = 'fly'; fly.spot = null
    return true
  }
  // anda por la superficie en la que está (suelo, pared, debajo de una mesa…), pegada a ella; en un borde o ante un
  // obstáculo, se da la vuelta
  let stickT = 0, spins = []
  const badSpots = [] // { x, y, z, until }: donde no ha podido posarse o andar; los evita ~20 s
  const isBad = p => badSpots.some(b => b.until > fly.t && Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < 0.45)
  function spun() { const now = fly.t; spins.push(now); spins = spins.filter(x => now - x < 2)
    if (spins.length > 6) { spins = []; badSpots.push({ x: fly.x, y: fly.y, z: fly.z, until: now + 20 }); takeOff(null, 'se cansa de dar vueltas') } }
  function walkOnSurface(turn, speed, dt) {
    const n = fly.surf.n, p = new THREE.Vector3(fly.x, fly.y, fly.z)
    fly.fwd.applyAxisAngle(n, -turn * dt).projectOnPlane(n).normalize()
    if (Math.abs(speed) < 1e-4) return
    const dir = fly.fwd.clone().multiplyScalar(Math.sign(speed))
    if (cast(p.clone().addScaledVector(n, 0.01), dir, 0.03)) { fly.fwd.applyAxisAngle(n, Math.PI * (0.6 + Math.random() * 0.8)); spun(); return } // algo delante
    const next = p.clone().addScaledVector(fly.fwd, speed * dt)
    stickT -= dt
    if (stickT <= 0) {
      stickT = 0.08
      const probe = cast(next.clone().addScaledVector(n, 0.04), n.clone().negate(), 0.09)
      if (!probe || probe.n.dot(n) < 0.6) { fly.fwd.applyAxisAngle(n, Math.PI * (0.7 + Math.random() * 0.6)); spun(); return } // borde: media vuelta
      next.copy(probe.p); n.copy(probe.n)
    }
    fly.x = next.x; fly.y = next.y; fly.z = next.z
    fly.spot = spotHere()
  }
  function wander() { // despegue voluntario: a menudo un saltito (se posa en lo primero que vea); si no, explora
    if (Math.random() < 0.5) takeOff(null, 'saltito', null, true)
    else takeOff(null, 'explorando')
  }
  // ---------------------------------------------------------------- vuelo libre (sin ruta planificada)
  // Basado en los estudios de vuelo libre de Drosophila:
  //  · tramos rectos (el rumbo lo sostienen los halterios) separados por giros bruscos, «sacádicos», de ~60-120°
  //    en ~0,1 s (Tammero y Dickinson 2002, J Exp Biol 205:2785);
  //  · el sacádico lo dispara la EXPANSIÓN de la imagen (algo se le viene encima) y va hacia el lado que se expande
  //    menos; a poca velocidad, en cambio, la atrae lo que se expande (aterrizar) (Reiser y Dickinson);
  //  · huele con las dos antenas y gira hacia la que huele más (Duistermars et al. 2009); en aire quieto y cerca
  //    del olor baja y gira una y otra vez hacia el mismo lado, «sink and circle» (van Breugel y Stupski 2024);
  //  · frena al acercarse al sitio donde se posa. NO conoce la planta: pasa las puertas si sus giros la llevan por
  //    el hueco; no ve los cristales (se choca con ellos y luego recuerda ese cristal 2 min).
  const FL = { cruise: 0.85, see: 3.2, rays: [-110, -70, -40, -20, -8, 0, 8, 20, 40, 70, 110].map(d => d * Math.PI / 180) }
  Object.assign(flightStats, { saccades: 0, avoidSaccades: 0, reflexSaccades: 0, landings: 0, retargets: 0, airTime: 0, longestFlight: 0 })
  const fwdOf = h => [-Math.sin(h), -Math.cos(h)] // h crece = gira a la izquierda
  const blocks = (c, y, now, near) => c < 0 || (kind[c] === 1 && y < wallTop[c] + 0.08) || (kind[c] === 2 && learned[c] > now && y < wallTop[c] + 0.08) || (!near && kind[c] === 0 && hmap[c] > y - 0.12)
  // lo que ve en una dirección a su altura: libre hasta lo primero que tapa (pared o mueble); los cristales no los ve
  function scanRay(h, y, now) {
    const [dx, dz] = fwdOf(h)
    for (let d = 0.15; d <= FL.see; d += 0.15) {
      const c = cellAt(fly.x + dx * d, fly.z + dz * d); if (c < 0) return
      if (kind[c] === 1 && y < wallTop[c] + 0.08) { if (!outsideCell[c]) mind.seeWall(c); return } // paredes (incluidas las invisibles de la periferia)
      if (kind[c] === 2 && learned[c] > now) return
      if (kind[c] === 0 && hmap[c] > y - 0.12) { mind.seeFurniture(c, hmap[c]); return }
      if (kind[c] === 0 && hmap[c] > 0.15) mind.seeFurniture(c, hmap[c]) // lo ve por debajo (una mesa al sobrevolarla)
      else mind.seeFree(c)
    }
  }
  function rayDist(h, y, now) { const [dx, dz] = fwdOf(h); for (let d = 0.1; d <= FL.see; d += 0.1) if (blocks(cellAt(fly.x + dx * d, fly.z + dz * d), y, now, false)) return d; return Infinity }
  function seesSpot(to, now) { // línea de visión (las paredes tapan; los cristales no, salvo los ya «aprendidos»)
    const d = Math.hypot(to.x - fly.x, to.z - fly.z), n = Math.ceil(d / 0.1)
    for (let k = 1; k < n; k++) { const c = cellAt(fly.x + (to.x - fly.x) * k / n, fly.z + (to.z - fly.z) * k / n); if (c < 0 || (kind[c] === 1 && wallTop[c] > Math.min(fly.y, to.y)) || (kind[c] === 2 && learned[c] > now && wallTop[c] > Math.min(fly.y, to.y))) return false }
    return true
  }
  const odorAt = (x, z) => { let o = 0; for (const s of SPOTS) if (s.sugar) o += s.sugar * Math.exp(-Math.hypot(s.x - x, s.z - z) / 1.2); return o }
  const bearingTo = (x, z) => { const want = Math.atan2(-(x - fly.x), -(z - fly.z)); return ((want - fly.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI }
  function takeOff(target, reason, awayFrom, hop = false) {
    if (!solidInfl) buildMap()
    const to = target ? { x: target.x + (Math.random() - 0.5) * target.hx, y: target.y, z: target.z + (Math.random() - 0.5) * target.hz, n: UP.clone(), food: true } : null
    const n = fly.surf?.n || UP
    if (Math.abs(n.y) < 0.7) fly.heading = Math.atan2(-n.x, -n.z) + (Math.random() - 0.5) * 1.2 // desde una pared: se separa de ella
    else { const f = fly.fwd; if (Math.hypot(f.x, f.z) > 0.2) fly.heading = Math.atan2(-f.x, -f.z) }
    if (n.y < -0.7) fly.y -= 0.03 // desde debajo de una mesa: se deja caer
    if (awayFrom) fly.heading = Math.atan2(fly.x - awayFrom.x, fly.z - awayFrom.z) + (Math.random() - 0.5) * 0.8 // huye en dirección contraria
    fly.surf = null
    flightStats.flights++; mind.info.flights++
    fly.flight = { free: true, target, to, reason, age: 0, v: 0.25, vWant: FL.cruise, rise: n.y < -0.7 ? 0 : 0.3, alt: hop ? Math.max(0.4, fly.y + 0.3) : 1.3 + Math.random() * 0.8,
      next: 0.3 + Math.random() * 0.6, sacc: null, lastSacc: -1, circle: Math.random() < 0.5 ? 1 : -1, lost: 0, hop, land: !!to, from: { x: fly.x, z: fly.z } }
    fly.mode = 'fly'; fly.spot = null
    return true
  }
  function saccade(F, dir, amp, why) {
    F.sacc = { dir, left: amp, rate: Math.max(10, amp / 0.09) } // ~90° en ~0,1 s
    if (!F.to) F.alt = Math.max(0.35, Math.min(2.35, F.alt + (Math.random() - 0.5) * 1.1)) // vuela en 3D: cambia de altura en los giros
    F.lastSacc = fly.t; F.vWant = FL.cruise * (0.75 + Math.random() * 0.55)
    flightStats.saccades++; if (why === 'evitar') flightStats.avoidSaccades++; if (why === 'reflejo') flightStats.reflexSaccades++
  }
  function freeFlight(dt, now) {
    const F = fly.flight; F.age += dt; flightStats.airTime += dt; flightStats.longestFlight = Math.max(flightStats.longestFlight, F.age)
    const hungry = fly.hunger > 0.45
    // ganas de posarse: crecen con el tiempo en el aire (y mucho si es un saltito)
    const wish = F.hop ? 1 : Math.min(1, Math.max(0, (F.age - 4) / 14))
    // comida: si tiene hambre y la huele fuerte, va a por la fuente que vea (sin olor no sabe dónde hay comida)
    if (hungry && !F.to?.food) {
      const food = SPOTS.filter(s => s.sugar && Math.hypot(s.x - fly.x, s.z - fly.z) < 3 && seesSpot(s, now)).sort((a, b) => Math.hypot(a.x - fly.x, a.z - fly.z) - Math.hypot(b.x - fly.x, b.z - fly.z))[0]
      if (food) { F.target = food; F.to = { x: food.x, y: food.y, z: food.z, n: UP.clone(), food: true }; F.land = true; flightStats.retargets++ }
    }
    // posarse en lo que tiene delante (o debajo): rayo de la vista; los cristales no los ve
    if (!F.to && F.rise <= 0 && Math.random() < wish * dt * 2.5) {
      const [hx, hz] = fwdOf(fly.heading), down = fly.y < 0.6 || Math.random() < 0.35 ? -0.9 : -0.15 - Math.random() * 0.3
      const dir = new THREE.Vector3(hx, down, hz).normalize(), hit = cast(new THREE.Vector3(fly.x, fly.y, fly.z), dir, 2.2)
      if (hit && !isBad(hit.p) && hit.p.distanceTo(new THREE.Vector3(fly.x, fly.y, fly.z)) > 0.15) { F.to = { x: hit.p.x, y: hit.p.y, z: hit.p.z, n: hit.n }; F.land = true }
    }
    if (F.to && F.age > 60) { F.to = null; F.land = false; F.age = 30 } // no consigue llegar: lo deja
    if (F.to && !F.to.food && !seesSpot(F.to, now)) { F.unseen = (F.unseen || 0) + dt; if (F.unseen > 3) { F.to = null; F.unseen = 0 } } else F.unseen = 0 // lo ha perdido de vista
    const to = F.to || { x: fly.x, y: fly.y, z: fly.z }, dH = Math.hypot(to.x - fly.x, to.z - fly.z), d3 = Math.hypot(dH, to.y - fly.y)
    const sees = !!F.to && seesSpot(to, now)
    const landing = !!F.to && sees && (d3 < 1.4 || dH < 0.5)
    F.nearT = landing && d3 < 0.35 ? (F.nearT || 0) + dt : 0
    F.landT = landing ? (F.landT || 0) + dt : 0
    if (F.nearT > 3 || F.landT > 6) { F.landT = 0; badSpots.push({ x: F.to.x, y: F.to.y, z: F.to.z, until: fly.t + 20 }); F.to = null; F.nearT = 0; F.hop = false; F.age = 0 } // no hay manera: se aleja y lo evita un rato
    // ---- vista: expansión por zonas del campo visual
    let eL = 0, eR = 0, front = Infinity
    if (!landing) for (const th of FL.rays) {
      const d = rayDist(fly.heading + th, fly.y, now); if (d === Infinity) continue
      const e = F.v * Math.max(0.15, Math.cos(th)) / d
      if (th > 0.01) eL += e; else if (th < -0.01) eR += e; else { eL += e / 2; eR += e / 2 }
      if (Math.abs(th) < 0.36) front = Math.min(front, d)
    }
    F.expansion = landing || F.v < 0.05 ? 0 : F.v / front
    // ---- olfato: dos antenas (separación exagerada a escala de la oficina)
    const [fx, fz] = fwdOf(fly.heading), lx = -fz, lz = fx // lateral izquierdo
    const oL = odorAt(fly.x + lx * 0.25, fly.z + lz * 0.25), oR = odorAt(fly.x - lx * 0.25, fly.z - lz * 0.25), oC = (oL + oR) / 2
    // hacia dónde «quiere» girar (llega a sus neuronas de explorar izq./der.): olor, sitio que ve, menos expansión
    F.wantTurn = (oL - oR) * 3 + (F.to ? Math.sign(bearingTo(F.to.x, F.to.z)) * 0.4 : 0) + (eR - eL) * 0.3
    // ---- giros
    if (F.sacc) {
      const step = Math.min(F.sacc.left, F.sacc.rate * dt); fly.heading += F.sacc.dir * step; F.sacc.left -= step
      fly.bank = F.sacc.dir * 0.7
      if (F.sacc.left <= 1e-4) F.sacc = null
    } else if (landing) { // aproximación: se orienta al sitio y frena
      const b = bearingTo(to.x, to.z); fly.heading += Math.max(-4 * dt, Math.min(4 * dt, b)); fly.bank *= 0.9
    } else {
      fly.bank *= Math.pow(0.02, dt)
      fly.heading += (Math.random() - 0.5) * 0.5 * dt // tramo recto: casi sin desviarse
      F.next -= dt
      const expansion = F.expansion
      F.avoidTimes = (F.avoidTimes || []).filter(x => now - x < 1)
      if (F.avoidTimes.length >= 3 && !(F.climb > 0)) { // rodeada
        F.avoidTimes = []
        const [ax, az] = fwdOf(fly.heading), ca = cellAt(fly.x + ax * 0.35, fly.z + az * 0.35)
        const furniture = ca >= 0 && kind[ca] === 0 && hmap[ca] < 2.0
        if (furniture && fly.y < 2.0) F.climb = 1.2 // un mueble con sitio encima: sube para pasar por arriba
        else { saccade(F, Math.random() < 0.5 ? 1 : -1, Math.PI * (0.8 + Math.random() * 0.25), 'evitar'); F.alt = 0.9 + Math.random() * 0.8 } // una pared (no tiene «arriba»): media vuelta y baja
      }
      if (F.climb > 0) { F.climb -= dt }
      else if (F.rise <= 0 && now - F.lastSacc > 0.15 && (expansion > 1.15 || front < 0.45)) {
        F.avoidTimes.push(now)
        const dir = Math.abs(eL - eR) < 0.05 ? (Math.random() < 0.5 ? 1 : -1) : (eL > eR ? -1 : 1)
        saccade(F, dir, 1.1 + Math.random() * 0.8 + (front < 0.3 ? 0.7 : 0), 'evitar')
      } else if (F.next <= 0) {
        F.next = 0.35 + -Math.log(1 - Math.random()) * 0.75 // entre sacádicos: media ~1,1 s
        if (!F.to && Math.random() < 0.2) { F.alt = Math.max(0.35, Math.min(2.35, F.alt + (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.6))); return null } // sube o baja sin girar
        const b = F.to ? bearingTo(to.x, to.z) : 0
        if (F.to && sees && dH < 7) { if (Math.abs(b) > 0.25) saccade(F, Math.sign(b), Math.min(Math.PI * 0.85, Math.abs(b) + (Math.random() - 0.5) * 0.4), 'ver') }
        else if (hungry && oC > 0.12 && Math.abs(oL - oR) > 0.004) saccade(F, oL > oR ? 1 : -1, 0.5 + Math.random() * 0.9, 'oler')
        else if (hungry && oC > 0.5) saccade(F, F.circle, 0.9 + Math.random() * 0.6, 'oler') // «sink and circle»
        else if (hungry && (memGoal = mind.bestFood(fly.x, fly.z)) && memGoal.d > 1.5 && Math.random() < 0.85) { // recuerda dónde había comida
          if (now - memRouteT > 3) { memRoute = mind.route(cellAt(fly.x, fly.z), memGoal.c); memRouteT = now }
          let wx = memGoal.x, wz = memGoal.z
          if (memRoute) for (const c of memRoute) { const [x, z] = mind.xz(c); if (Math.hypot(x - fly.x, z - fly.z) > 1.3) { wx = x; wz = z; break } }
          const bw = bearingTo(wx, wz); if (Math.abs(bw) > 0.2) saccade(F, Math.sign(bw), Math.min(Math.PI * 0.85, Math.abs(bw) + (Math.random() - 0.5) * 0.35), 'recuerdo')
        }
        else { const neural = (rates.dnaR - rates.dnaL) - fly.turnBias // DNa: más a la derecha → gira a la derecha
          const toward = Math.abs(neural) > 1.5 && Math.random() < 0.75 ? (neural > 0 ? -1 : 1) : F.to && Math.random() < 0.55 ? Math.sign(b) || 1 : (Math.random() < 0.5 ? 1 : -1)
          saccade(F, toward, Math.exp(Math.log(0.9) + (Math.random() - 0.5) * 1.2), 'espontáneo') }
      }
    }
    // ---- velocidad y altura
    F.vWant = landing ? Math.max(0.12, Math.min(FL.cruise, d3 * 0.9)) : F.vWant
    F.v += (F.vWant * (F.sacc ? 0.75 : 1) - F.v) * Math.min(1, dt * 3)
    F.alt = Math.max(0.35, Math.min(2.35, F.alt + (Math.random() - 0.5) * 0.4 * dt - (hungry && oC > 0.5 ? 0.15 * dt : 0)))
    let yWant = F.alt
    if (F.to && sees && !landing) yWant = Math.max(F.to.y + 0.25, Math.min(F.alt, F.to.y + dH * 0.8)) // planea hacia el sitio, bajando según se acerca
    if (!landing) { // lo que hay justo delante, si es bajo (mesas, sofás), lo pasa por encima
      const [ax, az] = fwdOf(fly.heading)
      for (let d = 0.2; d <= 0.8; d += 0.2) { const c = cellAt(fly.x + ax * d, fly.z + az * d); if (c >= 0 && kind[c] === 0 && hmap[c] < 2.2) yWant = Math.max(yWant, hmap[c] + 0.2) }
    } else yWant = Math.abs(to.n?.y ?? 1) < 0.7 || (to.n?.y ?? 1) < 0 ? to.y : (dH < 0.3 ? to.y + 0.004 : Math.max(to.y + 0.15, Math.min(fly.y, to.y + dH * 0.6))) // a una pared o un techo: directa a su altura
    if (F.rise > 0) { F.rise -= dt; yWant = Math.max(yWant, fly.y + 0.3) }
    if (F.climb > 0) { yWant = Math.min(2.45, fly.y + 0.6); F.alt = Math.max(F.alt, Math.min(2.35, fly.y + 0.5)) }
    const vy = Math.max(-0.8, Math.min(0.9, (yWant - fly.y) * (landing ? 5 : 2.2))) + (landing ? 0 : Math.sin(fly.t * 2.3) * 0.05)
    // ---- viento de alguien que pasa cerca: la desvía un poco
    let wx = 0, wz = 0
    for (const a of office.agentPositions()) { const d = Math.hypot(a.x - fly.x, a.z - fly.z); if (a.moving && d < 1.2) { wx += (fly.x - a.x) / d * (1.2 - d) * 0.25; wz += (fly.z - a.z) / d * (1.2 - d) * 0.25 } }
    // ---- moverse, con reflejo de última hora (nunca atraviesa una pared ni un mueble)
    const [mx, mz] = fwdOf(fly.heading)
    let nx = fly.x + (mx * F.v + wx) * dt, nz = fly.z + (mz * F.v + wz) * dt, ny = Math.min(2.45, Math.max(0.01, fly.y + vy * dt))
    const near = landing && Math.hypot(nx - to.x, nz - to.z) < 0.35
    if (landing && dH < 0.15) { const k = Math.min(1, Math.max(0.12, F.v) * dt / Math.max(dH, 1e-6)); nx = fly.x + (to.x - fly.x) * k; nz = fly.z + (to.z - fly.z) * k } // últimos cm: directa al punto, sin dar vueltas
    const steps = Math.max(1, Math.ceil(Math.hypot(nx - fly.x, nz - fly.z) / 0.04))
    let block = null
    const here = cellAt(fly.x, fly.z)
    for (let k = 1; k <= steps && !block; k++) {
      const x = fly.x + (nx - fly.x) * k / steps, z = fly.z + (nz - fly.z) * k / steps, c = cellAt(x, z)
      if (c === here && kind[c] !== 0) continue // está en la celda de una pared o de un cristal (posada o tras chocar): puede separarse de ella
      if (c >= 0 && kind[c] === 2 && !(learned[c] > now) && ny < wallTop[c]) block = { glass: true, x: fly.x + (nx - fly.x) * (k - 1) / steps, z: fly.z + (nz - fly.z) * (k - 1) / steps }
      else if (!near && blocks(c, ny, now, false)) block = { glass: false, c } // en el último tramo hacia una superficie vista, nada se interpone
    }
    if (block?.glass) return block
    if (block && blocks(cellAt(fly.x, fly.z), fly.y, now, false) && kind[cellAt(fly.x, fly.z)] === 0 && fly.y < 2.42) { // metida en la zona de un MUEBLE: sale por arriba, sin girar (hasta 2,45 m: pasa sobre las librerías)
      fly.y = Math.min(2.4, fly.y + 0.7 * dt); F.climb = 0.4; F.v *= 0.9; return null }
    if (block) {
      if (flightStats.reflexLog.length < 40) { const bc = block.c, cc = cellAt(fly.x, fly.z); flightStats.reflexLog.push(`t ${now.toFixed(1)} en ${fly.x.toFixed(2)},${fly.y.toFixed(2)},${fly.z.toFixed(2)} bloquea celda ${bc} tipo ${bc >= 0 ? kind[bc] : 'fuera'} alto ${bc >= 0 ? hmap[bc].toFixed(2) : '-'} aprendida ${bc >= 0 && learned[bc] > now} actual tipo ${kind[cc]} alto ${cc >= 0 ? hmap[cc].toFixed(2) : '-'}`) }
      fly.y = ny; if (!F.sacc) saccade(F, Math.random() < 0.5 ? 1 : -1, Math.PI * (0.6 + Math.random() * 0.3), 'reflejo'); F.v *= 0.5; return null }
    fly.x = nx; fly.z = nz; fly.y = ny
    if (landing && dH < 0.03 && Math.abs(fly.y - to.y) < 0.03) { // se posa, con las patas hacia la superficie
      fly.x = to.x; fly.y = to.y; fly.z = to.z
      const n = (to.n || UP).clone().normalize()
      const f = Math.abs(n.y) < 0.7 ? UP.clone().projectOnPlane(n) : new THREE.Vector3(mx, 0, mz).projectOnPlane(n)
      for (const alt of [[1, 0, 0], [0, 0, 1], [0, 1, 0]]) if (f.lengthSq() < 1e-4) f.set(...alt).projectOnPlane(n)
      fly.surf = { n, name: surfaceName(new THREE.Vector3(fly.x, fly.y, fly.z), n) }; fly.fwd = f.normalize()
      fly.mode = 'walk'; fly.spot = spotHere(); fly.onSpot = 0; fly.flight = null; fly.bank = 0; flightStats.landings++; mind.info.landings++
      flightStats.where = flightStats.where || {}; flightStats.where[fly.surf.name] = (flightStats.where[fly.surf.name] || 0) + 1
    }
    return null
  }
  function chooseSpot(avoid) {
    const cand = SPOTS.filter(s => s !== fly.spot && (!avoid || Math.hypot(s.x - avoid.x, s.z - avoid.z) > 4))
    const weights = cand.map(s => (1 + (fly.hunger > 0.6 && s.sugar ? 3 * fly.hunger : 0) - (s.bitter || s.odor ? 0.5 : 0)) * Math.exp(-Math.hypot(s.x - fly.x, s.z - fly.z) / (avoid ? 8 : 4))) // prefiere lo cercano
    let r = Math.random() * weights.reduce((a, b) => a + b, 0)
    for (let i = 0; i < cand.length; i++) { r -= weights[i]; if (r <= 0) return cand[i] }
    return cand[0]
  }

  function senses(dt) {
    const s = fly.spot, landed = fly.mode !== 'fly' && fly.mode !== 'bonk'
    inputs.sugar = landed && s?.sugar ? 230 * s.sugar * (0.25 + 0.75 * fly.hunger) : 0 // la sensibilidad al azúcar depende del hambre (cuerpo)
    inputs.bitter = landed && s?.bitter ? 230 * s.bitter : 0
    if (landed && !fly.dead) { const c = cellAt(fly.x, fly.z)
      if (s?.sugar) mind.tasteFood(c, s.sugar, fly.t); else if (s?.bitter || s?.odor) mind.tasteBad(c, fly.t)
      else if (mind.food.has(c) && fly.surf?.n.y > 0.8 && fly.onSpot > 3) mind.noFood(c) } // donde recordaba comida ya no hay
    inputs.or56a = landed && s?.odor ? 220 * s.odor : 0
    // LC4: algo se acerca (solo los personajes; la cámara es un observador invisible). Expansión ≈ tamaño·acercamiento / d²
    let loom = 0, threat = null
    const consider = (key, x, y, z, size) => {
      const d = Math.max(0.15, Math.hypot(x - fly.x, y - fly.y, z - fly.z)), prev = prevDist.get(key) ?? d
      const closing = (prev - d) / Math.max(dt, 1e-3); prevDist.set(key, d)
      const L = size * Math.max(0, closing) / (d * d)
      if (L > loom) { loom = L; threat = { x, z } }
    }
    for (const a of office.agentPositions()) consider(a.key, a.x, 1.3, a.z, 0.35)
    // la respuesta de LC4 se mantiene un instante tras el estímulo (sube rápido, baja en ~0,4 s)
    const lc4Now = Math.min(260, loom * 260)
    inputs.lc4 = lc4Now > inputs.lc4 ? lc4Now : inputs.lc4 * Math.exp(-dt / 0.4)
    // órgano de Johnston: corriente de aire de alguien que pasa cerca + motas de polvo de vez en cuando
    let wind = 0
    for (const a of office.agentPositions()) { const d = Math.hypot(a.x - fly.x, a.z - fly.z); if (a.moving && d < 1.3) wind = Math.max(wind, 1 - d / 1.3) }
    fly.nextDust -= dt
    if (fly.nextDust <= 0) { fly.dust = 3.5; fly.nextDust = 25 + Math.random() * 35 }
    if (fly.dust > 0) fly.dust -= dt
    if (fly.bump > 0) fly.bump -= dt
    inputs.jo = Math.max(landed ? Math.max(wind * 220, fly.dust > 0 ? 300 : 0) : 0, fly.bump > 0 ? 260 : 0) // el golpe contra un cristal también sacude las antenas
    // impulso de explorar (entrada a P9): a ratos anda, a ratos se queda quieta
    fly.exploreT -= dt
    if (fly.exploreT <= 0) { fly.explore = !fly.explore; fly.exploreT = fly.explore ? 6 + Math.random() * 10 : 1.2 + Math.random() * 3 }
    // intención de explorar a izq./der. (entradas a P9 de cada lado), con deriva aleatoria: así su cerebro alterna los giros
    fly.steer += (-fly.steer * 0.5 + (Math.random() - 0.5) * 3.2) * dt
    fly.steer = Math.max(-1, Math.min(1, fly.steer))
    const drive = landed && fly.explore && fly.mode !== 'feed' ? 95 : 0
    inputs.p9L = drive * (1 + 0.6 * fly.steer); inputs.p9R = drive * (1 - 0.6 * fly.steer)
    const F = fly.mode === 'fly' && fly.flight?.free ? fly.flight : null
    if (F) { // en vuelo: el aire en las antenas, lo que se le viene encima y hacia qué lado quiere ir
      inputs.jo = Math.max(inputs.jo, Math.min(110, (F.v / FL.cruise) * 70))
      inputs.lc4 = Math.max(inputs.lc4, Math.min(220, (F.expansion || 0) * 60))
      const want = Math.max(-1, Math.min(1, (F.wantTurn || 0) + fly.steer * 0.5))
      inputs.p9L = 45 * (1 + 0.7 * want); inputs.p9R = 45 * (1 - 0.7 * want)
    }
    return threat
  }

  // choque contra un cristal (no lo ve): rebote, aturdida, y recuerda ese panel (de puerta a puerta) 2 minutos
  function bonk(hit, f) {
    flightStats.glassBonks++
    let dx = hit.dx, dz = hit.dz
    if (dx == null) { const [a, b] = [-Math.sin(fly.heading), -Math.cos(fly.heading)]; dx = a; dz = b }
    fly.bonkInfo = { x: hit.x, y: hit.y ?? fly.y, z: hit.z, dx, dz, t: 0, target: f.target, to: f.to }
    fly.x = hit.x; fly.z = hit.z; fly.mode = 'bonk'; fly.flight = null; fly.bump = 1.0
        { // recuerda todo ese panel de cristal (de puerta a puerta) durante 2 minutos
          const start = (() => { for (let rr = 0; rr <= 3; rr++) for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) { const c = cellAt(hit.x + di * FC, hit.z + dj * FC); if (c >= 0 && kind[c] === 2) return c } return -1 })()
          if (start >= 0) { const q = [start]; learned[start] = Infinity; mind.feelGlass(start)
            for (let h = 0; h < q.length; h++) { const n = q[h], ci = n % FW, cj = (n / FW) | 0
              for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = ci + di, b2 = cj + dj; if (a < 0 || b2 < 0 || a >= FW || b2 >= FH) continue
                const m = b2 * FW + a; if (kind[m] === 2 && learned[m] !== Infinity && Math.hypot(((m % FW) + 0.5) * FC - hit.x, (((m / FW) | 0) + 0.5) * FC - hit.z) < 0.5) { learned[m] = Infinity; mind.feelGlass(m); q.push(m) } } } } // solo lo que tocó
        }
  }

  office.controls.minDistance = 0.25
  // Velocidad de la mosca (ventana del cerebro): 1 = normal, 0,25 / 0,1 = cámara lenta, 0 = pausa.
  // Frena a la vez el cuerpo (su reloj propio) y el cerebro (el hilo simula menos ms por segundo real).
  let speedK = 1, flyClock = 0
  office.addAnimator((t0, dt0) => {
    if (speedK <= 0) return
    const dt = dt0 * speedK; flyClock += dt; const t = flyClock
    fly.t += dt
    if (!insideCells && solidInfl) { insideCells = []; for (let c = 0; c < wallTop.length; c++) if (!outsideCell[c]) insideCells.push(c) }
    { const c = cellAt(fly.x, fly.z); if (c !== fly.lastCell) { fly.lastCell = c; mind.visit(c) } }
    fly.scanT = (fly.scanT || 0) - dt
    if (fly.scanT <= 0 && solidInfl) {
      const flying = fly.mode === 'fly'
      fly.scanT = flying ? 0.25 : 1.5
      if (flying) for (const th of FL.rays) scanRay(fly.heading + th, fly.y, fly.t)
      else for (let k = 0; k < 12; k++) scanRay(k * Math.PI / 6, fly.y + 0.15, fly.t) // posada: mira alrededor
      for (const a of office.agentPositions()) if (a.moving && Math.hypot(a.x - fly.x, a.z - fly.z) < 5 && seesSpot({ x: a.x, y: 1, z: a.z }, fly.t)) mind.seePeople(cellAt(a.x, a.z))
      mind.decay(flying ? 0.25 : 1.5)
    }
    saveT += dt; if (saveT > 30) { saveT = 0; if (mind.consumeDirty()) saveMemory() }
    const threat = senses(dt)
    if (t - lastSend > 0.1) { lastSend = t; runner.send({ type: 'inputs', rates: inputs }) }
    const r = rates

    if (fly.mode === 'bonk') { // golpe contra un cristal: rebote, caída corta, aturdida
      const b = fly.bonkInfo; b.t += dt
      const k = Math.min(1, b.t / 0.7)
      fly.x = b.x - b.dx * 0.3 * Math.sin(k * Math.PI / 2); fly.z = b.z - b.dz * 0.3 * Math.sin(k * Math.PI / 2); fly.y = b.y - 0.2 * k
      fly.heading += dt * 9 * (1 - k)
      if (k >= 1) { // ha «aprendido» que ahí hay algo: da media vuelta y sigue volando (sin mapa: ya encontrará el hueco)
        fly.heading = Math.atan2(b.dx, b.dz) + (Math.random() - 0.5) * 1.6
        takeOff(b.target, 'sigue tras chocar con un cristal'); fly.flight.to = b.to; fly.flight.rise = 0; fly.flight.v = 0.3
      }
    } else if (fly.mode === 'fly' && fly.flight?.free) {
      const hit = freeFlight(dt, fly.t)
      if (hit) bonk(hit, fly.flight)
    } else if (fly.mode === 'fly') {
      const f = fly.flight, a = f.way[f.seg], b = f.way[f.seg + 1]
      const len = Math.max(1e-3, a.distanceTo(b)), vertical = Math.abs(b.y - a.y) > 0.6 * len
      f.segT += dt * (vertical ? 1.2 : 2.1) / len
      const k = Math.min(1, f.segT), p = new THREE.Vector3().lerpVectors(a, b, k)
      if (!vertical) { const side = Math.sin(fly.t * 7) * 0.04; p.x += -(b.z - a.z) / len * side; p.z += (b.x - a.x) / len * side } // zigzag de mosca
      // ¿choca con algo entre la posición anterior y la nueva?
      const steps = Math.max(1, Math.ceil(Math.hypot(p.x - fly.x, p.z - fly.z) / 0.04))
      let hit = null
      for (let s = 1; s <= steps && !hit; s++) {
        const x = fly.x + (p.x - fly.x) * s / steps, y = fly.y + (p.y - fly.y) * s / steps, z = fly.z + (p.z - fly.z) * s / steps
        const c = cellAt(x, z); if (c < 0) continue
        const nearEnds = Math.hypot(x - f.from.x, z - f.from.z) < 1.05 || Math.hypot(x - f.to.x, z - f.to.z) < 1.05
        if (kind[c] === 2 && y < 2.62) hit = { glass: true, x: fly.x + (p.x - fly.x) * (s - 1) / steps, y, z: fly.z + (p.z - fly.z) * (s - 1) / steps }
        else if (!nearEnds && kind[c] === 1 && y < 2.7) { flightStats.wallHits++; if (flightStats.log.length < 20) flightStats.log.push(`pared en ${x.toFixed(2)},${z.toFixed(2)}`) }
        else if (!nearEnds && kind[c] === 0 && hmap[c] > y + 0.02) { flightStats.objectHits++; if (flightStats.log.length < 20) flightStats.log.push(`objeto (${hmap[c].toFixed(2)} m) en ${x.toFixed(2)},${z.toFixed(2)} a ${y.toFixed(2)} m`) }
      }
      if (hit) {
        const dl = Math.hypot(p.x - fly.x, p.z - fly.z) || 1
        bonk({ x: hit.x, y: hit.y, z: hit.z, dx: (p.x - fly.x) / dl, dz: (p.z - fly.z) / dl }, f)
      } else {
        const dx = p.x - fly.x, dz = p.z - fly.z
        if (dx * dx + dz * dz > 1e-8) fly.heading = Math.atan2(-dx, -dz)
        fly.x = p.x; fly.y = p.y; fly.z = p.z
        if (k >= 1) { f.seg++; f.segT = 0 }
        if (f.seg >= f.way.length - 1) { fly.mode = 'walk'; fly.spot = f.target; fly.onSpot = 0; fly.flight = null; fly.y = f.target.y }
      }
    } else if (!fly.dead) {
      fly.onSpot += dt
      // decisión a partir de las neuronas de salida (Hz)
      // en la mosca real basta un disparo de la fibra gigante para despegar
      let mode = 'stand'
      if (r.gf > 3 && t - fly.lastEscape > 1.5 && (fly.lastEscape = t, mind.scare(cellAt(threat ? threat.x : fly.x, threat ? threat.z : fly.z), fly.t), takeOff(chooseSpot(threat), 'huida (fibra gigante)', threat))) mode = 'fly'
      else if (r.mn9 > 25) mode = 'feed'
      else if (r.adn1 > 6) mode = 'groom'
      else if (r.mdn > 8) mode = 'back'
      else if (r.fwd > 3) mode = 'walk'
      if (fly.forced && fly.t < fly.forced.until) mode = fly.forced.mode // solo para pruebas
      if (mode !== 'fly') {
        fly.mode = mode
        if (mode === 'feed') { fly.hunger = Math.max(0, fly.hunger - dt * 0.06); if (fly.mode !== 'feed') mind.info.meals++ }
        // Giro (DNa izq./der.): el conectoma tiene un sesgo de fondo entre lados; el cuerpo se adapta a ese nivel
        // (media lenta de ~8 s) y responde a los CAMBIOS. Solo gira al andar, en proporción a la velocidad.
        const diff = r.dnaR - r.dnaL
        fly.turnBias += (diff - fly.turnBias) * Math.min(1, dt / 20)
        const speed = mode === 'walk' ? Math.min(1, r.fwd / 25) * 0.1 : mode === 'back' ? -Math.min(1, r.mdn / 30) * 0.04 : 0
        const moving = Math.min(1, Math.abs(speed) / 0.035)
        const turn = moving * (Math.max(-2.5, Math.min(2.5, (diff - fly.turnBias) * 0.08)) + Math.sin(t * 0.7 + 1.3) * 0.4)
        walkOnSurface(turn, speed, dt)
        const s = fly.spot || {}
        // despegue voluntario (cuerpo): más probable si lleva rato, no come y tiene hambre sin comida debajo
        const pLeave = (fly.onSpot > 5 && mode !== 'feed' && mode !== 'groom') ? 0.06 + (fly.hunger > 0.6 && !s.sugar ? 0.06 : 0) + (s.bitter || s.odor ? 0.12 : 0) : 0
        if (!fly.noVoluntary && Math.random() < pLeave * dt) wander()
      }
    }
    fly.hunger = Math.min(1, fly.hunger + dt * 0.0015) // de 0 a 100 % en unos 11 min sin comer
    if (fly.hunger >= 1 && !fly.dead && fly.mode !== 'fly') { // muere: si no está sobre algo horizontal, cae hasta lo primero que haya debajo
      const n = fly.surf?.n || UP, from = new THREE.Vector3(fly.x, fly.y, fly.z).addScaledVector(n, 0.03)
      const below = cast(from, new THREE.Vector3(0, -1, 0), 3)
      fly.fall = n.y > 0.8 ? null : { y0: fly.y, y1: below ? below.p.y : 0.02, n: below ? below.n : UP.clone(), t: 0 }
      fly.dead = 6; fly.mode = 'dead'; flightStats.deaths = (flightStats.deaths || 0) + 1; mind.info.deaths++; saveMemory() }
    if (fly.dead) { // muerta de hambre: patas arriba unos segundos y renace en otro sitio (lo aprendido se conserva)
      fly.dead -= dt; fly.mode = 'dead'
      if (fly.fall) { const F2 = fly.fall; F2.t += dt; const k = Math.min(1, (F2.t / 0.45) ** 2); fly.y = F2.y0 + (F2.y1 - F2.y0) * k; if (k >= 1) { fly.surf = { n: F2.n, name: 'el suelo' }; fly.fwd.projectOnPlane(F2.n).normalize(); fly.fall = null } }
      if (fly.dead <= 0) {
        const big = SPOTS.filter(s => s.hx * s.hz >= 0.05 && !s.odor && !s.bitter)
        let hit = null
        for (let k = 0; k < 10 && !hit; k++) { const s = big[Math.floor(Math.random() * big.length)]
          const h = cast(new THREE.Vector3(s.x + (Math.random() - 0.5) * s.hx, s.y + 0.6, s.z + (Math.random() - 0.5) * s.hz), new THREE.Vector3(0, -1, 0), 1.2)
          if (h && h.n.y > 0.9) hit = h }
        if (hit) { fly.dead = 0; fly.lives++; fly.hunger = 0.55
          fly.x = hit.p.x; fly.y = hit.p.y; fly.z = hit.p.z; fly.surf = { n: hit.n, name: surfaceName(hit.p, hit.n) }; fly.fwd.set(0, 0, -1).projectOnPlane(hit.n).normalize(); fly.mode = 'stand'; fly.spot = spotHere(); fly.onSpot = 0 }
        else fly.dead = 0.5 // lo reintenta enseguida
      }
    }

    // ---------------------------------------------------------------- animación
    root.position.set(fly.x, fly.y, fly.z)
    if (fly.surf && fly.mode !== 'fly' && fly.mode !== 'bonk') { // posada: patas hacia la superficie
      const Y = fly.surf.n, Z = fly.fwd.clone().negate(), X = new THREE.Vector3().crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y)
      root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z))
      if (fly.mode === 'dead') root.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)) // patas arriba
    } else root.rotation.set(0, fly.heading, 0)
    const flying = fly.mode === 'fly' || fly.mode === 'bonk', walking = fly.mode === 'walk' || fly.mode === 'back'
    const grooming = fly.mode === 'groom', feeding = fly.mode === 'feed'
    // alas: plegadas sobre el abdomen; batiendo al volar
    for (const w of wings) {
      if (flying) { w.pivot.rotation.set(0, -Math.PI / 2 + w.s * 1.35, 0); w.flap.rotation.set(0, 0, w.s * Math.sin(t * 95) * 0.95) }
      else { w.pivot.rotation.set(0, -Math.PI / 2 + w.s * (grooming ? 0.32 : 0.16), 0); w.flap.rotation.set(0, 0, w.s * 0.08) }
    }
    // patas
    for (const L of legs) {
      const { s, k } = L, ph = Math.sin(t * 20 + L.phase * Math.PI)
      let hx = (1 - k) * 0.55, hz = s * (0.95 + k * 0.08), knee = -s * 1.35, tar = -s * 0.5
      if (walking) { hx += ph * 0.38 * (fly.mode === 'back' ? -1 : 1); hz += s * Math.max(0, ph) * 0.3 }
      if (flying) { hx = (1 - k) * 0.9 - 0.2; hz = s * 0.45; knee = -s * 2.0; tar = -s * 0.8 }
      let kneeX = 0
      if (grooming && k === 0) { // patas delanteras levantadas hacia la cara, frotando las antenas por turnos
        const r = Math.sin(t * 14 + (s > 0 ? 0 : Math.PI))
        hx = 1.95 + r * 0.18; hz = s * (0.28 + r * 0.1); knee = 0; kneeX = -2.25 - r * 0.3; tar = -s * 0.3
      }
      if (feeding && k === 0) { hx = 0.85; hz = s * 1.05 }
      L.hip.rotation.set(hx, 0, hz); L.tibia.rotation.set(kneeX, 0, knee); L.tarsus.rotation.set(0, 0, tar)
    }
    // cabeza, antenas y trompa
    head.rotation.set(grooming ? -0.35 + Math.sin(t * 7.5) * 0.12 : feeding ? -0.25 : 0, grooming ? Math.sin(t * 5) * 0.25 : Math.sin(t * 0.8) * 0.08, 0)
    antennae.forEach((a, i) => { a.rotation.set(-0.6 + (grooming ? Math.sin(t * 15 + i * Math.PI) * 0.35 : 0), 0, grooming ? (i ? 1 : -1) * Math.sin(t * 15 + i) * 0.25 : 0) })
    if (feeding) { prob.rotation.x = 1.05; prob.scale.setScalar(1.15); labellum.scale.set(1 + Math.sin(t * 10) * 0.25, 1, 1 + Math.sin(t * 10) * 0.25) } // trompa fuera, bombeando
    else { prob.rotation.x = 1.45; prob.scale.setScalar(0.55); labellum.scale.setScalar(1) }                                    // recogida bajo la cabeza
    body.position.y = flying ? Math.sin(t * 30) * 0.002 : walking ? Math.abs(Math.sin(t * 20)) * 0.0015 : 0
    body.rotation.set(feeding ? -0.18 : 0, 0, fly.mode === 'bonk' ? Math.sin(t * 25) * 0.6 : flying ? (fly.bank || 0) : 0) // se inclina en los giros
    label.userData.set(ACT[fly.mode] || 'mosca')
    label.visible = office.camera.position.distanceTo(root.position) < 5

    if (follow) {
      const tgt = new THREE.Vector3(fly.x, fly.y + 0.03, fly.z)
      office.controls.target.lerp(tgt, Math.min(1, dt * 4))
      const off = office.camera.position.clone().sub(office.controls.target)
      if (off.length() > 1.6) office.camera.position.copy(office.controls.target).add(off.setLength(1.6))
    }

    const Fd = fly.flight?.free ? fly.flight : null
    const dbg = `x ${fly.x.toFixed(1)} y ${fly.y.toFixed(2)} z ${fly.z.toFixed(1)}` + (Fd ? ` · v ${Fd.v.toFixed(2)} · alt ${Fd.alt.toFixed(2)}${Fd.to ? ` · posarse a ${Math.hypot(Fd.to.x - fly.x, Fd.to.y - fly.y, Fd.to.z - fly.z).toFixed(2)} m (${(Fd.landT || 0).toFixed(0)} s)` : ''}${Fd.sacc ? ' · girando' : ''}${Fd.climb > 0 ? ' · subiendo' : ''}${Fd.rise > 0 ? ' · despegando' : ''} · ${Fd.age.toFixed(0)} s en el aire` : '')
    onState({ dbg, mode: fly.mode, spot: fly.spot?.name || (fly.mode === 'fly' ? 'volando' : fly.surf?.name || ''), lives: fly.lives, reason: fly.flight?.reason || '', hunger: fly.hunger, inputs: { ...inputs }, outputs: { ...rates }, brain: { ...brainInfo } })
  })

  return {
    mind, saveMemory,
    get memRoute() { return memRoute }, get memGoal() { return memGoal },
    mindStats: () => mind.stats(insideCells || []),
    pose: () => ({ x: fly.x, z: fly.z, heading: fly.heading }),
    resetMemory() { mind.reset(); for (let c = 0; c < learned.length; c++) learned[c] = 0; memRoute = null; memGoal = null; saveMemory() },
    follow(v = true) {
      follow = !!v
      if (follow) { office.controls.target.set(fly.x, fly.y + 0.03, fly.z); office.camera.position.set(fly.x + 0.9, fly.y + 0.7, fly.z + 0.9) }
    },
    get following() { return follow },
    pause() { runner.send({ type: 'pause' }) }, resume() { runner.send({ type: 'resume' }) },
    setSpeed(k) { speedK = Math.max(0, Math.min(1, +k || 0)); runner.send({ type: 'speed', k: speedK }) },
    get speed() { return speedK },
    brainSend(m) { runner.send(m) }, // ventana del cerebro → hilo del cerebro (viewer, conexiones)
    position: () => ({ x: fly.x, y: fly.y, z: fly.z }),
    dust() { fly.dust = 3.5 }, // para pruebas: mota de polvo en las antenas
    setVoluntary(v) { fly.noVoluntary = !v }, // para pruebas
    setHeading(h) { fly.heading = h }, // para pruebas
    forceMode(m, secs = 5) { fly.forced = { mode: m, until: fly.t + secs } }, // para pruebas
    landOn(name) { const s = SPOTS.find(x => x.name.startsWith(name)); if (s) takeOff(s, 'enviada a ' + s.name) }, // para pruebas
    flightStats,
    mapInfo: () => { if (!solidInfl) buildMap(); let g = 0, w = 0, o = 0; for (let c = 0; c < kind.length; c++) { if (kind[c] === 2) g++; else if (kind[c] === 1) w++; else if (hmap[c] > CLEAR) o++ } return { glassCells: g, wallCells: w, tallObjectCells: o } },
    get state() { return { mode: fly.mode, spot: fly.spot?.name || fly.surf?.name, lives: fly.lives, n: fly.surf ? fly.surf.n.toArray() : null, reason: fly.flight?.reason || '', hunger: fly.hunger, inputs: { ...inputs }, rates: { ...rates }, brain: { ...brainInfo } } }
  }
}
