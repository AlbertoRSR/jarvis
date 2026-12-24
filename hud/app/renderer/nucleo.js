// NÚCLEO de Jarvis (HUD 1.0.1): una esfera hecha de miles de partículas, cada una en su propia órbita alrededor de un
// núcleo de luz. Con la voz, la esfera ondula (ondas y anillos que viajan por la superficie) y las partículas aceleran.
// En el modo «completo» (pantalla grande y fondo de pantalla) además salen y entran DATOS: ráfagas de partículas que
// viajan por curvas entre el núcleo y los paneles. Todo el movimiento de la esfera se calcula en la gráfica (shaders).
// Uso: createCore(canvas, opciones) → { setState, setLevel, burst, flujo }   (si no hay WebGL: núcleo plano de core.js)
//   opciones: { completo, destinos: () => [{x, y, el}], centro: () => {x, y, r}, callar: () => bool, alLlegar: d => {}, calidad }
'use strict'
;(function () {
  if (!window.THREE) return
  const T = window.THREE
  const plano = window.createCore
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const C = { ion: new T.Color(0x5fe3ff), hielo: new T.Color(0xd9fbff), amber: new T.Color(0xffb547), oro: new T.Color(0xfff0c2), red: new T.Color(0xff5a5a), rosa: new T.Color(0xffd0d0), grey: new T.Color(0x6f8f9c), gris2: new T.Color(0xc9d6db) }

  function textura() { // punto suave para halos
    const c = document.createElement('canvas'); c.width = c.height = 128
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(255,255,255,.7)'); r.addColorStop(.45, 'rgba(255,255,255,.18)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 128, 128)
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t
  }
  let HALO = null

  // ---------------------------------------------------------------- shader de las partículas en órbita
  const VERT = `
    uniform float uOrb, uT, uNivel, uForma, uRespira, uPix, uEscala, uOnda, uContrae;
    attribute vec3 aEje; attribute float aFase, aVel, aRadio, aTam, aSem;
    varying float vBrillo; varying float vSem;
    void main() {
      vec3 n = normalize(aEje);
      vec3 u = normalize(abs(n.y) < .98 ? cross(n, vec3(0., 1., 0.)) : cross(n, vec3(1., 0., 0.)));
      vec3 v = cross(n, u);
      float th = aFase + uOrb * aVel;
      vec3 dir = cos(th) * u + sin(th) * v;
      // ondas por la superficie: mezcla de dos ondas que se cruzan + anillos que viajan de polo a polo
      float w = sin(dot(dir, vec3(3.1, 2.3, 1.7)) * 2.2 + uT * 3.1) * sin(dot(dir, vec3(-1.3, 2.9, 2.1)) * 2.6 - uT * 2.4);
      float anillo = sin(dir.y * 9.0 - uT * 7.0) * .5 + sin(atan(dir.z, dir.x) * 6.0 + uT * 2.0) * .25;
      float r = aRadio * (1. - uContrae * .12) * (1. + uNivel * (.30 * w + uOnda * .10 * anillo) + uRespira * sin(uT * 1.1 + aSem * 6.283) * .018);
      vec3 p = dir * r;
      vec3 lejos = normalize(n + vec3(aSem - .5, .3 - aSem, aSem * .7)) * (3.5 + aSem * 4.);
      p = mix(lejos, p, smoothstep(0., 1., clamp(uForma * 1.25 - aSem * .25, 0., 1.)));
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      float cara = (modelViewMatrix * vec4(dir, 0.)).z;              // >0 de cara a la cámara
      vBrillo = mix(.28, 1., cara * .5 + .5) * (1. + uNivel * .9 * max(w, 0.));
      vSem = aSem;
      gl_PointSize = max(1.2, aTam * uPix * uEscala / -mv.z * (1. + uNivel * .7 * max(w, 0.)));
      gl_Position = projectionMatrix * mv;
    }`
  const FRAG = `
    uniform vec3 uColor, uColor2; uniform float uAlfa;
    varying float vBrillo; varying float vSem;
    void main() {
      vec2 c = gl_PointCoord - .5; float d = length(c);
      if (d > .5) discard;
      float a = smoothstep(.5, .0, d); a *= a;
      vec3 col = mix(uColor, uColor2, step(.9, vSem) * .85);
      gl_FragColor = vec4(col * vBrillo * 1.35, a * min(1., vBrillo) * uAlfa);
    }`

  function orbitas(n, rMin, rMax, velMin, velMax, tam, achatar = 0) {
    const eje = new Float32Array(n * 3), fase = new Float32Array(n), vel = new Float32Array(n), rad = new Float32Array(n), ta = new Float32Array(n), sem = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      // ejes repartidos por la esfera (Fibonacci + algo de azar) → la nube cubre toda la esfera sin huecos
      const y = 1 - (i + .5) / n * 2, rr = Math.sqrt(1 - y * y), phi = i * 2.399963 + Math.random() * .3
      eje[i * 3] = Math.cos(phi) * rr; eje[i * 3 + 1] = y * (1 - achatar); eje[i * 3 + 2] = Math.sin(phi) * rr
      fase[i] = Math.random() * Math.PI * 2
      vel[i] = (velMin + Math.random() * (velMax - velMin)) * (Math.random() < .5 ? 1 : -1)
      const k = Math.random(); rad[i] = rMin + (rMax - rMin) * Math.pow(k, 2.2) // más densas por dentro de la capa
      ta[i] = tam * (.55 + Math.random() * .9) * (Math.random() < .04 ? 2.4 : 1)
      sem[i] = Math.random()
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)) // sin uso: lo calcula el shader
    g.setAttribute('aEje', new T.BufferAttribute(eje, 3)); g.setAttribute('aFase', new T.BufferAttribute(fase, 1))
    g.setAttribute('aVel', new T.BufferAttribute(vel, 1)); g.setAttribute('aRadio', new T.BufferAttribute(rad, 1))
    g.setAttribute('aTam', new T.BufferAttribute(ta, 1)); g.setAttribute('aSem', new T.BufferAttribute(sem, 1))
    g.boundingSphere = new T.Sphere(new T.Vector3(), 10)
    return g
  }
  function materialOrbitas() {
    return new T.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uOrb: { value: 0 }, uT: { value: 0 }, uNivel: { value: 0 }, uForma: { value: 0 }, uRespira: { value: 1 }, uPix: { value: 1 }, uEscala: { value: 300 },
        uOnda: { value: 0 }, uContrae: { value: 0 }, uColor: { value: C.ion.clone() }, uColor2: { value: C.hielo.clone() }, uAlfa: { value: 1 } }
    })
  }

  window.createCore = function createCore(canvas, op = {}) {
    if (window.LIGERO) return op.completo ? null : plano(canvas)   // modo ligero: dibujo plano, sin tarjeta gráfica
    let renderer
    try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: op.completo ? 'high-performance' : 'low-power', premultipliedAlpha: false }) }
    catch (e) { return plano ? plano(canvas) : { setState() {}, setLevel() {}, burst() {}, flujo() {} } }
    renderer.setClearColor(0x000000, 0)
    HALO = HALO || textura()
    const scene = new T.Scene()
    const FOV = 36, D = 6.2
    const cam = new T.PerspectiveCamera(FOV, 1, .1, 60); cam.position.set(0, 0, D)
    const tanF = Math.tan(FOV / 2 * Math.PI / 180)
    const nucleoG = new T.Group(); scene.add(nucleoG)   // todo el núcleo (se mueve/escala en modo completo)
    const giro = new T.Group(); nucleoG.add(giro)

    // calidad según tamaño: pequeño = menos partículas
    const q = op.calidad || (op.completo ? 1 : canvas.clientWidth < 260 ? .4 : .75)
    const capa = new T.Points(orbitas(Math.round(5200 * q), 1.02, 1.32, .18, .55, .045), materialOrbitas()); giro.add(capa)
    const fina = new T.Points(orbitas(Math.round(1400 * q), 1.38, 1.62, .08, .22, .028), materialOrbitas()); giro.add(fina)
    fina.material.uniforms.uAlfa.value = .45
    const dentro = new T.Points(orbitas(Math.round(900 * q), .14, .52, .9, 2.2, .04, .35), materialOrbitas()); giro.add(dentro)
    dentro.material.uniforms.uColor.value = C.hielo.clone()
    const sistemas = [capa, fina, dentro]
    // satélites: pocas partículas grandes en órbitas anchas e inclinadas
    const sat = new T.Points(orbitas(Math.round(36 * Math.max(q, .5)), 1.85, 2.3, .06, .14, .09), materialOrbitas()); giro.add(sat); sat.material.uniforms.uAlfa.value = .8; sistemas.push(sat)
    // anillo ecuatorial de puntos (toque de HUD) muy tenue
    const ringN = 240, ringP = new Float32Array(ringN * 3)
    for (let i = 0; i < ringN; i++) { const a = i / ringN * Math.PI * 2; ringP[i * 3] = Math.cos(a) * 2.05; ringP[i * 3 + 2] = Math.sin(a) * 2.05 }
    const ringG = new T.BufferGeometry(); ringG.setAttribute('position', new T.BufferAttribute(ringP, 3))
    const ringM = new T.PointsMaterial({ color: C.ion.clone(), size: .022, transparent: true, opacity: .35, blending: T.AdditiveBlending, depthWrite: false })
    const anillo = new T.Points(ringG, ringM); anillo.rotation.x = 1.25; nucleoG.add(anillo)
    // luz del núcleo: halo de color + corazón blanco
    const sprite = (color, s, o) => { const m = new T.SpriteMaterial({ map: HALO, color, transparent: true, opacity: o, blending: T.AdditiveBlending, depthWrite: false }); const x = new T.Sprite(m); x.scale.set(s, s, 1); nucleoG.add(x); return x }
    const haloG = sprite(C.ion.clone(), 4.6, .28), haloM = sprite(C.ion.clone(), 1.5, .8), corazon = sprite(new T.Color(0xffffff), .55, 1)

    // ---------------------------------------------------------------- flujos de datos (solo en completo)
    const MAXF = 4000
    const fPos = new Float32Array(MAXF * 3), fCol = new Float32Array(MAXF * 3), fTam = new Float32Array(MAXF)
    const fGeo = new T.BufferGeometry()
    fGeo.setAttribute('position', new T.BufferAttribute(fPos, 3)); fGeo.setAttribute('color', new T.BufferAttribute(fCol, 3)); fGeo.setAttribute('aTam', new T.BufferAttribute(fTam, 1))
    fGeo.boundingSphere = new T.Sphere(new T.Vector3(), 1e4)
    const fMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true,
      uniforms: { uPix: { value: 1 } },
      vertexShader: `attribute float aTam; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = aTam * uPix; gl_Position = projectionMatrix * mv; }`.replace('void main', 'uniform float uPix; void main'),
      fragmentShader: `varying vec3 vC; void main(){ vec2 c = gl_PointCoord-.5; float d = length(c); if(d>.5) discard; float a = smoothstep(.5,0.,d); gl_FragColor = vec4(vC, a*a); }`
    })
    const flujos = new T.Points(fGeo, fMat); flujos.frustumCulled = false; scene.add(flujos)
    const paquetes = []

    let W = 0, H = 0, pxMundo = 1
    function ajustar() {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
      if (w === W && h === H) return
      W = w; H = h
      const pr = Math.min(op.completo ? 1.5 : 2, devicePixelRatio || 1)
      renderer.setPixelRatio(pr); renderer.setSize(w, h, false)
      cam.aspect = w / h; cam.position.z = !op.completo && w / h < 1 ? D / (w / h) : D; cam.updateProjectionMatrix()
      pxMundo = 2 * tanF * cam.position.z / h // unidades del mundo por píxel (en el plano z=0)
      for (const s of sistemas) { s.material.uniforms.uPix.value = pr; s.material.uniforms.uEscala.value = h / (2 * tanF) }
      fMat.uniforms.uPix.value = pr
    }
    new ResizeObserver(ajustar).observe(canvas); ajustar()
    const aMundo = (x, y) => new T.Vector3((x - W / 2) * pxMundo, -(y - H / 2) * pxMundo, 0)

    // un paquete: ráfaga de partículas que viaja por una curva (sale del núcleo o entra en él)
    function lanzar(sale, dest, color, n = 26) {
      if (!op.completo || paquetes.length > 60) return
      const radio = 1.25 * nucleoG.scale.x
      const dirAzar = new T.Vector3(Math.random() - .5, Math.random() - .5, (Math.random() - .5) * .3).normalize()
      const borde = nucleoG.position.clone().add(dirAzar.multiplyScalar(radio))
      const lejos = dest ? aMundo(dest.x, dest.y) : nucleoG.position.clone().add(dirAzar.clone().normalize().multiplyScalar(radio * 6))
      const a = sale ? borde : lejos, b = sale ? lejos : borde
      const medio = a.clone().lerp(b, .5), perp = new T.Vector3(-(b.y - a.y), b.x - a.x, 0).normalize().multiplyScalar((Math.random() - .5) * a.distanceTo(b) * .45)
      paquetes.push({ a, b, c: medio.add(perp), t0: performance.now(), dur: 900 + Math.random() * 700, n, color, dest, sale })
    }
    function dibujarFlujos(now) {
      let k = 0
      for (let i = paquetes.length - 1; i >= 0; i--) {
        const p = paquetes[i], t = (now - p.t0) / p.dur
        if (t > 1 + .35) { paquetes.splice(i, 1); continue }
        if (t >= 1 && !p.avisado) { p.avisado = true; if (!p.sale) flash = Math.max(flash, .25); if (p.dest?.el) op.alLlegar?.(p.dest) }
        for (let j = 0; j < p.n && k < MAXF; j++) {
          const tt = Math.max(0, Math.min(1, t - j * .012)), u = 1 - tt
          if (t - j * .012 < 0 || t - j * .012 > 1) continue
          fPos[k * 3] = u * u * p.a.x + 2 * u * tt * p.c.x + tt * tt * p.b.x
          fPos[k * 3 + 1] = u * u * p.a.y + 2 * u * tt * p.c.y + tt * tt * p.b.y
          fPos[k * 3 + 2] = u * u * p.a.z + 2 * u * tt * p.c.z + tt * tt * p.b.z
          const f = 1 - j / p.n
          fCol[k * 3] = p.color.r * f; fCol[k * 3 + 1] = p.color.g * f; fCol[k * 3 + 2] = p.color.b * f
          fTam[k] = (j === 0 ? 7 : 4.2 * f + 1)
          k++
        }
      }
      for (let i = k; i < MAXF; i++) fTam[i] = 0
      fGeo.setDrawRange(0, k)
      fGeo.attributes.position.needsUpdate = fGeo.attributes.color.needsUpdate = fGeo.attributes.aTam.needsUpdate = true
    }

    // ---------------------------------------------------------------- bucle
    let state = 'boot', level = 0, shown = 0, flash = 0, orb = 0, forma = 0, onda = 0, contrae = 0, rapido = .5, ultimo = 0, vivo = true, proxAmb = 0
    const col = C.grey.clone(), col2 = C.gris2.clone()
    const t0 = performance.now()
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); vivo = false })
    const visible = () => canvas.getClientRects().length > 0 && canvas.clientWidth > 0 && !op.callar?.()

    function frame(now) {
      if (!vivo) return
      requestAnimationFrame(frame)
      if (!visible()) return
      const peq = canvas.clientWidth < 260
      // 1.6.8: en reposo (sin escuchar, hablar ni pensar) basta con 10 fotogramas por segundo: el proceso de gráficos gastaba ~0,9 núcleos con el PC parado
      const reposo = (state === 'idle' || state === 'error') && flash < .02
      if (now - ultimo < (reposo ? 100 : peq ? 32 : 0)) return
      const dt = Math.min(.05, ultimo ? (now - ultimo) / 1000 : .016); ultimo = now
      ajustar()
      const t = (now - t0) / 1000
      shown += (level - shown) * .18; flash *= .93
      const piensa = state === 'think' || state === 'verify', habla = state === 'speak', oye = state === 'listen'
      const objetivo = piensa ? C.amber : state === 'error' ? C.red : state === 'boot' ? C.grey : C.ion
      const objetivo2 = piensa ? C.oro : state === 'error' ? C.rosa : state === 'boot' ? C.gris2 : C.hielo
      col.lerp(objetivo, .05); col2.lerp(objetivo2, .05)
      forma += ((state === 'boot' ? .55 : 1) - forma) * (reduce ? 1 : .025)
      const velObj = reduce ? 0 : ({ idle: .35, boot: .25, verify: 1.6, think: 2.2, error: .12, listen: .7, speak: .8 }[state] ?? .5) + shown * 1.6
      rapido += (velObj - rapido) * .05; orb += dt * rapido
      onda += ((habla ? 1 : oye ? .5 : 0) - onda) * .06
      contrae += ((piensa ? 1 : 0) - contrae) * .05
      for (const s of sistemas) {
        const u = s.material.uniforms
        u.uOrb.value = orb; u.uT.value = t; u.uNivel.value = Math.min(1.2, shown * (s === dentro ? .6 : 1) + flash * .3); u.uForma.value = forma
        u.uOnda.value = onda; u.uContrae.value = contrae; u.uColor.value.copy(s === dentro ? col2 : col); u.uColor2.value.copy(col2)
      }
      giro.rotation.y += dt * (.08 + shown * .25) * (reduce ? 0 : 1); giro.rotation.x = Math.sin(t * .3) * .25 + (piensa ? Math.sin(t * 1.7) * .08 : 0)
      anillo.rotation.z += dt * .15 * (reduce ? 0 : 1); ringM.color.copy(col); ringM.opacity = .18 + .25 * forma
      const pulso = 1 + Math.sin(t * (piensa ? 5 : 2)) * .06
      haloG.material.color.copy(col); haloG.material.opacity = .16 + shown * .22 + flash * .3; haloG.scale.setScalar(4.2 + shown * 1.6)
      haloM.material.color.copy(col); haloM.material.opacity = .65 + shown * .3; haloM.scale.setScalar((1.3 + shown * .8 + flash) * pulso)
      corazon.scale.setScalar((.42 + shown * .35 + flash * .4) * pulso)
      if (op.completo) {
        const c = op.centro?.()
        if (c) { nucleoG.position.copy(aMundo(c.x, c.y)); nucleoG.scale.setScalar(Math.max(.2, c.r * pxMundo / 1.32)) }
        if (!reduce && now > proxAmb) { // tráfico de fondo: datos que salen y entran de vez en cuando
          proxAmb = now + (piensa ? 180 : habla ? 260 : 900) + Math.random() * (piensa ? 250 : 1400)
          const ds = op.destinos?.() || []; const d = ds.length ? ds[Math.floor(Math.random() * ds.length)] : null
          lanzar(Math.random() < (piensa || habla ? .7 : .5), d, (Math.random() < .2 ? col2 : col).clone(), 14 + Math.floor(Math.random() * 18))
        }
        dibujarFlujos(now)
      }
      renderer.render(scene, cam)
    }
    requestAnimationFrame(frame)
    return {
      setState: v => { if (v !== state && (v === 'listen' || v === 'speak')) flash = Math.max(flash, .35); state = v },
      setLevel: v => { level = Math.max(0, Math.min(1, v || 0)) },
      burst: kind => { if (!reduce) flash = kind === 'on' ? 1 : kind === 'blip' ? .4 : .6 },
      // flujo(«sale»|«entra», destino {x,y,el}?, cuántos): datos visibles entre el núcleo y un sitio de la pantalla
      flujo: (tipo, dest, veces = 3) => { for (let i = 0; i < veces; i++) setTimeout(() => lanzar(tipo !== 'entra', dest, (tipo === 'entra' ? col2 : col).clone(), 20 + Math.floor(Math.random() * 14)), i * 110) }
    }
  }
})()
