// Mapa propio de la mosca: lo que ELLA sabe de la oficina, aprendido solo con sus sentidos (fase E2).
// No es el plano real: empieza en negro y se va rellenando con lo que ve, toca, prueba y vive.
//   vista  → espacio libre, paredes y muebles (con su altura)       (los cristales los ve como libre)
//   choque → cristales (se recuerdan para siempre)
//   gusto  → comida (azúcar) y sitios amargos
//   peligro→ dónde ha tenido que huir · personas → dónde las ha visto moverse
//   rastro → por dónde ha pasado (las puertas aparecen solas como huecos libres entre paredes)
// Se guarda en el PC (JSON) y sobrevive a la muerte de la mosca. En la fase E5 esto pasará a sus neuronas.

const FREE = 1, WALL = 2, FURN = 3, GLASS = 4
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s) }
const unb64 = (str, Type) => { const bin = atob(str), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Type(u8.buffer) }

export function createFlyMap({ FC, FW, FH }) {
  const N = FW * FH
  let know, height, visits, people, food, bad, danger, info
  function clear() {
    know = new Uint8Array(N); height = new Uint8Array(N); visits = new Uint16Array(N); people = new Uint8Array(N)
    food = new Map(); bad = new Map(); danger = new Map() // celda → { v (0-1), t (s de su vida), n }
    info = { since: Date.now(), flights: 0, landings: 0, glass: 0, meals: 0, escapes: 0, deaths: 0 }
  }
  clear()
  const cellOf = (x, z) => { const i = Math.floor(x / FC), j = Math.floor(z / FC); return i < 0 || j < 0 || i >= FW || j >= FH ? -1 : j * FW + i }
  const xz = c => [((c % FW) + 0.5) * FC, (((c / FW) | 0) + 0.5) * FC]
  let dirty = true

  const map = {
    FREE, WALL, FURN, GLASS, cellOf, xz,
    get know() { return know }, get info() { return info }, get food() { return food }, get bad() { return bad }, get danger() { return danger },
    // ---- lo que percibe
    seeFree(c) { if (c >= 0 && know[c] === 0) { know[c] = FREE; dirty = true } },
    seeWall(c) { if (c >= 0 && know[c] !== GLASS && know[c] !== WALL) { know[c] = WALL; dirty = true } },
    seeFurniture(c, h) { if (c < 0 || know[c] === GLASS || know[c] === WALL) return; const hh = Math.min(255, Math.round(h * 100)); if (know[c] !== FURN || hh > height[c]) { know[c] = FURN; height[c] = hh; dirty = true } },
    feelGlass(c) { if (c >= 0 && know[c] !== GLASS) { know[c] = GLASS; info.glass++; dirty = true } },
    visit(c) { if (c >= 0 && visits[c] < 65535) { visits[c]++; if (know[c] === 0) know[c] = FREE; dirty = true } },
    seePeople(c) { if (c >= 0 && people[c] < 255) { people[c]++; dirty = true } },
    tasteFood(c, v, t) { if (c < 0) return; const f = food.get(c) || { v: 0, t, n: 0 }; f.v = Math.min(1, Math.max(f.v, v)); f.t = t; f.n++; food.set(c, f); bad.delete(c); dirty = true },
    noFood(c) { if (food.delete(c)) dirty = true }, // fue a un sitio que recordaba con comida y no había
    tasteBad(c, t) { if (c < 0) return; const f = bad.get(c) || { v: 1, t, n: 0 }; f.t = t; f.n++; bad.set(c, f); dirty = true },
    scare(c, t) { if (c < 0) return; const d = danger.get(c) || { v: 0, t, n: 0 }; d.v = Math.min(1, d.v + 0.4); d.t = t; d.n++; danger.set(c, d); info.escapes++; dirty = true },
    isGlass: c => c >= 0 && know[c] === GLASS,
    // ---- lo que recuerda: la comida más interesante (cercana y fiable)
    bestFood(x, z) {
      let best = null, bestS = -1
      for (const [c, f] of food) { const [fx, fz] = xz(c), d = Math.hypot(fx - x, fz - z); const s = f.v * (1 + Math.min(4, f.n) * 0.25) / (1 + d * 0.15); if (s > bestS) { bestS = s; best = { c, x: fx, z: fz, d } } }
      return best
    },
    // ---- camino por lo que conoce: lo libre cuesta 1, lo desconocido 3 (puede explorarse), paredes/cristales no
    route(fromC, toC, maxNodes = 40000) {
      if (fromC < 0 || toC < 0) return null
      const cost = c => { const k = know[c]; return k === WALL || k === GLASS ? Infinity : k === FURN ? (height[c] > 200 ? Infinity : 1.5) : k === FREE ? 1 : 3 }
      const dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N)
      const [tx, tz] = xz(toC), h = c => { const [x, z] = xz(c); return Math.hypot(x - tx, z - tz) / FC }
      const heap = [[h(fromC), fromC]]; dist[fromC] = 0
      const push = e => { heap.push(e); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p } }
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m } } return top }
      let n = 0
      while (heap.length && n++ < maxNodes) {
        const [, c] = pop(); if (done[c]) continue; done[c] = 1; if (c === toC) break
        const ci = c % FW, cj = (c / FW) | 0
        for (const [di, dj, w] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]]) {
          const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= FW || b >= FH) continue
          const m = b * FW + a, k = cost(m); if (k === Infinity && m !== toC) continue
          if (di && dj && (cost(cj * FW + a) === Infinity || cost(b * FW + ci) === Infinity)) continue
          const nd = dist[c] + w * (k === Infinity ? 1 : k); if (nd < dist[m]) { dist[m] = nd; prev[m] = c; push([nd + h(m), m]) }
        }
      }
      if (prev[toC] < 0 && toC !== fromC) return null
      const out = []; for (let c = toC; c !== -1; c = prev[c]) { out.unshift(c); if (c === fromC) break }
      return out
    },
    // ---- números para el panel
    stats(insideCells) {
      let k = 0; for (const c of insideCells) if (know[c]) k++
      let g = 0; for (let c = 0; c < N; c++) if (know[c] === GLASS) g++
      return { known: insideCells.length ? k / insideCells.length : 0, glassCells: g, food: food.size, bad: bad.size, danger: [...danger.values()].filter(d => d.v > 0.05).length, ...info }
    },
    // ---- olvido lento del miedo (el peligro se va apagando)
    decay(dt) { for (const [c, d] of danger) { d.v -= dt / 600; if (d.v <= 0) danger.delete(c) } },
    consumeDirty() { const d = dirty; dirty = false; return d },
    reset() { clear(); dirty = true },
    // ---- guardar / cargar
    encode() {
      const pack = m => [...m].map(([c, f]) => [c, +f.v.toFixed(3), +f.t.toFixed(0), f.n])
      return { v: 1, FC, FW, FH, know: b64(know), height: b64(height), visits: b64(new Uint8Array(visits.buffer)), people: b64(people),
        food: pack(food), bad: pack(bad), danger: pack(danger), info, saved: Date.now() }
    },
    decode(o) {
      if (!o || o.v !== 1 || o.FW !== FW || o.FH !== FH) return false
      try {
        know = unb64(o.know, Uint8Array); height = unb64(o.height, Uint8Array); visits = unb64(o.visits, Uint16Array); people = unb64(o.people, Uint8Array)
        const unpack = l => new Map((l || []).map(([c, v, t, n]) => [c, { v, t, n }]))
        food = unpack(o.food); bad = unpack(o.bad); danger = unpack(o.danger); info = { ...info, ...(o.info || {}) }
        dirty = true; return true
      } catch { clear(); return false }
    },
    // ---- dibujo del minimapa (vista cenital): región x0..x1, z0..z1 en metros
    draw(ctx, W, H, { x0, x1, z0, z1, fly, route }) {
      const sx = W / (x1 - x0), sz = H / (z1 - z0)
      ctx.fillStyle = '#04070c'; ctx.fillRect(0, 0, W, H)
      const i0 = Math.floor(x0 / FC), i1 = Math.ceil(x1 / FC), j0 = Math.floor(z0 / FC), j1 = Math.ceil(z1 / FC)
      const pw = Math.max(1, FC * sx + 0.5), ph = Math.max(1, FC * sz + 0.5)
      let maxV = 1; for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const v = visits[j * FW + i]; if (v > maxV) maxV = v }
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const c = j * FW + i, k = know[c]; if (!k) continue
        const px = (i * FC - x0) * sx, pz = (j * FC - z0) * sz
        if (k === FREE) { const v = Math.min(1, Math.sqrt(visits[c] / maxV)); ctx.fillStyle = `rgb(${20 + v * 30},${40 + v * 70},${60 + v * 90})` }
        else if (k === WALL) ctx.fillStyle = '#cfd8de'
        else if (k === FURN) { const t = height[c] / 220; ctx.fillStyle = `rgb(${110 + t * 80},${80 + t * 40},${50})` }
        else ctx.fillStyle = '#5fe3ff'
        ctx.fillRect(px, pz, pw, ph)
      }
      const dot = (c, color, r) => { const [x, z] = xz(c); ctx.fillStyle = color; ctx.beginPath(); ctx.arc((x - x0) * sx, (z - z0) * sz, r, 0, 7); ctx.fill() }
      for (let c = 0; c < N; c++) if (people[c] > 2) { const [x, z] = xz(c); if (x >= x0 && x <= x1 && z >= z0 && z <= z1) { ctx.fillStyle = `rgba(201,162,255,${Math.min(0.6, people[c] / 40)})`; ctx.fillRect((x - FC / 2 - x0) * sx, (z - FC / 2 - z0) * sz, pw, ph) } }
      for (const [c, d] of danger) dot(c, `rgba(255,140,60,${0.25 + d.v * 0.6})`, 5)
      for (const [c] of bad) dot(c, '#e74c3c', 3)
      for (const [c, f] of food) dot(c, `rgba(46,204,113,${0.5 + f.v * 0.5})`, 3.5)
      if (route && route.length > 1) { ctx.strokeStyle = 'rgba(255,208,107,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); route.forEach((c, n) => { const [x, z] = xz(c); n ? ctx.lineTo((x - x0) * sx, (z - z0) * sz) : ctx.moveTo((x - x0) * sx, (z - z0) * sz) }); ctx.stroke() }
      if (fly) { const px = (fly.x - x0) * sx, pz = (fly.z - z0) * sz; ctx.save(); ctx.translate(px, pz); ctx.rotate(-fly.heading); ctx.fillStyle = '#ffd06b'; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 4); ctx.lineTo(-4, 4); ctx.fill(); ctx.restore() }
    }
  }
  return map
}
