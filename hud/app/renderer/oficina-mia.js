// La oficina 3D a tu gusto. office3d.js construye la de siempre; aquí se le suma lo que la persona le ha pedido a Jarvis (oficina_mia.py ya lo ha
// comprobado). Todo son datos: nombres que se dibujan como texto, colores y sitios. Sin datos, este archivo no hace nada.
const hex = (c, d) => /^#[0-9a-f]{6}$/i.test(c || '') ? parseInt(c.slice(1), 16) : d
const css = (c, d) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : d
// Salas de fábrica: x1, z1, x2, z2, hacia dónde tienen la entrada, y lo que pone en su rótulo
const FABRICA = { recepcion: [0, 8, 8, 22, 's'], ceo: [8, 3, 18, 13, 's', 'CEO'], programacion: [18, 3, 26, 13, 's', 'PROGRAMACIÓN'], diseno: [26, 3, 34, 13, 's', 'DISEÑO'],
  reuniones: [34, 3, 44, 13, 's', 'SALA DE REUNIONES'], marketing: [8, 17, 16, 27, 'n', 'MARKETING'], investigacion: [16, 17, 24, 27, 'n', 'INVESTIGACIÓN'], legal: [24, 17, 32, 27, 'n', 'ASESORÍA LEGAL'],
  estar: [32, 17, 44, 27, 'n', 'SALA DE ESTAR'], trabajo: [44, 3, 56, 27, 's', 'ZONA DE TRABAJO'], mercados: [32, 27, 56, 45, 's', 'SALA DE MERCADOS'] }
const DUENO = { ceo: 'ceo', programacion: 'programador', diseno: 'disenador', marketing: 'marketing', investigacion: 'investigador', legal: 'abogado' }
const EXTRA = { gafas: 'glasses', barba: 'beard', boina: 'beret', capucha: 'hood', bufanda: 'scarf', chaleco: 'vest', tirantes: 'suspenders', 'pelo largo': 'longHair' }

export function rotulo(mia, texto, color) {
  const id = Object.keys(FABRICA).find(k => FABRICA[k][5] === texto), c = mia?.cambios?.[id]
  return c ? [(c.nombre || texto).toUpperCase(), css(c.color, color)] : [texto, color]
}

function look(base, a = {}) {
  const l = { ...base }, de = { ropa: 'suit', camisa: 'shirt', pantalon: 'pants', pelo: 'hair', piel: 'skin', detalle: 'accent' }
  for (const k in de) if (a[k]) l[de[k]] = hex(a[k], l[de[k]])
  if (a.complementos) {
    l.extras = a.complementos.map(c => EXTRA[c]).filter(Boolean); l.tie = undefined
    if (!l.extras.includes('hood')) l.extras.unshift('shirtFront')
    if (a.complementos.includes('corbata')) { l.tie = hex(a.detalle, 0xb3242c); l.extras.push('lapels') }
  }
  return l
}

export function montar(mia, o) {
  const { THREE, scene, box, floor, wall, sign, desk, chair, sofa, armchair, plant, lamp, bookshelf, whiteboard, rug, monitor, canvasTex, blockRot, blocked, NW, NH, cellOf, nearestFree,
    SEATS, MEETING, IDLE, SPARE, POOLS, defs, lookFor } = o
  const sala = { ...FABRICA }, avisos = []

  // ---- ala nueva, al este de la zona de trabajo: pasillo y hasta seis salas de 10 × 10
  const nuevas = mia.salas || []
  nuevas.forEach((s, i) => { const x = 56 + (i >> 1) * 10; sala[s.id] = i % 2 ? [x, 17, x + 10, 27, 'n'] : [x, 3, x + 10, 13, 's'] })
  if (nuevas.length) {
    const x2 = 56 + Math.ceil(nuevas.length / 2) * 10
    floor(56, 13, x2, 17, 0x223241, { lift: 0.006 }); wall(x2, 13, x2, 17, { windows: true })
    nuevas.forEach((s, i) => {
      const [x, z1, xb, z2, e] = sala[s.id], norte = e === 's'
      floor(x, z1, xb, z2, hex(s.suelo, norte ? 0x26313d : 0x3a2f2a), { lift: 0.003 })
      wall(x, norte ? z1 : z2, xb, norte ? z1 : z2, { windows: true }); wall(xb, z1, xb, z2, xb === x2 ? { windows: true } : {})
      wall(x, norte ? 13 : 17, xb, norte ? 13 : 17, { glass: true, doors: [[4.2, 5.8]] })
      sign(s.nombre.toUpperCase(), x + 5, norte ? 13.1 : 16.9, norte ? 0 : Math.PI, css(s.color, '#5fe3ff'))
    })
    if (nuevas.length % 2) wall(x2 - 10, 17, x2, 17, { windows: true })
  }
  for (const id in mia.cambios || {}) { const s = mia.cambios[id].suelo, r = FABRICA[id]; if (s && r) floor(r[0] + 0.1, r[1] + 0.1, r[2] - 0.1, r[3] - 0.1, hex(s), { lift: 0.02 }) }

  // ---- quién se sienta dónde
  const gente = [...Object.entries(mia.agentes || {}).map(([id, a]) => ({ id, ...a })), ...(mia.personajes || []).map(p => ({ ...p, deco: true }))]
  const enSala = {}
  for (const g of gente) if (g.sala && !FABRICA[g.sala] && sala[g.sala]) (enSala[g.sala] ||= []).push(g)
  const mesas = {}
  for (const id in enSala) {
    const [x1, z1, x2, z2, e] = sala[id], s = e === 's' ? 1 : -1, cx = (x1 + x2) / 2, fondo = e === 's' ? z1 : z2
    enSala[id].slice(0, 4).forEach((g, k) => {
      const x = cx + (k % 2 ? 2.4 : -2.4) * s, z = fondo + s * (k < 2 ? 2.4 : 5.6), ry = s > 0 ? 0 : Math.PI
      const m = desk(x, z, 1.8, 0.8, ry, hex(g.aspecto?.detalle, 0xe9e4d8), { legs: 0x9aa3ab }); monitor(m, -0.1, 0.77, -0.08, 0.55)
      mesas[g.id] = chair(x, z - 0.85 * s, s > 0 ? Math.PI : 0, 0x3a4652, { arms: true })
    })
  }
  for (const g of gente) {
    const antes = defs[g.id], d = defs[g.id] = { ...(antes || { key: g.id, name: g.nombre || g.id.replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase()), role: g.papel || 'Especialista', look: lookFor(g.id) }) }
    d.look = look(d.look, g.aspecto); if (g.nombre) d.name = g.nombre
    if (g.deco) { d.decorativo = true; d.role = g.papel || ''; d.name = g.nombre + ' · decorativo' }
  }

  // ---- muebles y carteles: si el sitio está ocupado o taparía el paso, al lado; si no cabe, no se pone y se apunta
  const llega = () => { // cuántos sitios de la oficina se pueden alcanzar andando
    const seen = new Uint8Array(NW * NH), [i0, j0] = cellOf(20, 15), q = [j0 * NW + i0]; seen[q[0]] = 1
    for (let h = 0; h < q.length; h++) { const n = q[h], ci = n % NW, cj = (n / NW) | 0
      for (const [a, b] of [[ci + 1, cj], [ci - 1, cj], [ci, cj + 1], [ci, cj - 1]]) { if (a < 0 || b < 0 || a >= NW || b >= NH) continue; const m = b * NW + a; if (!seen[m] && !blocked[m]) { seen[m] = 1; q.push(m) } } }
    return [...Object.values(SEATS), ...Object.values(mesas), ...MEETING, ...IDLE, ...SPARE, ...Object.values(POOLS).flat()].filter(s => { const [i, j] = nearestFree(...cellOf(s.ax ?? s.x, s.az ?? s.z)); return seen[j * NW + i] }).length
  }
  const MEDIDA = { mesa: [1.7, 0.9], silla: [0.6, 0.6], sofa: [2.2, 0.9], sillon: [1, 0.9], planta: [0.7, 0.7], lampara: [0.5, 0.5], estanteria: [1.6, 0.6], pizarra: [2.2, 0.4], cartel: [2.2, 0.3], alfombra: [2.6, 1.8] }
  function hueco(r, x, z, w, d, ry) {
    const q = Math.round(ry / (Math.PI / 2)) % 2 !== 0, W = (q ? d : w) / 2, D = (q ? w : d) / 2, antes = llega()
    const libre = (cx, cz) => {
      if (cx - W < r[0] + 0.3 || cx + W > r[2] - 0.3 || cz - D < r[1] + 0.3 || cz + D > r[3] - 0.3) return false
      const [a, b] = cellOf(cx - W, cz - D), [c, e] = cellOf(cx + W - 0.01, cz + D - 0.01)
      for (let i = a; i <= c; i++) for (let j = b; j <= e; j++) if (blocked[j * NW + i]) return false
      if ([...Object.values(SEATS), ...Object.values(mesas), ...IDLE, ...MEETING, ...SPARE].some(s => Math.abs(s.x - cx) < W + 0.3 && Math.abs(s.z - cz) < D + 0.3)) return false
      const copia = blocked.slice(); blockRot(cx, cz, w, d, ry); const bien = llega() >= antes; blocked.set(copia); return bien
    }
    for (let k = 0; k < 16; k++) for (let a = 0; a < (k ? 12 : 1); a++) { const cx = x + Math.cos(a / 12 * 2 * Math.PI) * k * 0.5, cz = z + Math.sin(a / 12 * 2 * Math.PI) * k * 0.5; if (libre(cx, cz)) return [cx, cz] }
    return null
  }
  for (const m of mia.muebles || []) {
    const r = sala[m.sala]; if (!r) continue
    const norte = r[4] === 's', [w, d] = MEDIDA[m.tipo] || [1, 1], fx = (norte ? m.x : 100 - m.x) / 100, fz = (norte ? m.y : 100 - m.y) / 100
    const giro = (norte ? 0 : Math.PI) + (m.giro || 0) * Math.PI / 180, px = r[0] + 1 + fx * (r[2] - r[0] - 2), pz = r[1] + 0.8 + fz * (r[3] - r[1] - 1.6), c = hex(m.color)
    if (m.tipo === 'alfombra') { rug(px, pz, w, d, c ?? 0x7a2e3a, giro).position.y = 0.036; continue }
    const h = hueco(r, px, pz, w, d, giro); if (!h) { avisos.push(`no cabe ${m.tipo} (${m.id})`); continue }
    const [x, z] = h
    if (m.tipo === 'mesa') desk(x, z, 1.6, 0.8, giro, c)
    else if (m.tipo === 'silla') IDLE.push(chair(x, z, giro + Math.PI, c))
    else if (m.tipo === 'sofa') IDLE.push(...sofa(x, z, 2.1, giro + Math.PI, c ?? 0x3a6ea5))
    else if (m.tipo === 'sillon') IDLE.push(armchair(x, z, giro + Math.PI, c ?? 0x3a6ea5))
    else if (m.tipo === 'planta') plant(x, z, 1.1, c)
    else if (m.tipo === 'lampara') lamp(x, z, c)
    else if (m.tipo === 'estanteria') bookshelf(x - Math.sin(giro) * 0.17, z - Math.cos(giro) * 0.17, 1.5, giro, 2, c)
    else if (m.tipo === 'pizarra') { whiteboard(x, z, giro, 2.1, (g, W, H) => { g.fillStyle = css(m.color, '#f4f6f7'); g.fillRect(0, 0, W, H) }); for (const k of [-1, 1]) box(x + Math.cos(giro) * k, 0, z - Math.sin(giro) * k, 0.05, 0.92, 0.3, 0x3a3f46, { ry: giro }); blockRot(x, z, w, d, giro) }
    else if (m.tipo === 'cartel') {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = giro; scene.add(g)
      for (const s of [-1, 1]) box(s * 0.95, 0, 0, 0.05, 1.9, 0.05, 0x3a3f46, { parent: g })
      box(0, 1.25, 0, 2.05, 0.62, 0.05, 0x0a1219, { parent: g })
      const t = canvasTex(1024, 288, (k, W, H) => {
        k.fillStyle = '#0a1219'; k.fillRect(0, 0, W, H); k.strokeStyle = k.fillStyle = css(m.color, '#5fe3ff'); k.lineWidth = 8; k.strokeRect(8, 8, W - 16, H - 16)
        let f = 130; do { k.font = `600 ${f}px Oxanium, "Segoe UI", sans-serif`; f -= 4 } while (k.measureText(m.texto).width > W - 80 && f > 30)
        k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(m.texto, W / 2, H / 2 + 4)
      })
      for (const s of [0, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2, 0.56), new THREE.MeshBasicMaterial({ map: t.tex })); p.position.set(0, 1.56, s ? -0.03 : 0.03); p.rotation.y = s * Math.PI; g.add(p) }
      blockRot(x, z, w, d, giro)
    }
  }

  return {
    avisos,
    // cuando la oficina ya está puesta: cada cual a su mesa nueva, y entran los personajes decorativos
    entrar(crear) {
      const deSiempre = { ...SEATS }
      for (const g of gente) {
        if (g.sala && mesas[g.id]) SEATS[g.id] = mesas[g.id]
        else if (DUENO[g.sala]) SEATS[g.id] = deSiempre[DUENO[g.sala]]
        else if (g.sala === 'trabajo') { const s = SPARE.find(x => !x.owner || x.owner === g.id); if (s) { s.owner = g.id; SEATS[g.id] = s } }
        if (g.deco) { const s = SEATS[g.id] ||= IDLE[0]; if (g.sala) { defs[g.id].idlePool = g.id; POOLS[g.id] = [s, s, s, ...IDLE.slice(0, 2)] } crear(g.id) }
      }
    }
  }
}
