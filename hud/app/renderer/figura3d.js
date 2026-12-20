// Figura humana 3D para la oficina (Three.js). Solo dibujo.
// createFigure(look) → { root, body, spine, legs[{hip, knee, ankle}], arms[{sh, el, wrist, hand}], head, props, tick(t, dt) }
//
// Medidas en metros. La figura mira hacia −z; su derecha es +x. De pie, los pies tocan y = 0 y la
// cadera está a 0,92 m (la oficina cuenta con esa altura para sentarla).
// Articulaciones (rotación x positiva = hacia delante):
//   hip   + → muslo adelante      knee  − → la pierna se dobla hacia atrás (como una rodilla de verdad)
//   sh    + → brazo adelante      el    + → el antebrazo sube hacia delante (codo de verdad)
//
// Rendimiento: las piezas que se mueven juntas (p. ej. todo el torso con su ropa) se funden en una sola
// malla con colores por vértice → unas 16 mallas por figura en lugar de 60.
//
// look: { build: 'm'|'f', suit, shirt, pants, shoes, hair, skin, eyes, accent, tie, hairStyle: 'short'|'normal'|'bun'|'bald',
//         extras: [ 'shirtFront' (camisa en V), 'lapels' (americana), 'pin', 'hood' (sudadera), 'scarf', 'beret',
//                   'glasses', 'beard', 'longHair', 'vest' (chaleco), 'cardigan', 'apron', 'headset', 'suspenders', 'lanyard' ] }
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const SEG = 22
const MAT = {}
function material(kind) {
  if (!MAT[kind]) {
    const p = { vertexColors: true, roughness: { cloth: 0.86, skin: 0.62, gloss: 0.28, metal: 0.25 }[kind], metalness: kind === 'metal' ? 0.85 : 0 }
    if (kind === 'cloth2') Object.assign(p, { roughness: 0.86, side: THREE.DoubleSide })
    MAT[kind] = new THREE.MeshStandardMaterial(p)
  }
  return MAT[kind]
}

// ------------------------------------------------------------------ geometrías base
// perfil [[y, r], …] de abajo arriba → sólido de revolución cerrado (liso)
function lathe(profile, seg = SEG) {
  const pts = profile.map(([y, r]) => new THREE.Vector2(Math.max(r, 0.0005), y))
  const [y0] = profile[0], [y1] = profile[profile.length - 1]
  pts.unshift(new THREE.Vector2(0.0005, y0)); pts.push(new THREE.Vector2(0.0005, y1))
  return new THREE.LatheGeometry(pts, seg)
}
// radio de un perfil a una altura dada (interpolación lineal)
function radiusAt(profile, y) {
  if (y <= profile[0][0]) return profile[0][1]
  for (let i = 1; i < profile.length; i++) {
    const [ya, ra] = profile[i - 1], [yb, rb] = profile[i]
    if (y <= yb) return ra + (rb - ra) * (y - ya) / (yb - ya)
  }
  return profile[profile.length - 1][1]
}
// subdivide solo los triángulos grandes (lado > maxLen), para que una pieza plana pueda curvarse sobre el cuerpo
// sin multiplicar los bordes y biseles, que ya son pequeños
function subdivide(geo, maxLen = 0.022) {
  const g = geo.index ? geo.toNonIndexed() : geo
  const p = g.attributes.position.array, out = [], m2 = maxLen * maxLen
  const d2 = (u, v) => (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2
  const mid = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2]
  const stack = []
  for (let i = 0; i < p.length; i += 9) stack.push([[p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]]])
  while (stack.length) {
    const [a, b, c] = stack.pop(), ab = d2(a, b), bc = d2(b, c), ca = d2(c, a), mx = Math.max(ab, bc, ca)
    if (mx <= m2) { out.push(...a, ...b, ...c); continue }
    if (mx === ab) { const m = mid(a, b); stack.push([a, m, c], [m, b, c]) }      // se parte el lado más largo
    else if (mx === bc) { const m = mid(b, c); stack.push([a, b, m], [a, m, c]) }
    else { const m = mid(c, a); stack.push([a, b, m], [m, b, c]) }
  }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return r
}
function flip(geo) { // invierte el sentido de los triángulos (para que miren hacia fuera)
  const p = geo.attributes.position.array
  for (let i = 0; i < p.length; i += 9) for (let j = 0; j < 3; j++) { const t = p[i + 3 + j]; p[i + 3 + j] = p[i + 6 + j]; p[i + 6 + j] = t }
}
// Pieza plana (o extruida) dibujada en el plano XY del cuerpo y "pegada" a la superficie delantera (o trasera)
// del torso a una distancia off. El grosor de la extrusión sale hacia fuera.
function onTorso(shapeGeo, prof, SX, SZ, off, back = false) {
  const g = subdivide(shapeGeo)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), zl = p.getZ(i)
    const r = radiusAt(prof, y), rx = r * SX, rz = r * SZ
    const q = Math.min(0.995, Math.abs(x) / rx)
    const zs = rz * Math.sqrt(1 - q * q) + off + zl
    p.setZ(i, back ? zs : -zs)
  }
  if (!back) flip(g)
  g.computeVertexNormals()
  return g
}
const shape = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) s.lineTo(x, y); s.closePath(); return s }
const flat = pts => new THREE.ShapeGeometry(shape(pts))
const slab = (pts, depth, bevel = 0.002) => new THREE.ExtrudeGeometry(shape(pts), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 })
const mirrorX = pts => pts.map(([x, y]) => [-x, y]).reverse()
function deform(geo, fn) { const p = geo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z) } geo.computeVertexNormals(); return geo }

// ------------------------------------------------------------------ montaje con fusión por articulación
function Builder() {
  const parts = new Map() // grupo → { cls → [geometrías coloreadas] }
  const tmp = new THREE.Object3D()
  return {
    add(group, geo, color, o = {}) {
      tmp.position.set(...(o.p || [0, 0, 0])); tmp.rotation.set(...(o.r || [0, 0, 0])); tmp.scale.set(...(o.s || [1, 1, 1])); tmp.updateMatrix()
      let g = (geo.index ? geo.toNonIndexed() : geo.clone())
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
      if (!g.attributes.normal) g.computeVertexNormals()
      g.applyMatrix4(tmp.matrix)
      const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      const cls = o.cls || 'cloth'
      if (!parts.has(group)) parts.set(group, {})
      ;(parts.get(group)[cls] ||= []).push(g)
    },
    bake() {
      for (const [group, byCls] of parts) for (const [cls, list] of Object.entries(byCls)) {
        const m = new THREE.Mesh(mergeGeometries(list), material(cls)); m.castShadow = true; m.receiveShadow = true; group.add(m)
      }
    }
  }
}

// ------------------------------------------------------------------ la figura
export function createFigure(look = {}) {
  const L = { build: 'm', suit: 0x3a4a5e, shirt: 0xf3f3f3, pants: 0x2a3340, shoes: 0x1a1b1f, hair: 0x2b2118, skin: 0xe7b893, eyes: 0x4a3222, accent: 0xe8c46b, extras: [], ...look }
  const has = x => (L.extras || []).includes(x)
  const F = L.build === 'f'
  const B = Builder()
  const C = n => new THREE.Color(n)
  const darker = (c, k = 0.75) => C(c).multiplyScalar(k)
  const lips = F ? C(L.skin).lerp(C(0xb4545a), 0.55) : C(L.skin).lerp(C(0x8a4a3e), 0.4)

  const root = new THREE.Group()
  const body = new THREE.Group(); root.add(body)            // se mueve entero al sentarse / al andar
  const spine = new THREE.Group(); spine.position.y = 0.92; body.add(spine) // gira el tronco (respirar, girar al andar)

  // ---------------- torso (chaqueta / sudadera / jersey): perfil en coordenadas del tronco (y desde la cadera)
  const SX = 1.16, SZ = 0.66
  const P = F
    ? [[-0.08, 0.150], [0.0, 0.162], [0.08, 0.150], [0.15, 0.130], [0.24, 0.144], [0.32, 0.158], [0.4, 0.158], [0.455, 0.148], [0.495, 0.124], [0.525, 0.09], [0.55, 0.062], [0.565, 0.05]]
    : [[-0.07, 0.150], [0.0, 0.156], [0.10, 0.148], [0.18, 0.152], [0.28, 0.168], [0.37, 0.178], [0.44, 0.178], [0.485, 0.165], [0.52, 0.138], [0.548, 0.1], [0.565, 0.07], [0.58, 0.05]]
  const jacketHem = P[0][0]
  B.add(spine, lathe(P), L.suit, { s: [SX, 1, SZ] })
  // pelvis / pantalón bajo la chaqueta
  B.add(spine, new THREE.SphereGeometry(1, 18, 10), L.pants, { p: [0, -0.05, 0.005], s: [F ? 0.155 : 0.145, 0.085, 0.1] })
  // hombros redondeados
  const shX = (F ? 0.155 : 0.172) * SX * 0.93, shY = F ? 0.47 : 0.49
    // cuello
  const neckBase = P[P.length - 1][0] - 0.03
  B.add(spine, lathe([[neckBase, 0.052], [neckBase + 0.07, 0.046], [neckBase + 0.11, 0.046]], 20), L.skin, { cls: 'skin' })

  const front = (geo, color, off, cls) => B.add(spine, onTorso(geo, P, SX, SZ, off), color, { cls })
  const yN = P[P.length - 2][0] + 0.005 // altura del escote (base del cuello)
  if (has('hood')) {
    // sudadera: capucha caída detrás del cuello, cordones y bolsillo canguro
    B.add(spine, new THREE.TorusGeometry(0.1, 0.045, 12, 28, Math.PI * 1.35), L.suit, { p: [0, yN - 0.015, 0.035], r: [Math.PI / 2 + 0.25, 0, Math.PI * 1.175], s: [1.05, 1, 0.9] })
    B.add(spine, new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), L.suit, { p: [0, yN - 0.04, 0.1], r: [Math.PI * 0.62, 0, 0], s: [0.12, 0.14, 0.07] })
    for (const s of [-1, 1]) front(slab([[s * 0.03 - 0.004, yN - 0.01], [s * 0.03 + 0.004, yN - 0.01], [s * 0.034 + 0.004, yN - 0.19], [s * 0.034 - 0.004, yN - 0.19]], 0.003, 0.001), L.accent, 0.004)
    front(slab([[-0.11, 0.17], [0.11, 0.17], [0.13, 0.05], [-0.13, 0.05]], 0.004, 0.002), darker(L.suit, 0.85), 0.002)
    B.add(spine, lathe([[jacketHem - 0.01, 0.152], [jacketHem + 0.04, 0.152]]), darker(L.suit, 0.8), { s: [SX * 1.01, 1, SZ * 1.02] }) // puño de la cintura
  } else {
    if (has('shirtFront') || has('lapels') || L.tie != null) {
      const vb = has('lapels') ? 0.18 : 0.33 // fondo del escote en V
      front(flat([[-0.078, yN], [0.078, yN], [0, vb]]), L.shirt, 0.003)
      // cuello de camisa: banda alrededor del cuello y dos puntas
      B.add(spine, lathe([[neckBase - 0.005, 0.058], [neckBase + 0.045, 0.056]], 24), L.shirt)
      for (const s of [-1, 1]) front(slab([[s * 0.006, yN - 0.005], [s * 0.058, yN + 0.012], [s * 0.05, yN - 0.06]], 0.003, 0.0015), L.shirt, 0.006)
      if (L.tie != null) {
        front(slab([[-0.024, yN - 0.008], [0.024, yN - 0.008], [0.016, yN - 0.048], [-0.016, yN - 0.048]], 0.012, 0.006), L.tie, 0.008) // nudo
        const t0 = yN - 0.045, t1 = vb + 0.02
        front(slab([[-0.016, t0], [0.016, t0], [0.036, t1 + 0.05], [0, t1], [-0.036, t1 + 0.05]], 0.004, 0.0025), L.tie, 0.008) // pala
        front(slab([[-0.004, t0 - 0.04], [0.004, t0 - 0.04], [0.004, t1 + 0.07], [-0.004, t1 + 0.07]], 0.001, 0), darker(L.tie, 0.8), 0.0135) // pliegue central
      }
      if (has('lapels')) {
        const lap = [[0.004, vb - 0.005], [0.078, yN + 0.004], [0.112, yN - 0.035], [0.098, yN - 0.07], [0.132, yN - 0.11], [0.06, vb + 0.06]]
        for (const s of [-1, 1]) front(slab(s < 0 ? mirrorX(lap) : lap, 0.004, 0.003), darker(L.suit, 0.92), 0.011)
        for (const y of [vb - 0.045, vb - 0.12]) front(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 16).rotateX(Math.PI / 2).translate(0, y, 0.003), darker(L.suit, 0.55), 0.002, 'gloss')
        for (const s of [-1, 1]) front(slab([[s * 0.06, 0.07], [s * 0.135, 0.07], [s * 0.138, 0.045], [s * 0.058, 0.045]], 0.004, 0.0015), darker(L.suit, 0.9), 0.002) // bolsillos
        front(slab([[-0.125, 0.355], [-0.075, 0.355], [-0.074, 0.343], [-0.126, 0.343]], 0.003, 0.001), darker(L.suit, 0.9), 0.002)
        front(slab([[-0.118, 0.37], [-0.108, 0.385], [-0.096, 0.372], [-0.084, 0.383], [-0.08, 0.356], [-0.12, 0.356]], 0.004, 0.0015), L.accent, 0.005) // pañuelo
        if (has('pin')) front(new THREE.SphereGeometry(0.011, 12, 8).translate(-0.095, yN - 0.085, 0.004), L.accent, 0.016, 'metal')
      }
    }
    if (has('vest')) for (const s of [-1, 1]) front(slab([[s * 0.002, 0.33], [s * 0.07, yN], [s * 0.16, yN - 0.05], [s * 0.16, 0.0], [s * 0.002, -0.02]], 0.003, 0.002), L.accent, 0.002)
    if (has('cardigan')) for (const y of [0.29, 0.22, 0.15, 0.08]) front(new THREE.SphereGeometry(0.008, 10, 8).translate(0, y, 0.002), darker(L.suit, 0.6), 0.002, 'gloss')
    if (has('suspenders')) for (const s of [-1, 1]) front(slab([[s * 0.06, yN - 0.03], [s * 0.075, yN - 0.03], [s * 0.065, -0.02], [s * 0.05, -0.02]], 0.002, 0.001), L.accent, 0.003)
    if (has('lanyard')) { // cordón al cuello con tarjeta identificativa
      for (const s of [-1, 1]) front(slab([[s * 0.052, yN + 0.004], [s * 0.062, yN + 0.004], [s * 0.008, yN - 0.17], [s * 0.0, yN - 0.17]], 0.002, 0.0008), L.accent, 0.009)
      front(slab([[-0.028, yN - 0.165], [0.028, yN - 0.165], [0.028, yN - 0.245], [-0.028, yN - 0.245]], 0.003, 0.002), 0xf4f6f7, 0.011)
      front(slab([[-0.028, yN - 0.165], [0.028, yN - 0.165], [0.028, yN - 0.18], [-0.028, yN - 0.18]], 0.001, 0), L.accent, 0.0155)
      front(slab([[-0.02, yN - 0.19], [-0.004, yN - 0.19], [-0.004, yN - 0.21], [-0.02, yN - 0.21]], 0.001, 0), 0x9aa7b2, 0.0155)
    }
    if (has('apron')) front(slab([[-0.12, 0.3], [0.12, 0.3], [0.15, -0.15], [-0.15, -0.15]], 0.004, 0.002), L.accent, 0.004)
  }
  if (has('scarf')) {
    B.add(spine, new THREE.TorusGeometry(0.068, 0.032, 12, 28), L.accent, { p: [0, neckBase + 0.035, 0.005], r: [Math.PI / 2, 0, 0], s: [1.1, 1, 0.9] })
    front(slab([[0.02, yN - 0.01], [0.075, yN - 0.01], [0.085, yN - 0.26], [0.03, yN - 0.25]], 0.01, 0.005), L.accent, 0.004)
    front(slab([[0.03, yN - 0.25], [0.085, yN - 0.26], [0.086, yN - 0.28], [0.03, yN - 0.27]], 0.004, 0.002), darker(L.accent, 0.7), 0.012)
  }
  B.add(spine, lathe([[jacketHem - 0.03, 0.1], [jacketHem - 0.005, 0.14]], 24), darker(L.pants, 0.6), { s: [SX * 1.02, 1, SZ * 1.02] }) // cinturón asomando

  // ---------------- piernas: cadera → rodilla → tobillo
  const hipX = F ? 0.092 : 0.088
  const legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * hipX, 0.92, 0); body.add(hip)
    B.add(hip, lathe([[-0.42, 0.058], [-0.33, 0.066], [-0.18, 0.076], [-0.05, F ? 0.088 : 0.084], [0.02, 0.08]]), L.pants)
    const knee = new THREE.Group(); knee.position.y = -0.42; hip.add(knee)
    B.add(knee, new THREE.SphereGeometry(0.06, 16, 10), L.pants)
    B.add(knee, lathe([[-0.39, 0.047], [-0.3, 0.05], [-0.16, 0.058], [-0.04, 0.06], [0, 0.058]]), L.pants)
    const ankle = new THREE.Group(); ankle.position.y = -0.4; knee.add(ankle)
    const shoeGeo = deform(new RoundedBoxGeometry(0.098, 0.075, 0.255, 2, 0.034), v => { if (v.z < 0) v.x *= 1 - 0.28 * (-v.z / 0.128) ** 2; if (v.y > 0 && v.z > -0.02) v.y += 0.012 })
    B.add(ankle, shoeGeo, L.shoes, { p: [0, -0.04, -0.055], cls: 'gloss' })
    B.add(ankle, new RoundedBoxGeometry(0.1, 0.018, 0.258, 1, 0.008), darker(L.shoes, 0.55), { p: [0, -0.077, -0.055] })
    return { hip, knee, ankle }
  })

  // ---------------- brazos: hombro → codo → muñeca
  const arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * (shX + 0.002), shY - 0.05, 0); sh.rotation.z = s * 0.06; spine.add(sh)
    B.add(sh, lathe([[-0.29, 0.04], [-0.2, 0.042], [-0.08, 0.046], [-0.01, 0.048], [0.025, 0.03]]), L.suit)
    const el = new THREE.Group(); el.position.y = -0.29; sh.add(el)
    B.add(el, new THREE.SphereGeometry(0.04, 14, 8), L.suit)
    B.add(el, lathe([[-0.245, 0.032], [-0.16, 0.036], [-0.06, 0.039], [0, 0.04]]), L.suit)
    if (!has('hood')) B.add(el, lathe([[-0.258, 0.031], [-0.236, 0.033]], 20), L.shirt) // puño de la camisa
    else B.add(el, lathe([[-0.252, 0.034], [-0.228, 0.036]], 20), darker(L.suit, 0.8))
    const wrist = new THREE.Group(); wrist.position.y = -0.255; el.add(wrist)
    const hand = new THREE.Group(); wrist.add(hand)
    B.add(hand, new RoundedBoxGeometry(0.032, 0.075, 0.07, 2, 0.013), L.skin, { p: [0, -0.04, 0], cls: 'skin' })                              // palma
    B.add(hand, new RoundedBoxGeometry(0.026, 0.07, 0.066, 2, 0.012), L.skin, { p: [0, -0.1, -0.008], r: [0.35, 0, 0], cls: 'skin' })        // dedos algo curvados
    B.add(hand, new THREE.CapsuleGeometry(0.011, 0.04, 4, 10), L.skin, { p: [-s * 0.012, -0.045, -0.04], r: [0.6, 0, -s * 0.2], cls: 'skin' }) // pulgar
    return { sh, el, wrist, hand }
  })

  // ---------------- cabeza
  const head = new THREE.Group(); head.position.y = neckBase + 0.06; spine.add(head)
  const HX = F ? 0.087 : 0.092, HY = F ? 0.114 : 0.12, HZ = 0.106
  const jaw = v => {
    if (v.y < -0.15) { const k = (-v.y - 0.15) / 0.85; v.x *= 1 - (F ? 0.38 : 0.3) * k; if (v.z > 0) v.z *= 1 - 0.35 * k }  // mandíbula y barbilla
    if (v.y > 0.1 && v.z < 0) v.z *= 0.97                                                                                    // frente
    if (Math.abs(v.x) > 0.75 && v.y > -0.3 && v.y < 0.35) v.x *= 0.96                                                         // sienes
  }
  const skull = deform(new THREE.SphereGeometry(1, 32, 24), jaw)
  const HC = 0.1 // centro de la cabeza sobre la articulación del cuello
  B.add(head, skull, L.skin, { p: [0, HC, 0], s: [HX, HY, HZ], cls: 'skin' })
  const onFace = (ux, uy, depth = 0) => { const z = -Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy)); return [ux * HX, HC + uy * HY, z * HZ - depth] }
  // orejas, nariz, boca, cejas
  for (const s of [-1, 1]) B.add(head, new THREE.SphereGeometry(1, 14, 10), C(L.skin).multiplyScalar(0.96), { p: [s * HX * 0.97, HC + 0.005, 0.004], s: [0.012, 0.03, 0.02], cls: 'skin' })
  B.add(head, new THREE.ConeGeometry(0.014, 0.04, 14), L.skin, { p: onFace(0, -0.05, -0.012), r: [-Math.PI / 2 - 0.35, 0, 0], s: [0.85, 1, 1.1], cls: 'skin' })
  B.add(head, new THREE.SphereGeometry(0.012, 12, 10), L.skin, { p: onFace(0, -0.2, 0.006), s: [1.2, 0.9, 1], cls: 'skin' })
  { const m = onFace(0, -0.36, 0.004); m[1] += 0.004; B.add(head, new THREE.TorusGeometry(0.021, 0.0042, 8, 18, Math.PI * 0.7), lips, { p: m, r: [0.25, 0, Math.PI + Math.PI * 0.15], s: [1, 0.55, 1], cls: 'skin' }) }
  for (const s of [-1, 1]) B.add(head, new THREE.CapsuleGeometry(0.0055, 0.03, 4, 8), darker(L.hair, 0.9), { p: onFace(s * 0.37, 0.33, -0.004), r: [0.25, 0, Math.PI / 2 + s * 0.12] })
  // ojos (malla aparte para poder parpadear)
  const eyes = new THREE.Group(); eyes.position.y = onFace(0, 0.12)[1]; head.add(eyes)
  const EB = Builder()
  for (const s of [-1, 1]) {
    const [ex, , ez] = onFace(s * 0.36, 0.12, -0.004)
    EB.add(eyes, new THREE.SphereGeometry(0.013, 12, 8), 0xf6f4ee, { p: [ex, 0, ez + 0.002], s: [1.2, 0.8, 0.55], cls: 'gloss' })
    EB.add(eyes, new THREE.SphereGeometry(0.0075, 10, 6), L.eyes, { p: [ex, -0.0005, ez - 0.0045], s: [1, 1, 0.45], cls: 'gloss' })
    EB.add(eyes, new THREE.SphereGeometry(0.0038, 8, 5), 0x0b0b0b, { p: [ex, -0.0005, ez - 0.0072], s: [1, 1, 0.45], cls: 'gloss' })
  }
  EB.bake()
  // pelo
  const H = (geo, o = {}) => B.add(head, geo, L.hair, { p: [0, HC + (o.dy || 0), o.dz || 0.004], r: o.r || [0, 0, 0], s: o.s || [HX * 1.08, HY * 1.07, HZ * 1.09], cls: o.cls || 'cloth' })
  const style = L.hairStyle || 'normal'
  if (style !== 'bald') {
    const cap = deform(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * (style === 'short' ? 0.5 : 0.57)), v => {
      if (style !== 'short' && v.y < 0.3 && v.z < 0) v.y += 0.035 * Math.sin(Math.atan2(v.x, -v.z) * 9) // flequillo con mechones
    })
    H(cap, { r: [style === 'short' ? 0.45 : 0.52, 0, 0] }) // inclinado hacia atrás: frente despejada, nuca cubierta
    if (style === 'bun') H(new THREE.SphereGeometry(1, 20, 14), { dy: 0.07, dz: 0.085, s: [0.042, 0.04, 0.042] })
  }
  if (has('longHair')) {
    const curtain = new THREE.CylinderGeometry(1.04, 0.95, 1, 30, 4, true, -Math.PI / 2 - 0.5, Math.PI + 1.0)
    B.add(head, curtain, L.hair, { p: [0, HC - 0.11, 0.012], s: [HX * 1.05, 0.2, HZ * 1.08], cls: 'cloth2' })
    B.add(head, new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), L.hair, { p: [0, HC - 0.21, 0.02], s: [HX * 0.95, 0.03, HZ * 0.95], cls: 'cloth2' })
  }
  if (has('beard')) {
    const beard = deform(new THREE.SphereGeometry(1, 30, 12, Math.PI * 0.95, Math.PI * 1.1, Math.PI * 0.645, Math.PI * 0.33), jaw)
    B.add(head, beard, L.hair, { p: [0, HC, 0.002], s: [HX * 1.07, HY * 1.04, HZ * 1.1], cls: 'cloth2' })
    B.add(head, new THREE.TorusGeometry(0.02, 0.006, 8, 16, Math.PI), L.hair, { p: onFace(0, -0.35, 0.003), r: [0.2, 0, 0] }) // bigote
  }
  if (has('glasses')) {
    const frameC = 0x2b2f36
    for (const s of [-1, 1]) B.add(head, new THREE.TorusGeometry(0.023, 0.0032, 8, 24), frameC, { p: onFace(s * 0.36, 0.11, 0.022), s: [1.15, 0.85, 1], cls: 'metal' })
    B.add(head, new THREE.CylinderGeometry(0.0025, 0.0025, 0.02, 6), frameC, { p: onFace(0, 0.16, 0.026), r: [0, 0, Math.PI / 2], cls: 'metal' })
    for (const s of [-1, 1]) B.add(head, new THREE.BoxGeometry(0.004, 0.004, 0.1), frameC, { p: [s * HX * 0.98, HC + 0.012, -0.035], cls: 'metal' })
  }
  if (has('beret')) {
    B.add(head, new THREE.SphereGeometry(1, 28, 14), L.accent, { p: [0.012, HC + HY * 0.82, 0.004], r: [-0.12, 0, -0.22], s: [0.105, 0.035, 0.1] })
    B.add(head, new THREE.CylinderGeometry(0.005, 0.005, 0.016, 8), darker(L.accent), { p: [0.02, HC + HY * 1.12, 0.004], r: [0, 0, -0.22] })
  }
  if (has('headset')) {
    B.add(head, new THREE.TorusGeometry(HX * 1.08, 0.006, 8, 24, Math.PI), 0x22252b, { p: [0, HC + 0.01, 0.004], cls: 'gloss' })
    for (const s of [-1, 1]) B.add(head, new THREE.CylinderGeometry(0.022, 0.022, 0.016, 16), 0x22252b, { p: [s * HX * 1.06, HC + 0.005, 0.004], r: [0, 0, Math.PI / 2], cls: 'gloss' })
    B.add(head, new THREE.CapsuleGeometry(0.003, 0.07, 3, 6), 0x22252b, { p: [-HX * 0.85, HC - 0.04, -0.045], r: [1.1, 0, 0.3], cls: 'gloss' })
  }

  B.bake()

  // ---------------- accesorios en la mano (se muestran u ocultan desde fuera)
  const props = {}
  { const cup = new THREE.Group(), CB = Builder()
    CB.add(cup, lathe([[0, 0.026], [0.085, 0.031]], 20), 0xf4f1ea, { cls: 'gloss' })
    CB.add(cup, new THREE.CylinderGeometry(0.029, 0.029, 0.004, 20), 0x3b2412, { p: [0, 0.079, 0], cls: 'gloss' })
    CB.add(cup, new THREE.TorusGeometry(0.018, 0.005, 8, 14), 0xf4f1ea, { p: [0.034, 0.045, 0], r: [0, 0, 0], cls: 'gloss' })
    CB.bake(); cup.position.set(0, -0.09, -0.05); cup.rotation.x = -1.4; cup.visible = false; arms[1].hand.add(cup); props.cup = cup }
  { const tray = new THREE.Group(), TB = Builder()
    TB.add(tray, new RoundedBoxGeometry(0.34, 0.015, 0.26, 2, 0.006), 0x4a3b2c, { cls: 'gloss' })
    for (const [x, z] of [[-0.08, -0.04], [0.07, 0.05]]) {
      TB.add(tray, lathe([[0.008, 0.026], [0.09, 0.031]], 20), 0xf4f1ea, { p: [x, 0, z], cls: 'gloss' })
      TB.add(tray, new THREE.CylinderGeometry(0.029, 0.029, 0.004, 20), 0x3b2412, { p: [x, 0.087, z], cls: 'gloss' })
    }
    TB.bake(); tray.visible = false; tray.position.set(0, 0.2, -0.42); spine.add(tray); props.tray = tray } // delante del pecho, sujeta con las dos manos
  { const doc = new THREE.Group(), DB = Builder()
    DB.add(doc, new RoundedBoxGeometry(0.23, 0.31, 0.012, 1, 0.004), 0xd9d2c3)
    DB.add(doc, new THREE.PlaneGeometry(0.2, 0.26), 0xffffff, { p: [0, -0.01, -0.0065], r: [0, Math.PI, 0] })
    DB.bake(); doc.position.set(0, -0.12, -0.03); doc.rotation.x = 0.2; doc.visible = false; arms[0].hand.add(doc); props.papers = doc }

  // ---------------- vida: respirar y parpadear
  let nextBlink = 1 + Math.random() * 4, blinkT = -1
  function tick(t, dt) {
    spine.scale.set(1 + Math.sin(t * 1.6) * 0.006, 1, 1 + Math.sin(t * 1.6) * 0.01)
    nextBlink -= dt
    if (nextBlink <= 0) { blinkT = 0; nextBlink = 2.5 + Math.random() * 4.5 }
    if (blinkT >= 0) { blinkT += dt; const k = blinkT < 0.07 ? 1 - blinkT / 0.07 : Math.min(1, (blinkT - 0.07) / 0.08); eyes.scale.y = Math.max(0.08, k); if (blinkT > 0.15) { blinkT = -1; eyes.scale.y = 1 } }
  }
  return { root, body, spine, legs, arms, head, eyes, props, tick, look: L }
}

// ------------------------------------------------------------------ poses (compartidas por la oficina)
// Ciclo de andar: p = fase (radianes). Rodillas SIEMPRE hacia atrás (valores ≤ 0).
export function poseWalk(f, p, speed = 1) {
  const [l, r] = f.legs, [al, ar] = f.arms
  for (const [leg, ph] of [[l, p], [r, p + Math.PI]]) {
    const hip = 0.42 * Math.sin(ph) * speed
    const swing = Math.max(0, Math.cos(ph))             // pierna avanzando por el aire
    const knee = -(0.08 + 0.95 * swing ** 1.6) * speed  // se dobla al pasar
    leg.hip.rotation.set(hip, 0, 0); leg.knee.rotation.x = knee
    leg.ankle.rotation.x = -(hip + knee) * 0.55 + (Math.sin(ph) < -0.6 ? -0.25 * (Math.sin(ph) + 0.6) / 0.4 : 0) // pie plano / despegue
  }
  al.sh.rotation.set(-0.36 * Math.sin(p) * speed, 0, -0.07); ar.sh.rotation.set(0.36 * Math.sin(p) * speed, 0, 0.07)
  al.el.rotation.x = 0.25 + 0.15 * Math.max(0, -Math.sin(p)); ar.el.rotation.x = 0.25 + 0.15 * Math.max(0, Math.sin(p))
  f.spine.rotation.set(0.04, 0.06 * Math.sin(p), 0)
  f.body.position.y = -0.025 + Math.abs(Math.cos(p)) * 0.03
  f.body.rotation.x = 0
}
export function poseStand(f) {
  for (const l of f.legs) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.x = 0; l.ankle.rotation.x = 0 }
  f.spine.rotation.set(0, 0, 0); f.body.position.y = 0; f.body.rotation.x = 0
}
// sentada: muslos horizontales, piernas verticales; seatY = altura del asiento
export function poseSit(f, seatY, lean = 0) {
  for (const l of f.legs) { l.hip.rotation.set(Math.PI / 2, 0, 0); l.knee.rotation.x = -Math.PI / 2 + 0.08; l.ankle.rotation.x = -0.08 }
  f.body.position.y = seatY - 0.92 + 0.07
  f.body.rotation.x = 0; f.spine.rotation.set(lean, 0, 0)
}
export function setArm(a, sh, el, shZ = 0) { a.sh.rotation.set(sh, 0, shZ); a.el.rotation.x = el }
