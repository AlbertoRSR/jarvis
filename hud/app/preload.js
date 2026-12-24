// Puente seguro entre la interfaz y el proceso principal. Solo expone estas funciones.
'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('jarvis', {
  config: () => ipcRenderer.invoke('hud:config'),
  liveSession: (sdp, history) => ipcRenderer.invoke('hud:live-session', sdp, history),
  ask: (text, context, conversation) => ipcRenderer.invoke('hud:ask', text, context, conversation),
  greeting: () => ipcRenderer.invoke('hud:greeting'),
  status: () => ipcRenderer.invoke('hud:status'),
  chatHistorial: n => ipcRenderer.invoke('hud:chat-historial', n),  // chat escrito (sin voz)
  askStream: (text, context, conversation, tag) => ipcRenderer.invoke('hud:ask-stream', text, context, conversation, tag),
  notifyApproval: (text, command) => ipcRenderer.invoke('hud:notify-approval', text, command),
  saveTranscript: (conversation, turnos) => ipcRenderer.invoke('hud:transcript', conversation, turnos),
  uploadRecording: chunk => ipcRenderer.invoke('hud:recording', chunk),
  sendPhrase: frase => ipcRenderer.invoke('hud:frase', frase),
  fuentePantalla: () => ipcRenderer.invoke('hud:fuente-pantalla'),  // 1.6.2: para captar el sonido del sistema  // 1.0.2: juez del oído en directo
  decisiones: (desde, espera) => ipcRenderer.invoke('hud:decisiones', desde, espera),  // 1.2.2: el juez actúa
  approve: (runId, choice, requestId) => ipcRenderer.invoke('hud:approve', runId, choice, requestId),
  onActivity: fn => ipcRenderer.on('activity', (_e, ev) => fn(ev)),
  verify: (pcm16b64, meta) => ipcRenderer.invoke('hud:verify', pcm16b64, meta),
  prefs: () => ipcRenderer.invoke('hud:prefs'),
  savePref: (key, value) => ipcRenderer.send('hud:save-pref', key, value),
  setMode: mode => ipcRenderer.send('hud:mode', mode),
  hide: () => ipcRenderer.send('hud:hide'),
  log: msg => ipcRenderer.send('hud:log', msg),
  onStatus: fn => ipcRenderer.on('status', (_e, s) => fn(s)),
  onCommand: fn => ipcRenderer.on('command', (_e, c) => fn(c)),
  onAudio: fn => ipcRenderer.on('audio', (_e, a) => fn(a)),  // 1.4: frases cortas habladas (sin abrir la llamada)
  habla: (id, texto) => ipcRenderer.invoke('hud:habla', id, texto),  // 1.5: vía rápida de voz (audio por trozos)
  hablaParar: id => ipcRenderer.invoke('hud:habla-parar', id),
  cancelar: conversation => ipcRenderer.invoke('hud:cancelar', conversation),  // 1.5.1: parar lo que hace Jarvis
  onHabla: fn => ipcRenderer.on('habla', (_e, a) => fn(a)),
  openOffice: () => ipcRenderer.send('office:toggle'),
  closeOffice: () => ipcRenderer.send('office:close'),
  lab: () => ipcRenderer.invoke('hud:lab'),
  labRetry: () => ipcRenderer.invoke('hud:lab-retry'),
  labChat: texto => ipcRenderer.invoke('hud:lab-chat', texto),
  labAnswer: (id, texto) => ipcRenderer.invoke('hud:lab-answer', id, texto),
  openLab: () => ipcRenderer.send('lab:toggle'),
  closeLab: () => ipcRenderer.send('lab:close'),
  flyMemory: { load: id => ipcRenderer.invoke('fly:load', id), save: (id, data) => ipcRenderer.invoke('fly:save', id, data) },
  setTalking: v => ipcRenderer.send('hud:talking', !!v),
  onJarvisTalking: fn => ipcRenderer.on('jarvis-talking', (_e, v) => fn(v)),
  openBrain: () => ipcRenderer.send('brain:toggle'),
  closeBrain: () => ipcRenderer.send('brain:close'),
  lastCrisis: () => ipcRenderer.invoke('fly:last-crisis'),
  // mapa de documentos y chats de Claude Code (0.9.9)
  docs: {
    lista: (id, p) => ipcRenderer.invoke('docs:lista', id, p),
    buscar: q => ipcRenderer.invoke('docs:buscar', q),
    leer: id => ipcRenderer.invoke('docs:leer', id),
    guardar: (id, texto, m) => ipcRenderer.invoke('docs:guardar', id, texto, m),
    descargar: (id, nombre) => ipcRenderer.invoke('docs:descargar', id, nombre),
    abrirEnPc: (id, nombre) => ipcRenderer.invoke('docs:abrir-pc', id, nombre)
  },
  chats: {
    listar: () => ipcRenderer.invoke('chats:listar'),
    conversacion: (chat, n) => ipcRenderer.invoke('chats:conversacion', chat, n),
    enviar: (chat, texto) => ipcRenderer.invoke('chats:enviar', chat, texto),
    artefactos: chat => ipcRenderer.invoke('chats:artefactos', chat)
  },
  verArtefacto: (url, titulo) => ipcRenderer.send('artefacto:ver', url, titulo),
  despedida: texto => ipcRenderer.invoke('hud:despedida', texto),
  abrirEnlace: url => ipcRenderer.send('abrir-enlace', url),
  openMapa: () => ipcRenderer.send('mapa:toggle'),
  closeMapa: () => ipcRenderer.send('mapa:close'),
  onMapa: fn => ipcRenderer.on('mapa:orden', (_e, c) => fn(c)),
  mapaListo: () => ipcRenderer.invoke('mapa:listo'),
  openChats: () => ipcRenderer.send('chats:toggle'),
  // «Qué sé hacer» (0.9.18)
  capacidades: () => ipcRenderer.invoke('app:capacidades'),
  openCapacidades: () => ipcRenderer.send('capacidades:toggle'),
  closeCapacidades: () => ipcRenderer.send('capacidades:close'),
  closeChats: () => ipcRenderer.send('chats:close'),
  chatsListo: () => ipcRenderer.invoke('chats:listo'),
  onChatsAbrir: fn => ipcRenderer.on('chats:abrir', (_e, c) => fn(c)),
  onAviso: fn => ipcRenderer.on('aviso', (_e, c) => fn(c)),
  onUsandoPC: fn => ipcRenderer.on('usando-pc', (_e, v) => fn(v)),  // 1.6.7: Jarvis está usando la pantalla: la ventana no crece
  // 1.0.0: pestañas dentro/fuera, modo grande y cifras del PC
  paneles: {
    estado: () => ipcRenderer.invoke('paneles:estado'),
    onEstado: fn => ipcRenderer.on('paneles:estado', (_e, e) => fn(e)),
    abrir: (id, donde) => ipcRenderer.send('paneles:abrir', id, donde),
    cerrar: id => ipcRenderer.send('paneles:cerrar', id),
    ocultar: id => ipcRenderer.send('paneles:ocultar', id),
    mover: (id, donde) => ipcRenderer.send('paneles:mover', id, donde),
    muelle: rect => ipcRenderer.send('paneles:muelle', rect)
  },
  raton: sobre => ipcRenderer.send('hud:raton', !!sobre),
  sistema: () => ipcRenderer.invoke('hud:sistema'),
  nucleo: d => ipcRenderer.send('hud:nucleo', d)
})
// Ventana del cerebro: el proceso principal manda un MessagePort a la oficina y otro a la ventana del cerebro;
// se pasan a la página con window.postMessage (los puertos no cruzan contextBridge).
ipcRenderer.on('fly:port', e => window.postMessage({ type: 'fly-port' }, '*', e.ports))
ipcRenderer.on('fly:viewer-off', () => window.postMessage({ type: 'fly-viewer-off' }, '*'))
