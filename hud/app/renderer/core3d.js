// Núcleo 3D de Jarvis (HUD 1.0.0): REACTOR ARC que, al hablar, se convierte en una ESFERA HOLOGRÁFICA que ondula con la voz.
// Misma forma de uso que core.js (createCore(canvas) → { setState, setLevel, burst }); si no hay WebGL o THREE, se queda
// el núcleo plano de core.js. Estados: boot, idle, verify, listen, think, speak, error.
'use strict'
;(function () {
  if (!window.THREE) return
  const plano = window.createCore
  const T = window.THREE
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const COL = { ion: new T.Color(0x5fe3ff), amber: new T.Color(0xffb547), red: new T.Color(0xff6060), grey: new T.Color(0x78969f), white: new T.Color(0xe9fbff) }

  function brillo() { // textura de halo (degradado radial) para el resplandor aditivo
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(.6, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t
  }
  let HALO = null

  function arco(radio, grosor, desde, hasta, segs = 96) { // anillo plano (parte de corona) como malla
    const g = new T.RingGeometry(radio - grosor / 2, radio + grosor / 2, segs, 1, desde, hasta - desde)
    return g
  }

  window.createCore = function createCore(canvas) {
    let renderer
    try {
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power', premultipliedAlpha: false })
    } catch (e) { return plano ? plano(canvas) : { setState() {}, setLevel() {}, burst() {} } }
    renderer.setClearColor(0x000000, 0)
    HALO = HALO || brillo()
    const scene = new T.Scene()
    const cam = new T.PerspectiveCamera(38, 1, .1, 50); cam.position.set(0, 0, 6.2)
    const mats = [] // materiales que cambian de color con el estado
    const mat = (o = {}) => { const m = new T.MeshBasicMaterial({ color: COL.ion.clone(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, ...o }); mats.push(m); return m }
    const lmat = (o = {}) => { const m = new T.LineBasicMaterial({ color: COL.ion.clone(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, ...o }); mats.push(m); return m }

    // ---------------- REACTOR: anillos en 3 planos, corona segmentada, marcas, núcleo de luz
    const reactor = new T.Group(); scene.add(reactor)
    const corona = new T.Group(); reactor.add(corona)
    for (let i = 0; i < 12; i++) { // corona exterior en 12 segmentos con huecos
      const a = i / 12 * Math.PI * 2
      corona.add(new T.Mesh(arco(1.72, .07, a + .05, a + Math.PI * 2 / 12 - .05, 16), mat({ opacity: .75 })))
    }
    const marcas = new T.Group(); reactor.add(marcas)
    const marcaG = new T.PlaneGeometry(.018, .11)
    for (let i = 0; i < 60; i++) {
      const m = new T.Mesh(marcaG, mat({ opacity: i % 5 ? .35 : .9 })); const a = i / 60 * Math.PI * 2
      m.position.set(Math.cos(a) * 1.92, Math.sin(a) * 1.92, 0); m.rotation.z = a + Math.PI / 2; if (i % 5 === 0) m.scale.y = 1.8; marcas.add(m)
    }
    const anillos = []
    const defs = [ // radio, grosor, tramo, inclinación, velocidad
      [1.38, .035, Math.PI * 1.55, [0, 0, 0], .35], [1.18, .05, Math.PI * .9, [.0, 0, 0], -.6], [1.18, .05, Math.PI * .45, [0, 0, Math.PI], -.6],
      [1.0, .02, Math.PI * 2, [1.1, .3, 0], .5], [1.0, .02, Math.PI * 2, [-.6, 1.2, 0], -.42], [.82, .06, Math.PI * 1.2, [0, 0, 0], 1.1]
    ]
    for (const [r, w, tramo, rot, v] of defs) {
      const piv = new T.Group(); piv.rotation.set(...rot); reactor.add(piv)
      const m = new T.Mesh(arco(r, w, 0, tramo), mat({ opacity: .8 })); piv.add(m); anillos.push({ m, v })
    }
    // triángulo interior (guiño al reactor) y núcleo
    const tri = new T.Group(); reactor.add(tri)
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + Math.PI / 2, b = a + Math.PI * 2 / 3
      const g = new T.BufferGeometry().setFromPoints([new T.Vector3(Math.cos(a) * .62, Math.sin(a) * .62, 0), new T.Vector3(Math.cos(b) * .62, Math.sin(b) * .62, 0)])
      tri.add(new T.Line(g, lmat({ opacity: .7 })))
    }
    const nucleo = new T.Mesh(new T.CircleGeometry(.3, 48), mat({ opacity: .95 })); reactor.add(nucleo)
    const nucleoBlanco = new T.Mesh(new T.CircleGeometry(.16, 32), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false })); reactor.add(nucleoBlanco)
    const halo = new T.Sprite(new T.SpriteMaterial({ map: HALO, color: COL.ion.clone(), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); halo.scale.set(3.2, 3.2, 1); scene.add(halo)
    mats.push(halo.material)

    // ---------------- PARTÍCULAS en órbita
    const NP = 420, pPos = new Float32Array(NP * 3), pDat = []
    for (let i = 0; i < NP; i++) pDat.push({ r: 1.5 + Math.random() * 1.1, a: Math.random() * Math.PI * 2, v: (.08 + Math.random() * .25) * (Math.random() < .5 ? 1 : -1), z: (Math.random() - .5) * .9, f: Math.random() * 6 })
    const pGeo = new T.BufferGeometry(); pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3))
    const pMat = new T.PointsMaterial({ color: COL.ion.clone(), size: .035, map: HALO, transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true })
    mats.push(pMat); const parts = new T.Points(pGeo, pMat); scene.add(parts)

    // ---------------- ESFERA holográfica (puntos + malla) que ondula con la voz
    const base = new T.IcosahedronGeometry(1.25, 5)
    const bp = base.attributes.position, NS = bp.count
    const sPos = new Float32Array(NS * 3), sBase = Float32Array.from(bp.array)
    const sGeo = new T.BufferGeometry(); sGeo.setAttribute('position', new T.BufferAttribute(sPos, 3))
    const sMat = new T.PointsMaterial({ color: COL.ion.clone(), size: .04, map: HALO, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })
    mats.push(sMat); const esfera = new T.Points(sGeo, sMat); scene.add(esfera)
    const wGeo = new T.WireframeGeometry(new T.IcosahedronGeometry(1.25, 2)); const wMat = lmat({ opacity: 0 }); const malla = new T.LineSegments(wGeo, wMat); scene.add(malla)
    const wBase = Float32Array.from(wGeo.attributes.position.array)

    let state = 'boot', level = 0, shown = 0, morph = 0, flash = 0, W = 0, H = 0
    const color = COL.grey.clone()
    const t0 = performance.now(); let ultimo = 0, vivo = true

    function ajustar() {
      const r = canvas.getBoundingClientRect(); const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height))
      if (w === W && h === H) return
      W = w; H = h; renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(w, h, false)
      cam.aspect = w / h; cam.position.z = w / h < 1 ? 6.2 / (w / h) : 6.2; cam.updateProjectionMatrix()
    }
    new ResizeObserver(ajustar).observe(canvas); ajustar()
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); vivo = false })

    // ruido barato y suave para la onda de la esfera
    const onda = (x, y, z, t) => Math.sin(x * 3.1 + t * 2.3) * Math.sin(y * 2.7 - t * 1.7) * Math.sin(z * 3.3 + t * 1.3)

    function frame(now) {
      if (!vivo) return
      requestAnimationFrame(frame)
      if (!canvas.offsetParent) return // oculto (otro modo): no se dibuja
      ajustar()
      const peq = W < 260 // en pequeño, 30 imágenes por segundo bastan (ahorra gráfica)
      if (peq && now - ultimo < 32) return
      ultimo = now
      const t = (now - t0) / 1000
      shown += (level - shown) * .22; flash *= .92
      const objetivo = state === 'think' || state === 'verify' ? COL.amber : state === 'error' ? COL.red : state === 'boot' ? COL.grey : COL.ion
      color.lerp(objetivo, .06)
      const hablando = state === 'speak' || (state === 'listen' && shown > .12)
      morph += ((hablando ? 1 : 0) - morph) * (hablando ? .07 : .04)
      const vel = reduce ? 0 : ({ idle: .35, boot: .2, verify: 1.6, think: 2.1, error: .1, listen: .8, speak: .7 }[state] ?? .5)
      const brillo = Math.min(1.4, ({ idle: .55, boot: .35, think: .85, verify: .85, error: .6 }[state] ?? .8) + shown * .6 + flash)
      for (const m of mats) m.color.copy(color)
      // reactor
      const r = 1 - morph
      reactor.scale.setScalar(.55 + r * .45 + shown * .06 * r)
      corona.rotation.z += .0035 * vel; marcas.rotation.z -= .0015 * vel; tri.rotation.z -= .006 * vel
      for (const a of anillos) a.m.rotation.z += .01 * a.v * vel
      reactor.rotation.x = Math.sin(t * .4) * .18 + (state === 'think' ? Math.sin(t * 1.3) * .25 : 0); reactor.rotation.y = Math.cos(t * .33) * .22
      reactor.children.forEach(o => o.traverse?.(x => { if (x.material && x.material !== nucleoBlanco.material) x.material.opacity = (x.material.userData.o ??= x.material.opacity) * r * brillo }))
      nucleo.scale.setScalar(1 + shown * .5 + Math.sin(t * 3) * .04); nucleoBlanco.material.opacity = .55 + .45 * brillo
      halo.material.opacity = .22 + brillo * .3 + shown * .25; halo.scale.setScalar(2.6 + shown * 1.4 + flash * 1.5)
      // partículas
      for (let i = 0; i < NP; i++) {
        const p = pDat[i]; p.a += p.v * .01 * (vel + shown * 3)
        const rr = p.r * (1 - morph * .25) + Math.sin(t * 1.5 + p.f) * .04
        pPos[i * 3] = Math.cos(p.a) * rr; pPos[i * 3 + 1] = Math.sin(p.a) * rr * .92; pPos[i * 3 + 2] = p.z + Math.sin(t + p.f) * .1
      }
      pGeo.attributes.position.needsUpdate = true; pMat.opacity = .35 + .4 * brillo; parts.rotation.z += .0008 * vel
      // esfera
      if (morph > .01) {
        const amp = .08 + shown * .55
        for (let i = 0; i < NS; i++) {
          const x = sBase[i * 3], y = sBase[i * 3 + 1], z = sBase[i * 3 + 2]
          const d = 1 + onda(x, y, z, t * (1 + shown * 2)) * amp
          sPos[i * 3] = x * d; sPos[i * 3 + 1] = y * d; sPos[i * 3 + 2] = z * d
        }
        sGeo.attributes.position.needsUpdate = true
        const wp = wGeo.attributes.position.array
        for (let i = 0; i < wp.length; i += 3) {
          const x = wBase[i], y = wBase[i + 1], z = wBase[i + 2], d = 1 + onda(x, y, z, t * (1 + shown * 2)) * amp
          wp[i] = x * d; wp[i + 1] = y * d; wp[i + 2] = z * d
        }
        wGeo.attributes.position.needsUpdate = true
        esfera.rotation.y += .006; malla.rotation.y = esfera.rotation.y; esfera.rotation.x = malla.rotation.x = Math.sin(t * .5) * .3
      }
      esfera.scale.setScalar(.6 + morph * .4); malla.scale.copy(esfera.scale)
      sMat.opacity = morph * (.7 + shown * .3); wMat.opacity = morph * .22
      renderer.render(scene, cam)
    }
    requestAnimationFrame(frame)
    return {
      setState: v => { if (v !== state && (v === 'listen' || v === 'speak')) flash = Math.max(flash, .4); state = v },
      setLevel: v => { level = Math.max(0, Math.min(1, v || 0)) },
      burst: kind => { if (reduce) return; flash = kind === 'on' ? 1 : kind === 'blip' ? .4 : .6 }
    }
  }
})()
