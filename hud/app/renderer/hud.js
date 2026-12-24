// Lógica del HUD: estados, "Hey Jarvis", conversación de voz, encargos a Jarvis y registro.
'use strict'

const $ = id => document.getElementById(id)
const cores = [createCore($('coreSmall')), createCore($('coreBig'), { callar: () => document.body.classList.contains('grande') && !document.body.classList.contains('con-panel') }), ...($('coreDock') ? [createCore($('coreDock'))] : [])]
const ui = { link: 'down', voiceReady: false }
let cfg = { stopPhrases: ['stop', 'adiós'], idleCloseSeconds: 45, maxSessionMinutes: 20, parkAfterSeconds: 8, resumeIdleSeconds: 20 }
let state = 'boot'
let live = null
let wake = null
let wakeWanted = true
let sessionStart = 0, lastActivity = 0, pendingAsk = 0, conversationId = ''
let callGen = 0 // sube al colgar: las respuestas de una llamada ya cerrada se descartan
// VOZ EN PAUSA (no cobra): si Jarvis está trabajando en un encargo y nadie habla durante parkAfterSeconds,
// la app cuelga la voz (OpenAI cobra cada segundo de línea abierta, también en silencio). Jarvis sigue
// trabajando en el servidor; cuando llega su respuesta, la app vuelve a abrir la voz SIN saludar y la dice.
// Mientras tanto «Hey Jarvis» sigue funcionando y continúa la MISMA conversación.
let historyBroken = false // OpenAI rechazó el historial: las voces nuevas se abren sin él
let despedidaCandidata = null // {t}: la IA de despedidas cree que Tony se despide; se cuelga si la voz no delega
// 1.4.1 (Tony: «le dije "cuelga la llamada después de X" y me dijo que no podía»): «cuelga / corta la llamada» lo hace la
// app. Si va con otro encargo («ponme Claude delante y corta la llamada»), cuelga cuando ese encargo ha terminado y se ha dicho.
const PIDE_COLGAR = /(^|[,.;:]\s*|\b(y|vale|pues|ya|venga|jarvis|bueno|ahora)\s+)(cuelga|cu[eé]lgame|corta)\b([^.?!]{0,60}\b(la|esta|tu)\s+(llamada|voz|conversaci[oó]n)\b|(\s+ya)?\W*$)/i
let colgarTras = 0
// 1.5.1 (Tony 12/12): pedir que PARE lo que está haciendo (solo cuenta con un encargo en marcha)
const PIDE_PARAR = /\b(deja de (usar|tocar|hacer|mover)|no toques|qu[ie]eto|det[eé]nte|c[aá]ncela(lo)?|basta|ya vale|d[eé]ja(lo|me)( ya)?\W*$|para( ya)?\W*$)/i
function pararJarvis(por) { // corta de verdad el encargo en el servidor (Hermes interrumpe a Jarvis)
  if (!pendingAsk || !conversationId) return false
  window.jarvis.cancelar?.(conversationId)?.catch?.(() => {})
  line('sys', '·', `Paro lo que estaba haciendo Jarvis (${por})`)
  return true
}
let ultimaEntrega = null // 1.4.2: lo último que se le dio a la voz para decir (por si pide a Jarvis algo vacío) // instante en que pidió colgar después de lo que esté haciendo Jarvis
let parked = false, parking = false, readyAnswers = [], lastTalk = 0, resumedCall = false, userSpoke = false, resumeForApproval = false
const SOFT_CLOSE = new Set(['park', 'connection_lost', 'expired', 'max', 'idle']) // con encargos en marcha, estas no los descartan
// «Empecemos de cero» (por voz) o /new (en Telegram) crean una conversación nueva para todo Jarvis: el servidor
// lo marca con una «época» (hora). Si cambia con una llamada abierta, la app olvida lo hablado (deja de
// mandarlo como contexto) y reinicia la voz para que su memoria también empiece de cero. Lo que NO se pierde:
// pendientes, recordatorios, acciones apuntadas y la memoria a largo plazo de Jarvis (están en el servidor).
let knownEpoch = null, callEpoch = null, resetPending = false, restartAfterClose = false, speakingNow = false, speakEnded = 0
function noteEpoch(e) {
  if (typeof e !== 'number') return
  if (knownEpoch === null || e > knownEpoch) knownEpoch = e
  if (!live) return
  if (callEpoch === null) { callEpoch = e; return }
  if (e > callEpoch) { callEpoch = e; scheduleReset() }
}
function scheduleReset() {
  if (!live || resetPending) return
  resetPending = true
  live.transcript.length = 0 // lo anterior deja de ir como contexto en los encargos desde YA
  line('sys', '·', 'Conversación nueva para todo Jarvis: la voz se reinicia para olvidar lo anterior')
  const t0 = Date.now(), spoke0 = speakEnded
  const tryNow = () => {
    if (!live) { resetPending = false; return }
    // se espera a que la voz termine de confirmarlo (o 6 s si no dice nada) y a que no haya encargos en marcha
    const said = speakEnded > spoke0 || Date.now() - t0 > 6000
    const calm = !pendingAsk && !speakingNow && Date.now() - speakEnded > 900
    if ((said && calm) || Date.now() - t0 > 25000) { restartAfterClose = true; hangUp('reset') }
    else setTimeout(tryNow, 400)
  }
  setTimeout(tryNow, 400)
}

// TODO lo hablado en la llamada se guarda en el servidor (aunque la voz no se lo pase a Jarvis): el hilo común lo ve.
// Cada intervención lleva un NÚMERO propio (id) y la hora de su último trozo (upd). Así, si la otra vía lee una
// intervención a medias, después sabe que creció y la vuelve a leer completa (antes se perdía el final).
// Los trozos de la voz de Tony y de la de Jarvis pueden llegar intercalados: un trozo se une a la última
// intervención de quien habla si esta recibió algo hace menos de 2,5 s, aunque el otro haya empezado a hablar.
let turns = [], turnSeq = 0, spokenDirty = false
function addFragment(f) {
  if (!f.text) return
  const now = Date.now()
  let t = turns.at(-1)
  if (!t || t.quien !== f.speaker) {
    const prev = turns.at(-2)
    t = prev && prev.quien === f.speaker && now - prev.upd < 2500 ? prev : null
  }
  if (!t) { t = { id: ++turnSeq, quien: f.speaker, texto: '', ts: now / 1000, upd: now }; turns.push(t) }
  t.texto += f.text; t.upd = now; spokenDirty = true
}
function saveSpoken() {
  if (!conversationId || !spokenDirty || !window.jarvis.saveTranscript) return
  spokenDirty = false
  const conv = conversationId
  const turnos = turns.filter(t => t.texto.trim()).map(t => ({ id: t.id, quien: t.quien, texto: t.texto, ts: t.ts, upd: t.upd / 1000 }))
  window.jarvis.saveTranscript(conv, turnos).catch(e => { spokenDirty = true; log('guardar lo hablado: ' + e) })
}
setInterval(saveSpoken, 20000)
let collapseTimer = null, utterance = '', utterTimer = null
let micLevel = 0, voiceLevel = 0, muted = false
let pinned = false // true = Tony eligió la versión grande; no se encoge sola
// Saludo al activarse («¿Sí? ¿Qué deseas?»), con la misma voz de la conversación.
let greeting = null, greetingText = '', greetedAt = 0
async function loadGreeting() {
  if (greeting || window.ChatEscrito?.activo) return
  try {
    const g = await window.jarvis.greeting()
    if (g && g.mp3_b64) { greeting = new Audio('data:audio/mpeg;base64,' + g.mp3_b64); greeting.preload = 'auto'; greetingText = g.text }
  } catch (e) { log('saludo: ' + e) }
}
function playGreeting(onDone) {
  if (!greeting) { onDone(); return false }
  let done = false
  const finish = () => { if (!done) { done = true; onDone() } }
  greeting.onended = finish
  setTimeout(finish, 3000) // por si el audio no avisa al terminar
  greeting.currentTime = 0
  greeting.play().catch(finish)
  greetedAt = Date.now()
  line('say', '◂', `«${greetingText}»`)
  return true
}

const log = msg => window.jarvis.log(msg)

// ------------------------------------------------------------------ estado y etiquetas
const LABELS = {
  boot: ['Conectando…', 'dim'], idle: ['Di «Hey Jarvis»', ''], nowake: ['Pulsa para hablar', 'dim'],
  verify: ['Comprobando…', 'warn'], opening: ['Abriendo voz…', 'warn'], listen: ['Te escucho', ''],
  think: ['Jarvis está trabajando', 'warn'], speak: ['Hablando', ''], error: ['Sin conexión', 'err']
}
function setState(s, text) {
  state = s
  const visual = s === 'nowake' ? 'idle' : s === 'opening' ? 'verify' : s
  cores.forEach(c => c.setState(visual))
  const [label, cls] = LABELS[s] || ['', '']
  for (const el of [$('labelSmall'), $('labelBig')]) { el.textContent = text || label; el.className = cls }
}
function setLevel() { const v = Math.max(micLevel * .8, voiceLevel); cores.forEach(c => c.setLevel(v)) }

// 1.0.0: modos compact | expanded | grande (todo el ordenador). El cuerpo lleva además «con-panel» y «arranca».
const MODOS = ['compact', 'expanded', 'grande']
const modoActual = () => MODOS.find(m => document.body.classList.contains(m)) || 'compact'
const isExpanded = () => modoActual() !== 'compact'
function ponerModo(m) {
  if (modoActual() === m) return
  document.body.classList.remove(...MODOS); document.body.classList.add(m)
  if (m !== 'compact') { document.body.classList.remove('arranca'); void document.body.offsetWidth; document.body.classList.add('arranca'); setTimeout(() => document.body.classList.remove('arranca'), 1400) }
  window.jarvis.setMode(m); window.dispatchEvent(new CustomEvent('hud-modo', { detail: m }))
  if (m !== 'compact') refreshPanels()
}
window.ponerModo = ponerModo
// 1.4: modo overlay (lo decide main.js cuando hay algo a pantalla completa): Jarvis en pequeño y sin agrandarse
let overlayPrevio = null
function overlayOn() {
  if (overlayPrevio) return
  overlayPrevio = modoActual()
  document.body.classList.remove(...MODOS); document.body.classList.add('compact', 'overlay')
}
function overlayOff() {
  if (!overlayPrevio) return
  document.body.classList.remove('overlay', ...MODOS); document.body.classList.add(overlayPrevio === 'grande' ? 'compact' : overlayPrevio)
  overlayPrevio = null
}
let usandoPC = false // 1.6.7: mientras Jarvis usa la pantalla (una misión, una orden del PC) la ventana no se agranda sola
window.jarvis.onUsandoPC?.(v => { usandoPC = !!v; if (usandoPC && !overlayPrevio && typeof collapse === 'function') { try { ponerModo('compact') } catch { /* aún arrancando */ } } })
function expand(manual) {
  if (overlayPrevio) return // en overlay no se agranda (se ve el núcleo pequeño)
  if (usandoPC && !manual) return
  clearTimeout(collapseTimer)
  if (manual) { pinned = true; window.jarvis.savePref('pinned', true) }
  if (!isExpanded()) ponerModo('expanded')
}
function collapse(manual) {
  clearTimeout(collapseTimer)
  if (manual) { pinned = false; window.jarvis.savePref('pinned', false) }
  ponerModo('compact')
}
function toggleSize() { isExpanded() ? collapse(true) : expand(true) }

// ------------------------------------------------------------------ registro
const fmtS = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
function line(kind, icon, text) {
  window.dispatchEvent(new CustomEvent('hud-linea', { detail: kind }))
  { const u = document.getElementById('ultima'); if (u && kind !== 'sys') { u.innerHTML = ''; const b = document.createElement('b'); b.textContent = ({ heard: 'Tú', say: 'Jarvis', think: 'Pensando', exec: 'Haciendo', ok: 'Hecho', err: 'Error' }[kind] || 'Jarvis') + ' · '; u.append(b, String(text).slice(0, 200)) } }
  const el = $('log')
  const row = document.createElement('div')
  row.innerHTML = '<span class="ts"></span><span class="ic"></span><span></span>'
  row.children[0].textContent = fmtS.format(new Date())
  row.children[1].textContent = icon
  row.children[2].textContent = text
  row.children[2].className = kind
  el.appendChild(row)
  while (el.children.length > 200) el.firstChild.remove()
  el.scrollTop = el.scrollHeight
}

// ------------------------------------------------------------------ aprobaciones (por voz o con botón)
// Cuando Hermes marca una acción como delicada, el encargo se queda esperando permiso. El puente
// avisa con {t:'approval', run_id, text, command}; Tony responde «sí»/«no» por voz o con los
// botones del registro. Solo se concede «esta vez» (nunca «siempre»).
let pendingApproval = null          // { run_id, text, command, delegationId, row }
let askDelegation = null            // delegación de voz del último encargo en curso
const approvalHandoff = new Set()   // encargos cuya respuesta final debe decirse en la delegación nueva
// Seguro por diseño (revisión de Codex): «no» gana siempre; «sí» solo si la frase ENTERA es un sí claro y
// corto. Cualquier condición, pregunta o duda («vale, pero antes…», «si fuera necesario…») → se repregunta.
const APPROVAL_NO = /\b(no|cancela|cancelalo|deniega|denegado|niego|ni hablar|para|detente|espera|esperate|todavia|mejor no|nunca)\b/
const APPROVAL_SI = new Set(['si', 'vale', 'ok', 'okay', 'adelante', 'hazlo', 'dale', 'de acuerdo', 'apruebo', 'autorizo',
  'confirmo', 'claro', 'por supuesto', 'afirmativo', 'correcto', 'si hazlo', 'si adelante', 'si dale', 'si claro',
  'si por favor', 'si confirmo', 'si autorizo', 'si apruebo', 'si de acuerdo', 'si si', 'si vale', 'vale si',
  'vale hazlo', 'vale adelante', 'vale dale', 'venga hazlo', 'venga adelante', 'venga si', 'si venga', 'adelante hazlo',
  'claro hazlo', 'claro que si', 'de acuerdo hazlo', 'hazlo ya', 'si hazlo ya', 'si adelante hazlo', 'perfecto hazlo',
  'vale perfecto', 'perfecto adelante', 'si perfecto', 'apruebalo', 'si apruebalo', 'autorizado', 'si autorizado'])
function approvalVerdict(text) {
  const t = norm(text).replace(/\b(e+h+|e+m+|m{2,}|jarvis|oye|pues|bueno)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (APPROVAL_NO.test(t)) return 'deny'
  if (APPROVAL_SI.has(t)) return 'once'
  return null // condición, pregunta o duda: se vuelve a preguntar
}
function approvalReason(ev) {
  const why = String(ev.text || '').trim(), cmd = String(ev.command || '').trim()
  return (why ? `motivo del sistema: ${why}` : 'acción marcada como delicada') + (cmd ? `; orden: ${cmd.slice(0, 160)}` : '')
}
function onApprovalRequest(ev) {
  if (pendingApproval?.row) pendingApproval.row.remove()
  const row = approvalRow(ev)
  pendingApproval = { ...ev, delegationId: askDelegation, row }
  Sfx.play('on')
  if (!live && parked) { resumeForApproval = true; talk('resume'); return } // voz en pausa: se vuelve para preguntar
  if (!live && rapida) { rapidaDecir(`Para seguir necesito tu permiso: ${String(ev.text || 'es una acción delicada').slice(0, 120)}. ¿Lo hago? Dime sí o no.`); return } // 1.5
  if (live && live.activeDelegationId) {
    live.instruct(`Para seguir con lo que te pidió necesitas el permiso de Tony (${approvalReason(ev)}). Habla en primera persona, como Jarvis. Explícaselo en español en una frase sencilla, sin leer la orden técnica. Cuando Tony conteste (sí, no o lo que diga), delega su respuesta al backend tal cual; no la decidas tú ni digas que ya está hecho.`)
    live.speak(live.activeDelegationId, `Para seguir necesito tu permiso: es una acción delicada (${String(ev.text || 'sin motivo').slice(0, 120)}). ¿Lo hago? Dime sí o no.`)
  }
}
function approvalRow(ev, prefix = '', onChoice = choice => resolveApproval(choice, null)) {
  const el = $('log'), row = document.createElement('div')
  row.innerHTML = '<span class="ts"></span><span class="ic">⚠</span><span class="err"></span>'
  row.children[0].textContent = fmtS.format(new Date())
  row.children[2].textContent = `${prefix}Jarvis pide permiso · ${ev.text || 'acción delicada'}${ev.command ? ' · ' + ev.command : ''} `
  for (const [label, choice] of [['Aprobar', 'once'], ['Denegar', 'deny']]) {
    const b = document.createElement('button')
    b.textContent = label
    b.style.cssText = 'margin:2px 4px 0 0;padding:2px 10px;border-radius:6px;border:1px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer;-webkit-app-region:no-drag'
    b.addEventListener('click', e => { e.stopPropagation(); onChoice(choice) })
    row.children[2].appendChild(b)
  }
  el.appendChild(row); el.scrollTop = el.scrollHeight
  return row
}
// Permiso pedido por un encargo de una llamada YA CERRADA: no se mezcla con la llamada actual (ni se responde
// por voz). Queda en el registro con sus botones y se avisa por Telegram; si nadie contesta, Hermes lo deniega solo.
const staleApprovals = new Map()
function onStaleApproval(ev) {
  const key = ev.request_id || ev.run_id
  if (!key || staleApprovals.has(key)) return
  const row = approvalRow(ev, '(de una llamada ya cerrada) ', choice => resolveStale(key, choice))
  staleApprovals.set(key, { ...ev, row })
  Sfx.play('on')
  window.jarvis.notifyApproval?.(ev.text || '', ev.command || '').catch?.(e => log('aviso de permiso: ' + e))
}
async function resolveStale(key, choice) {
  const p = staleApprovals.get(key)
  if (!p) return
  staleApprovals.delete(key)
  p.row?.querySelectorAll('button').forEach(b => b.remove())
  try {
    const res = await window.jarvis.approve(p.run_id, choice, p.request_id || '')
    if (!res?.ok) throw new Error(res?.error || 'Hermes no aceptó la respuesta')
    line(choice === 'once' ? 'ok' : 'sys', choice === 'once' ? '✓' : '·', `permiso de la llamada anterior ${choice === 'once' ? 'concedido (solo esta vez)' : 'denegado'}`)
  } catch (e) { line('err', '✗', 'No se pudo responder al permiso: ' + (e.message || e)) }
}
function clearApproval(why) {
  if (!pendingApproval) return
  pendingApproval.row?.querySelectorAll('button').forEach(b => b.remove())
  if (why) line('sys', '·', `permiso: ${why}`)
  pendingApproval = null
}
async function resolveApproval(choice, voiceId) {
  const p = pendingApproval
  if (!p) return
  clearApproval(null)
  lastActivity = Date.now()
  if (voiceId && p.delegationId) approvalHandoff.add(p.delegationId)
  try {
    const res = await window.jarvis.approve(p.run_id, choice, p.request_id || '')
    if (!res?.ok) throw new Error(res?.error || 'Hermes no aceptó la respuesta')
    line(choice === 'once' ? 'ok' : 'sys', choice === 'once' ? '✓' : '·', choice === 'once' ? 'permiso concedido (solo esta vez)' : 'permiso denegado')
    if (live && voiceId) live.speak(voiceId, choice === 'once' ? 'Vale.' : 'Vale, no lo hago.')
    else if (live && live.activeDelegationId) live.think(live.activeDelegationId, choice === 'once' ? 'Tony ha dado permiso con el botón; sigues con ello.' : 'Tony ha denegado el permiso con el botón.')
  } catch (e) {
    line('err', '✗', 'No se pudo responder al permiso: ' + (e.message || e))
    if (live && voiceId) live.speak(voiceId, 'No he podido registrar tu respuesta; puede que el permiso ya haya caducado.')
  }
}

// ------------------------------------------------------------------ frases de parada
const norm = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
function isStop(text) {
  let t = norm(text)
  for (const p of ['hey jarvis', 'ey jarvis', 'oye jarvis', 'vale jarvis', 'jarvis', 'vale', 'venga', 'bueno'])
    if (t.startsWith(p + ' ')) { t = t.slice(p.length + 1); break }
  if (t.endsWith(' jarvis')) t = t.slice(0, -7)
  const list = cfg.stopPhrases.map(norm)
  return list.includes(t) || list.includes(norm(text))
}

// ------------------------------------------------------------------ 1.2.2: EL JUEZ DEL OÍDO ACTÚA (Tony, 10/12: «usemos el juez»)
// Cada frase que dice Tony va al servidor (grabadora) y el juez decide en ~2 s si iba para Jarvis (los dudosos, Haiku).
//  · «Jarvis» / «Hey Jarvis» / «Oye Jarvis» al EMPEZAR la frase → se abre al momento, como siempre.
//  · «Jarvis» nombrado en MITAD de una frase → decide el juez (si no era para él, no se abre).
//  · Le habla sin nombrarle y el juez lo tiene claro → se abre y Jarvis contesta a esa frase, sin «¿sí?».
//  · Tras despedirse, lo que diga lo juzga el juez: si no es para Jarvis, se cuelga a los 5 s.
// Solo en el PC (el móvil no tiene grabadora): allí todo sigue como antes.
const JUEZ = !!(window.jarvis.decisiones && window.jarvis.sendPhrase)
const LLAMA = /^\W*(?:(?:hey|ey|oye|eh|hola|vale|venga|bueno|a ver)\W+)*(?:jarvis|yarvis|harvis|jarbis)\b/i
const NOMBRA = /jarv|yarv|harv|jarb|arbiz/i
const juezVistas = []
const juezUsadas = new Set() // cada decisión sirve una sola vez
// 1.4.2: «Jarvis, pon música» de un tirón con la voz cerrada: no se saluda; se espera la frase entera (juez) y se pasa a la voz
let llamadaEn = 0, llamadaPendiente = null, esperarMicTrasHablar = null
function siguioHablando() {
  const R = window.Recorder
  return !!(R && (R.hablando?.() || (R.finUltimaFrase?.() || 0) > llamadaEn + 0.4))
}
// 1.6.1: «Jarvis, ¿en qué versión estás?» dicho de un tirón suele ACABAR antes de que se confirme la llamada: la frase
// (hasta 8 s antes) también vale si nombra a Jarvis. Antes solo se esperaba si seguía hablando después y la pregunta se perdía.
function habloJustoAntes() {
  const f = window.Recorder?.finUltimaFrase?.() || 0
  return f > llamadaEn - 8 && Date.now() / 1000 - f < 2.8
}
function resolverLlamada(d) {
  if (!llamadaPendiente || !live || d.t_ini > llamadaPendiente.t + 1.5 || d.t_fin < llamadaPendiente.t - 8 ||
      (d.t_fin < llamadaPendiente.t - 1 && !NOMBRA.test(d.texto || ''))) return false
  clearTimeout(llamadaPendiente.timer); llamadaPendiente = null; juezUsadas.add(d.t_fin)
  const resto = String(d.texto || '').replace(/^\W*(?:(?:hey|ey|oye|eh|hola|vale|venga|bueno|a ver)\W+)*(?:jarvis|yarvis|harvis|jarbis)\W*/i, '').trim()
  if (resto.split(/\s+/).some(w => w.replace(/[^\p{L}\p{N}]/gu, '').length >= 3)) { // 1.6.3: también órdenes de UNA palabra («Jarvis, actualízate», «Jarvis, para»): antes hacían falta dos y se perdían
    line('sys', '·', `Me lo has dicho de un tirón: «${d.texto}» · lo hago sin preguntar`)
    pedirDirecto(resto) // 1.6.3: directo a Jarvis (antes se le pedía a la voz que lo atendiera, y a veces callaba)
    esperarMicTrasHablar?.()
  } else { playGreeting(() => { if (live) live.holdMic(false) }) }
  return true
}
// 1.5.3: lo que Tony dice mientras la voz de conversación conecta (2-3 s) o con el micro aún retenido se perdía
// (15/12: «tardó 3 segundos en volver a poder escucharme»). Se recoge del juez y se le pasa a la voz al abrir el micro.
let juezFrasesPerdidas = [], talkT0 = 0
function recuperarDichoAlConectar(tMic) {
  setTimeout(() => { // el juez tarda ~2 s en decidir cada trozo
    if (!live) return
    const trozos = [...juezFrasesPerdidas]; juezFrasesPerdidas = []
    for (const d of juezVistas) {
      if (juezUsadas.has(d.t_fin) || !String(d.texto || '').trim()) continue
      if (d.t_ini >= talkT0 - 0.3 && d.t_ini < tMic) { juezUsadas.add(d.t_fin); trozos.push(String(d.texto).trim()) }
    }
    if (!trozos.length) return
    const t = trozos.join(' ').replace(/\s+/g, ' ').slice(0, 1500)
    line('sys', '·', `Lo que dijiste mientras conectaba: «${t}» · se lo paso a la voz`)
    live.instruct(`Mientras se conectaba esta llamada, Tony te dijo esto y todavía no lo has oído: «${t}». Atiéndelo ahora como si te lo acabara de decir (contesta o pásaselo a Jarvis como siempre). No le pidas que lo repita.`)
  }, 2500)
}
let juezDesde = Date.now() / 1000, juezFrase = '', pendienteNombre = null, ultimoCuelgue = 0, ultimaApertura = 0, lastUserAt = 0
async function juezBucle() {
  if (!JUEZ) return
  for (;;) {
    if (window.ChatEscrito?.activo) { await new Promise(r => setTimeout(r, 5000)); continue }
    try {
      const r = await window.jarvis.decisiones(juezDesde, 20)
      if (r && r.voz_modo) ponerModoVoz(r.voz_modo)
      if (r && 'sonido_pc' in r) window.Recorder?.sonidoPC?.(!!r.sonido_pc) // 1.6.2: medir lo que suena por el PC (ajuste oido.sonido_pc)
      for (const d of r?.decisiones || []) { if (d.t_fin > juezDesde) juezDesde = d.t_fin; juezVistas.push(d); alDecidir(d) }
      const viejo = Date.now() / 1000 - 180
      while (juezVistas.length && juezVistas[0].t_fin < viejo) juezVistas.shift()
    } catch { await new Promise(r => setTimeout(r, 3000)) }
  }
}
function alDecidir(d) {
  if (rapida && !live) { rapidaDecide(d); return } // 1.5
  if (resolverLlamada(d)) return
  const ahora = Date.now() / 1000, si = d.decision === 'para_jarvis', pct = `${Math.round((d.prob || 0) * 100)} %${d.por && d.por !== 'juez' ? ', ' + d.por.split(' ')[0] : ''}`
  if (juezUsadas.has(d.t_fin)) return
  // la frase en la que nombró a Jarvis: la que acababa de terminar (o seguía diciendo) cuando se oyó «Jarvis»
  if (pendienteNombre && d.t_fin >= pendienteNombre.t - 3 && d.t_ini <= pendienteNombre.t + 1 && NOMBRA.test(d.texto || '')) {
    clearTimeout(pendienteNombre.timer); pendienteNombre = null; juezUsadas.add(d.t_fin)
    if (si && !live) { line('sys', '·', `Juez: me hablabas a mí (${pct}) · abro`); abrirPorJuez(d.texto) }
    else { line('sys', '·', `Juez: me has nombrado, pero no era para mí (${pct}) · no abro`); if (!live) setState(ui.link === 'up' ? 'idle' : 'error') }
    return
  }
  // Le habla sin nombrarle: solo con la voz cerrada, frase reciente y posterior al último cuelgue
  if (si && !live && !pendienteNombre && wakeWanted && ahora - d.t_fin < 6 && d.t_ini > ultimoCuelgue + 0.5 && Date.now() - ultimaApertura > 8000) {
    juezUsadas.add(d.t_fin)
    line('sys', '·', `Juez: me hablas aunque no me nombres (${pct}): «${d.texto}» · abro`)
    abrirPorJuez(d.texto)
  }
}
function abrirPorJuez(texto) {
  juezFrase = String(texto || '').slice(0, 400)
  window.Recorder?.mark('juez-abre', { texto: juezFrase })
  Sfx.play('wake'); cores.forEach(c => c.burst('blip'))
  if (RAPIDA && !parked && !live) { empezarRapida('juez'); const t = juezFrase; juezFrase = ''; rapidaPedir(t); return } // 1.5
  talk('juez')
}
function alOirJarvis(texto) { // el «Hey Jarvis» del PC (Vosk + Groq) ha oído «Jarvis»
  if (!JUEZ || !texto || LLAMA.test(texto.trim())) { // le LLAMA: al momento, como siempre
    llamadaEn = Date.now() / 1000 // 1.4.2: por si sigue hablando («Jarvis, pon música» de un tirón)
    window.Recorder?.mark('hey-jarvis'); Sfx.play('wake'); cores.forEach(c => c.burst('blip'))
    if (RAPIDA && !live && !parked) { rapidaLlamada(); return } // 1.5: primero la vía rápida
    talk('wake'); return
  }
  if (rapida) return // 1.5: con la vía rápida abierta, sus frases las decide el juez (rapidaDecide)
  // nombrado en mitad de una frase: decide el juez (¿ya ha llegado su decisión?)
  const t = Date.now() / 1000
  const ya = [...juezVistas].reverse().find(d => !juezUsadas.has(d.t_fin) && d.t_fin >= t - 3 && d.t_ini <= t + 1 && NOMBRA.test(d.texto || ''))
  line('sys', '·', `He oído «Jarvis» en mitad de una frase («${texto}»): decide el juez`)
  pendienteNombre = { t, timer: setTimeout(() => { pendienteNombre = null; line('sys', '·', 'El juez no ha contestado a tiempo · no abro'); if (!live) setState(ui.link === 'up' ? 'idle' : 'error') }, 9000) }
  if (ya) alDecidir(ya)
}
if (JUEZ) setTimeout(juezBucle, 3000)

// ------------------------------------------------------------------ 1.5: VÍA RÁPIDA (sistema doble de voz, Tony 11/12)
// Órdenes y preguntas cortas SIN abrir la llamada de OpenAI (~3 $/hora): el juez ya pasa a texto cada frase (Whisper en la
// gráfica del servidor) → Jarvis (el mismo, con su memoria) → se dice con la MISMA voz («cedar», texto a voz de OpenAI,
// por trozos, ~0,8 s; lo repetido sale gratis). Tras decirlo, 10 s de «voz abierta» en los que lo que diga lo decide el juez.
// Si Tony le habla mientras habla, se calla. Si hace falta conversar, JARVIS lo decide (empieza con [CONVERSACION]) y la
// app abre la voz de conversación con lo hablado como historial. Solo en el PC (el móvil sigue como antes).
const Habla = (() => {
  let ctx = null, fin = 0, fuentes = [], actual = null, resto = null, nivel = 0
  window.jarvis.onHabla?.(a => {
    if (!actual || a.id !== actual.id) return
    if (a.fin) { actual.llego = true; comprobar(); return }
    let b = new Uint8Array(a.pcm)
    if (resto) { const m = new Uint8Array(resto.length + b.length); m.set(resto); m.set(b, resto.length); b = m; resto = null }
    if (b.length % 2) { resto = b.slice(-1); b = b.slice(0, -1) }
    if (!b.length) return
    const n = b.length / 2, dv = new DataView(b.buffer, b.byteOffset, b.length), f = new Float32Array(n)
    let sum = 0
    for (let i = 0; i < n; i++) { const v = dv.getInt16(i * 2, true) / 32768; f[i] = v; sum += v * v }
    const buf = ctx.createBuffer(1, n, 24000); buf.copyToChannel(f, 0)
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination)
    const t = Math.max(ctx.currentTime + 0.12, fin); src.start(t); fin = t + buf.duration
    fuentes.push(src)
    if (!actual.empezo) { actual.empezo = true; actual.onEmpieza?.() }
    nivel = Math.min(1, Math.sqrt(sum / n) * 4)
    src.onended = () => { fuentes = fuentes.filter(x => x !== src); comprobar() }
  })
  function comprobar() { if (actual && actual.llego && !fuentes.length) { const a = actual; actual = null; a.resolve(true) } }
  function decir(texto, onEmpieza) {
    parar()
    ctx = ctx || new AudioContext({ sampleRate: 24000 })
    ctx.resume?.(); fin = 0
    return new Promise(resolve => {
      const id = 'h' + Date.now() + Math.random().toString(36).slice(2, 6)
      actual = { id, resolve, onEmpieza }
      window.jarvis.habla(id, texto).catch(e => { log('vía rápida (voz): ' + e); if (actual && actual.id === id) { actual.llego = true; comprobar() } })
    })
  }
  function parar() {
    if (!actual) return
    const a = actual; actual = null
    window.jarvis.hablaParar?.(a.id)
    for (const x of fuentes) { try { x.onended = null; x.stop() } catch { /* ya parado */ } }
    fuentes = []; resto = null
    a.resolve(false)
  }
  return { decir, parar, hablando: () => !!actual, nivel: () => (actual ? nivel : 0) }
})()
// 1.6.0 (camino A, Tony 19/12): por defecto atiende la VOZ EN DIRECTO (reacciona al instante y se deja interrumpir);
// la vía rápida solo si el servidor dice voz_modo = 'rapida' (ajuste voz.modo; llega con las decisiones del juez).
let RAPIDA = false
function ponerModoVoz(modo) {
  const r = JUEZ && !!window.jarvis.habla && modo === 'rapida'
  if (r !== RAPIDA) { RAPIDA = r; line('sys', '·', RAPIDA ? 'Voz: vía rápida primero' : 'Voz: en directo primero') }
}
const RAPIDA_VENTANA = 10000
const RAPIDA_NOTA = '[VÍA RÁPIDA DE VOZ (sin llamada abierta): tu respuesta se leerá TAL CUAL en voz alta, con tu voz. Contesta como hablarías: una o dos frases cortas, sin listas, markdown, enlaces ni emojis. Si Tony quiere charlar o debatir, que le expliques algo con calma, o la respuesta pide ida y vuelta, empieza tu respuesta EXACTAMENTE con [CONVERSACION] seguido de lo que le dirías para arrancar: la app abrirá la voz de conversación (misma voz, misma conversación). Lo decides tú. Si le ofreciste hacer algo (sobre todo en su PC), hazlo solo con un sí claro («sí», «vale, hazlo»): «a ver», «puede», «no sé» NO son un sí. Si la frase no va contigo (piensa en voz alta, habla con otra persona o es un comentario suelto), contesta solo [NADA] y no hagas nada.]'
let rapidaEncargo = '' // 1.5.2: el encargo de la vía rápida en marcha
let rapida = null, rapidaUltima = 0 // rapida = { desde (s), hasta (ms), ocupada, llamada }
function empezarRapida(origen) {
  if (!rapida) {
    clearTimeout(collapseTimer)
    if (!conversationId || Date.now() - rapidaUltima > 180000) { // en 3 min se sigue la misma conversación
      conversationId = 'hud-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      turns = []; turnSeq = 0; spokenDirty = false; callEpoch = knownEpoch
    }
    rapida = { desde: Date.now() / 1000 - 0.5, hasta: Date.now() + RAPIDA_VENTANA + 8000, ocupada: 0, llamada: null }
    window.Recorder?.mark('voz-abierta', { origen: 'rapida-' + origen })
    line('sys', '·', 'Vía rápida (sin abrir la llamada)')
    expand(false)
  }
  if (!pendingAsk && !Habla.hablando()) setState('listen', 'Te escucho · vía rápida')
}
function contextoRapida() {
  return RAPIDA_NOTA + '\n' + turns.slice(-8).filter(t => t.texto.trim()).map(t => `${t.quien === 'user' ? 'Tony' : 'Jarvis'}: ${t.texto.replace(/\s+/g, ' ').trim().slice(0, 400)}`).join('\n')
}
// 1.5.2: lo que Jarvis tiene que decir va EN COLA (antes cada respuesta nueva cortaba la que sonaba: se cortaba a sí mismo).
// Solo Tony (hablando encima o «para») corta la frase que suena; lo pendiente se dice después, cuando él calla.
let colaHabla = Promise.resolve(), colaGen = 0
function vaciarColaHabla() { colaGen++; Habla.parar() }
function rapidaDecir(texto) {
  const g = colaGen
  const turno = colaHabla.then(async () => {
    if (g !== colaGen) return
    for (let i = 0; i < 100 && window.Recorder?.hablando?.(); i++) await new Promise(r => setTimeout(r, 150)) // espera a que Tony calle
    if (g !== colaGen) return
    await rapidaDecirYa(texto)
  }).catch(e => log('vía rápida (cola): ' + e))
  colaHabla = turno
  return turno
}
async function rapidaDecirYa(texto) {
  if (!rapida) empezarRapida('aviso')
  addFragment({ speaker: 'assistant', text: texto }); line('say', '◂', texto)
  rapida.hasta = Date.now() + 60000
  // trozos de ≤550 letras cortados por frases (el puente admite 600); si Tony le interrumpe, no sigue
  const trozos = String(texto).match(/[^.!?…]+[.!?…]*\s*/g)?.reduce((acc, f) => { if (acc.length && (acc.at(-1) + f).length <= 550) acc[acc.length - 1] += f; else acc.push(f.slice(0, 550)); return acc }, []) || [texto]
  for (const tr of trozos) {
    const entera = await Habla.decir(tr.trim(), () => { if (!speakingNow) { speakingNow = true; setState('speak'); window.Recorder?.mark('jarvis-empieza') } })
    if (!entera || !rapida || live) break
  }
  if (speakingNow) { speakingNow = false; speakEnded = Date.now(); window.Recorder?.mark('jarvis-termina') }
  voiceLevel = 0; setLevel()
  if (!rapida || live) return
  rapida.hasta = Date.now() + RAPIDA_VENTANA
  if (/[?¿]\s*$/.test(String(texto).trim())) rapida.escucha = true // 1.5.3: le ha preguntado algo: su respuesta es para Jarvis
  setState(pendingAsk ? 'think' : 'listen', pendingAsk ? 'Jarvis trabajando · vía rápida' : 'Te escucho · vía rápida')
}
async function rapidaPedir(texto) {
  const u = String(texto || '').trim()
  if (!u || !rapida) return
  Habla.parar()
  rapida.hasta = Date.now() + 60000
  line('heard', '▸', `oído: «${u}»`); addFragment({ speaker: 'user', text: u }); lastUserAt = Date.now()
  window.Recorder?.mark('dueno-a-jarvis', { texto: u })
  if (isStop(u) || (PIDE_COLGAR.test(u) && !/discord/i.test(u)) || (pendingAsk && PIDE_PARAR.test(u))) { pararJarvis('me lo has pedido'); cerrarRapida('stop'); return }
  // 1.5.1: ¿se despide? (la misma IA de despedidas de la voz larga). Solo despedida → se para todo, «Hasta luego» y se cierra;
  // despedida con encargo («pon música y adiós») → se hace el encargo y luego se cierra.
  let adios = false
  if (u.split(/\s+/).length <= 16 && window.jarvis.despedida) { try { adios = !!(await window.jarvis.despedida(u))?.despedida } catch { /* sin IA: sigue */ } }
  if (!rapida) return
  if (adios) {
    window.Recorder?.mark('despedida')
    const resto = norm(u).replace(/\b(gracias|muchas|adios|hasta|luego|pronto|manana|chao|chau|venga|vale|bueno|pues|nada|mas|jarvis|eso|es|todo|me|voy|ya|no|te|lo|he|dicho|dije|que|buenas|noches|perfecto|genial)\b/g, ' ').trim()
    if (resto.split(/\s+/).filter(Boolean).length <= 2) {
      line('sys', '·', 'Te despides: paro lo que haya en marcha y cierro')
      pararJarvis('te despides'); callGen++; pendingAsk = 0
      vaciarColaHabla()
      await rapidaDecir('Hasta luego.')
      cerrarRapida('adios'); return
    }
    rapida.adios = true
  }
  if (pendingApproval) { // Jarvis espera permiso: lo que diga ahora es la respuesta
    const v = approvalVerdict(u)
    if (!v) { rapidaDecir('Para estar seguro: ¿lo hago? Dime solo sí o no.'); return }
    await resolveApproval(v, null); rapidaDecir(v === 'once' ? 'Vale.' : 'Vale, no lo hago.'); return
  }
  // 1.5.2: como SIEMPRE con la voz de conversación: mientras Jarvis trabaja, la secretaria (voz dúplex) atiende. Si Tony
  // vuelve a hablar con un encargo en marcha, NO se pone en cola detrás en Jarvis (se quedaba sordo y mudo minutos):
  // se abre la voz dúplex con su frase; ella contesta («sigo con ello»), pasa a Jarvis la corrección o lo nuevo, y la
  // respuesta del encargo se dice por la voz cuando llegue, en cola, sin pisarse.
  if (pendingAsk > 0 && rapidaEncargo) {
    line('sys', '·', 'Jarvis está trabajando: te atiende la voz de conversación mientras tanto')
    juezFrase = `${u}» (Mientras tanto Jarvis —tú— sigue trabajando en lo que Tony pidió hace un momento: «${rapidaEncargo}». Si esto lo corrige o lo completa, pásaselo a Jarvis como corrección de ese encargo; si pregunta cómo vas, di que sigues con ello; si es otra cosa, atiéndela como siempre. «`
    talk('juez'); return
  }
  rapidaEncargo = u
  rapida.ocupada++; pendingAsk++
  setState('think', 'Jarvis trabajando · vía rápida')
  line('think', '◆', `encargo a Jarvis (vía rápida): «${u}»`)
  const gen = callGen, t0 = Date.now()
  let answer = ''
  try {
    askDelegation = 'rapida'
    const res = await window.jarvis.askStream(u, contextoRapida(), conversationId, { gen, d: 'rapida' })
    answer = String(res?.answer || '').trim()
    setTimeout(() => noteEpoch(res?.epoca), 0)
    if (gen === callGen) line('ok', '✓', `respuesta en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  } catch (e) {
    line('err', '✗', 'Jarvis no respondió: ' + (e.message || e))
    answer = 'Lo siento, no he podido hacerlo: se me ha cortado la conexión un momento. Pídemelo otra vez.'
  } finally {
    pendingAsk = Math.max(0, pendingAsk - 1); if (rapida) rapida.ocupada = Math.max(0, rapida.ocupada - 1)
    if (!pendingAsk) rapidaEncargo = ''
    if (pendingApproval && pendingApproval.delegationId === 'rapida') clearApproval('el encargo terminó')
  }
  if (gen !== callGen) return // colgó mientras tanto
  if (/^\s*\[NADA\]/i.test(answer)) { line('sys', '·', 'Jarvis: eso no iba conmigo · no hago nada'); if (rapida) { rapida.hasta = Date.now() + RAPIDA_VENTANA; setState('listen', 'Te escucho · vía rápida') } return }
  if (/^\s*\[CONVERSACI[OÓ]N\]/i.test(answer)) { pasarALarga(answer.replace(/^\s*\[CONVERSACI[OÓ]N\]\s*/i, '').trim(), u); return }
  if (live) { if (answer) { readyAnswers.push({ answer, prompt: u }); flushAnswers() } return } // ya se abrió la llamada larga
  if (answer) { await rapidaDecir(answer); if (rapida?.adios) cerrarRapida('adios') }
  else if (rapida) { rapida.hasta = Date.now() + RAPIDA_VENTANA; setState('listen', 'Te escucho · vía rápida') }
}
function pasarALarga(frase, prompt) {
  line('sys', '·', 'Jarvis prefiere conversar: abro la voz de conversación')
  if (frase) { addFragment({ speaker: 'assistant', text: frase }); readyAnswers.push({ answer: frase, prompt }) }
  cerrarRapida('larga')
  talk('larga')
}
function cerrarRapida(motivo) {
  if (!rapida) return
  if (rapidaBuf) { clearTimeout(rapidaBuf.timer); if (motivo === 'larga' && rapidaBuf.textos.length) juezFrasesPerdidas.push(...rapidaBuf.textos); rapidaBuf = null }
  if (motivo !== 'adios') colaGen++ // «para»/cuelga/voz larga: lo pendiente ya no se dice (en «adiós» ya se vació antes)
  Habla.parar(); rapida = null; rapidaUltima = Date.now()
  speakingNow = false; voiceLevel = 0; setLevel()
  spokenDirty = true; saveSpoken()
  window.Recorder?.mark('voz-cerrada', { motivo: 'rapida-' + motivo })
  if (motivo === 'larga') return
  ultimoCuelgue = Date.now() / 1000
  if (motivo === 'stop') { callGen++; pendingAsk = 0 }
  if (motivo === 'stop' || motivo === 'adios') { Sfx.play('off'); cores.forEach(c => c.burst('off')) }
  line('sys', '·', motivo === 'stop' ? 'Vía rápida: me pides parar · cierro' : 'Vía rápida terminada')
  if (!live) { setState(ui.link === 'up' ? (wakeWanted ? 'idle' : 'nowake') : 'error'); if (!pinned) collapseTimer = setTimeout(() => collapse(false), 8000) }
}
function rapidaLlamada() { // «Jarvis» con la voz cerrada: si sigue hablando se espera su frase; si no, «¿Sí? ¿Qué deseas?»
  empezarRapida('wake'); Habla.parar()
  rapida.hasta = Date.now() + 15000
  const llamada = { t: llamadaEn }
  rapida.llamada = llamada
  rapida.escucha = true // 1.5.3: acaba de llamarle: lo que diga ahora es para él
  const saludar = () => { if (rapida && rapida.llamada === llamada) { rapida.llamada = null; playGreeting(() => { if (rapida) rapida.hasta = Date.now() + RAPIDA_VENTANA }) } }
  setTimeout(() => {
    if (!rapida || rapida.llamada !== llamada) return
    if (siguioHablando()) { line('sys', '·', 'Sigues hablando: espero a tener tu frase entera'); llamada.timer = setTimeout(saludar, 7000) }
    else saludar()
  }, 900)
}
// 1.5.3 (15/12): la frase ENTERA. Antes el juez decidía trozo a trozo y, tras «¿Qué deseas?», tiraba trozos de lo que
// Tony contaba («es un relato», «parece que habla con otro»): a Jarvis le llegó solo «lo tengo a la venta por 60 euros»
// y contestó [NADA]. Ahora: tras llamarle (o si Jarvis le acaba de preguntar algo) TODO lo que diga va a Jarvis; y un
// trozo que sigue a otro aceptado (menos de 2,5 s entre medias) es la misma frase. Se manda junto cuando calla 1,5 s.
const RAPIDA_SIGUE_S = 2.5, RAPIDA_CALLA_S = 1.5
let rapidaBuf = null // { textos, t_fin, timer, desde }
function rapidaAcumula(d, motivo) {
  juezUsadas.add(d.t_fin)
  const texto = String(d.texto || '').trim()
  if (!texto) return
  if (!rapidaBuf) rapidaBuf = { textos: [], t_fin: 0, timer: null, desde: Date.now() }
  rapidaBuf.textos.push(texto); rapidaBuf.t_fin = Math.max(rapidaBuf.t_fin, d.t_fin || 0)
  line('heard', '▸', `oído (${motivo}): «${texto}»`)
  rapida.hasta = Date.now() + 60000
  if (!pendingAsk) setState('listen', 'Te escucho · vía rápida')
  clearTimeout(rapidaBuf.timer); rapidaBuf.timer = setTimeout(rapidaQuizaEnvia, 300)
}
function rapidaQuizaEnvia() {
  const b = rapidaBuf
  if (!b || !rapida) { rapidaBuf = null; return }
  const R = window.Recorder, ahora = Date.now() / 1000
  const finOido = R?.finUltimaFrase?.() || 0
  const esperando = R?.hablando?.() || finOido > b.t_fin + 0.3 || ahora - Math.max(b.t_fin, finOido) < RAPIDA_CALLA_S
  if (esperando && Date.now() - b.desde < 90000) { b.timer = setTimeout(rapidaQuizaEnvia, 300); return } // sigue hablando o falta decidir un trozo
  rapidaBuf = null
  rapida.escucha = false; rapida.ultimoFin = b.t_fin
  rapidaPedir(b.textos.join(' ').replace(/\s+/g, ' '))
}
function rapidaDecide(d) { // decisiones del juez mientras la vía rápida está abierta
  if (juezUsadas.has(d.t_fin)) return
  if (!String(d.texto || '').trim()) return
  const ll = rapida.llamada
  if (ll && d.t_ini <= ll.t + 1.5 && d.t_fin >= ll.t - 1) { // la frase en la que le llamó
    juezUsadas.add(d.t_fin); clearTimeout(ll.timer); rapida.llamada = null; rapida.escucha = true
    const resto = String(d.texto || '').replace(/^\W*(?:(?:hey|ey|oye|eh|hola|vale|venga|bueno|a ver)\W+)*(?:jarvis|yarvis|harvis|jarbis)\W*/i, '').trim()
    if (resto.split(/\s+/).filter(w => w.length > 1).length >= 2) rapidaAcumula(d, 'al llamarme')
    else playGreeting(() => { if (rapida) rapida.hasta = Date.now() + RAPIDA_VENTANA })
    return
  }
  if (d.t_ini <= rapida.desde) return
  if (Date.now() / 1000 - d.t_fin > 8 && !rapidaBuf) { // 1.5.1: llegó tarde (corte de conexión)
    if (d.decision === 'para_jarvis') { juezUsadas.add(d.t_fin); line('sys', '·', `«${d.texto}» llegó ${Math.round(Date.now() / 1000 - d.t_fin)} s tarde (¿se cortó la conexión?): no la mando`) }
    return
  }
  const pct = `${Math.round((d.prob || 0) * 100)} %${d.por && d.por !== 'juez' ? ', ' + d.por.split(' ')[0] : ''}`
  if (rapidaBuf && d.t_ini - rapidaBuf.t_fin < RAPIDA_SIGUE_S) return rapidaAcumula(d, 'sigue tu frase')
  if (rapida.escucha && !pendingAsk) return rapidaAcumula(d, 'me acabas de llamar')
  if (d.decision === 'para_jarvis') { line('sys', '·', `Juez: es para mí (${pct})`); return rapidaAcumula(d, 'juez') }
}
// Se calla si Tony le habla mientras habla (medio segundo seguido de voz suya en el micro)
let barge = 0
setInterval(() => {
  if (!Habla.hablando()) { barge = 0; return }
  voiceLevel = Habla.nivel(); setLevel()
  if (window.Recorder?.hablando?.()) {
    if (!barge) barge = Date.now()
    else if (Date.now() - barge > 500) { barge = 0; Habla.parar(); line('sys', '·', 'Me callo: me estás hablando'); if (rapida) rapida.hasta = Date.now() + RAPIDA_VENTANA }
  } else barge = 0
}, 100)
// Fin de la vía rápida: ventana pasada, nada en marcha, callado y sin una frase suya a medio decidir
setInterval(() => {
  if (!rapida || live || rapida.ocupada || rapida.llamada || rapidaBuf || Habla.hablando() || Date.now() < rapida.hasta) return
  const R = window.Recorder
  if (R?.hablando?.()) { rapida.hasta = Date.now() + 2000; return }
  const finFrase = (R?.finUltimaFrase?.() || 0) * 1000
  if (finFrase > Date.now() - 4000 && Date.now() < rapida.hasta + 6000) return // su última frase aún puede estar decidiéndose
  cerrarRapida('fin')
}, 500)

// ------------------------------------------------------------------ escucha "Hey Jarvis"
async function startWake() {
  if (window.ChatEscrito?.activo) return // sin voz: ni micrófono ni «Hey Jarvis»
  if (!wakeWanted || live) return
  try {
    if (!wake) {
      wake = new WakeListener({
        onWake: texto => alOirJarvis(texto), // 1.2.2: si le llama, al momento; si solo le nombra, decide el juez
        onLevel: v => { if (!live) { micLevel = v * .5; setLevel() } },
        onState: (s, d) => {
          if (live || rapida) return
          if (s === 'loading') setState('boot', 'Cargando oído…')
          else if (s === 'downloading') setState('boot', d?.pct != null ? `Descargando oído ${d.pct} %` : `Descargando oído ${(d?.mb || 0).toFixed(0)} MB`)
          else if (s === 'preparing') setState('boot', 'Preparando oído…')
          else if (s === 'listening') parked ? setState('think', 'Jarvis trabajando · voz en pausa') : setState(ui.link === 'up' ? 'idle' : 'error')
          else if (s === 'verifying') setState('verify')
          else if (s === 'nomic') setState('nowake', 'Micro no disponible · reintentando')
        },
        log
      })
    }
    await wake.start()
  } catch (e) {
    log('escucha: ' + e)
    if (String(e?.message || e).startsWith('oido-carga')) {
      // El modelo no se pudo cargar (descarga cortada o atascada): se reintenta solo.
      if (!live) setState('nowake', 'No he podido cargar el oído · reintentando')
      clearTimeout(startWake.reintento)
      startWake.reintento = setTimeout(() => { if (wakeWanted && !live) startWake() }, 30000)
      return
    }
    setState('nowake', 'Micro no disponible')
  }
}
function stopWake() { try { wake?.stop() } catch { /* nada */ } micLevel = 0; setLevel() }

// ------------------------------------------------------------------ conversación
async function talk(origin) {
  if (live) return
  if (window.ChatEscrito?.activo) { expand(true); window.ChatEscrito.foco(); return }
  if (ui.link !== 'up') { setState('error', 'Sin conexión con el servidor'); return }
  stopWake()
  expand(false)
  setState('opening')
  line('sys', '·', origin === 'wake' ? '«Hey Jarvis» confirmado · abriendo voz' : origin === 'juez' ? 'Abriendo voz (lo ha decidido el juez)' : origin === 'larga' ? 'Abriendo la voz de conversación' : origin === 'reset' ? 'Abriendo una voz nueva (conversación nueva)' : 'Abriendo voz')
  ultimaApertura = Date.now(); talkT0 = Date.now() / 1000
  window.Recorder?.mark('voz-abierta', { origen: origin })
  const desdeRapida = !!rapida || origin === 'larga' // 1.5: venía de la vía rápida: misma conversación
  if (rapida) cerrarRapida('larga')
  const continuing = parked || desdeRapida // misma conversación: la voz estaba en pausa mientras Jarvis trabajaba
  parked = false
  if (!continuing) {
    conversationId = 'hud-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    pendingAsk = 0; turns = []; turnSeq = 0; spokenDirty = false; callEpoch = knownEpoch
    if (origin !== 'resume') readyAnswers = [] // al volver para decir algo (respuesta o aviso), no se vacía lo que hay que decir
  }
  sessionStart = Date.now(); lastActivity = Date.now(); lastTalk = Date.now(); muted = false
  resetPending = false; speakingNow = false; resumedCall = origin === 'resume'; userSpoke = false
  $('btnMute').setAttribute('aria-pressed', 'false'); $('btnMute').textContent = 'Silenciar micro'
  // El saludo («¿Sí? ¿Qué deseas?») solo cuando Tony llama; al volver con una respuesta, nunca.
  const greeted = !!greeting && origin !== 'reset' && origin !== 'resume' && origin !== 'juez' && !desdeRapida
  const history = continuing ? voiceHistory() : []
  // 1.3.1: al volver de la pausa (o al abrir por el juez) el micro espera a que Jarvis termine de decir lo que trae.
  // Antes se abría a la vez: el «tin» de conexión o cualquier ruido contaba como que Tony le interrumpía, la voz
  // cortaba la respuesta («Todavía…») y contestaba a una frase vacía («perdona, ¿me lo repites?»).
  const esperaMic = origin === 'resume' || origin === 'juez' || desdeRapida
  let soltarMic = esperaMic, empezoHablar = false
  const soltar = por => { if (!soltarMic || !live) return; soltarMic = false; live.holdMic(false); log('micro abierto (' + por + ')'); recuperarDichoAlConectar(Date.now() / 1000) }
  if (esperaMic) { setTimeout(() => { if (!empezoHablar) soltar('no ha hablado en 6 s') }, 6000); setTimeout(() => soltar('máximo 45 s'), 45000) }
  esperarMicTrasHablar = () => { soltarMic = true; empezoHablar = false; setTimeout(() => { if (!empezoHablar) soltar('no ha hablado en 6 s') }, 6000); setTimeout(() => soltar('máximo 45 s'), 45000) }
  live = new VoiceLiveSession({
    holdMic: greeted || esperaMic,
    onStarted: () => {
      setState('listen'); cores.forEach(c => c.burst('on')); window.jarvis.setTalking(true)
      if (greeted && origin === 'wake' && JUEZ && (siguioHablando() || habloJustoAntes())) { // 1.4.2 / 1.6.1: dijo algo más que «Jarvis»: sin saludo, se espera su frase
        const sigue = siguioHablando()
        line('sys', '·', sigue ? 'Sigues hablando: espero a tener tu frase entera' : 'Me has dicho algo al llamarme: espero la frase del juez')
        const plazo = sigue ? 7000 : Math.max(400, (2.8 - (Date.now() / 1000 - (window.Recorder?.finUltimaFrase?.() || 0))) * 1000)
        llamadaPendiente = { t: llamadaEn, timer: setTimeout(() => { if (llamadaPendiente && live) { llamadaPendiente = null; playGreeting(() => { if (live) live.holdMic(false) }) } }, plazo) }
        const ya = [...juezVistas].reverse().find(d => !juezUsadas.has(d.t_fin) && NOMBRA.test(d.texto || '')) || [...juezVistas].reverse().find(d => !juezUsadas.has(d.t_fin)); if (ya) resolverLlamada(ya)
      } else if (greeted) playGreeting(() => { if (live) live.holdMic(false) }) // 1.3.2: ahora, con la voz ya escuchando
      else if (Date.now() - greetedAt > 3000 && !esperaMic) Sfx.play('on') // (al volver ya sonó antes de conectar: no se repite)
      if (origin === 'resume') {
        live.instruct('Has vuelto a conectar tú para seguir la conversación con Tony: él no te ha llamado. No saludes, no digas «¿sí?», «dígame» ni nada parecido, y no te presentes.')
        if (resumeForApproval) { resumeForApproval = false; if (pendingApproval) askApprovalByVoice(pendingApproval) }
      } else if (desdeRapida) live.instruct('Tony y tú veníais hablando hace un momento (está en tu historial) y ahora seguís con calma por esta llamada. No saludes ni te presentes, no repitas lo ya dicho.')
      else if (continuing) live.instruct('Esta llamada sigue la conversación anterior con Tony (está en tu historial): no la repitas.')
      flushAnswers()
      if (greeted && !llamadaPendiente) live.instruct(`Ya has saludado a Tony diciendo «${greetingText}». No vuelvas a saludar ni a presentarte: espera a que hable y responde a lo que pida.`)
      live.instruct('Si Tony te pide colgar o cortar esta llamada (ahora o después de algo), la app cuelga sola: di solo «Cuelgo» y pasa a Jarvis lo demás que pida. Nunca digas que no puedes colgar.')
      if (origin === 'reset') live.instruct('Tony acaba de empezar una conversación nueva y ya se lo has confirmado. No saludes ni lo repitas: espera en silencio a que hable.')
      if (directoAviso) { live.instruct(directoAviso); directoAviso = null } // 1.6.3: la frase que abrió la voz ya va camino de Jarvis
      line('ok', '✓', 'Voz conectada · habla con normalidad')
      if (!greeted && !esperaMic) recuperarDichoAlConectar(Date.now() / 1000) // 1.5.3
    },
    onLevel: (who, v) => { if (who === 'local') micLevel = muted ? 0 : v; else voiceLevel = v; setLevel() },
    onSpeakingChange: speaking => {
      lastActivity = Date.now(); lastTalk = Date.now()
      speakingNow = speaking; if (!speaking) speakEnded = Date.now()
      if (speaking) empezoHablar = true
      else if (soltarMic && empezoHablar) setTimeout(() => { if (!speakingNow) soltar('ya ha dicho la respuesta') }, 400)
      window.Recorder?.mark(speaking ? 'jarvis-empieza' : 'jarvis-termina')
      if (state === 'think' && !speaking) return
      setState(speaking ? 'speak' : pendingAsk ? 'think' : 'listen')
    },
    onTranscript: f => {
      lastActivity = Date.now(); lastTalk = Date.now()
      addFragment(f)
      if (f.speaker !== 'user') return
      userSpoke = true
      lastUserAt = Date.now()
      if (!JUEZ && despedidaCandidata && Date.now() - despedidaCandidata.t > 1500) despedidaCandidata = null // siguió hablando: no era despedida (sin juez)
      utterance += f.text
      clearTimeout(utterTimer)
      utterTimer = setTimeout(() => {
        const u = utterance.trim(); utterance = ''
        if (!u) return
        line('heard', '▸', `oído: «${u}»`)
        window.Recorder?.mark('dueno-a-jarvis', { texto: u })
        if (pendingAsk && PIDE_PARAR.test(u)) pararJarvis('me lo has pedido') // 1.5.1
        if (isStop(u)) { line('sys', '·', 'Frase de parada · colgando'); hangUp('stop'); return }
        if (PIDE_COLGAR.test(u) && !(/discord/i.test(u) && !/jarvis/i.test(u))) { // «la llamada de Discord» es otra cosa
          const conOtraCosa = /\b(despu[eé]s|luego|cuando)\b/i.test(u) || u.replace(PIDE_COLGAR, '').replace(/[\s,.;:!¡?¿]|\b(y|ya|luego|despu[eé]s|eh|vale|pues|la|de|jarvis)\b/gi, '').length > 3
          if (conOtraCosa || pendingAsk) { colgarTras = Date.now(); line('sys', '·', 'Cuelgo en cuanto termine lo que me has pedido') }
          else { line('sys', '·', 'Me pides colgar · cuelgo'); setTimeout(() => hangUp('stop'), 1800); return }
        }
        // ¿Se está despidiendo con otras palabras? Lo juzga la IA local de despedidas; para colgar hace falta además que
        // la voz NO le pase un encargo a Jarvis y que Tony no siga hablando (dos opiniones de acuerdo).
        if (u.split(/\s+/).length <= 16 && window.jarvis.despedida) {
          const gen = callGen
          window.jarvis.despedida(u).then(r => {
            if (!r || !r.despedida || gen !== callGen || !live) return
            despedidaCandidata = { t: Date.now() }
            window.Recorder?.mark('despedida') // 1.2.2: lo siguiente lo decide Sonnet sabiendo que se ha despedido
            line('sys', '·', `parece una despedida (${Math.round(r.p * 100)} %): cuelgo cuando se despida la voz`)
          }).catch(() => {})
        }
      }, 900)
    },
    onDelegation: async (id, context) => {
      const { prompt, context: ctx } = delegationPrompt(context)
      live?.think(id, 'Recibido. Trabajando en ello.') // 1.6.2: anula el acuse automático de la voz («vale, lo compruebo», «sigo con ello»)
      if (esRepeticionDirecto(prompt)) { line('sys', '·', 'La voz ha delegado la frase que ya estaba en marcha: no se repite'); live.think(id, 'Eso ya lo está haciendo tu mente desde hace un momento: no digas nada; espera la respuesta.'); return } // 1.6.3
      if (prompt && isStop(prompt)) return hangUp('stop')
      // 1.4.2 (11/12, voz_hablado hud-20261210225920): al volver de la pausa la voz, en vez de decir la respuesta que se le
      // dio, mandó a Jarvis un encargo VACÍO; Jarvis contestó «no me ha llegado nada, ¿me repites?» y la respuesta buena se
      // perdió. Un encargo vacío no va nunca a Jarvis: si acaba de entregarse una respuesta, se le devuelve esa.
      if (!String(prompt || '').replace(/[\s.,;:¡!¿?…-]/g, '')) {
        if (ultimaEntrega && Date.now() - ultimaEntrega.t < 90000) { line('sys', '·', 'La voz pidió a Jarvis algo vacío: le devuelvo la respuesta pendiente'); live.speak(id, ultimaEntrega.texto) }
        else { line('sys', '·', 'La voz pidió a Jarvis algo vacío: no lo mando'); live.speak(id, 'No he entendido bien, ¿me lo repites?') }
        return
      }
      // Si Jarvis está esperando permiso, lo que diga Tony ahora es la respuesta (sí / no).
      if (pendingApproval) {
        const verdict = approvalVerdict(prompt)
        line('heard', '▸', `respuesta al permiso: «${prompt}»`)
        if (!verdict) { live.speak(id, 'Para estar seguro: ¿lo hago? Contesta solo «sí» o «no».'); return }
        return resolveApproval(verdict, id)
      }
      despedidaCandidata = null // la voz le ha pasado un encargo a Jarvis: no era una despedida
      pendingAsk++; lastActivity = Date.now()
      const gen = callGen, owner = live
      setState('think')
      line('think', '◆', `encargo a Jarvis: «${prompt}»`)
      live.think(id, 'Sigues trabajando en ello (eres tú, Jarvis): todavía no has terminado. No digas nada mientras tanto; solo si Tony pregunta cómo va, dile en una frase que aún no has terminado.')
      const t0 = Date.now()
      try {
        askDelegation = id
        const res = await window.jarvis.askStream(prompt, ctx, conversationId, { gen, d: id })
        const answer = String(res?.answer || '').trim()
        if (gen !== callGen) { line('sys', '·', 'Respuesta de una llamada ya cerrada: no se dice'); return }
        setTimeout(() => noteEpoch(res?.epoca), 0) // tras decir la respuesta, por si fue «empecemos de cero»
        line('ok', '✓', `respuesta en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
        deliverAnswer(answer, id, owner, prompt)
      } catch (e) {
        line('err', '✗', 'Jarvis no respondió: ' + (e.message || e))
        if (gen !== callGen) return
        deliverAnswer('Lo siento, ahora mismo no he podido hacerlo: se me ha cortado la conexión un momento. Si quieres, pídemelo otra vez.', id, owner, prompt)
      } finally {
        approvalHandoff.delete(id)
        if (pendingApproval && pendingApproval.delegationId === id) clearApproval('el encargo terminó')
        for (const [k, p] of staleApprovals) if (p.d === id) { // el encargo anterior ya terminó: su permiso caducó
          staleApprovals.delete(k); p.row?.querySelectorAll('button').forEach(b => b.remove())
          line('sys', '·', 'el encargo de la llamada anterior ya terminó: su permiso ya no hace falta')
        }
        pendingAsk = Math.max(0, pendingAsk - 1); lastActivity = Date.now()
        if (state === 'think' && !pendingAsk && live) setState('listen')
      }
    },
    onError: (msg, fatal) => { line('err', '✗', msg); if (fatal) hangUp('error') },
    onClosed: (reason, secs) => {
      spokenDirty = true; saveSpoken() // lo hablado hasta el final
      window.Recorder?.mark('voz-cerrada', { motivo: reason })
      const wasParking = parking; parking = false
      // Con encargos en marcha, un cierre «blando» deja la voz EN PAUSA: Jarvis sigue y la respuesta se dirá al volver.
      if ((pendingAsk > 0 || readyAnswers.length) && !restartAfterClose && (wasParking || SOFT_CLOSE.has(reason))) {
        const mins = secs != null ? secs / 60 : (Date.now() - sessionStart) / 60000
        line('sys', '·', `Voz en pausa mientras Jarvis trabaja (no cobra) · ${mins.toFixed(1)} min ≈ ${(mins * 0.05).toFixed(2)} $`)
        live = null; voiceLevel = 0; micLevel = 0; setLevel(); parked = true
        window.jarvis.setTalking(false)
        $('tSession').textContent = 'en pausa · Jarvis trabajando'
        setState('think', 'Jarvis trabajando · voz en pausa')
        if (readyAnswers.length) setTimeout(() => talk('resume'), 300) // ya llegó algo mientras colgaba
        else if (pendingApproval) { resumeForApproval = true; setTimeout(() => talk('resume'), 300) }
        else setTimeout(startWake, 600)
        return
      }
      callGen++; pendingAsk = 0; readyAnswers = []; parked = false
      if (pendingApproval) { // no se deniega a ciegas: queda con sus botones y se avisa por Telegram
        const p = pendingApproval; clearApproval(null); p.row?.remove()
        line('sys', '·', 'Llamada cerrada con un permiso pendiente: queda abajo con sus botones')
        onStaleApproval({ ...p, d: p.delegationId })
      }
      const again = restartAfterClose; restartAfterClose = false; resetPending = false
      const mins = secs != null ? secs / 60 : (Date.now() - sessionStart) / 60000
      line('sys', '·', `Voz cerrada (${reason}) · ${mins.toFixed(1)} min ≈ ${(mins * 0.05).toFixed(2)} $`)
      live = null; voiceLevel = 0; micLevel = 0; setLevel()
      if (again) { setTimeout(() => talk('reset'), 300); return } // conversación nueva: se reabre al momento, sin saludo
      window.jarvis.setTalking(false)
      Sfx.play(reason === 'error' || reason === 'connection_lost' ? 'error' : 'off'); cores.forEach(c => c.burst('off'))
      $('tSession').textContent = 'cerrada'
      setState(ui.link === 'up' ? (wakeWanted ? 'idle' : 'nowake') : 'error')
      if (!pinned) collapseTimer = setTimeout(() => collapse(false), 8000)
      setTimeout(startWake, 600)
    }
  })
  // 1.3.2: el «¿Sí? ¿Qué deseas?» ya NO suena al instante: suena cuando la voz está conectada (onStarted). Antes sonaba
  // 0,2 s después del «Hey Jarvis», con la voz aún conectándose (0,3-1,3 s): si Tony hablaba al oírlo, se perdía.
  try {
    if (origin === 'juez' && juezFrase) { const f = juezFrase; juezFrase = ''; pedirDirecto(f) } // 1.6.3
    await live.start(history)
  } catch (e) {
    line('err', '✗', 'No se pudo abrir la voz: ' + (e.message || e)); Sfx.play('error')
    log('live: ' + e)
    // Si fallaba al volver con historial, se reintenta sin él (la conversación sigue en pausa, no se pierde).
    if (history.length && !historyBroken) { historyBroken = true; parking = true; line('sys', '·', 'Reintento la voz sin el historial') }
    live?.finish('error', 0)
  }
}

function hangUp(reason) {
  if (!live) {
    if (parked && ['button', 'escape', 'shortcut', 'stop'].includes(reason)) { // colgar del todo también estando en pausa
      parked = false; callGen++; pendingAsk = 0; readyAnswers = []
      line('sys', '·', 'Conversación terminada: lo que Jarvis esté haciendo no se dirá por voz')
      setState(ui.link === 'up' ? (wakeWanted ? 'idle' : 'nowake') : 'error'); $('tSession').textContent = 'cerrada'
    }
    return
  }
  log('colgar: ' + reason)
  if (reason === 'stop' && pendingAsk && !colgarTras) pararJarvis('cuelgas') // 1.5.1: «adiós / para» corta también lo que hace en el servidor
  ultimoCuelgue = Date.now() / 1000 // 1.2.2: lo dicho antes de colgar no puede volver a abrir la voz
  live.close({ minWaitMs: reason === 'stop' ? 2500 : 0 }) // tras «adiós», margen para que conteste antes de colgar
}

// Lo hablado en esta conversación, como historial de texto para una voz nueva (máx. 60 mensajes / 12.000 letras).
function voiceHistory() {
  const out = []; let size = 0
  if (historyBroken) return out
  for (const t of [...turns].reverse()) {
    const text = t.texto.replace(/\s+/g, ' ').trim()
    if (!text) continue
    if (out.length >= 60 || size + text.length > 12000) break
    size += text.length
    out.unshift(t.quien === 'user'
      ? { type: 'message', role: 'user', content: [{ type: 'input_text', text }] }
      : { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })
  }
  return out
}

// Respuesta de Jarvis a un encargo: se dice en la llamada donde se pidió; si esa llamada ya no está
// (voz en pausa u otra llamada), se dice en la llamada actual o se vuelve a abrir la voz para decirla.
function deliverAnswer(answer, id, owner, prompt) {
  // Si la llamada se está colgando (p. ej. justo al poner la voz en pausa), NO se dice ahí: se perdería.
  // Se guarda y se dice al volver (onClosed ve readyAnswers y vuelve a llamar).
  if (live && live === owner && live.started && !live.closing) {
    const target = live.activeDelegationId === id || approvalHandoff.delete(id) ? live.activeDelegationId : null
    if (target) {
      if (answer && !/^\s*\[NADA\]/i.test(answer)) { live.speak(target, answer); line('say', '◂', answer) }
      else { live.think(target, 'No había nada que hacer ni que decir: quédate en silencio.'); if (answer) line('sys', '·', 'Jarvis: eso no iba conmigo · no hago nada') } // 1.6.2
      return
    }
    if (!answer) return
  }
  if (!answer) { line('sys', '·', 'Jarvis terminó sin un resultado que decir en voz alta'); return }
  line('say', '◂', answer)
  readyAnswers.push({ answer, prompt })
  if (live && live.started && !live.closing) flushAnswers()
  else if (!live && parked) talk('resume')
  // si la voz se está abriendo o cerrando, se dirá al conectar (onStarted) o al quedar en pausa (onClosed)
}
// 1.6.3 (19/12, «Jarvis, actualízate» abrió la voz y se quedó callado): la frase con la que Tony ABRE la voz va DIRECTA
// a Jarvis desde aquí, sin depender de que la voz de OpenAI decida delegarla. Sale antes de que la voz conecte (más rápido) y
// la respuesta se le da a la voz para que la diga. Si la voz delega luego la misma frase, se descarta (no se hace dos veces).
let directoAviso = null, directoUltimo = { t: 0, palabras: [] }
const palabrasDe = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9ñ]{2,}/g) || []
function esRepeticionDirecto(prompt) {
  if (Date.now() - directoUltimo.t > 12000 || !directoUltimo.palabras.length) return false
  const w = palabrasDe(prompt); if (!w.length) return false
  const mias = new Set(directoUltimo.palabras)
  return w.filter(x => mias.has(x)).length / w.length >= 0.7
}
async function pedirDirecto(texto) {
  const prompt = String(texto || '').trim()
  if (!prompt || !live) return
  const AVISO = `Tony te acaba de decir: «${prompt.slice(0, 300)}». Tu mente YA lo está atendiendo: no lo delegues tú, no saludes y no preguntes nada. Quédate en silencio; enseguida te llega la respuesta para que se la digas entera.`
  if (live.started) live.instruct(AVISO); else directoAviso = AVISO
  directoUltimo = { t: Date.now(), palabras: palabrasDe(prompt) }
  const id = 'directo-' + Date.now(), gen = callGen, owner = live, t0 = Date.now()
  despedidaCandidata = null; pendingAsk++; lastActivity = Date.now()
  setState('think'); line('think', '◆', `encargo directo a Jarvis: «${prompt}»`)
  try {
    const res = await window.jarvis.askStream(prompt, '', conversationId, { gen, d: id })
    const answer = String(res?.answer || '').trim()
    if (gen !== callGen) { line('sys', '·', 'Respuesta de una llamada ya cerrada: no se dice'); return }
    setTimeout(() => noteEpoch(res?.epoca), 0)
    line('ok', '✓', `respuesta en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    if (/^\s*\[NADA\]/i.test(answer)) line('sys', '·', 'Jarvis: eso no iba conmigo · no hago nada')
    else deliverAnswer(answer, id, owner, prompt)
  } catch (e) {
    line('err', '✗', 'Jarvis no respondió: ' + (e.message || e))
    if (gen === callGen) deliverAnswer('No he podido hacerlo: se me ha cortado la conexión un momento. Pídemelo otra vez.', id, owner, prompt)
  } finally {
    pendingAsk = Math.max(0, pendingAsk - 1); lastActivity = Date.now()
    if (state === 'think' && !pendingAsk && live) setState('listen')
  }
}
function flushAnswers() {
  if (!live || !readyAnswers.length) return
  const items = readyAnswers.splice(0)
  const body = items.map(it => (items.length > 1 && it.prompt ? `Sobre «${it.prompt.slice(0, 80)}»: ` : '') + it.answer).join('\n')
  const head = items.every(it => it.decir) ? 'Dile ahora mismo a Tony, con naturalidad y en primera persona (eres Jarvis; es tuyo, de una de sus rutinas), esto: ' : items.every(it => it.aviso) ? 'Cuéntale ahora a Tony, con tus palabras, breve y en primera persona (eres Jarvis), esta respuesta de uno de sus chats de Claude Code a lo que te pidió que le mandaras: ' : 'Acabas de terminar lo que Tony te pidió (eres Jarvis: habla en primera persona). Díselo ahora mismo COMPLETO y fiel, con naturalidad (no lo resumas, no lo acortes, no lo dejes en «hecho»: si son varias frases, dilas todas), sin saludar ni anunciar que vuelves: '
  const cola = ' (Ya tienes la respuesta: dila tú ahora; no se la pidas a Jarvis ni delegues nada.)'
  const texto = body.length > 1300 - head.length - cola.length ? body.slice(0, 1280 - head.length - cola.length) + '…' : body
  ultimaEntrega = { t: Date.now(), texto }
  live.instruct(head + texto + cola)
}
function askApprovalByVoice(p) {
  live.instruct(`Para seguir con lo que te pidió necesitas el permiso de Tony (${approvalReason(p)}). Habla en primera persona, como Jarvis. Explícaselo en español en una frase sencilla, sin leer la orden técnica, y pregúntale si le das permiso. Cuando Tony conteste (sí, no o lo que diga), delega su respuesta al backend tal cual; no la decidas tú ni digas que ya está hecho.`)
}

// Cierre automático: silencio prolongado o sesión demasiado larga (cada minuto cuesta).
setInterval(() => {
  if (!live) return
  const mins = (Date.now() - sessionStart) / 60000
  $('tSession').textContent = `abierta · ${mins.toFixed(1)} min ≈ ${(mins * 0.05).toFixed(2)} $`
  if (live.closing) return
  if (colgarTras) { // 1.4.1: colgar tras el encargo: sin nada en marcha, la voz ya lo ha dicho y está callada
    if (Date.now() - colgarTras > 120000) colgarTras = 0
    else if (Date.now() - colgarTras > 3000 && !pendingAsk && !readyAnswers.length && !speakingNow && Date.now() - speakEnded > 900) {
      colgarTras = 0; line('sys', '·', 'Hecho lo que pedías · cuelgo'); hangUp('stop'); return
    }
  }
  if (despedidaCandidata && JUEZ) { // 1.2.2: tras «adiós», lo que diga lo decide el juez; si no es para Jarvis, a los 5 s se cuelga
    const dt = Date.now() - despedidaCandidata.t, t0 = despedidaCandidata.t / 1000
    const despues = juezVistas.filter(d => d.t_ini > t0 - 0.5)
    if (pendingAsk || readyAnswers.length) despedidaCandidata = null
    else if (despues.some(d => d.decision === 'para_jarvis')) { despedidaCandidata = null; line('sys', '·', 'Juez: después del adiós me sigues hablando · no cuelgo') }
    else if (dt >= 5000 && !speakingNow && Date.now() - speakEnded > 700) {
      // si dijo algo después y su decisión aún no ha llegado, se espera un poco (máx. 10 s)
      const sinDecidir = lastUserAt > despedidaCandidata.t && !juezVistas.some(d => d.t_fin * 1000 >= lastUserAt - 1500)
      if (!sinDecidir || dt > 10000) { despedidaCandidata = null; line('sys', '·', despues.length ? 'Despedida · lo que has dicho después no era para mí · cuelgo' : 'Despedida · cuelgo'); hangUp('despedida'); return }
    }
  } else if (despedidaCandidata) { // (sin juez, p. ej. el móvil) colgar tras la despedida: sin encargos, la voz ya habló (o pasaron 7 s) y en silencio
    const dt = Date.now() - despedidaCandidata.t
    if (pendingAsk || readyAnswers.length) despedidaCandidata = null
    else if (dt > 3500 && !speakingNow && (speakEnded > despedidaCandidata.t || dt > 7000) && Date.now() - speakEnded > 900) {
      despedidaCandidata = null; line('sys', '·', 'Despedida · cuelgo'); hangUp('despedida'); return
    }
  }
  const idleSecs = resumedCall && !userSpoke ? cfg.resumeIdleSeconds : cfg.idleCloseSeconds
  if (!pendingAsk && !readyAnswers.length && Date.now() - lastActivity > idleSecs * 1000) { line('sys', '·', `${idleSecs} s de silencio · cuelgo para no gastar`); hangUp('idle') }
  // Jarvis trabajando y nadie habla: se cuelga la voz hasta que haya respuesta (no se paga la espera).
  if (pendingAsk && !pendingApproval && !speakingNow && !resetPending && live.started && Date.now() - lastTalk > cfg.parkAfterSeconds * 1000) {
    line('sys', '·', `Jarvis trabajando y ${cfg.parkAfterSeconds} s sin hablar · pongo la voz en pausa (vuelvo con la respuesta)`)
    parking = true; hangUp('park')
  }
  if (mins > cfg.maxSessionMinutes) { line('sys', '·', 'Tiempo máximo de sesión · cuelgo'); hangUp('max') }
}, 1000)

// ------------------------------------------------------------------ controles
let clickTimer = null
for (const c of [$('coreSmall'), $('coreBig')]) {
  // Clic = hablar; doble clic = cambiar de tamaño (esperamos un instante para distinguirlos).
  c.addEventListener('click', () => { clearTimeout(clickTimer); clickTimer = setTimeout(() => { if (!live) talk('click') }, 260) })
  c.addEventListener('dblclick', () => { clearTimeout(clickTimer); toggleSize() })
  c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!live) talk('key') } })
}
$('btnHang').addEventListener('click', () => (live ? hangUp('button') : collapse(true)))
$('btnShrink').addEventListener('click', () => collapse(true))
$('btnOffice')?.addEventListener('click', () => window.jarvis.openOffice()) // no existe en el móvil
$('btnMapa')?.addEventListener('click', () => window.jarvis.openMapa?.())
$('btnChats')?.addEventListener('click', () => window.jarvis.openChats?.())
$('btnCapacidades')?.addEventListener('click', () => window.jarvis.openCapacidades?.())
$('btnMute').addEventListener('click', () => {
  if (!live) return
  muted = !muted; live.setMuted(muted)
  $('btnMute').setAttribute('aria-pressed', String(muted)); $('btnMute').textContent = muted ? 'Micro silenciado' : 'Silenciar micro'
})
document.addEventListener('keydown', e => { if (e.key === 'Escape') (live ? hangUp('escape') : modoActual() === 'grande' ? ponerModo('expanded') : collapse(true)) })

// 1.4: frase corta con la voz de Jarvis (avisos de juego, «Abriendo RivaTuner»…), sin abrir la llamada
window.jarvis.onAudio?.(a => {
  if (!a || !a.mp3_b64 || live || Habla.hablando()) return // con la llamada abierta (o la vía rápida hablando) no se pisa a la voz
  try { const au = new Audio('data:audio/mpeg;base64,' + a.mp3_b64); au.volume = 1; au.play().catch(() => {}); line('say', '◂', `«${a.texto}»`) } catch { /* nada */ }
})
window.jarvis.onCommand(c => {
  if (c === 'talk') talk('tray')
  if (c === 'talk-toggle') (live ? hangUp('shortcut') : talk('shortcut'))
  if (c === 'toggle-size') toggleSize()
  if (c === 'sounds-on') Sfx.setEnabled(true)
  if (c === 'sounds-off') Sfx.setEnabled(false)
  if (c === 'wake-off') { wakeWanted = false; stopWake(); if (!live) setState('nowake') }
  if (c === 'wake-on') { wakeWanted = true; startWake() }
  if (c === 'rec-on' && !window.ChatEscrito?.activo) window.Recorder?.start()
  if (c === 'rec-off') window.Recorder?.stop()
  if (c === 'overlay-on') overlayOn()
  if (c === 'overlay-off') overlayOff()
})

window.jarvis.onStatus(s => {
  const habiaChat = !!window.ChatEscrito?.activo, chat = !!window.ChatEscrito?.estado(s)
  const was = habiaChat && !chat && s.link === 'up' ? 'down' : ui.link // si acaban de poner la clave de la voz, se arranca la voz como al conectar
  if (chat && !habiaChat) { stopWake(); window.Recorder?.stop?.() }
  Object.assign(ui, s)
  noteEpoch(s.epoca)
  $('tLink').textContent = s.link === 'up' ? (chat ? 'servidor OK · chat escrito' : `servidor OK · voz ${s.voice || ''}`) : 'reconectando…'
  if (s.link === 'up' && was !== 'up') {
    line('ok', '✓', 'Conectado con el servidor de Jarvis')
    window.jarvis.config().then(c => { cfg = { ...cfg, ...c }; if (cfg.recordTraining && !window.ChatEscrito?.activo && window.Recorder && !window.Recorder.on) window.Recorder.start() }).catch(() => {})
    loadGreeting()
    if (!live && parked && readyAnswers.length) talk('resume') // la respuesta llegó sin conexión: se dice ahora
    else if (!live && parked) { setState('think', 'Jarvis trabajando · voz en pausa'); startWake() }
    else if (!live) { chat ? setState('idle', window.ChatEscrito.etiqueta) : setState(wakeWanted ? 'idle' : 'nowake'); startWake() }
    if (isExpanded()) refreshPanels()
  }
  if (s.link === 'down' && !live) setState('error', s.detail ? 'Sin conexión' : 'Conectando…')
})

// ------------------------------------------------------------------ reloj
const fmtT = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' })
const fmtD = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })
function tick() { const d = new Date(); $('clock').textContent = fmtT.format(d); $('date').textContent = fmtD.format(d).replace(',', '') }
tick(); setInterval(tick, 10000)

// ------------------------------------------------------------------ actividad de Jarvis en directo
window.jarvis.onActivity(ev => {
  if (window.ChatEscrito?.recibe(ev)) return
  // Cada aviso lleva el número de la llamada que hizo el encargo (gen): lo de una llamada ya cerrada no se mezcla.
  if (ev.gen != null && ev.gen !== callGen) {
    if (ev.t === 'approval') onStaleApproval(ev)
    else if (ev.t === 'exec') line('exec', '↺', `(encargo anterior) ${ev.name}: ${ev.args}`)
    return
  }
  lastActivity = Date.now()
  if (ev.t === 'approval') onApprovalRequest(ev)
  else if (ev.t === 'think') line('think', '◆', `piensa: ${ev.text}`)
  else if (ev.t === 'exec') line('exec', '$', `${ev.name}: ${ev.args}`)
  else if (ev.t === 'result') line(ev.ok ? 'ok' : 'err', ev.ok ? '✓' : '✗', ev.text)
})

// ------------------------------------------------------------------ paneles
const fmtDay = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric' })
const fmtHM = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' })
function when(iso) {
  if (!iso) return ''
  const d = new Date(iso); if (isNaN(d)) return ''
  const today = new Date(); const tom = new Date(); tom.setDate(today.getDate() + 1)
  const allDay = /^\d{4}-\d{2}-\d{2}$/.test(iso)
  const day = d.toDateString() === today.toDateString() ? 'hoy' : d.toDateString() === tom.toDateString() ? 'mañana' : fmtDay.format(d)
  return allDay ? day : `${day} ${fmtHM.format(d)}`
}
function fill(id, items, row, emptyText) {
  const ul = $(id); ul.textContent = ''
  if (!items.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = emptyText; ul.appendChild(li); return }
  for (const it of items) {
    const li = document.createElement('li'); const [k, v, sub, chip] = row(it)
    const ks = document.createElement('span'); ks.className = 'k'; ks.textContent = k
    const vs = document.createElement('span'); vs.className = 'v'
    if (chip) { const c = document.createElement('span'); c.className = 'chip ' + chip; c.textContent = chip; vs.appendChild(c) }
    vs.appendChild(document.createTextNode(v))
    if (sub) { const sp = document.createElement('span'); sp.className = 'sub'; sp.textContent = ' · ' + sub; vs.appendChild(sp) }
    li.append(ks, vs); ul.appendChild(li)
  }
}
const ago = p => (p && p.at ? (p.ok ? '' : '⚠ ') + fmtHM.format(new Date(p.at * 1000)) : '')
let panelsBusy = false
async function refreshPanels() {
  if (panelsBusy || ui.link !== 'up') return
  panelsBusy = true
  try {
    const st = await window.jarvis.status()
    fill('pAgenda', st.agenda.items, e => [when(e.start), e.title, e.where], st.agenda.vacio || 'Nada en los próximos 7 días')
    fill('pMail', st.mail.items, m => [m.box, m.subject || '(sin asunto)', m.from], st.mail.vacio || 'Nada importante sin leer')
    const names = { ceo: 'CEO', investigador: 'INV', marketing: 'MKT', programador: 'PROG', disenador: 'DIS', abogado: 'ABO', becario: 'BEC', periodista: 'PER', economista: 'ECO', revisor: 'REV', mauricio: 'MAU', becario_mauricio: 'BEC·M' }
    fill('pTeam', (st.team.items || []).slice(0, 8), t => [names[t.who] || t.who, t.title, '', t.status], 'Sin tareas en marcha')
    $('ageAgenda').textContent = ago(st.agenda); $('ageMail').textContent = ago(st.mail); $('ageTeam').textContent = ago(st.team)
  } catch (e) { log('paneles: ' + e) } finally { panelsBusy = false }
}
setInterval(() => { if (isExpanded()) refreshPanels() }, 60000)

window.jarvis.prefs().then(p => {
  Sfx.setEnabled(p.sounds !== false)
  if (p.pinned) expand(true)
}).catch(() => {})

setState('boot')
line('sys', '·', 'Jarvis HUD · arrancando')
if (window.jarvis.viva) setInterval(() => window.jarvis.viva(), 2000) // «sigo viva»: si calla en grande, la app deja libre la pantalla

// ------------------------------------------------------------------ grabación para entrenar el oído (paso 2)
if (window.Recorder) {
  window.Recorder.setStateGetter(() => ({ voz_abierta: !!live || !!rapida, en_pausa: parked, jarvis_trabajando: pendingAsk > 0 }))
  window.Recorder.onChange(st => {
    const s = window.Recorder.stats()
    $('tRec').textContent = st === 'grabando' ? `grabando · ${s.enviados} min enviados${s.pendientes ? ` · ${s.pendientes} en cola` : ''}` : st
    if (st !== 'grabando') line('sys', '·', `Grabación para entrenar: ${st}`)
  })
}

// ------------------------------------------------------------------ avisos: un chat de Claude Code ha contestado
// Tony lo pidió por VOZ, así que se le contesta por voz (4/12): en plena llamada, la voz lo dice; si había
// colgado, la app vuelve a llamar sola (sin saludo) para decirlo, igual que con la «voz en pausa».
window.jarvis.onAviso?.(c => {
  if (!c.hablar) return
  if (window.ChatEscrito?.activo) { window.ChatEscrito.aviso(String(c.texto || ''), c.decir ? '' : String(c.nombre || '')); return }
  if (c.decir) { // 0.9.18.2: una rutina quiere que Jarvis le diga algo (saludo, «¿de verdad has terminado de estudiar?»…)
    line('ok', '💬', String(c.texto || '').slice(0, 80))
    readyAnswers.push({ aviso: true, decir: true, answer: String(c.texto || '').slice(0, 1500) })
  } else {
    line('ok', '💬', `${c.terminado ? 'Ha respondido' : 'Sigue trabajando'} el ${c.nombre}`)
    readyAnswers.push({ aviso: true, answer: `${c.terminado ? 'Te ha respondido' : 'Todavía no ha terminado'} el ${c.nombre}: ${String(c.texto || '').slice(0, 1100)}` })
  }
  if (live && live.started && !live.closing) flushAnswers()
  else if (!live) { Sfx.play('on'); talk('resume') }
  // si la voz se está abriendo o cerrando, se dirá al conectar o al volver a llamar
})
