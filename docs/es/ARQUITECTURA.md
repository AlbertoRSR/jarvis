# Cómo funciona Jarvis por dentro

Este documento explica las piezas de Jarvis, cómo se conectan, qué hace cada complemento, programa y servicio (con su ruta en el repositorio), qué modelos de IA usa cada parte y por qué se diseñó así. Es la parte técnica, pero intenta que se entienda sin haber leído el código.

Para saber qué puede hacer, lee [CAPACIDADES.md](CAPACIDADES.md). Para instalarlo, [INSTALACION.md](INSTALACION.md).

## Índice

1. [Principio rector](#1-principio-rector)
2. [Vista general](#2-vista-general)
3. [El motor: Hermes Agent](#3-el-motor-hermes-agent)
4. [Las vías de entrada](#4-las-vías-de-entrada)
5. [Un solo Jarvis en todas las vías](#5-un-solo-jarvis-en-todas-las-vías)
6. [Memoria](#6-memoria)
7. [El oído y el juez de voz](#7-el-oído-y-el-juez-de-voz)
8. [Control del PC](#8-control-del-pc)
9. [Encargos para el futuro y vigilantes](#9-encargos-para-el-futuro-y-vigilantes)
10. [Autoajuste: reglas, ajustes, herramientas propias, taller y misiones](#10-autoajuste-reglas-ajustes-herramientas-propias-taller-y-misiones)
11. [El equipo de especialistas](#11-el-equipo-de-especialistas)
12. [Programas fijos](#12-programas-fijos)
13. [La app Jarvis HUD](#13-la-app-jarvis-hud)
14. [Catálogo por carpeta](#14-catálogo-por-carpeta)
15. [Modelos de IA](#15-modelos-de-ia)
16. [Decisiones de diseño y su porqué](#16-decisiones-de-diseño-y-su-porqué)
17. [Seguridad](#17-seguridad)
18. [Costes](#18-costes)
19. [Limitaciones conocidas](#19-limitaciones-conocidas)

---

## 1. Principio rector

Jarvis busca ser **una IA omnipresente, autodidacta e independiente**, no varias «recetas» unidas.

- **Omnipresente.** Jarvis es uno solo en todas sus vías: voz en el PC (app HUD), voz en el móvil y Telegram. Lo dicho por una vía lo sabe en las demás, y lo que hace por una vía no lo repite otra. Antes de diseñar algo para un canal, se piensa para todos.
- **Autodidacta e independiente.** Sus instrucciones (SOUL.md, skills, descripciones de herramientas) explican **objetivos y lo que le importa al dueño**, no pasos rígidos del tipo «SIEMPRE haz X y contesta Y». Jarvis interpreta y decide. Si le falta una herramienta, se la crea; si un objetivo es largo, lanza una misión.
- **Programas fijos donde no hace falta pensar.** Lo que es siempre igual lo hace un programa determinista, y la IA solo interviene donde aporta. Es el patrón de **herramienta cerrada**: un complemento registra una herramienta con `ctx.register_tool`, valida los argumentos contra una lista cerrada y llama a un programa fijo **sin shell**. Ahorra tokens, es más fiable y no sustituye el criterio de Jarvis: él decide cuándo y cómo usarla.

## 2. Vista general

```mermaid
flowchart LR
  subgraph PC["PC del dueño (Windows 11)"]
    HUD["App Jarvis HUD<br/>(Electron)"]
    WAKE["Vosk: «Hey Jarvis»"]
    PCJS["pc.js: órdenes cerradas<br/>(PowerShell fijo)"]
    MCP["Windows-MCP<br/>«manos»"]
  end
  MOV["Móvil<br/>(web hud/mobile)"]
  TG["Telegram"]

  subgraph SRV["Servidor Linux (usuario sin sudo)"]
    BR["Puente bridge.py<br/>127.0.0.1 (PC)<br/>127.0.0.1 (móvil)"]
    REF["Reflejos<br/>reflejos.py"]
    GW["Hermes gateway<br/>Telegram + API server 127.0.0.1"]
    PLG["Complementos de Jarvis<br/>hermes/plugins/*"]
    REC["Recuerdos<br/>127.0.0.1"]
    OIDO["Oído / juez<br/>oido/directo.py"]
    WH["whisper.cpp<br/>whisper.sock"]
    MIN["jarvis-cada-minuto<br/>(sin IA)"]
    KB["Tablero Kanban<br/>CEO + especialistas"]
    PROG["Programas fijos<br/>youtuber, sesiones-claude,<br/>periódico, mercado…"]
    CMD[("~/.cache/jarvis-docs/<br/>comandos-app.jsonl")]
  end

  OAI["OpenAI<br/>gpt-live (voz)"]
  ANT["Anthropic<br/>Claude"]

  HUD -- "túnel SSH -L" --> BR
  BR -- "túnel SSH -R (2.º)" --> MCP
  MOV -- "tailscale serve" --> BR
  TG <--> GW
  HUD <-. "WebRTC (voz)" .-> OAI
  BR -- "abre la sesión<br/>(la clave no sale)" --> OAI
  BR --> REF
  REF -- "si hay que pensar" --> GW
  BR -- "encargos de voz" --> GW
  GW --> PLG
  GW <--> ANT
  PLG --> REC
  PLG --> CMD
  CMD -- "la app lo recoge cada 2 s" --> HUD
  HUD --> PCJS
  HUD -- "frases" --> BR --> OIDO --> WH
  MIN --> GW
  GW <--> KB
  PLG --> PROG
```

En resumen: **todo el pensamiento ocurre en el servidor**. El PC y el móvil son «terminales» que escuchan, hablan y ejecutan órdenes cerradas. La voz en tiempo real (OpenAI) solo conversa y **delega todo el pensamiento** en Jarvis (Hermes) a través del puente.

## 3. El motor: Hermes Agent

Jarvis funciona sobre [Hermes Agent](https://hermes-agent.nousresearch.com) (Nous Research), instalado en `~/.hermes/`. Hermes aporta el bucle del agente, las herramientas básicas (terminal, archivos, web, visión, `delegate_task`, `session_search`, memoria, tareas programadas), las skills, los perfiles, el tablero Kanban y el **gateway**.

- **Gateway** (`systemd/hermes-gateway.service`, servicio de usuario): atiende **Telegram** y un **API server local** (`127.0.0.1`) que usa la voz. Cada encargo de voz es una sesión `jarvis-hud-*` del API server.
- **Instrucciones**: `~/.hermes/SOUL.md` (la personalidad y los objetivos; el instalador pone una plantilla), skills propias en `hermes/skills/jarvis/*` y las descripciones de cada herramienta.
- **Instrucciones congeladas**: Hermes guarda las instrucciones al **empezar** cada conversación. En Telegram hace falta mandar `/new` para que coja cambios en SOUL.md o en las skills. Por eso las reglas que el dueño da hablando no van al SOUL, sino a un cuaderno que se inyecta en cada turno (ver [punto 10](#10-autoajuste-reglas-ajustes-herramientas-propias-taller-y-misiones)).
- **Ganchos** que usan los complementos: sobre todo `pre_llm_call` (añadir contexto al mensaje del usuario antes de cada respuesta) y `pre_tool_call` (comprobar, frenar o pedir aprobación antes de ejecutar una herramienta); `hilo-comun` usa además `post_llm_call`, `post_tool_call`, `pre_command` y `pre_gateway_dispatch`.

### Skills propias (`hermes/skills/jarvis/`)

| Skill | Para qué |
|---|---|
| `control-del-pc` | Reglas generales para abrir, buscar, cerrar y mover cosas en el PC (mirar antes si ya está abierto, comprobar el resultado antes de decir «hecho»). Los reflejos leen la misma sección. |
| `usar-el-pc-como-una-persona` | Cómo usar las «manos» (Windows-MCP) con rapidez: atajos antes que clics, `Snapshot` antes que capturas. |
| `crear-mis-herramientas` | El ciclo para crear o arreglar una herramienta propia: entender la clase de cosa pedida, mirar si existe, hacerlo ya, convertirlo en herramienta, probar, medir. |
| `misiones-largas` | Cómo atender un objetivo largo (lanzar una misión) y el método que sigue la misión. |
| `rutinas-de-jarvis` | Detalles del motor de rutinas que condicionan cómo se diseñan los pasos. |
| `equipo-ceo-y-becario` | Cuándo lo hace Jarvis, cuándo el becario y cuándo el CEO; cómo encargar y cómo pasar resultados. |
| `memoria-de-jarvis` | Cómo funciona su memoria (recuerdos, datos nocturnos, MEMORY.md/USER.md, registro de acciones) y cuándo ampliarla. |
| `cuentas-de-correo` | Las cuentas de correo, cuál es de solo lectura y cómo dar fechas en hora local. |
| `permisos-y-autorizaciones` | Qué hacer cuando falta un permiso (Google, Spotify…): preparar el enlace y mandarlo por Telegram. |
| `resumenes-de-youtube` | Cómo ofrecer las dos opciones de precio y qué contar al encargar. |
| `trading-y-mauricio` | Cómo responder sobre el informe de mercados y la relación con Mauricio. |
| `mapa-de-archivos` | Dónde está cada cosa en el servidor y cómo buscar sin recorrer carpetas enteras. |
| `moonsweepers` | Ejemplo de skill aprendida por una misión jugando a un juego concreto. |

## 4. Las vías de entrada

### Telegram

El gateway de Hermes recibe los mensajes y las notas de voz (transcripción con Groq en español, `stt.groq.language: es`; voz de respuesta con xAI). Hermes solo atiende a los usuarios permitidos en su configuración.

### Voz en el PC

1. **«Hey Jarvis» en el PC** (`hud/app/renderer/wake.js`): Vosk, local y gratis, con una gramática cerrada detecta un posible «jarvis». Solo ese trozo (~2 s) se manda al puente, que lo **confirma** con Whisper (Groq `whisper-large-v3-turbo`; si Groq falla o limita, el whisper.cpp propio del servidor).
2. **Sesión de voz** (`hud/app/renderer/live.js`): la app pide al puente que abra una sesión de **gpt-live** (OpenAI, dúplex en tiempo real por WebRTC). La clave de OpenAI **nunca sale del servidor**: el PC solo recibe la respuesta SDP.
3. **Delegación**: la voz conversa, pero todo lo que exige pensar o actuar lo **delega** en el puente (`POST /ask-stream`). El puente se lo pasa primero a los **reflejos** y, si no es una orden directa, a Jarvis completo por el API server de Hermes.
4. **Reflejos** (`hud/server/reflejos.py`): la parte rápida del mismo Jarvis. Un Claude con instrucciones cortas y solo las herramientas de órdenes directas (`pc`, `ajuste`, `regla`, `mision`, herramientas propias y una búsqueda web). Resuelve órdenes como «ábreme Spotify» en 1-2 s. Ante cualquier duda llama a `pasar_a_jarvis` y la petición sigue al Jarvis completo (~69 000 tokens de instrucciones y herramientas, mediana de 6 s). Usa las **mismas** reglas, el **mismo** aviso del PC y las **mismas** herramientas (las importa del complemento, no las copia).
5. **Voz aparcada**: si Jarvis está trabajando y nadie habla durante `parkAfterSeconds` (8 s), la app **cuelga la voz** (gpt-live cobra también en silencio); cuando llega la respuesta, la vuelve a abrir sin saludar y la dice. Tras `idleCloseSeconds` (45 s) de silencio cuelga del todo.
6. **Vía rápida alternativa** (ajuste `voz.modo = rapida`): en vez de la voz en directo, frases sueltas transcritas y respuesta hablada con `gpt-audio-1.5` por trozos (reserva: `gpt-4o-mini-tts`). Más barata y más lenta.

La app llega al puente por un **túnel SSH** (`-L 127.0.0.1:18770 → servidor 127.0.0.1:<JARVIS_HUD_PORT>`); el puente exige además una contraseña (`hud_token`, permisos 600) que la app lee por SSH y que nunca llega a la parte visual.

### Voz en el móvil

`hud/mobile/` es la misma interfaz (reutiliza `hud.js`) con una implementación propia de la API `window.jarvis` (`jarvis-api.js`). El puente la sirve en `127.0.0.1` y se publica **solo en la red privada** con `tailscale serve`. La identidad la da Tailscale (cabecera `Tailscale-User-Login`) y solo se aceptan las cuentas de `hud/server/mobile_allowed`. El móvil no tiene «Hey Jarvis» ni control del PC propio, pero puede seguir una misión en directo (`mision.html`, servido por `hud/server/mision_web.py`).

## 5. Un solo Jarvis en todas las vías

Hermes no deja que dos vías compartan una conversación. Jarvis lo resuelve con tres piezas:

- **`hermes/plugins/hilo-comun/`** (`pre_llm_call`): antes de cada respuesta en una vía, añade lo dicho por las **otras** vías desde la última vez (mensajes del dueño y de Jarvis, sin herramientas), leyendo `~/.hermes/state.db` en solo lectura. La voz ve además sus propias llamadas anteriores (cada «Hey Jarvis» abre una sesión nueva). Topes: 60 mensajes y 20 000 caracteres por turno. Ofrece la herramienta `nueva_conversacion` (como `/new`, pero en todas las vías a la vez).
- **Registro común de acciones** (`hermes/plugins/hilo-comun/registro.py`, base `~/.hermes/acciones/registro.db`): cada acción con efectos (enviar, encargar, avisar, crear tareas) se apunta con quién, por qué vía, estado y resultado. Un guardián `pre_tool_call` **impide que otra vía repita la misma acción** mientras se hace o en los 10 minutos siguientes. La herramienta `registro_acciones` responde «¿ya lo has enviado?» con datos.
- **`hermes/plugins/voz-telegram/`** (`pre_llm_call`): si hay actividad de voz reciente, Telegram calla lo que pertenece a la voz (responde `NO_REPLY`, permitido con `allow_silence` en la configuración del chat); la voz ve lo que el dueño acaba de escribir por Telegram.

Además, `hermes/scripts/filtro_tablero.py` desvía a Telegram los avisos de tareas encargadas por voz (Hermes avisa solo por la vía donde se encargó, y si la voz está cerrada el aviso se perdería).

## 6. Memoria

| Capa | Pieza | Cómo funciona | Coste |
|---|---|---|---|
| Recuerdos automáticos | `recuerdos/recuerdos.py` (servicio `jarvis-recuerdos`, `127.0.0.1`) + complemento `hermes/plugins/recuerdos/` | Índice local de todo lo hablado (Telegram, voz y llamadas), en trozos de pocas frases. Dos buscadores a la vez: por **significado** (MiniLM multilingüe, 384 dimensiones, coseno) y por **palabras** (SQLite FTS5, BM25). Antes de cada respuesta el complemento añade 3-4 fragmentos que vienen al caso. Si el servicio no contesta en 2,5 s, el turno sigue sin recuerdos. | Gratis (local) |
| Datos estables | `recuerdos/datos.py` (cada noche, 4:40) | Claude Sonnet lee las conversaciones del día y apunta los datos que seguirán valiendo (cosas, gente, proyectos, preferencias) en `~/.local/share/recuerdos/datos.jsonl`; el índice los trata como recuerdos prioritarios. | ~0,02-0,06 $/día |
| Notas fijas | `~/.hermes/memories/MEMORY.md` y `USER.md` (Hermes) | Lo esencial que siempre tiene delante. Con tope de caracteres porque van en cada mensaje. | Tokens en cada mensaje |
| Reglas del dueño | `~/.hermes/propio/reglas.json` (complemento `autoajuste`) | Ver [punto 10](#10-autoajuste-reglas-ajustes-herramientas-propias-taller-y-misiones). | Tokens en cada mensaje |
| Lo que ha hecho | Registro común de acciones | Ver [punto 5](#5-un-solo-jarvis-en-todas-las-vías). | Gratis |
| Largo plazo en la nube | Honcho (opcional, de Hermes) | Integración propia de Hermes. | Según Honcho |

Por qué así: antes Jarvis tenía que **acordarse** de buscar en su memoria, y a menudo no lo hacía. Ahora lo decide un programa, no la buena voluntad del modelo.

## 7. El oído y el juez de voz

Objetivo: que Jarvis sepa **si una frase iba para él** sin depender solo de «Hey Jarvis», y que no reaccione a vídeos, juegos u otras personas.

```mermaid
flowchart LR
  A["App: parte en frases<br/>lo que suena (recorder.js)"] --> B["Puente: /oido/frase"]
  B --> C["Silero VAD<br/>¿hay voz?"]
  C --> D["whisper.cpp large-v3-turbo<br/>(gráfica, whisper.sock)"]
  D --> E["Huella de voz<br/>(WeSpeaker, sherpa-onnx)<br/>¿es el dueño?"]
  E --> F["Juez: regresión logística<br/>sobre MiniLM + pistas"]
  F -- "dudoso (0,5-0,9)" --> G["Claude Sonnet<br/>segunda opinión"]
  F --> H["Decisión → la app<br/>abre, ignora o cuelga"]
  G --> H
```

| Pieza | Ruta | Qué hace |
|---|---|---|
| Grabadora | `hud/app/renderer/recorder.js` | Graba el micrófono a trozos de 1 minuto (solo los que tienen voz) con «marcas» de lo que pasaba, y manda cada frase en cuanto el dueño calla, con 2 s de audio previo. En el PC no hay IA: solo mide volumen. |
| Juez en directo | `oido/directo.py` (`jarvis-oido-directo.service`) | VAD → Whisper → pistas (voz abierta, Jarvis hablando, «Hey Jarvis», huella, volumen, duración, si nombra a Jarvis…) → juez. Las dudas van a Claude Sonnet. La app lee las decisiones (`GET /oido/decisiones`) y actúa: abrir la voz cuando le hablan, no abrirla si solo le nombran, colgar tras la despedida. |
| Whisper local | `systemd/jarvis-oido-whisper.service` | whisper.cpp con `ggml-large-v3-turbo-q8_0` en la gráfica (Vulkan), solo en `whisper.sock`. También sirve de reserva para confirmar «Hey Jarvis». |
| Procesado | `oido/procesar.py` | Pasa grabaciones por las tres IAs ya hechas: Silero VAD, Whisper y WeSpeaker (huella de 256 números). |
| Maestro nocturno | `oido/noche.py` (4:00) | Procesa lo pendiente y manda las frases nuevas a **Claude Sonnet por lotes** (mitad de precio) para que etiquete cada una: ¿iba para Jarvis? |
| Juez | `oido/juez.py` | Se entrena con esas etiquetas: regresión logística sobre los embeddings MiniLM de la frase y de su contexto, más las pistas de la situación. Queda con pesos fijos hasta el siguiente entrenamiento. |
| ¿Es el dueño? | `oido/entrenar_quien.py`, `oido/huella.py` | Clasificador sobre la huella de voz entrenado con las etiquetas (dueño frente a vídeos u otras personas); huella media de referencia. |
| Despedidas | `oido/despedida.py`, `oido/despedidas_datos.py` | Otra IA pequeña (MiniLM + regresión logística) que detecta si el dueño se está despidiendo; los ejemplos los genera y etiqueta Sonnet. |
| Modo sombra | `oido/sombra.py` (`jarvis-oido-sombra.service`) | Juzga los minutos grabados y **apunta lo que habría hecho, sin actuar**. Sirve para probar un juez nuevo antes de darle el mando. |
| Medidas | `oido/medir.py` | Mide la velocidad de las IAs del oído en la CPU. |

El ajuste `oido.sonido_pc` deja que la app mida lo que suena por el propio PC para distinguir una frase de un vídeo de una frase del dueño. Si la frase de un encargo no la ha dicho el dueño, el aviso del PC (`autoajuste`) **bloquea** cualquier acción sobre el PC.

## 8. Control del PC

### Nivel 1: órdenes cerradas

```mermaid
sequenceDiagram
  participant J as Jarvis (Hermes)
  participant P as pc-control
  participant F as comandos-app.jsonl
  participant B as Puente
  participant A as App HUD (pc.js)
  J->>P: pc(accion="abrir_app", nombre="Spotify")
  P->>P: valida contra la lista cerrada
  P->>F: escribe la orden con un id
  A->>B: GET /app/comandos (cada 2 s)
  B-->>A: órdenes nuevas
  A->>A: ejecuta (PowerShell fijo, sin comandos libres)
  A->>B: POST /app/resultado
  B->>P: resultados/<id>.json
  P-->>J: ok / ERROR (espera hasta 25 s)
```

- **`hermes/plugins/pc-control/`**: la herramienta `pc` con más de 40 acciones (abrir, ventanas, pestañas, escribir, atajos, volumen, Spotify, Discord, archivos, estado del PC, apagar, ver pantalla, juegos…). Valida cada argumento; las acciones delicadas (cerrar, apagar, instalar o desinstalar) exigen `confirmado=true`, y los atajos que cierran (Alt+F4, Ctrl+W, Ctrl+Q) no se pueden mandar sueltos. Guarda los tiempos de cada orden para medir la velocidad.
- **`hud/app/pc.js`**: ejecuta en Windows con un script de PowerShell **fijo** que se escribe en la carpeta temporal al arrancar. Las órdenes van de una en una y en orden de llegada.
- **Lo que va por el servidor** (funciona aunque el PC esté apagado o no necesita la app): Spotify (`hud/server/spotify.py`, API oficial), tiempo de juego, recomendaciones y ofertas (`hud/server/juegos.py`). Discord usa su conexión local oficial (RPC) desde la app (`hud/app/discord.js`), pero el **secreto** de la app de Discord se queda en el servidor (`hud/server/discord_app.py`), que canjea y renueva las fichas.

### Nivel 2: las «manos» (Windows-MCP)

`hud/app/manos.js` arranca **Windows-MCP** en el PC, solo en `127.0.0.1`, con contraseña (la da el servidor) y **sin** las herramientas peligrosas: `PowerShell, Registry, FileSystem, Process, Scrape, Notification`. Jarvis llega a él por un **segundo túnel SSH inverso** (`-R`), separado del principal: si fallara, no corta la conexión de Jarvis. Las herramientas aparecen en Hermes como `mcp__windows__*`.

### Aviso antes de usar el PC

`hermes/plugins/autoajuste/` engancha un `pre_tool_call` a `pc` (acciones visibles) y a `mcp__windows__*`: antes de la primera acción enseña un cartel en pantalla y, si el encargo vino por voz, lo dice. Modos (`aviso_pc.modo`): `avisar`, `avisar_y_esperar` (por defecto, 2 s para decir «no») o `preguntar` (pasa por la puerta de aprobaciones de Hermes). Un aviso vale unos minutos (`aviso_pc.cada_min`) para no repetirse. **Lo hace el programa, no depende de que Jarvis se acuerde.**

## 9. Encargos para el futuro y vigilantes

Jarvis no existe entre mensajes. Todo «cuando pase X, haz Y» se apunta y lo despierta un vigilante **sin IA**.

- **`systemd/jarvis-cada-minuto.timer`** lanza cada minuto `hermes/scripts/cada_minuto.py`, un solo proceso ligero con cerrojo por parte:
  - `vigilar_pendientes.py`: comprueba las condiciones de `~/.hermes/pendientes/*.json` (hora, correo en Gmail, tarea del tablero, resumen de YouTube, archivo). Al cumplirse despierta a Jarvis (`hermes chat --oneshot`) con el encargo y manda a Telegram su respuesta. Avisa si caduca.
  - `vigilar_correo.py`: los vigilantes de correo. El programa decide **qué es nuevo** (lista de correos vistos, no la memoria de la IA); la IA (Claude Haiku) solo juzga la importancia en modo «importantes». Nunca marca, mueve ni borra.
  - `filtro_tablero.py`: quita los avisos de subtareas intermedias del CEO (y los devuelve si una se bloquea pidiendo algo) y pasa a Telegram los avisos de tareas encargadas por voz.
  - `aviso_saldo.py`: un aviso cuando un proveedor (Anthropic, xAI) se queda sin saldo y otro cuando vuelve.
- Antes eran tareas de Hermes que arrancaban Hermes entero cada minuto; ahora es un temporizador de systemd.
- Complementos: `hermes/plugins/pendientes/` (herramienta `pendiente`) y `hermes/plugins/vigilantes-correo/` (herramienta `vigilante_correo`, con acción `probar` para ver qué correos recientes cumplen un filtro antes de crearlo).
- **Rutinas** (`hermes/plugins/rutinas/`, motor `motor.py`): programas pequeños que el dueño crea hablando, ejecutados **sin IA** por frase (un gancho `pre_llm_call` la lanza al momento, sin esperar al modelo), por horario (`motor.py tic`, cada minuto como tarea programada) o por evento del PC (la app avisa a `/app/evento`).

## 10. Autoajuste: reglas, ajustes, herramientas propias, taller y misiones

Todo en `hermes/plugins/autoajuste/`:

| Herramienta | Qué hace | Dónde guarda |
|---|---|---|
| `regla` | Cuaderno de reglas que da el dueño hablando. Se inyectan en **cada** respuesta (`pre_llm_call`), por voz y por Telegram, sin el tope de MEMORY.md y sin esperar a `/new`. | `~/.hermes/propio/reglas.json` |
| `ajuste` | Cambia valores que leen sus **programas**, cada uno con tipo, límites y explicación en la tabla `AJUSTES` (aviso del PC, `voz.modo`, `oido.sonido_pc`, `reflejos.activo`, topes de uso de la suscripción, umbrales de juego…). Fuera de límites, no. | `~/.hermes/propio/ajustes.json`, `~/.hermes/juegos/config.json` |
| `mis_herramientas` | Lista, usa y prueba sus **herramientas propias**: un `.py` por herramienta en `~/.hermes/propio/herramientas/` con `SCHEMA` y `handle(args)`. Se cargan en cada uso, así que lo nuevo vale al momento. Ejemplos incluidos: `tiempo.py` (Open-Meteo) y `cripto.py` (CoinGecko). | `hermes/propio/herramientas/` |
| `programar` | **Taller**: lanza un programador (Claude Code) en segundo plano (`systemd-run`, máx. 2 a la vez) para cambios grandes; avisa al terminar. | `~/mantenimiento-jarvis/taller/encargos/` |
| `mision` | **Misiones largas**: un agente que trabaja aparte (Claude Code con Opus, suscripción de Claude) hasta cumplir un objetivo, con `diario.md` y `aprendido.md`, notas del dueño en marcha y herencia de lo aprendido en la misión anterior. Una a la vez. | `~/.hermes/propio/misiones/` |
| `decir_al_dueno` | Le dice algo por iniciativa propia: por voz si la app está abierta; si no, por Telegram. | — |

Piezas de apoyo en `hermes/propio/bin/`:

- `jarvis-h`: las herramientas de Jarvis desde la terminal, para que el taller y las misiones (que corren en Claude Code) usen las mismas.
- `piloto-rapido`: para tareas de pantalla en tiempo real. La «mente grande» planea y supervisa; este programa vigila una zona de la pantalla (sin IA), captura solo esa región, decide con un modelo rápido (~1-2 s), pulsa y **comprueba** que el clic entró.
- `limite-claude`: mide el uso de la suscripción de Claude; el taller, las misiones y el periódico preguntan aquí antes de gastar (topes en los ajustes `limite.*`).
- `ver-mision`: lo que piensa, dice y hace una misión, en claro.

## 11. El equipo de especialistas

- **Perfiles de Hermes** en `hermes/profiles/<perfil>/SOUL.md`. Cada perfil es un agente con sus propias instrucciones, memoria y herramientas; se invocan con `hermes -p <perfil>` (atajos en `programas/bin/<perfil>`).
- **CEO** (`ceo`): recibe los encargos de Jarvis por el **tablero Kanban** de Hermes, elige especialistas, pone el listón y decide si algo está listo. No redacta él: dirige. Un gancho (`hermes/agent-hooks/ceo-solo-su-carpeta.py`, `pre_tool_call` de `write_file`/`patch`) solo le deja escribir en `~/proyectos/<proyecto>/ceo/`.
- **Especialistas**: `investigador`, `periodista`, `economista`, `marketing`, `programador`, `disenador`, `abogado`. Comparten un bloque común de reglas («manda el dueño», sus palabras literales en `~/proyectos/<proyecto>/peticiones/`) y cada uno trabaja en su carpeta del proyecto.
- **Herramientas cerradas por perfil**: el diseñador tiene `html_a_pdf` (`hermes/profiles/disenador/plugins/html-pdf/` → `hermes/scripts/html_a_pdf.py`, chromium sin ventana + pypdfium2) porque no tiene terminal; el economista y Mauricio tienen `mercado` (datos de solo lectura de Alpaca, EODHD, Binance, FRED y Finnhub, vía `programas/bin/mercado`), que funciona en tareas desatendidas sin abrir la terminal.
- **Becario**: un subagente (`delegate_task` de Hermes) con Sonnet para trabajo fino en directo.

### Equipo de trading

| Pieza | Cuándo | Qué hace |
|---|---|---|
| `programas/bin/explorador` vía `hermes/scripts/explorador_diario.py` | L-V 7:10 | Busca candidatas sin IA. |
| `hermes/scripts/informe_trading_crear.py` | L-V 7:30 | Crea la tarea del informe para el economista. |
| `economista` (+ `periodista`) | L-V | Prepara el informe con datos reales. |
| `hermes/scripts/informe_trading_enviar.py` | L-V desde 8:15 | Envía el informe por Telegram; avisa si se retrasa. |
| `hermes/scripts/vigilar_alertas.py` | Cada 5 min | Comprueba alertas de mercado (`mercado alerta revisar`). |
| `hermes/scripts/informe_trading_marcador.py` | Viernes 22:30 | Marcador semanal con precios reales. |
| `hermes/scripts/revision_trading_a.py` / `_b.py` / `_enviar.py` + `programas/bin/revision-trading` | Viernes noche → sábado | El **revisor** (Opus) juzga primero el razonamiento **a ciegas** (fase A) y luego con resultados (fase B); el resumen llega el sábado. |
| `mauricio` (perfil + `plugins/mauricio`, `programas/bin/mauricio`) | Cuando el dueño le escribe | Asistente de trading con su propio bot; diario de operaciones sin IA (importa el PDF del bróker, reconstruye operaciones). |

Estas tareas programadas son tareas de Hermes (`hermes cron`) o del cron del usuario; el repositorio incluye los programas, pero no las registra.

### Oficina 3D

`hud/app/renderer/office3d.js` y `office-app.js` dibujan una oficina (Three.js) donde cada agente aparece en su mesa, en reuniones o con la mano levantada según su estado real (`hud/server/oficina.py`: tablero de Hermes, becario y tus agentes; con la suscripción de Claude, solo tus agentes y tus avisos). No gasta tokens. `salamercados3d.js` añade la sala de trading (las cifras de sus pantallas son decorativas).

## 12. Programas fijos

| Programa | Ruta | Qué hace | IA |
|---|---|---|---|
| youtuber | `programas/youtuber/youtuber.py`, `md_a_html.py`, `plantilla.html`; complemento `hermes/plugins/youtuber/`; cola `hermes/scripts/youtuber_cola.py` | Lee el vídeo o la lista, Gemini transcribe por tramos de 5 min, Claude Sonnet redacta guía, resumen explicado y detallado, monta un PDF con la plantilla y lo manda por Telegram. Modo normal o por lotes. | Solo en transcribir y redactar |
| sesiones-claude | `programas/sesiones-claude/sesiones.py`; complemento `hermes/plugins/sesiones-claude/` | Lista los chats de Claude Code del servidor, lee sus respuestas y les escribe por su buzón oficial (o tecleando en su tmux); si tardan, un proceso aparte avisa por Telegram. | No |
| Mapa de documentos | `hud/server/documentos.py`; complemento `hermes/plugins/mapa-documentos/` | Índice de Jarvis, tus agentes, cada carpeta de `~/proyectos` y tus documentos: se hace solo, y la app lo enseña en 3D o en 2D; nunca muestra secretos ni carpetas de programas. Guardar desde la app hace copia `.bak` y lo apunta en el registro común. | No |
| Periódico | `periodico/` (`CLAUDE.md`, `SECCIONES.md`, `herramientas/editar`, `maquetar.py`, `imagen`, `periodico.css`); `systemd/periodico.timer` (5:30) | Claude Code (Opus, suscripción) redacta la edición siguiendo `CLAUDE.md`; `maquetar.py` comprueba fuentes, secciones y repeticiones y genera el PDF. Respeta los límites de uso de la suscripción. | Redacción |
| Índice de archivos | `hermes/scripts/mapa_indice.py` | Genera `~/.hermes/MAPA-INDICE.md` cada hora para que Jarvis busque con `grep` en vez de recorrer carpetas. | No |
| Vigilante de salud | `programas/bin/vigilante-salud.py` (cron, cada 10 min) | Revisa Jarvis, Mauricio, sesiones de Claude, Google, claves, disco, memoria, tareas y servicios; avisa solo cuando algo cambia a mal (tras 2 revisiones) y cuando se arregla. | No |
| Vigía | `hud/vigia/vigia.sh` (`systemd/vigia.service`) | Apunta cada 30 s memoria y procesos para diagnosticar caídas. | No |
| Claude siempre vivo | `hud/claude-siempre/bucle.sh`, `bucle-general.sh` (`systemd/claude-tmux.service`) | Mantiene chats de Claude Code vivos en tmux retomando siempre su misma conversación. | — |
| Utilidades | `programas/bin/pdftexto`, `pdfimagen`, `voz-activa` | Texto e imágenes de un PDF; saber si el dueño está hablando por voz (para no reiniciar en plena llamada). | No |
| Claves de apps | `herramientas/poner-claves-apps.sh` | Guarda el Client ID/Secret de Spotify o Discord sin mostrarlos. | No |

## 13. La app Jarvis HUD

Electron 33 para Windows (`hud/app/`, versión en `package.json`). Dependencias: `three` (gráficos 3D) y `vosk-browser` (detección local de «Hey Jarvis»).

| Archivo | Qué hace |
|---|---|
| `main.js` | Proceso principal: ventana flotante, túnel SSH, contraseña del puente, llamadas al puente, cola de órdenes del PC. |
| `actualizador.js`, `carga/` | Cambio de versión de la app: descarga, pantalla con el progreso (un segundo proceso mientras la app está cerrada), PowerShell que cambia las carpetas, y vuelta atrás. |
| `fallos.js` | Apunta en el servidor los fallos de la app, solo con datos técnicos. |
| `preload.js` | Puente seguro entre la interfaz y el proceso principal (solo expone funciones concretas). |
| `pc.js` | Órdenes del PC (nivel 1), con PowerShell fijo; gestos de juego con `SendInput`. |
| `ligero.js` | Arranque: si la app se cerró bien (si no, modo seguro) y si la gráfica puede con el aspecto completo. |
| `manos.js` | Arranca y vigila Windows-MCP y el segundo túnel. |
| `manos_puerta.js` | Puerta delante de Windows-MCP: avisa antes de actuar y le hace soltar el ratón y el teclado después de cada acción. Sin ella, Windows-MCP 0.9.1 los retiene sin límite de tiempo. |
| `discord.js` | Discord por RPC local. |
| `renderer/hud.js` | Lógica de la interfaz: estados, «Hey Jarvis», conversación, encargos, voz aparcada, colgar. |
| `renderer/live.js` | Voz en tiempo real por WebRTC (adaptación del cliente de voz de Hermes Desktop). |
| `renderer/wake.js` | Detección de «Hey Jarvis» con Vosk y vigilante del reconocedor. |
| `renderer/recorder.js` | Grabadora para el oído. |
| `renderer/core.js`, `core3d.js`, `nucleo.js` | El núcleo animado (2D, 3D y de partículas en la gráfica). |
| `renderer/hud-paneles.js` | Pestañas dentro/fuera, modo grande y cifras del PC. |
| `renderer/mapa3d.js`, `mapa.html` | Mapa de documentos en 3D. |
| `renderer/chats.js`, `chats.html` | Ventana de chats de Claude Code. |
| `renderer/capacidades.js`, `capacidades.html` | «Qué sé hacer»: lo genera el servidor (`hud/server/capacidades.py`) leyendo con `ast`, sin ejecutarlos, el `SCHEMA` y los `EJEMPLOS` de los complementos. Nunca se queda desfasada. |
| `renderer/office3d.js`, `office-app.js`, `figura3d.js`, `salamercados3d.js`, `office.html` | Oficina 3D. |
| `renderer/mapa2d.js`, `oficina2d.js` | El mapa y la oficina del aspecto ligero: los mismos datos y órdenes, sin WebGL y dibujando solo cuando algo cambia. |
| `renderer/fly3d.js`, `flymap.js`, `mosca-simple.js` | La mosca de la oficina 3D: su cuerpo, lo que va aprendiendo del sitio y las reglas con las que decide. |
| `renderer/sounds.js` | Sonidos sintetizados con Web Audio. |
| `fondo/` | Integración opcional con un fondo de pantalla animado (Wallpaper Engine). |

## 14. Catálogo por carpeta

### Complementos de Hermes (`hermes/plugins/`)

| Complemento | Herramientas | Ganchos | Resumen |
|---|---|---|---|
| `hilo-comun` | `nueva_conversacion`, `registro_acciones` | `pre_llm_call`, `post_llm_call`, `pre_tool_call`, `post_tool_call`, `pre_command`, `pre_gateway_dispatch` | Omnipresencia y registro común de acciones. |
| `voz-telegram` | — | `pre_llm_call` | Coordina voz y Telegram cuando se usan a la vez. |
| `recuerdos` | — | `pre_llm_call` | Recuerdos automáticos desde el índice local. |
| `autoajuste` | `regla`, `ajuste`, `mis_herramientas`, `programar`, `mision`, `decir_al_dueno` | `pre_llm_call`, `pre_tool_call` | Reglas, ajustes, herramientas propias, taller, misiones y aviso del PC. |
| `pc-control` | `pc` | — | Órdenes cerradas al PC. |
| `rutinas` | `rutinas` | `pre_llm_call` | Rutinas sin IA. |
| `pendientes` | `pendiente` | — | Encargos para el futuro. |
| `vigilantes-correo` | `vigilante_correo` | — | Vigilantes de correo. |
| `youtuber` | `youtuber` | — | Resúmenes de YouTube. |
| `sesiones-claude` | `sesiones_claude` | — | Secretario de chats de Claude Code. |
| `mapa-documentos` | `mapa_documentos` | — | Mapa de documentos en la app. |
| `oficina` | `oficina` | — | Cambia la oficina de la app: aspecto, sitios, salas, muebles, carteles y mosca. Lo comprueba y guarda `hud/server/oficina_mia.py` en `~/.config/jarvis/oficina.json` (solo datos, con historial para deshacer); lo dibujan `oficina-mia.js` y `oficina2d.js`. |
| `actualizar-jarvis` | `actualizar_jarvis` | — | Ver, buscar, instalar o deshacer versiones de Jarvis. |

Complementos de perfil: `hermes/profiles/disenador/plugins/html-pdf`, `hermes/profiles/economista/plugins/mercado`, `hermes/profiles/mauricio/plugins/{mauricio,mercado}`.

### Servicios de systemd (`systemd/`, todos de usuario)

| Unidad | Qué arranca | Escucha |
|---|---|---|
| `hermes-gateway.service` | Hermes: Telegram + API server | `127.0.0.1` |
| `jarvis-hud-bridge.service` | `hud/server/bridge.py` con el Python de Hermes | `127.0.0.1` (dos puertos) |
| `jarvis-cada-minuto.timer/.service` | `hermes/scripts/cada_minuto.py` | — |
| `jarvis-recuerdos.service` | `recuerdos/recuerdos.py servidor` | `127.0.0.1` |
| `jarvis-oido-whisper.service` | whisper.cpp en la gráfica | `whisper.sock` |
| `jarvis-oido-directo.service` | `oido/directo.py` | — |
| `jarvis-oido-sombra.service` | `oido/sombra.py` | — |
| `periodico.timer/.service` | `periodico/herramientas/editar` a las 5:30 | — |
| `claude-tmux.service` | Chat de Claude Code siempre vivo en tmux | — |
| `vigia.service` | `hud/vigia/vigia.sh` | — |

Todo escucha **solo en 127.0.0.1**: desde fuera solo se llega por SSH o por `tailscale serve`.

### Dónde acaba cada carpeta al instalar

El instalador (`install.sh`) cambia el nombre de ejemplo «Tony» por el tuyo, `/home/usuario` por tu carpeta y la zona horaria, y copia:

| Repositorio | Instalado en |
|---|---|
| `hermes/plugins`, `skills`, `scripts`, `agent-hooks`, `propio` | `~/.hermes/…` |
| `hermes/profiles/<perfil>` | `~/.hermes/profiles/<perfil>` (si el perfil existe) |
| `hud/server`, `mobile`, `app`, `claude-siempre`, `vigia` | `~/jarvis-hud/…` |
| `oido` | `~/.local/share/oido/programa` |
| `recuerdos` | `~/.local/share/recuerdos` |
| `programas/youtuber`, `programas/sesiones-claude` | `~/.local/share/…` |
| `programas/bin` | `~/.local/bin` |
| `periodico` | `~/proyectos/periodico` |
| `systemd` | `~/.config/systemd/user` (sin arrancarlos) |

## 15. Modelos de IA

| Parte | Modelo | Por qué |
|---|---|---|
| Jarvis (Hermes) | Claude Sonnet 5.5 (antes Haiku 5.5 por coste) | Haiku contestaba de memoria y fallaba con conversaciones largas; Sonnet sigue mejor objetivos abiertos. |
| Reserva si falla Anthropic | xAI Grok | Que Jarvis no se quede mudo. |
| Reflejos | Claude Sonnet 5.5, API directa | Pocas instrucciones y pocas herramientas: rápido sin perder criterio. |
| Becario y especialistas | Claude Sonnet 5.5 | Trabajo a fondo. |
| Revisor semanal | Claude Opus 5.5 | Juicio independiente y cuidadoso, una vez por semana. |
| Taller y misiones | Claude Opus 5.5 vía Claude Code (suscripción) | Trabajo largo y autónomo sin coste por token de API; vigilado con `limite-claude`. |
| Piloto rápido | Sonnet o Haiku (configurable en `plan.json`) | Decidir en 1-2 s sobre una captura. |
| Periódico | Claude Opus vía Claude Code (suscripción) | Edición larga y verificada; por API sería caro. |
| Voz en tiempo real | OpenAI `gpt-live-1` (WebRTC) | Dúplex: reacciona al instante y se deja interrumpir. Solo conversa y delega. |
| Voz de frases fijas y vía rápida | OpenAI `gpt-audio-1.5` (reserva `gpt-4o-mini-tts`) | Lee el texto exacto y empieza a sonar en ~1 s. |
| Confirmar «Hey Jarvis» | Groq `whisper-large-v3-turbo` (reserva whisper.cpp local) | Rápido y barato; el local cubre los límites de uso de Groq. |
| Detectar «Hey Jarvis» | Vosk (local en el PC) | Gratis y sin mandar audio continuamente. |
| Oído en directo | Silero VAD, whisper.cpp large-v3-turbo, WeSpeaker (sherpa-onnx), MiniLM multilingüe + regresión logística | Todo local; el juez propio es instantáneo y gratis. |
| Maestro del oído y dudas del juez | Claude Sonnet 5.5 (el maestro, por lotes) | Etiquetar con contexto; la regresión aprende de esas etiquetas. |
| Despedidas | MiniLM + regresión logística (datos de Sonnet) | Instantáneo y local. |
| Recuerdos | MiniLM multilingüe + FTS5 (local) | Sin coste por búsqueda. |
| Datos nocturnos | Claude Sonnet 5.5 (esfuerzo bajo) | Una pasada al día, barata. |
| Vigilantes de correo «importantes» | Claude Haiku 5.5 | Filtrar es sencillo: lo más barato. |
| YouTube | Gemini (`gemini-3.8-flash`) transcribe; Claude Sonnet 5.5 redacta | Gemini «ve» vídeo; Claude redacta mejor. |
| Telegram (notas de voz) | Groq (transcripción, en español) y xAI (voz) | Configurado en Hermes. |
| Búsquedas en X | xAI | Integración de Hermes. |

## 16. Decisiones de diseño y su porqué

- **Un solo cerebro en el servidor.** El PC y el móvil no piensan: así Jarvis es el mismo en todas las vías, las claves no salen del servidor y la app es ligera.
- **La voz delega.** gpt-live es buenísimo conversando, pero no tiene la memoria, las herramientas ni las reglas de Jarvis. Por eso no decide nada: delega en Hermes. Así no hay «dos Jarvis».
- **Reflejos delante, mente completa detrás.** El Jarvis completo carga decenas de miles de tokens y tarda segundos. Una orden directa no lo necesita. Los reflejos son el mismo Jarvis con menos equipaje; si dudan, pasan la petición sin decir nada.
- **Lo que debe pasar siempre, lo garantiza un programa.** El aviso antes de usar el PC, los recuerdos antes de cada respuesta, las reglas del dueño en cada turno o el «cuando pase X» no dependen de que el modelo se acuerde: los hace un gancho o un vigilante.
- **Herramientas cerradas en vez de terminal.** Cada herramienta valida argumentos contra listas cerradas y llama a un programa fijo sin shell. Es más seguro, más barato (menos tokens de razonamiento) y funciona en tareas desatendidas.
- **La IA solo donde aporta.** Vigilantes de correo: el programa decide qué es nuevo, la IA solo juzga importancia. YouTube: el programa hace los pasos, la IA transcribe y redacta. Rutinas: sin IA salvo el paso «jarvis».
- **Instrucciones con objetivos, no recetas.** Las skills explican qué le importa al dueño y por qué. Las reglas vagas no se cumplen; las que se atan a una condición objetiva sí. Los ejemplos de las instrucciones son ejemplos de una clase de cosas, no órdenes literales.
- **Reglas fuera del SOUL.** Como Hermes congela las instrucciones al empezar cada conversación, las reglas nuevas van a un cuaderno que se inyecta en cada turno: valen al momento.
- **El juez aprende solo.** Etiquetar frases a mano no escala. Un modelo grande etiqueta de noche (barato, por lotes) y un modelo pequeño aprende de ello y decide en directo gratis. El modo sombra deja probarlo sin riesgo.
- **Ahorro en la voz.** La app cuelga tras silencio y aparca la voz mientras Jarvis trabaja, porque la voz en tiempo real cobra por segundo de línea abierta.
- **Sin sudo.** Todo corre como servicios de usuario y escucha en 127.0.0.1. Lo que necesita privilegios (paquetes del sistema, cortafuegos) queda fuera de Jarvis.

## 17. Seguridad

- **Claves** solo en el servidor (`~/.hermes/.env`, `~/.config/jarvis-apps/`, con permisos 600/700). El PC recibe respuestas SDP, fichas de corta duración o el Client ID, nunca secretos.
- **Puertos** solo en `127.0.0.1`. El PC entra por túnel SSH (clave SSH + contraseña del puente). El móvil entra por `tailscale serve` con lista de cuentas permitidas y una cabecera propia contra peticiones de webs ajenas.
- **Manos** sin PowerShell, registro, archivos ni procesos; solo en `127.0.0.1` del PC, con contraseña; el dueño recupera el control moviendo el ratón.
- **Acciones delicadas** con confirmación explícita (`confirmado=true` tras preguntar). Los atajos que cierran ventanas no se mandan sueltos.
- **Voz ajena**: si la frase de un encargo no la ha dicho el dueño (huella de voz), se bloquea cualquier acción sobre el PC.
- **El CEO** solo puede escribir en su carpeta; el programador no lee los archivos de Jarvis ni despliega sin permiso.
- **Correo**: los vigilantes solo leen; una cuenta puede ser de solo lectura; enviar a terceros pide confirmación.
- **Mapa de documentos**: nunca lista, lee ni descarga secretos (`.env`, llaves, tokens…).

## 18. Costes

Orientativos; dependen del uso y de los precios de cada proveedor.

- Cada respuesta de Jarvis y cada encargo al equipo es una llamada de pago a la API. El equipo cuesta bastante más que Jarvis solo.
- Voz en tiempo real: unos 3 $ por hora de línea abierta. Por eso la app cuelga tras 45 s de silencio, aparca la voz a los 8 s mientras Jarvis trabaja y limita cada sesión a 20 min.
- Resúmenes de YouTube: ~1,2 $ por hora de vídeo (la mitad por lotes).
- Datos nocturnos de memoria: ~0,02-0,06 $ por día.
- Lo local (recuerdos, juez, Whisper del servidor, rutinas, vigilantes) no tiene coste por uso.
- El periódico, el taller y las misiones gastan la **suscripción** de Claude, no la API; `limite-claude` y los ajustes `limite.*` reparten ese límite.
- El contador de coste interno de Hermes infravalora el gasto real: la referencia es la consola de cada proveedor.
- `hermes/scripts/aviso_saldo.py` avisa si un proveedor se queda sin saldo (evita cientos de reintentos silenciosos).

## 19. Limitaciones conocidas

- La app es solo para **Windows 11**; el servidor, Linux con systemd de usuario.
- Varias piezas tienen datos de ejemplo pensados para el autor (secciones del periódico, cuentas de correo de la skill): hay que adaptarlos.
- El taller y las misiones necesitan Claude Code instalado y con sesión iniciada; sus scripts están en `mantenimiento/taller/` (se instalan en `~/mantenimiento-jarvis/taller/`).
- Las tareas programadas de Hermes (rutinas por horario, informe de trading, cola de YouTuber, índice de archivos, vigilante de salud) hay que registrarlas a mano.
- En Telegram, los cambios de instrucciones no se notan hasta mandar `/new`.

## Añadido el 24/12/2026

- **Instalador** (`instalar.sh` → `instalador/asistente.py` → `install.sh`): pregunta, copia y comprueba. Deja en `~/.hermes/propio/instalacion/` lo que contestaste (sin claves) y la huella de cada archivo, para actualizar y quitar sin tocar lo tuyo.
- **Actualizador** (`instalador/actualizar.py`, `jarvis-actualizar.timer`): baja solo la etiqueta `vX.Y.Z` más nueva, comprueba su firma SSH con `instalador/firmantes` (la copia ya instalada, no la descargada), que el nombre firmado y el archivo `VERSION` coincidan y que sea posterior a la que hay. Guarda una copia, instala con `asistente.py --aplicar`, comprueba los servicios y, si algo falla o se corta, vuelve atrás. Estado y copias, en `~/.local/share/jarvis-actualizar/`.
- **Puertos** (`programas/agentes/puertos.py`): cada usuario de la máquina tiene los suyos en `~/.config/jarvis/puertos.env`, y todo lee de ahí. Quien escucha en `127.0.0.1` pide contraseña (puente, API de Hermes) o comprueba en el núcleo de Linux que quien llama es el mismo usuario (recuerdos y web del móvil). Whisper va por un archivo de tu carpeta (`whisper.sock`).
- **Agentes** (`programas/agentes/`, complemento `agentes`): `motores.py` habla con Claude Code, Codex o Gemini CLI; `agentes.py` lleva cada agente (carpeta, instrucciones, memoria, conversación, horario) con systemd; `ia_api.py` traduce las llamadas cortas a Anthropic, OpenAI o Gemini. A los motores se les quitan las claves de API del entorno para que usen la sesión de la persona. Nunca se usan los modos que se saltan los permisos.
- **Bienvenida** (complemento `bienvenida`, skill `primer-encuentro`): mientras `~/.hermes/propio/bienvenida-pendiente` exista, cada respuesta lleva delante el objetivo y lo que ya se sabe. El perfil acaba en `SOUL.md`.
- **Modo suscripción de Claude** (`modo-claude/`): sin Hermes. `jarvis-claude` mantiene abierto el Claude Code oficial, sin modificar, con la sesión de la persona y el canal oficial de Telegram. Jarvis no lee ni copia esa sesión, y en Hermes se pone `auth.adopt_external_logins: false` para que tampoco la use.
- **Chat escrito** (`hud/app/renderer/chat.js`, `hud/server/chat_escrito.py`): el puente dice si hay voz (sí o no) en `/health`. Sin voz, la app y la web del móvil enseñan el chat. Con Hermes va por la misma API que la voz, en conversaciones `chat-…` que el hilo común une con Telegram; en el modo suscripción escribe en la conversación de Claude Code que ya está abierta.
- **Freno de las manos** (`programas/agentes/freno_manos.py`): decide con el último `Snapshot` si una acción pasa, pide el sí o es de la persona, y tapa las claves. En Hermes lo aplica el complemento `freno-manos` (aprobación de Hermes); en el modo suscripción, un gancho `PreToolUse` de Claude Code (su propia petición de permiso) y `manos_proxy.py`, que conecta con Windows-MCP sin enseñar la contraseña y con las mismas herramientas excluidas.
