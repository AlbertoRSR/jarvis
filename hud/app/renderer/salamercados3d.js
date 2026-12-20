// Sala de mercados («Wall Street») de la oficina 3D: periodista, economista, revisor, Mauricio y su becario.
// buildTradingRoom(K) recibe las utilidades de office3d.js (K) y devuelve los sitios de la sala:
//   { pools: { mercados, mauricio }, coffee: { bar, deliver, errands }, cups: { add() } }
// Planta: x 32-56 · z 27-45 (al sur de la sala de estar y de la zona de trabajo). Paredes de 3,6 m.
// Puertas: desde la sala de estar (x 40,9-42,5) y desde la zona de trabajo (x 49,2-50,8).
// Todo es dibujo: las cifras de las pantallas son una simulación decorativa (no datos reales).

export function buildTradingRoom(K) {
  const { THREE, scene, mat, G, box, cyl, sph, grp, rug, desk, chair, simpleChair, sofa, armchair, plant, lamp, bookshelf,
    wallLight, whiteboard, sign, wall, block, canvasTex, animators, rnd, SEATS, wallClock } = K
  const H = 3.6
  const BRASS = mat(0xc9a227, { m: 0.85, r: 0.3 }), BRONZE = mat(0x7a4e26, { m: 0.8, r: 0.38 }), CHROME = mat(0xd8dde2, { m: 0.95, r: 0.15 })
  const MAHOG = 0x3a1d12, LEATHER = 0x4a1c14, GREEN_BANK = 0x1f5a3a
  const add = (o, parent = scene) => { o.castShadow = true; o.receiveShadow = true; parent.add(o); return o }

  // ---------------------------------------------------------------- suelo: parqué en espiga
  const parquet = canvasTex(512, 512, (g, W, Hh) => {
    g.fillStyle = '#2a1a10'; g.fillRect(0, 0, W, Hh)
    const L = 128, w = 32
    for (let row = -4; row < 20; row++) for (let col = -4; col < 12; col++) {
      const x = col * L, y = row * w * 2
      for (const [dx, dy, rot] of [[0, 0, Math.PI / 4], [w * 0.7, w * 0.7, -Math.PI / 4]]) {
        g.save(); g.translate(x + dx + row * w * 0.7, y + dy); g.rotate(rot)
        const tone = 38 + ((row * 7 + col * 13) % 9) * 3
        g.fillStyle = `rgb(${tone + 40},${tone + 18},${tone})`; g.fillRect(0, 0, L * 0.7, w * 0.95)
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeRect(0, 0, L * 0.7, w * 0.95)
        g.restore()
      }
    }
  })
  parquet.tex.wrapS = parquet.tex.wrapT = THREE.RepeatWrapping; parquet.tex.repeat.set(12, 9)
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(24, 18), new THREE.MeshStandardMaterial({ map: parquet.tex, roughness: 0.5, metalness: 0.05 }))
  fl.rotation.x = -Math.PI / 2; fl.position.set(44, 0.022, 36); fl.receiveShadow = true; scene.add(fl)
  box(44, -0.02, 36, 24, 0.04, 18, 0x1a120c, { shadow: false })
  // mármol en las entradas
  for (const x of [41.7, 50]) box(x, 0.023, 27.9, 1.8, 0.008, 1.4, mat(0xe8e4dc, { r: 0.25 }), { shadow: false })

  // ---------------------------------------------------------------- paredes
  // norte (compartida): madera oscura con dos puertas; el resto, muro cortina de cristal con vistas
  wall(32, 27, 56, 27, { h: H, color: 0x2a1c14, doors: [[8.9, 10.5], [17.2, 18.8]] })
  wall(32, 27, 32, 45, { glass: true, h: H })
  wall(32, 45, 56, 45, { glass: true, h: H })
  wall(56, 27, 56, 45, { glass: true, h: H })
  // zócalo de madera y moldura de latón (cara interior de la pared norte)
  for (const [x1, x2] of [[32.1, 40.9], [42.5, 49.2], [50.8, 55.9]]) {
    box((x1 + x2) / 2, 0, 27.1, x2 - x1, 1.05, 0.03, 0x3a2416, { shadow: false })
    box((x1 + x2) / 2, 1.05, 27.11, x2 - x1, 0.03, 0.03, BRASS, { shadow: false })
    box((x1 + x2) / 2, 1.08, 27.09, x2 - x1, H - 1.08, 0.01, 0x1c2a24, { shadow: false }) // tela verde inglés
  }
  sign('SALA DE MERCADOS', 41.7, 26.85, Math.PI, '#e8c46b'); sign('SALA DE MERCADOS', 50, 26.85, Math.PI, '#e8c46b')

  // vistas: ciudad de noche detrás de los cristales (solo se ven desde dentro: planos mirando hacia la sala)
  const city = (W, seed) => canvasTex(2048, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#050913'); sky.addColorStop(0.7, '#14203a'); sky.addColorStop(1, '#2a2340')
    g.fillStyle = sky; g.fillRect(0, 0, w, h)
    let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let layer = 0; layer < 3; layer++) {
      let x = -20
      while (x < w) {
        const bw = 40 + r() * (layer ? 120 : 70), bh = h * (0.25 + r() * (0.55 - layer * 0.12)), y = h - bh
        g.fillStyle = ['#0b1220', '#0e1628', '#121c30'][layer]; g.fillRect(x, y, bw, bh)
        if (r() < 0.25) { g.beginPath(); g.moveTo(x + bw / 2 - 4, y); g.lineTo(x + bw / 2, y - 30 - r() * 50); g.lineTo(x + bw / 2 + 4, y); g.fill() }
        for (let wy = y + 8; wy < h - 6; wy += 9) for (let wx = x + 5; wx < x + bw - 6; wx += 8) if (r() < 0.3 - layer * 0.08) { g.fillStyle = r() < 0.8 ? '#ffd88a' : '#9fd6ff'; g.globalAlpha = 0.5 + r() * 0.5; g.fillRect(wx, wy, 4, 5); g.globalAlpha = 1 }
        x += bw + r() * 12
      }
    }
  })
  for (const [x, z, w, ry, seed] of [[44, 45.6, 24, Math.PI, 7], [56.6, 36, 18, -Math.PI / 2, 11], [31.4, 36, 18, Math.PI / 2, 23]]) {
    const c = city(w, seed), p = new THREE.Mesh(new THREE.PlaneGeometry(w, H + 2), new THREE.MeshBasicMaterial({ map: c.tex }))
    p.position.set(x, (H + 2) / 2 - 0.4, z); p.rotation.y = ry; scene.add(p)
  }

  // ---------------------------------------------------------------- pantallas animadas (datos simulados)
  const series = (seed, n = 60, base = 100) => { let s = seed, v = base; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return { r, v: Array.from({ length: n }, () => (v *= 1 + (r() - 0.49) * 0.02)) } }
  function chartTex(seed, title, kind = 'candles', light = false) {
    const S = series(seed * 97 + 13)
    const c = canvasTex(320, 184, (g, W, Hh) => {
      g.fillStyle = light ? '#f2f4f6' : '#070d14'; g.fillRect(0, 0, W, Hh)
      const v = S.v, mn = Math.min(...v), mx = Math.max(...v), y = q => 30 + (1 - (q - mn) / (mx - mn || 1)) * (Hh - 44)
      g.strokeStyle = light ? '#d5dbe1' : '#13222e'; g.lineWidth = 1
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, 30 + i * (Hh - 44) / 4); g.lineTo(W, 30 + i * (Hh - 44) / 4); g.stroke() }
      if (kind === 'candles') {
        for (let i = 1; i < v.length; i++) {
          const o = v[i - 1], cl = v[i], up = cl >= o, x = 6 + i * (W - 12) / v.length
          g.strokeStyle = g.fillStyle = up ? '#2ecc71' : '#e74c3c'
          g.beginPath(); g.moveTo(x, y(Math.max(o, cl) * 1.004)); g.lineTo(x, y(Math.min(o, cl) * 0.996)); g.stroke()
          g.fillRect(x - 2, y(Math.max(o, cl)), 4, Math.max(1, Math.abs(y(o) - y(cl))))
        }
      } else if (kind === 'bars') {
        for (let i = 0; i < 24; i++) { const h = Math.abs(v[i * 2] - v[i * 2 + 1]) * 30 + 6; g.fillStyle = v[i * 2 + 1] > v[i * 2] ? '#2ecc71' : '#e74c3c'; g.fillRect(8 + i * 13, Hh - 12 - h, 9, h) }
      } else {
        g.strokeStyle = '#5fe3ff'; g.lineWidth = 2; g.beginPath(); v.forEach((q, i) => g.lineTo(6 + i * (W - 12) / v.length, y(q))); g.stroke()
        g.lineTo(W - 6, Hh); g.lineTo(6, Hh); g.fillStyle = 'rgba(95,227,255,.12)'; g.fill()
      }
      const last = v.at(-1), ch = (last / v[0] - 1) * 100
      g.fillStyle = light ? '#14202a' : '#cfe9f2'; g.font = 'bold 15px "IBM Plex Mono", Consolas, monospace'; g.fillText(title, 8, 19)
      g.fillStyle = ch >= 0 ? '#2ecc71' : '#e74c3c'; g.textAlign = 'right'; g.fillText(`${last.toFixed(2)}  ${ch >= 0 ? '▲' : '▼'}${Math.abs(ch).toFixed(2)}%`, W - 8, 19); g.textAlign = 'left'
    })
    c.step = () => { S.v.shift(); S.v.push(S.v.at(-1) * (1 + (S.r() - 0.49) * 0.02)); c.redraw() }
    return c
  }
  function newsTex() {
    const heads = ['La Fed mantiene los tipos y abre la puerta a un recorte', 'El petróleo sube por las tensiones en Oriente Medio', 'El BCE vigila la inflación subyacente', 'Las tecnológicas tiran del Nasdaq', 'El bitcoin recupera los 90.000 dólares', 'El Ibex cierra en máximos del año', 'El oro marca un nuevo récord', 'Resultados: los bancos superan previsiones']
    let k = 0
    const c = canvasTex(512, 288, (g, W, Hh) => {
      g.fillStyle = '#0a1a2e'; g.fillRect(0, 0, W, Hh)
      g.fillStyle = '#c0392b'; g.fillRect(0, Hh - 70, W, 70); g.fillStyle = '#fff'; g.font = 'bold 18px "Segoe UI", sans-serif'; g.fillText('ÚLTIMA HORA', 14, Hh - 46)
      g.font = '600 20px "Segoe UI", sans-serif'; g.fillText(heads[k % heads.length].slice(0, 46), 14, Hh - 18)
      g.fillStyle = '#e8c46b'; g.font = 'bold 26px Oxanium, "Segoe UI", sans-serif'; g.fillText('MERCADOS 24H', 14, 40)
      const S = series(k + 3, 40); g.strokeStyle = '#5fe3ff'; g.lineWidth = 3; g.beginPath(); S.v.forEach((q, i) => g.lineTo(40 + i * 11, 190 - (q - 95) * 9)); g.stroke()
      g.fillStyle = '#cfe9f2'; g.font = '16px "IBM Plex Mono", monospace'; g.fillText(['S&P 500', 'IBEX 35', 'EUR/USD', 'BRENT'][k % 4], 40, 80)
    })
    c.next = () => { k++; c.redraw() }
    return c
  }
  const CH = [chartTex(1, 'BTC/USD'), chartTex(2, 'S&P 500', 'line'), chartTex(3, 'EUR/USD'), chartTex(4, 'NVDA', 'candles'), chartTex(5, 'BRENT', 'bars'), chartTex(6, 'IBEX 35', 'line'), chartTex(7, 'ORO'), chartTex(8, 'US10Y', 'line')]
  const NEWS = newsTex(), NEWS2 = newsTex(); NEWS2.next(); NEWS2.next(); NEWS2.next()
  let tt = 0, ci = 0
  animators.push((t, dt) => {
    tt += dt
    if (Math.floor(tt * 4) !== CH._l) { CH._l = Math.floor(tt * 4); CH[ci++ % CH.length].step() } // una pantalla cada 0,25 s
    if (Math.floor(tt / 7) !== NEWS._l) { NEWS._l = Math.floor(tt / 7); NEWS.next(); NEWS2.next() }
  })
  // pantalla sin pie (para brazos de varios monitores): mira hacia −z del grupo
  function screen(parent, x, y, z, w, tex, ry = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g)
    add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, w * 0.58 + 0.03, 0.03), mat(0x0b0f14, { r: 0.3 })), g)
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, w * 0.55), new THREE.MeshBasicMaterial({ map: tex })); f.position.z = -0.017; f.rotation.y = Math.PI; g.add(f)
    return g
  }
  function bankerLamp(parent, x, z, y = 0.77) {
    cyl(x, y, z, 0.08, 0.02, BRASS, { parent }); cyl(x, y + 0.02, z, 0.012, 0.3, BRASS, { parent })
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 16, 1, false, 0, Math.PI), mat(GREEN_BANK, { e: 0x0e3a20, ei: 0.6, r: 0.3 }))
    sh.rotation.set(0, Math.PI / 2, Math.PI / 2); sh.position.set(x, y + 0.34, z); add(sh, parent)
    box(x, y + 0.29, z, 0.24, 0.012, 0.05, mat(0xfff2c4, { e: 0xffe6a0, ei: 1.2 }), { parent, shadow: false })
  }
  function keyboard(parent, x, z, y = 0.77, colorful = false) {
    box(x, y, z, 0.46, 0.022, 0.16, 0x1d2127, { parent })
    if (colorful) for (const [dx, c] of [[-0.19, 0xe8c46b], [-0.15, 0xe8c46b], [0.15, 0xc0392b], [0.19, 0x2ecc71]]) box(x + dx, y + 0.022, z, 0.03, 0.006, 0.12, c, { parent, shadow: false })
    box(x + 0.32, y, z, 0.06, 0.02, 0.1, 0x1d2127, { parent }) // ratón
  }
  function deskPhone(parent, x, z, y = 0.77) { box(x, y, z, 0.2, 0.05, 0.18, 0x1d2127, { parent }); box(x - 0.03, y + 0.05, z - 0.02, 0.06, 0.035, 0.17, 0x2b2f36, { parent }); box(x + 0.05, y + 0.05, z, 0.07, 0.004, 0.08, mat(0x5fe3ff, { e: 0x2a7f95, ei: 0.6 }), { parent, shadow: false }) }
  function papers(parent, x, z, n = 4, y = 0.77) { for (let k = 0; k < n; k++) box(x + (k % 2) * 0.01, y + k * 0.006, z, 0.21, 0.005, 0.29, k % 3 ? 0xf7f7f2 : 0xf1e7c8, { parent, ry: (k * 0.37) % 0.4 - 0.2, shadow: false }) }
  function mug(parent, x, z, c = 0xf4f1ea, y = 0.77) { cyl(x, y, z, 0.04, 0.095, c, { parent, r: 0.3 }); cyl(x, y + 0.09, z, 0.034, 0.004, 0x3b2412, { parent }) }
  function newspaper(parent, x, z, y, ry = 0) {
    const t = canvasTex(256, 180, (g, W, Hh) => { g.fillStyle = '#efe9dc'; g.fillRect(0, 0, W, Hh); g.fillStyle = '#1a1a1a'; g.font = 'bold 26px Georgia, serif'; g.fillText('DIARIO', 66, 30); g.fillRect(10, 38, W - 20, 2); g.font = 'bold 15px Georgia, serif'; g.fillText('Los mercados, en máximos', 14, 62); g.fillStyle = '#777'; for (let i = 0; i < 7; i++) g.fillRect(14 + (i % 2) * 120, 74 + Math.floor(i / 2) * 22, 108, 14) })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.9 })); p.rotation.set(-Math.PI / 2, 0, ry); p.position.set(x, y + 0.004, z); parent.add(p)
  }

  // ---------------------------------------------------------------- pared norte: videowall, cinta, relojes, campana
  { // videowall (x 42,7-49,0)
    const vw = canvasTex(2048, 820, (g, W, Hh, t = 0) => {
      g.fillStyle = '#04080e'; g.fillRect(0, 0, W, Hh)
      g.fillStyle = '#e8c46b'; g.font = 'bold 44px Oxanium, "Segoe UI", sans-serif'; g.fillText('MERCADOS EN DIRECTO', 40, 64)
      g.fillStyle = '#6f8f9c'; g.font = '28px "IBM Plex Mono", monospace'; g.textAlign = 'right'; g.fillText(new Date().toLocaleTimeString('es-ES', { timeZone: 'America/New_York' }) + ' NY · datos simulados', W - 40, 62); g.textAlign = 'left'
      const tiles = ['S&P 500', 'NASDAQ', 'DOW JONES', 'IBEX 35', 'EURO STOXX', 'NIKKEI', 'EUR/USD', 'BTC/USD', 'ORO', 'BRENT']
      tiles.forEach((n, i) => {
        const S = series(i * 31 + Math.floor(t / 3), 30), last = S.v.at(-1), ch = (last / S.v[0] - 1) * 100, x = 40 + (i % 5) * 270, y = 100 + Math.floor(i / 5) * 170
        g.fillStyle = '#0b1622'; g.fillRect(x, y, 250, 150); g.fillStyle = '#cfe9f2'; g.font = 'bold 26px "IBM Plex Mono", monospace'; g.fillText(n, x + 14, y + 36)
        g.fillStyle = ch >= 0 ? '#2ecc71' : '#e74c3c'; g.font = 'bold 30px "IBM Plex Mono", monospace'; g.fillText(`${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(2)}%`, x + 14, y + 76)
        g.strokeStyle = ch >= 0 ? '#2ecc71' : '#e74c3c'; g.lineWidth = 3; g.beginPath(); S.v.forEach((q, k) => g.lineTo(x + 14 + k * 7.5, y + 135 - (q - Math.min(...S.v)) / ((Math.max(...S.v) - Math.min(...S.v)) || 1) * 40)); g.stroke()
      })
      // gráfico principal
      const S = series(5 + Math.floor(t / 2), 90), mn = Math.min(...S.v), mx = Math.max(...S.v)
      g.fillStyle = '#0b1622'; g.fillRect(40, 450, 1300, 340); g.fillStyle = '#cfe9f2'; g.font = 'bold 28px "IBM Plex Mono", monospace'; g.fillText('BTC/USD · 1h', 60, 490)
      for (let i = 1; i < S.v.length; i++) { const o = S.v[i - 1], c = S.v[i], x = 60 + i * 14, y = q => 520 + (1 - (q - mn) / (mx - mn)) * 250; g.fillStyle = g.strokeStyle = c >= o ? '#2ecc71' : '#e74c3c'; g.fillRect(x - 4, y(Math.max(o, c)), 8, Math.max(2, Math.abs(y(o) - y(c)))) }
      // mapa de calor por sectores
      const sect = ['Tecnología', 'Banca', 'Energía', 'Salud', 'Consumo', 'Industria', 'Materiales', 'Inmobiliario', 'Telecos', 'Utilities', 'Transporte', 'Ocio']
      sect.forEach((n, i) => { const v = Math.sin(i * 1.7 + t * 0.15) * 2.2, x = 1370 + (i % 3) * 210, y = 100 + Math.floor(i / 3) * 172
        g.fillStyle = v >= 0 ? `rgba(46,204,113,${0.25 + Math.min(1, v / 2) * 0.6})` : `rgba(231,76,60,${0.25 + Math.min(1, -v / 2) * 0.6})`; g.fillRect(x, y, 200, 162)
        g.fillStyle = '#fff'; g.font = 'bold 24px "Segoe UI", sans-serif'; g.fillText(n, x + 12, y + 40); g.font = 'bold 30px "IBM Plex Mono", monospace'; g.fillText(`${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, x + 12, y + 90) })
    })
    box(45.85, 0.68, 27.16, 6.4, 2.66, 0.08, 0x0b0f14)
    const p = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.48), new THREE.MeshBasicMaterial({ map: vw.tex })); p.position.set(45.85, 2.01, 27.21); scene.add(p)
    let vt = 0; animators.push((t, dt) => { vt += dt; if (Math.floor(vt) !== vw._l) { vw._l = Math.floor(vt); vw.redraw(vt) } })
  }
  { // cinta de cotizaciones (LED) a lo largo de toda la pared
    const items = [['S&P 500', 5912.3], ['NASDAQ', 20811.6], ['DOW', 43870.2], ['IBEX 35', 12650.4], ['DAX', 21310.9], ['EUR/USD', 1.0842], ['GBP/USD', 1.2715], ['USD/JPY', 151.42], ['BTC', 90120], ['ETH', 3240.5], ['ORO', 2741.8], ['BRENT', 74.62], ['NVDA', 141.2], ['AAPL', 228.4], ['TSLA', 352.6], ['SAN', 4.71], ['ITX', 52.3], ['IBE', 13.94]]
    const tk = canvasTex(4096, 64, (g, W, Hh) => {
      g.fillStyle = '#020406'; g.fillRect(0, 0, W, Hh); g.font = 'bold 40px "IBM Plex Mono", Consolas, monospace'; g.textBaseline = 'middle'
      let x = 20
      for (const [n, v] of items) { const ch = Math.sin(v + Date.now() / 6e5) * 1.8; g.fillStyle = '#ffb547'; g.fillText(n, x, Hh / 2); x += g.measureText(n).width + 16; g.fillStyle = ch >= 0 ? '#2ecc71' : '#e74c3c'; const s = `${v.toLocaleString('es-ES')} ${ch >= 0 ? '▲' : '▼'}${Math.abs(ch).toFixed(2)}%`; g.fillText(s, x, Hh / 2); x += g.measureText(s).width + 60 }
    })
    tk.tex.wrapS = THREE.RepeatWrapping; tk.tex.repeat.set(2.2, 1)
    box(44, 3.28, 27.15, 23.7, 0.3, 0.06, 0x0b0f14, { shadow: false })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(23.6, 0.24), new THREE.MeshBasicMaterial({ map: tk.tex })); p.position.set(44, 3.43, 27.19); scene.add(p)
    let k = 0; animators.push((t, dt) => { tk.tex.offset.x = (tk.tex.offset.x + dt * 0.035) % 1; k += dt; if (k > 30) { k = 0; tk.redraw() } })
  }
  { // relojes del mundo + rótulos
    const zones = [['NUEVA YORK', 'America/New_York'], ['LONDRES', 'Europe/London'], ['MADRID', 'Europe/Madrid'], ['TOKIO', 'Asia/Tokyo']]
    zones.forEach(([n, tz], i) => {
      const x = 33.3 + i * 1.85
      wallClock(x, 2.55, 27.12, 0, tz)
      const lab = canvasTex(256, 48, (g, W, Hh) => { g.fillStyle = '#1c2a24'; g.fillRect(0, 0, W, Hh); g.fillStyle = '#e8c46b'; g.font = 'bold 26px Oxanium, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.fillText(n, W / 2, 33) })
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.17), new THREE.MeshBasicMaterial({ map: lab.tex })); p.position.set(x, 2.13, 27.13); scene.add(p)
    })
    // campana de apertura en su ménsula
    box(39.6, 1.75, 27.2, 0.36, 0.05, 0.22, BRASS)
    const bell = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0.36], [0.06, 0.35], [0.08, 0.3], [0.1, 0.18], [0.15, 0.04], [0.17, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 24), BRASS)
    bell.position.set(39.6, 1.38, 27.32); add(bell)
    const plaque = canvasTex(256, 64, (g, W, Hh) => { g.fillStyle = '#2a1c14'; g.fillRect(0, 0, W, Hh); g.fillStyle = '#e8c46b'; g.font = 'bold 18px Georgia, serif'; g.textAlign = 'center'; g.fillText('CAMPANA DE APERTURA', W / 2, 38) })
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.15), new THREE.MeshBasicMaterial({ map: plaque.tex })); pl.position.set(39.6, 1.15, 27.13); scene.add(pl)
  }

  // ---------------------------------------------------------------- mesas de operaciones (dos filas mirando al videowall)
  const XS = [42.4, 44.2, 46.0, 47.8, 49.6, 51.4]
  const seatsRow = {}
  ;[32.0, 35.4].forEach((z, row) => {
    const g = desk(47, z, 11, 0.95, Math.PI, 0x1a1410, { legs: 0x111111, panel: true })
    box(0, 0.745, -0.47, 11, 0.04, 0.03, BRASS, { parent: g, shadow: false })                  // canto de latón
    box(0, 0.77, 0.36, 11, 0.06, 0.12, 0x101317, { parent: g })                                 // canaleta de cables
    XS.forEach((x, i) => {
      const lx = 47 - x // posición dentro del grupo girado (x local = −(x − 47))
      // brazo de 4 pantallas (2×2)
      box(lx, 0.83, 0.36, 0.05, 0.75, 0.05, 0x2b2f36, { parent: g, m: 0.6 })
      ;[[-0.29, 1.0], [0.29, 1.0], [-0.29, 1.36], [0.29, 1.36]].forEach(([dx, y], k) => screen(g, lx + dx, y, 0.3, 0.56, CH[(i * 3 + k + row * 5) % CH.length].tex))
      keyboard(g, lx, -0.18, 0.77, i % 2 === 0)
      if (i % 2) deskPhone(g, lx + 0.55, -0.05); else bankerLamp(g, lx + 0.62, 0.15)
      if ((i + row) % 3 === 0) mug(g, lx - 0.55, -0.15, [0xf4f1ea, 0x3a6ea5, 0xc0392b][i % 3])
      if ((i + row) % 2) papers(g, lx - 0.6, 0.05, 3)
      seatsRow[`${row}-${i}`] = chair(x, z + 0.85, 0, row ? 0x1d2026 : 0x2a140c, { arms: true, tall: true })
    })
    rug(47, z + 0.5, 11.6, 2.2, 0x15202a)
  })
  SEATS.periodista = seatsRow['0-1']; SEATS.economista = seatsRow['0-3']; SEATS.revisor = seatsRow['1-2']
  { // detalles del periodista (prensa, micrófono, tele pequeña de noticias)
    const g = grp(44.2, 32.0, Math.PI)
    newspaper(g, 0.0, 0.05, 0.775, 0.2); newspaper(g, -0.05, 0.12, 0.78, -0.15)
    cyl(-0.55, 0.77, -0.05, 0.05, 0.02, 0x1d2127, { parent: g }); cyl(-0.55, 0.79, -0.05, 0.008, 0.2, 0x2b2f36, { parent: g }); sph(-0.55, 1.02, -0.05, 0.035, 0x2b2f36, { parent: g, sy: 1.4 })
    const badge = canvasTex(128, 48, (c, W, Hh) => { c.fillStyle = '#c0392b'; c.fillRect(0, 0, W, Hh); c.fillStyle = '#fff'; c.font = 'bold 26px "Segoe UI"'; c.textAlign = 'center'; c.fillText('PRENSA', W / 2, 33) })
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.08), new THREE.MeshBasicMaterial({ map: badge.tex })); b.position.set(0, 0.8, -0.47); b.rotation.y = Math.PI; g.add(b)
  }
  { // detalles del economista (calculadora, libros, gráfico en papel)
    const g = grp(47.8, 32.0, Math.PI)
    box(-0.55, 0.77, -0.05, 0.1, 0.02, 0.16, 0x2b2f36, { parent: g }); box(-0.55, 0.79, -0.08, 0.08, 0.002, 0.04, mat(0x9be3b7, { e: 0x3a6a4a, ei: 0.6 }), { parent: g, shadow: false })
    ;[0x3a6ea5, 0xb84a3a, 0x2f6b4f, 0xe8c46b].forEach((c, k) => box(0.0 + k * 0.045, 0.77, 0.17, 0.04, 0.24, 0.17, c, { parent: g }))
    papers(g, 0.55, -0.05, 2)
  }

  // ---------------------------------------------------------------- pared oeste: pizarra de ideas, librería, mesa de estrategia
  whiteboard(32.12, 32.4, Math.PI / 2, 2.8, (g, W, Hh) => {
    g.fillStyle = '#f4f6f7'; g.fillRect(0, 0, W, Hh)
    g.fillStyle = '#1f5a3a'; g.font = 'bold 28px "Segoe UI", sans-serif'; g.fillText('Ideas del economista', 20, 40)
    g.strokeStyle = '#2b6cb0'; g.lineWidth = 4; g.beginPath(); for (let x = 0; x < 230; x++) g.lineTo(20 + x, 190 - Math.sin(x / 30) * 30 - x * 0.25); g.stroke()
    g.strokeStyle = '#c0392b'; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(20, 150); g.lineTo(260, 150); g.stroke(); g.setLineDash([])
    g.fillStyle = '#222'; g.font = '19px "Segoe UI", sans-serif'; ['• Objetivo / invalidación', '• R/B ≥ 2', '• Solo datos posteriores', '• Si no hay idea: no hay idea'].forEach((s, i) => g.fillText(s, 280, 90 + i * 34))
  })
  bookshelf(32.1, 35.7, 1.8, Math.PI / 2, 2.2, 0x2a1810)
  { const t = cyl(36.2, 0, 34.0, 0.06, 0.72, BRASS); t.castShadow = true; cyl(36.2, 0.72, 34.0, 0.7, 0.04, 0x2a1810, { r: 0.4 }); block(35.5, 33.3, 36.9, 34.7)
    newspaper(scene, 36.1, 33.9, 0.76, 0.4); mug(scene, 36.5, 34.2, 0xf4f1ea, 0.76) }
  const strategy = [[36.2, 33.0, Math.PI], [36.2, 35.0, 0], [35.2, 34.0, -Math.PI / 2], [37.2, 34.0, Math.PI / 2]].map(([x, z, ry]) => simpleChair(x, z, ry, 0x4a1c14))
  plant(32.7, 27.7, 1.0, 0x2a1810); plant(40.3, 27.7, 0.8, 0x2a1810); plant(32.7, 36.9, 0.9, 0x2a1810)

  // ---------------------------------------------------------------- mesa del becario de Mauricio (cerca de la entrada oeste)
  { const g = desk(36.0, 29.4, 1.6, 0.75, Math.PI, 0x3a2416, { legs: 0x2b2f36 })
    box(0.1, 0.77, 0.05, 0.36, 0.015, 0.25, 0x2b2f36, { parent: g }); const lid = box(0.1, 0.785, 0.17, 0.36, 0.24, 0.01, 0x2b2f36, { parent: g }); lid.rotation.x = -0.25
    screen(g, 0.1, 0.92, 0.172, 0.33, CH[6].tex, 0.25)
    for (let k = 0; k < 4; k++) mug(g, -0.55 + (k % 2) * 0.09, -0.1 + Math.floor(k / 2) * 0.09, 0xf4f1ea)
    const note = canvasTex(256, 96, (c, W, Hh) => { c.fillStyle = '#ffe066'; c.fillRect(0, 0, W, Hh); c.fillStyle = '#333'; c.font = '22px "Segoe UI"'; c.fillText('Café de Mauricio:', 12, 34); c.fillText('solo, sin azúcar', 12, 70) })
    const n = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.06), new THREE.MeshBasicMaterial({ map: note.tex })); n.rotation.set(-Math.PI / 2, 0, Math.PI + 0.2); n.position.set(0.6, 0.776, -0.15); g.add(n)
    SEATS.becario_mauricio = chair(36.0, 30.25, 0, 0x3a4652, { arms: true }) }

  // ---------------------------------------------------------------- barra de café (pared este)
  { box(55.47, 0, 30.8, 0.75, 0.92, 4.8, 0x2a1810); box(55.45, 0.92, 30.8, 0.82, 0.05, 4.9, mat(0xece8e0, { r: 0.2 }))
    block(55.0, 28.3, 55.95, 33.3)
    // cafetera de dos grupos
    const m = grp(55.5, 29.3, -Math.PI / 2); m.position.y = 0.97
    box(0, 0, 0, 0.62, 0.42, 0.42, CHROME, { parent: m }); box(0, 0.42, 0, 0.64, 0.05, 0.44, 0x1d2127, { parent: m })
    for (const s of [-1, 1]) { cyl(s * 0.15, 0.2, -0.24, 0.035, 0.06, CHROME, { parent: m }); box(s * 0.15, 0.17, -0.3, 0.025, 0.02, 0.14, 0x1d2127, { parent: m }); cyl(s * 0.15, 0.02, -0.26, 0.03, 0.06, 0xf4f1ea, { parent: m }) }
    cyl(0.27, 0.15, -0.23, 0.008, 0.18, CHROME, { parent: m })
    for (let k = 0; k < 6; k++) cyl(-0.2 + (k % 3) * 0.2, 0.47, -0.05 + Math.floor(k / 3) * 0.12, 0.035, 0.06, 0xf4f1ea, { parent: m }) // tazas calentándose
    // molinillo, tazas, vitrina con cruasanes, azucarero
    cyl(55.5, 0.97, 30.2, 0.07, 0.3, 0x1d2127, { m: 0.4 }); const hop = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 16, 1, true), mat(0x6b4423, { o: 0.6, r: 0.1 })); hop.rotation.x = Math.PI; hop.position.set(55.5, 1.36, 30.2); scene.add(hop)
    for (let k = 0; k < 9; k++) cyl(55.42 + (k % 3) * 0.08 - 0.08, 0.97 + Math.floor(k / 3) * 0.075, 30.85 + ((k % 3) - 1) * 0.02, 0.035, 0.07, 0xf4f1ea)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xcfe9f2, { o: 0.25, r: 0.05 })); dome.position.set(55.45, 0.98, 31.9); scene.add(dome)
    for (let k = 0; k < 3; k++) { const cr = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.025, 8, 12, Math.PI), mat(0xd9a05b, { r: 0.6 })); cr.position.set(55.4 + k * 0.06, 1.0, 31.85 + k * 0.05); cr.rotation.x = -Math.PI / 2; scene.add(cr) }
    cyl(55.45, 0.97, 32.6, 0.05, 0.12, mat(0xffffff, { o: 0.5, r: 0.05 })); cyl(55.45, 0.97, 32.6, 0.045, 0.07, 0xf4f4f4)
    box(55.45, 0, 33.95, 0.7, 1.9, 0.7, mat(0xdfe3e6, { m: 0.5, r: 0.3 })); block(55.05, 33.55, 55.95, 34.35) // nevera
    const menu = canvasTex(256, 160, (c, W, Hh) => { c.fillStyle = '#1a1a1a'; c.fillRect(0, 0, W, Hh); c.fillStyle = '#f4f1ea'; c.font = 'bold 22px Georgia'; c.fillText('CAFÉ', 20, 32); c.font = '17px Georgia'; ['Espresso', 'Cortado', 'Con leche', 'Americano'].forEach((s, i) => c.fillText(s, 20, 62 + i * 24)) })
    const mn = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshBasicMaterial({ map: menu.tex })); mn.position.set(55.9, 1.9, 30.6); mn.rotation.y = -Math.PI / 2; scene.add(mn) }

  // ---------------------------------------------------------------- toro de bronce (pieza central)
  function bull(x, z, ry, s = 1) {
    const g = grp(x, z, ry); g.position.y = 0.55
    box(0, -0.55, 0, 2.2 * s, 0.55, 1.0 * s, mat(0x3a3a3e, { r: 0.35, m: 0.2 }), { parent: g })
    const B = (geo, p, r = [0, 0, 0], sc = [1, 1, 1]) => { const m = new THREE.Mesh(geo, BRONZE); m.position.set(...p.map(v => v * s)); m.rotation.set(...r); m.scale.set(...sc.map(v => v * s)); add(m, g); return m }
    const SP = new THREE.SphereGeometry(1, 28, 18)
    B(SP, [0.05, 0.62, 0], [0, 0, -0.12], [0.62, 0.34, 0.3])        // cuerpo
    B(SP, [0.45, 0.72, 0], [0, 0, -0.25], [0.36, 0.38, 0.33])       // pecho y cruz
    B(SP, [-0.42, 0.55, 0], [0, 0, 0.1], [0.32, 0.3, 0.28])         // grupa
    B(SP, [0.82, 0.52, 0], [0, 0, 0.5], [0.2, 0.16, 0.15])          // cabeza (embistiendo, baja)
    B(SP, [0.98, 0.42, 0], [0, 0, 0.6], [0.1, 0.09, 0.1])           // morro
    for (const sd of [-1, 1]) {
      B(new THREE.TorusGeometry(0.16, 0.025, 8, 16, Math.PI * 0.7), [0.8, 0.62, sd * 0.11], [0, sd * 0.4, 0.4])            // cuernos
      B(new THREE.CylinderGeometry(0.06, 0.035, 0.55, 12), [0.55 + 0.05, 0.3, sd * 0.13], [0, 0, -0.55])                    // patas delanteras (adelante)
      B(new THREE.CylinderGeometry(0.075, 0.04, 0.6, 12), [-0.48, 0.28, sd * 0.13], [0, 0, 0.35])                           // patas traseras (empujando)
      B(new THREE.SphereGeometry(0.045, 10, 8), [0.78, 0.05, sd * 0.13]); B(new THREE.SphereGeometry(0.05, 10, 8), [-0.6, 0.03, sd * 0.13])
    }
    B(new THREE.TorusGeometry(0.22, 0.018, 8, 18, Math.PI * 1.1), [-0.72, 0.7, 0], [0, 0, 1.6])                                // cola
    block(x - 1.15 * s, z - 0.55 * s, x + 1.15 * s, z + 0.55 * s)
  }
  bull(43.6, 41.4, Math.PI, 1.1)
  plant(41.6, 39.2, 1.2, 0x2a1810); plant(45.6, 43.9, 1.1, 0x2a1810)

  // ---------------------------------------------------------------- zona de sofás (sureste) con tele de noticias
  rug(51.3, 42.2, 7, 5, 0x3a1f18)
  const lounge = [...sofa(51.3, 44.25, 3.0, 0, 0x5a1e1a, { cushion: 0x6a2420, pillow: 0xe8c46b }),
    armchair(48.3, 42.2, -Math.PI / 2, 0x4a1c14), armchair(54.4, 42.2, Math.PI / 2, 0x4a1c14)]
  box(51.3, 0, 42.3, 1.5, 0.42, 0.75, 0x2a1810, { r: 0.4 }); box(51.3, 0.42, 42.3, 1.56, 0.03, 0.8, mat(0x1a1410, { r: 0.2 })); block(50.5, 41.9, 52.1, 42.7)
  newspaper(scene, 51.0, 42.2, 0.45, 0.3); newspaper(scene, 51.7, 42.4, 0.455, -0.4); mug(scene, 51.6, 42.1, 0xf4f1ea, 0.45)
  { // tele de noticias sobre mueble
    box(51.3, 0, 39.9, 2.0, 0.5, 0.45, 0x2a1810); block(50.25, 39.6, 52.35, 40.2)
    box(51.3, 0.5, 39.95, 0.3, 0.05, 0.2, 0x1d2127)
    const tv = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.98, 0.05), mat(0x0b0f14, { r: 0.3 })); tv.position.set(51.3, 1.12, 39.95); add(tv)
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.91), new THREE.MeshBasicMaterial({ map: NEWS.tex })); f.position.set(51.3, 1.12, 39.98); scene.add(f)
  }
  lamp(55.2, 44.3, 0xffd9a0, 6); plant(55.3, 39.4, 1.1, 0x2a1810); plant(47.6, 44.3, 0.9, 0x2a1810)
  { const gl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 16), mat(0x2b6cb0, { r: 0.5 })); gl.position.set(48.0, 1.05, 39.6); add(gl)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.012, 8, 32), BRASS); ring.position.copy(gl.position); ring.rotation.y = Math.PI / 2; add(ring)
    cyl(48.0, 0, 39.6, 0.18, 0.05, 0x2a1810); cyl(48.0, 0.05, 39.6, 0.03, 0.75, BRASS); block(47.75, 39.35, 48.25, 39.85)
    animators.push((t, dt) => { gl.rotation.y += dt * 0.15 }) }

  // ---------------------------------------------------------------- despacho de Mauricio (esquina suroeste, acristalado)
  wall(32, 37.5, 40, 37.5, { glass: true, h: H, doors: [[5.6, 6.8]] })
  wall(40, 37.5, 40, 45, { glass: true, h: H })
  { const name = canvasTex(256, 48, (c, W, Hh) => { c.fillStyle = '#1c2a24'; c.fillRect(0, 0, W, Hh); c.fillStyle = '#e8c46b'; c.font = 'bold 24px Georgia, serif'; c.textAlign = 'center'; c.fillText('MAURICIO', W / 2, 33) })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.19), new THREE.MeshBasicMaterial({ map: name.tex })); p.position.set(38.2, 2.75, 37.4); p.rotation.y = Math.PI; scene.add(p) }
  // alfombra persa
  { const per = canvasTex(512, 384, (g, W, Hh) => {
      g.fillStyle = '#6a1a1a'; g.fillRect(0, 0, W, Hh); g.strokeStyle = '#d9b26a'; g.lineWidth = 10; g.strokeRect(14, 14, W - 28, Hh - 28); g.strokeStyle = '#1f2f4a'; g.lineWidth = 16; g.strokeRect(40, 40, W - 80, Hh - 80)
      g.fillStyle = '#1f2f4a'; g.beginPath(); g.ellipse(W / 2, Hh / 2, 110, 75, 0, 0, 7); g.fill(); g.fillStyle = '#d9b26a'; g.beginPath(); g.ellipse(W / 2, Hh / 2, 50, 34, 0, 0, 7); g.fill()
      for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#d9b26a' : '#2f5a4a'; g.beginPath(); g.arc(80 + (i % 8) * 50, i < 8 ? 80 : Hh - 80, 9, 0, 7); g.fill() } })
    const r = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 3.6), new THREE.MeshStandardMaterial({ map: per.tex, roughness: 1 })); r.rotation.x = -Math.PI / 2; r.position.set(36, 0.035, 41.4); r.receiveShadow = true; scene.add(r) }
  const mDesk = desk(36, 41.3, 2.8, 1.15, Math.PI, MAHOG, { legs: MAHOG, panel: true, drawers: true })
  box(0, 0.745, 0, 2.7, 0.012, 1.05, mat(0x1f3a2e, { r: 0.6 }), { parent: mDesk, shadow: false }) // tapete de cuero verde
  ;[[-0.62, 1.0], [0, 1.0], [0.62, 1.0], [-0.62, 1.37], [0, 1.37], [0.62, 1.37]].forEach(([dx, y], k) => screen(mDesk, dx, y, 0.38, 0.58, CH[(k + 2) % CH.length].tex, dx * -0.25))
  box(0, 0.77, 0.45, 0.06, 0.75, 0.05, 0x2b2f36, { parent: mDesk, m: 0.6 })
  keyboard(mDesk, 0, -0.2, 0.77, true); deskPhone(mDesk, 0.75, -0.1); bankerLamp(mDesk, -1.1, 0.2)
  { // figuritas de toro y oso, placa, plumas
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), BRONZE); b.scale.set(1.4, 0.8, 0.8); b.position.set(-0.85, 0.83, -0.25); add(b, mDesk)
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), mat(0x2b2f36, { m: 0.7, r: 0.4 })); o.scale.set(1.3, 0.9, 0.85); o.position.set(-0.62, 0.83, -0.25); add(o, mDesk)
    const name = canvasTex(256, 64, (c, W, Hh) => { c.fillStyle = '#2a1810'; c.fillRect(0, 0, W, Hh); c.fillStyle = '#e8c46b'; c.font = 'bold 26px Georgia, serif'; c.textAlign = 'center'; c.fillText('MAURICIO', W / 2, 42) })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.085), new THREE.MeshStandardMaterial({ map: name.tex, metalness: 0.4, roughness: 0.4 })); p.position.set(0.3, 0.83, 0.58); p.rotation.x = -0.4; mDesk.add(p)
    box(0.3, 0.77, 0.55, 0.36, 0.05, 0.06, BRASS, { parent: mDesk })
    cyl(0.95, 0.77, 0.25, 0.05, 0.1, BRASS, { parent: mDesk }); for (const d of [-0.015, 0.015]) cyl(0.95 + d, 0.86, 0.25, 0.005, 0.14, 0x1d2127, { parent: mDesk })
    papers(mDesk, -0.3, -0.15, 3) }
  // tazas que trae el becario (se van llenando)
  const deskCups = [[0.55, -0.32], [0.68, -0.25], [0.45, -0.22]].map(([x, z]) => { const g = new THREE.Group(); mug(g, x, z, 0xf4f1ea); g.visible = false; mDesk.add(g); return g })
  let cupCount = 0
  const cups = { add() { if (cupCount >= deskCups.length) { deskCups.forEach(c => { c.visible = false }); cupCount = 0 } deskCups[cupCount++].visible = true } }
  SEATS.mauricio = chair(36, 42.25, 0, LEATHER, { tall: true, arms: true })
  const guests = [simpleChair(35.1, 40.0, Math.PI, LEATHER), simpleChair(36.9, 40.0, Math.PI, LEATHER)]
  // aparador detrás, con tele pequeña, decantador y libros
  box(36, 0, 44.45, 3.2, 0.8, 0.5, MAHOG); block(34.35, 44.15, 37.65, 44.75)
  { const tv = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshBasicMaterial({ map: NEWS2.tex })); tv.position.set(34.9, 1.15, 44.42); tv.rotation.y = Math.PI; scene.add(tv)
    box(34.9, 0.8, 44.45, 0.95, 0.6, 0.04, 0x0b0f14)
    cyl(36.6, 0.8, 44.45, 0.06, 0.2, mat(0x8a5a2b, { o: 0.6, r: 0.05 })); sph(36.6, 1.05, 44.45, 0.03, mat(0xcfe9f2, { o: 0.5 }))
    ;[0x3a1d12, 0x1f3a2e, 0x6a1a1a, 0x2b2f36, 0xe8c46b].forEach((c, k) => box(37.0 + k * 0.06, 0.8, 44.45, 0.05, 0.26, 0.2, c)) }
  // sofá de cuero junto al cristal, globo y carrito de bar
  const mSofa = sofa(32.75, 40.5, 2.2, -Math.PI / 2, LEATHER, { cushion: 0x5a2418, pillow: 0x1f3a2e })
  { box(39.2, 0, 43.9, 0.7, 0.8, 0.45, BRASS); box(39.2, 0.4, 43.9, 0.64, 0.02, 0.4, 0x2a1810); box(39.2, 0.8, 43.9, 0.66, 0.02, 0.42, 0x2a1810); block(38.8, 43.6, 39.6, 44.2)
    ;[[0x5a2a0a, 0.06], [0x2f6b4f, 0.05], [0xd9c38a, 0.05], [0x8a1a1a, 0.055]].forEach(([c, r], k) => { cyl(38.98 + k * 0.15, 0.82, 43.85, r, 0.26, mat(c, { o: 0.75, r: 0.08 })); cyl(38.98 + k * 0.15, 1.08, 43.85, 0.015, 0.06, c) })
    for (let k = 0; k < 3; k++) cyl(39.0 + k * 0.18, 0.42, 43.95, 0.035, 0.08, mat(0xcfe9f2, { o: 0.45, r: 0.05 })) }
  plant(39.4, 38.1, 1.0, 0x2a1810); plant(32.7, 44.4, 1.0, 0x2a1810); lamp(33.0, 38.3, 0xffd9a0, 5)

  // ---------------------------------------------------------------- luces
  wallLight(37, 32, 0xffe2b0, 9, 10); wallLight(47, 33.5, 0xfff0d8, 10, 12); wallLight(51.5, 42, 0xffd9a0, 8, 9); wallLight(36, 41.2, 0xffd9a0, 8, 9)

  // ---------------------------------------------------------------- sitios para la vida diaria
  const stand = (x, z, ry) => ({ x, z, ry, stand: true })
  const pools = {
    // libres del equipo de trading: sofás, sillones, mesa de estrategia, barra, ventanas, ante el videowall
    mercados: [...lounge, strategy[0], strategy[2], stand(54.45, 31.8, -Math.PI / 2), stand(45.0, 44.3, Math.PI), stand(55.3, 37.6, -Math.PI / 2), stand(45.85, 29.6, 0), stand(47.4, 29.8, 0.3)],
    // Mauricio cuando no te atiende: su sofá, mirando por la ventana, junto al mueble bar, o en su mesa
    mauricio: [...mSofa, stand(33.6, 44.35, Math.PI), stand(38.3, 43.9, -Math.PI / 2), SEATS.mauricio, guests[0]]
  }
  const coffee = {
    bar: stand(54.5, 29.35, -Math.PI / 2),           // ante la cafetera
    deliver: stand(36.0, 40.45, Math.PI),             // ante la mesa de Mauricio
    errands: { periodista: stand(44.9, 33.2, -0.6), economista: stand(48.5, 33.2, -0.6) }
  }
  return { pools, coffee, cups }
}
