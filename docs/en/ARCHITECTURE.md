# How Jarvis works inside

This document explains Jarvis's parts, how they connect, what each plugin, program and service does (with its path in the repository), which AI models each part uses and why it was designed this way. It is the technical part, but it tries to be understandable without reading the code.

> The code, comments and instructions are written in Spanish. File and tool names are kept as they are; a short translation is given where it helps.

To see what it can do, read [FEATURES.md](FEATURES.md). To install it, see [INSTALL.md](INSTALL.md).

## Contents

1. [Guiding principle](#1-guiding-principle)
2. [Overview](#2-overview)
3. [The engine: Hermes Agent](#3-the-engine-hermes-agent)
4. [Entry channels](#4-entry-channels)
5. [One Jarvis across every channel](#5-one-jarvis-across-every-channel)
6. [Memory](#6-memory)
7. [Hearing and the voice judge](#7-hearing-and-the-voice-judge)
8. [PC control](#8-pc-control)
9. [Future tasks and watchers](#9-future-tasks-and-watchers)
10. [Self-tuning: rules, settings, own tools, workshop and missions](#10-self-tuning-rules-settings-own-tools-workshop-and-missions)
11. [The team of specialists](#11-the-team-of-specialists)
12. [Fixed programs](#12-fixed-programs)
13. [The Jarvis HUD app](#13-the-jarvis-hud-app)
14. [Catalogue by folder](#14-catalogue-by-folder)
15. [AI models](#15-ai-models)
16. [Design decisions and why](#16-design-decisions-and-why)
17. [Security](#17-security)
18. [Costs](#18-costs)
19. [Known limitations](#19-known-limitations)

---

## 1. Guiding principle

Jarvis aims to be **one omnipresent, self-taught and independent AI**, not a set of "recipes" glued together.

- **Omnipresent.** Jarvis is a single assistant across all its channels: voice on the PC (HUD app), voice on the phone and Telegram. What is said on one channel is known on the others, and what one channel does is not repeated by another. Anything designed for one channel is thought through for all of them.
- **Self-taught and independent.** Its instructions (SOUL.md, skills, tool descriptions) explain **goals and what matters to the owner**, not rigid steps like "ALWAYS do X and reply Y". Jarvis interprets and decides. If it lacks a tool, it builds one; if a goal is long, it launches a mission.
- **Fixed programs where no thinking is needed.** What is always the same is done by a deterministic program, and the AI only steps in where it adds value. This is the **closed tool** pattern: a plugin registers a tool with `ctx.register_tool`, validates the arguments against a closed list and calls a fixed program **without a shell**. It saves tokens, is more reliable and does not replace Jarvis's judgement: Jarvis decides when and how to use it.

## 2. Overview

```mermaid
flowchart LR
  subgraph PC["Owner's PC (Windows 11)"]
    HUD["Jarvis HUD app<br/>(Electron)"]
    WAKE["Vosk: 'Hey Jarvis'"]
    PCJS["pc.js: closed commands<br/>(fixed PowerShell)"]
    MCP["Windows-MCP<br/>'hands'"]
  end
  MOV["Phone<br/>(hud/mobile web)"]
  TG["Telegram"]

  subgraph SRV["Linux server (user without sudo)"]
    BR["Bridge bridge.py<br/>127.0.0.1 (PC)<br/>127.0.0.1 (phone)"]
    REF["Reflexes<br/>reflejos.py"]
    GW["Hermes gateway<br/>Telegram + API server 127.0.0.1"]
    PLG["Jarvis plugins<br/>hermes/plugins/*"]
    REC["Memories<br/>127.0.0.1"]
    OIDO["Hearing / judge<br/>oido/directo.py"]
    WH["whisper.cpp<br/>whisper.sock"]
    MIN["jarvis-cada-minuto<br/>(no AI)"]
    KB["Kanban board<br/>CEO + specialists"]
    PROG["Fixed programs<br/>youtuber, sesiones-claude,<br/>newspaper, mercado…"]
    CMD[("~/.cache/jarvis-docs/<br/>comandos-app.jsonl")]
  end

  OAI["OpenAI<br/>gpt-live (voice)"]
  ANT["Anthropic<br/>Claude"]

  HUD -- "SSH tunnel -L" --> BR
  BR -- "SSH tunnel -R (2nd)" --> MCP
  MOV -- "tailscale serve" --> BR
  TG <--> GW
  HUD <-. "WebRTC (voice)" .-> OAI
  BR -- "opens the session<br/>(key never leaves)" --> OAI
  BR --> REF
  REF -- "if thinking is needed" --> GW
  BR -- "voice requests" --> GW
  GW --> PLG
  GW <--> ANT
  PLG --> REC
  PLG --> CMD
  CMD -- "app polls every 2 s" --> HUD
  HUD --> PCJS
  HUD -- "phrases" --> BR --> OIDO --> WH
  MIN --> GW
  GW <--> KB
  PLG --> PROG
```

In short: **all the thinking happens on the server**. The PC and the phone are "terminals" that listen, speak and run closed commands. The real-time voice (OpenAI) only converses and **delegates all thinking** to Jarvis (Hermes) through the bridge.

## 3. The engine: Hermes Agent

Jarvis runs on [Hermes Agent](https://hermes-agent.nousresearch.com) (Nous Research), installed in `~/.hermes/`. Hermes provides the agent loop, the basic tools (terminal, files, web, vision, `delegate_task`, `session_search`, memory, scheduled tasks), skills, profiles, the Kanban board and the **gateway**.

- **Gateway** (`systemd/hermes-gateway.service`, a user service): serves **Telegram** and a **local API server** (`127.0.0.1`) used by the voice. Each voice request is a `jarvis-hud-*` session on the API server.
- **Instructions**: `~/.hermes/SOUL.md` (personality and goals; the installer drops a template), Jarvis's own skills in `hermes/skills/jarvis/*` and each tool's description.
- **Frozen instructions**: Hermes stores the instructions when each conversation **starts**. On Telegram you must send `/new` for changes to SOUL.md or skills to apply. That is why rules the owner gives by talking do not go into SOUL.md but into a notebook injected on every turn (see [section 10](#10-self-tuning-rules-settings-own-tools-workshop-and-missions)).
- **Hooks** used by the plugins: mainly `pre_llm_call` (add context to the user's message before each reply) and `pre_tool_call` (check, block or request approval before a tool runs); `hilo-comun` also uses `post_llm_call`, `post_tool_call`, `pre_command` and `pre_gateway_dispatch`.

### Jarvis's own skills (`hermes/skills/jarvis/`)

| Skill | Purpose |
|---|---|
| `control-del-pc` (PC control) | General rules for opening, finding, closing and moving things on the PC (check first whether it is already open, verify the result before saying "done"). The reflexes read the same section. |
| `usar-el-pc-como-una-persona` (use the PC like a person) | How to use the "hands" (Windows-MCP) quickly: shortcuts before clicks, `Snapshot` before screenshots. |
| `crear-mis-herramientas` (build my tools) | The cycle for creating or fixing an own tool: understand the class of thing asked for, check whether it exists, do it now, turn it into a tool, test, measure. |
| `misiones-largas` (long missions) | How to handle a long goal (launch a mission) and the method the mission follows. |
| `rutinas-de-jarvis` (routines) | Routine engine details that shape how steps are designed. |
| `equipo-ceo-y-becario` (team, CEO and intern) | When Jarvis does it, when the intern does and when the CEO does; how to order work and report results. |
| `memoria-de-jarvis` (memory) | How its memory works (memories, nightly facts, MEMORY.md/USER.md, action log) and when to enlarge it. |
| `cuentas-de-correo` (email accounts) | The email accounts, which one is read-only and how to give dates in local time. |
| `permisos-y-autorizaciones` (permissions) | What to do when a permission is missing (Google, Spotify…): prepare the link and send it on Telegram. |
| `resumenes-de-youtube` (YouTube summaries) | How to offer the two price options and what to report when ordering. |
| `trading-y-mauricio` (trading and Mauricio) | How to answer about the market report and how it relates to Mauricio. |
| `mapa-de-archivos` (file map) | Where everything is on the server and how to search without crawling whole folders. |
| `moonsweepers` | Example of a skill learned by a mission while playing a specific game. |

## 4. Entry channels

### Telegram

The Hermes gateway receives messages and voice notes (transcription with Groq in Spanish, `stt.groq.language: es`; spoken replies with xAI). Hermes only serves the users allowed in its configuration.

### Voice on the PC

1. **"Hey Jarvis" on the PC** (`hud/app/renderer/wake.js`): Vosk, local and free, with a closed grammar spots a possible "jarvis". Only that clip (~2 s) is sent to the bridge, which **confirms** it with Whisper (Groq `whisper-large-v3-turbo`; if Groq fails or rate-limits, the server's own whisper.cpp).
2. **Voice session** (`hud/app/renderer/live.js`): the app asks the bridge to open a **gpt-live** session (OpenAI, full-duplex real time over WebRTC). The OpenAI key **never leaves the server**: the PC only gets the SDP answer.
3. **Delegation**: the voice converses, but anything that requires thinking or acting is **delegated** to the bridge (`POST /ask-stream`). The bridge first hands it to the **reflexes** and, if it is not a direct command, to the full Jarvis through the Hermes API server.
4. **Reflexes** (`hud/server/reflejos.py`): the fast part of the same Jarvis. A Claude call with short instructions and only the direct-command tools (`pc`, `ajuste`, `regla`, `mision`, own tools and one web search). It handles commands like "open Spotify" in 1-2 s. When in doubt it calls `pasar_a_jarvis` ("hand over to Jarvis") and the request goes to the full Jarvis (~69,000 tokens of instructions and tools, median 6 s). It uses the **same** rules, the **same** PC notice and the **same** tools (imported from the plugin, not copied).
5. **Parked voice**: if Jarvis is working and nobody speaks for `parkAfterSeconds` (8 s), the app **hangs up the voice** (gpt-live bills even in silence); when the answer arrives, it reopens the voice without greeting and says it. After `idleCloseSeconds` (45 s) of silence it hangs up completely.
6. **Alternative fast path** (setting `voz.modo = rapida`): instead of live voice, individual phrases are transcribed and the reply is spoken with `gpt-audio-1.5` in chunks (fallback: `gpt-4o-mini-tts`). Cheaper and slower.

The app reaches the bridge through an **SSH tunnel** (`-L 127.0.0.1:18770 → server 127.0.0.1:<JARVIS_HUD_PORT>`); the bridge also requires a password (`hud_token`, mode 600) that the app reads over SSH and that never reaches the UI.

### Voice on the phone

`hud/mobile/` is the same interface (it reuses `hud.js`) with its own implementation of the `window.jarvis` API (`jarvis-api.js`). The bridge serves it on `127.0.0.1` and it is published **only on the private network** with `tailscale serve`. Identity comes from Tailscale (the `Tailscale-User-Login` header) and only the accounts in `hud/server/mobile_allowed` are accepted. The phone has no "Hey Jarvis" and no PC control of its own, but it can follow a mission live (`mision.html`, served by `hud/server/mision_web.py`).

## 5. One Jarvis across every channel

Hermes does not let two channels share a conversation. Jarvis solves this with three pieces:

- **`hermes/plugins/hilo-comun/`** ("common thread", `pre_llm_call`): before each reply on a channel, it adds what was said on the **other** channels since last time (owner and Jarvis messages, without tool calls), reading `~/.hermes/state.db` read-only. Voice also sees its own previous calls (each "Hey Jarvis" opens a new session). Limits: 60 messages and 20,000 characters per turn. It provides the `nueva_conversacion` tool (like `/new`, but on every channel at once).
- **Shared action log** (`hermes/plugins/hilo-comun/registro.py`, database `~/.hermes/acciones/registro.db`): every action with effects (sending, ordering, alerting, creating tasks) is recorded with who, which channel, status and result. A `pre_tool_call` guard **stops another channel from repeating the same action** while it is running or in the following 10 minutes. The `registro_acciones` tool answers "have you already sent it?" with data.
- **`hermes/plugins/voz-telegram/`** (`pre_llm_call`): if there was recent voice activity, Telegram stays quiet about what belongs to the voice (replies `NO_REPLY`, allowed with `allow_silence` in the chat's configuration); the voice sees what the owner has just written on Telegram.

In addition, `hermes/scripts/filtro_tablero.py` redirects notifications for tasks ordered by voice to Telegram (Hermes notifies only on the channel where the task was ordered, and if the voice is closed the notification would be lost).

## 6. Memory

| Layer | Piece | How it works | Cost |
|---|---|---|---|
| Automatic memories | `recuerdos/recuerdos.py` (service `jarvis-recuerdos`, `127.0.0.1`) + plugin `hermes/plugins/recuerdos/` | Local index of everything said (Telegram, voice and calls), in chunks of a few sentences. Two searches at once: by **meaning** (multilingual MiniLM, 384 dimensions, cosine) and by **words** (SQLite FTS5, BM25). Before each reply the plugin adds 3-4 relevant fragments. If the service does not answer within 2.5 s, the turn continues without memories. | Free (local) |
| Stable facts | `recuerdos/datos.py` (nightly, 4:40) | Claude Sonnet reads the day's conversations and records facts that will stay true (things, people, projects, preferences) in `~/.local/share/recuerdos/datos.jsonl`; the index treats them as priority memories. | ~0.02-0.06 USD/day |
| Permanent notes | `~/.hermes/memories/MEMORY.md` and `USER.md` (Hermes) | The essentials always in front of it. Capped in characters because they go into every message. | Tokens on every message |
| Owner's rules | `~/.hermes/propio/reglas.json` (plugin `autoajuste`) | See [section 10](#10-self-tuning-rules-settings-own-tools-workshop-and-missions). | Tokens on every message |
| What it has done | Shared action log | See [section 5](#5-one-jarvis-across-every-channel). | Free |
| Long-term cloud memory | Honcho (optional, part of Hermes) | Hermes's own integration. | Depends on Honcho |

Why: Jarvis used to have to **remember** to search its memory, and often did not. Now a program decides, not the model's good will.

## 7. Hearing and the voice judge

Goal: let Jarvis know **whether a phrase was meant for it** without relying only on "Hey Jarvis", and not react to videos, games or other people.

```mermaid
flowchart LR
  A["App: splits what it hears<br/>into phrases (recorder.js)"] --> B["Bridge: /oido/frase"]
  B --> C["Silero VAD<br/>is there speech?"]
  C --> D["whisper.cpp large-v3-turbo<br/>(GPU, whisper.sock)"]
  D --> E["Voiceprint<br/>(WeSpeaker, sherpa-onnx)<br/>is it the owner?"]
  E --> F["Judge: logistic regression<br/>on MiniLM + cues"]
  F -- "uncertain (0.5-0.9)" --> G["Claude Sonnet<br/>second opinion"]
  F --> H["Decision → app<br/>opens, ignores or hangs up"]
  G --> H
```

| Piece | Path | What it does |
|---|---|---|
| Recorder | `hud/app/renderer/recorder.js` | Records the microphone in 1-minute chunks (only those with speech) with "marks" of what was happening, and sends each phrase as soon as the owner stops talking, with 2 s of preceding audio. No AI on the PC: it only measures volume. |
| Live judge | `oido/directo.py` (`jarvis-oido-directo.service`) | VAD → Whisper → cues (voice open, Jarvis speaking, "Hey Jarvis", voiceprint, volume, duration, whether it names Jarvis…) → judge. Uncertain cases go to Claude Sonnet. The app reads the decisions (`GET /oido/decisiones`) and acts: open the voice when spoken to, do not open it if Jarvis is only mentioned, hang up after a goodbye. |
| Local Whisper | `systemd/jarvis-oido-whisper.service` | whisper.cpp with `ggml-large-v3-turbo-q8_0` on the GPU (Vulkan), only on `whisper.sock`. Also the fallback for confirming "Hey Jarvis". |
| Processing | `oido/procesar.py` | Runs recordings through three ready-made models: Silero VAD, Whisper and WeSpeaker (256-number voiceprint). |
| Night teacher | `oido/noche.py` (4:00) | Processes what is pending and sends new phrases to **Claude Sonnet in batch** (half price) to label each one: was it meant for Jarvis? |
| Judge | `oido/juez.py` | Trained on those labels: logistic regression on the MiniLM embeddings of the phrase and its context, plus situational cues. Weights stay fixed until the next training. |
| Is it the owner? | `oido/entrenar_quien.py`, `oido/huella.py` | Classifier on the voiceprint trained with the labels (owner vs. videos or other people); average reference voiceprint. |
| Goodbyes | `oido/despedida.py`, `oido/despedidas_datos.py` | Another small model (MiniLM + logistic regression) that detects whether the owner is saying goodbye; examples generated and labelled by Sonnet. |
| Shadow mode | `oido/sombra.py` (`jarvis-oido-sombra.service`) | Judges the recorded minutes and **logs what it would have done, without acting**. Used to test a new judge before giving it control. |
| Benchmarks | `oido/medir.py` | Measures the speed of the hearing models on the CPU. |

The `oido.sonido_pc` setting lets the app measure what the PC itself is playing, to tell a phrase from a video apart from a phrase from the owner. If the phrase behind a request was not said by the owner, the PC notice (`autoajuste`) **blocks** any action on the PC.

## 8. PC control

### Level 1: closed commands

```mermaid
sequenceDiagram
  participant J as Jarvis (Hermes)
  participant P as pc-control
  participant F as comandos-app.jsonl
  participant B as Bridge
  participant A as HUD app (pc.js)
  J->>P: pc(accion="abrir_app", nombre="Spotify")
  P->>P: validates against the closed list
  P->>F: writes the command with an id
  A->>B: GET /app/comandos (every 2 s)
  B-->>A: new commands
  A->>A: runs it (fixed PowerShell, no free-form commands)
  A->>B: POST /app/resultado
  B->>P: resultados/<id>.json
  P-->>J: ok / ERROR (waits up to 25 s)
```

- **`hermes/plugins/pc-control/`**: the `pc` tool with more than 40 actions (open, windows, tabs, type, shortcuts, volume, Spotify, Discord, files, PC status, shut down, look at the screen, games…). It validates every argument; delicate actions (close, shut down, install or uninstall) require `confirmado=true`, and closing shortcuts (Alt+F4, Ctrl+W, Ctrl+Q) cannot be sent on their own. It logs the timing of each command to measure speed.
- **`hud/app/pc.js`**: runs on Windows with a **fixed** PowerShell script written to the temp folder at startup. Commands run one at a time, in order of arrival.
- **What goes through the server** (works even if the PC is off, or does not need the app): Spotify (`hud/server/spotify.py`, official API), play time, recommendations and deals (`hud/server/juegos.py`). Discord uses its official local connection (RPC) from the app (`hud/app/discord.js`), but the Discord app **secret** stays on the server (`hud/server/discord_app.py`), which exchanges and refreshes the tokens.

### Level 2: the "hands" (Windows-MCP)

`hud/app/manos.js` starts **Windows-MCP** on the PC, only on `127.0.0.1`, with a password (provided by the server) and **without** the dangerous tools: `PowerShell, Registry, FileSystem, Process, Scrape, Notification`. Jarvis reaches it through a **second reverse SSH tunnel** (`-R`), separate from the main one: if it failed, Jarvis's connection would not drop. Its tools show up in Hermes as `mcp__windows__*`.

### Notice before using the PC

`hermes/plugins/autoajuste/` hooks a `pre_tool_call` onto `pc` (visible actions) and `mcp__windows__*`: before the first action it shows a notice on screen and, if the request came by voice, says it. Modes (`aviso_pc.modo`): `avisar` (warn), `avisar_y_esperar` (warn and wait, default, 2 s to say "no") or `preguntar` (ask; goes through Hermes's approval gate). A notice is valid for a few minutes (`aviso_pc.cada_min`) so it does not repeat. **The program does it; it does not depend on Jarvis remembering.**

## 9. Future tasks and watchers

Jarvis does not exist between messages. Every "when X happens, do Y" is written down and an **AI-free** watcher wakes it up.

- **`systemd/jarvis-cada-minuto.timer`** runs `hermes/scripts/cada_minuto.py` every minute, one light process with a lock per part:
  - `vigilar_pendientes.py`: checks the conditions in `~/.hermes/pendientes/*.json` (time, Gmail email, board task, YouTube summary, file). When met, it wakes Jarvis (`hermes chat --oneshot`) with the task and sends its reply to Telegram. It alerts if a task expires.
  - `vigilar_correo.py`: the email watchers. The program decides **what is new** (a list of seen emails, not the AI's memory); the AI (Claude Haiku) only judges importance in "important" mode. It never marks, moves or deletes.
  - `filtro_tablero.py`: removes notifications for the CEO's intermediate subtasks (and restores them if one gets blocked asking for something) and forwards notifications for voice-ordered tasks to Telegram.
  - `aviso_saldo.py`: one alert when a provider (Anthropic, xAI) runs out of credit and another when it recovers.
- These used to be Hermes scheduled tasks that started the whole of Hermes every minute; now it is a systemd timer.
- Plugins: `hermes/plugins/pendientes/` (tool `pendiente`) and `hermes/plugins/vigilantes-correo/` (tool `vigilante_correo`, with a `probar` action to see which recent emails match a filter before creating it).
- **Routines** (`hermes/plugins/rutinas/`, engine `motor.py`): small programs the owner creates by talking, run **without AI** from a phrase (a `pre_llm_call` hook launches it immediately, without waiting for the model), on a schedule (`motor.py tic`, every minute as a scheduled task) or from a PC event (the app calls `/app/evento`).

## 10. Self-tuning: rules, settings, own tools, workshop and missions

All in `hermes/plugins/autoajuste/` ("self-tuning"):

| Tool | What it does | Where it stores data |
|---|---|---|
| `regla` (rule) | Notebook of rules the owner gives by talking. Injected into **every** reply (`pre_llm_call`), by voice and on Telegram, without MEMORY.md's cap and without waiting for `/new`. | `~/.hermes/propio/reglas.json` |
| `ajuste` (setting) | Changes values read by its **programs**, each with a type, limits and explanation in the `AJUSTES` table (PC notice, `voz.modo`, `oido.sonido_pc`, `reflejos.activo`, subscription usage caps, game thresholds…). Not outside the limits. | `~/.hermes/propio/ajustes.json`, `~/.hermes/juegos/config.json` |
| `mis_herramientas` (my tools) | Lists, runs and tests its **own tools**: one `.py` per tool in `~/.hermes/propio/herramientas/` with `SCHEMA` and `handle(args)`. Loaded on every use, so new ones work immediately. Included examples: `tiempo.py` (weather, Open-Meteo) and `cripto.py` (CoinGecko). | `hermes/propio/herramientas/` |
| `programar` (program) | **Workshop**: launches a programmer (Claude Code) in the background (`systemd-run`, at most 2 at once) for big changes; reports when done. | `~/mantenimiento-jarvis/taller/encargos/` |
| `mision` (mission) | **Long missions**: an agent that works separately (Claude Code with Opus, Claude subscription) until it meets a goal, with `diario.md` (log) and `aprendido.md` (learned), notes from the owner while running, and inheritance of what the previous mission learned. One at a time. | `~/.hermes/propio/misiones/` |
| `decir_al_dueno` (tell the owner) | Says something on its own initiative: by voice if the app is open, otherwise on Telegram. | — |

Support pieces in `hermes/propio/bin/`:

- `jarvis-h`: Jarvis's tools from the terminal, so the workshop and missions (which run in Claude Code) use the same tools.
- `piloto-rapido` (fast pilot): for real-time screen tasks. The "big mind" plans and supervises; this program watches a screen region (no AI), captures only that region, decides with a fast model (~1-2 s), clicks and **checks** that the click registered.
- `limite-claude`: measures Claude subscription usage; the workshop, missions and newspaper ask here before spending (caps in the `limite.*` settings).
- `ver-mision`: shows what a mission thinks, says and does, in plain form.

## 11. The team of specialists

- **Hermes profiles** in `hermes/profiles/<profile>/SOUL.md`. Each profile is an agent with its own instructions, memory and tools; invoked with `hermes -p <profile>` (shortcuts in `programas/bin/<profile>`).
- **CEO** (`ceo`): receives Jarvis's requests through the Hermes **Kanban board**, picks specialists, sets the bar and decides whether something is ready. It does not write the deliverables itself: it directs. A hook (`hermes/agent-hooks/ceo-solo-su-carpeta.py`, `pre_tool_call` on `write_file`/`patch`) only lets it write in `~/proyectos/<project>/ceo/`.
- **Specialists**: `investigador` (researcher), `periodista` (journalist), `economista` (economist), `marketing`, `programador` (programmer), `disenador` (designer), `abogado` (lawyer). They share a common block of rules ("the owner decides", the owner's literal words in `~/proyectos/<project>/peticiones/`) and each one works in its own project folder.
- **Closed tools per profile**: the designer has `html_a_pdf` (`hermes/profiles/disenador/plugins/html-pdf/` → `hermes/scripts/html_a_pdf.py`, headless chromium + pypdfium2) because it has no terminal; the economist and Mauricio have `mercado` (read-only data from Alpaca, EODHD, Binance, FRED and Finnhub, via `programas/bin/mercado`), which works in unattended tasks without opening the terminal.
- **Intern** ("becario"): a sub-agent (Hermes `delegate_task`) on Sonnet for careful work in the moment.

### Trading team

| Piece | When | What it does |
|---|---|---|
| `programas/bin/explorador` via `hermes/scripts/explorador_diario.py` | Mon-Fri 7:10 | Finds candidates without AI. |
| `hermes/scripts/informe_trading_crear.py` | Mon-Fri 7:30 | Creates the report task for the economist. |
| `economista` (+ `periodista`) | Mon-Fri | Writes the report with real data. |
| `hermes/scripts/informe_trading_enviar.py` | Mon-Fri from 8:15 | Sends the report on Telegram; warns if late. |
| `hermes/scripts/vigilar_alertas.py` | Every 5 min | Checks market alerts (`mercado alerta revisar`). |
| `hermes/scripts/informe_trading_marcador.py` | Friday 22:30 | Weekly scoreboard with real prices. |
| `hermes/scripts/revision_trading_a.py` / `_b.py` / `_enviar.py` + `programas/bin/revision-trading` | Friday night → Saturday | The **reviewer** (Opus) first judges the reasoning **blind** (phase A), then with results (phase B); the summary arrives on Saturday. |
| `mauricio` (profile + `plugins/mauricio`, `programas/bin/mauricio`) | When the owner writes to it | Trading assistant with its own bot; AI-free trade log (imports the broker's PDF, rebuilds trades). |

These scheduled jobs are Hermes tasks (`hermes cron`) or user cron entries; the repository ships the programs but does not register them.

### 3D office

`hud/app/renderer/office3d.js` and `office-app.js` draw an office (Three.js) where each agent appears at its desk, in meetings or with a raised hand according to its real state (`hud/server/oficina.py`: Hermes board, trainee and your agents; with a Claude subscription, just your agents and reminders). It costs no tokens. `salamercados3d.js` adds the trading room (the figures on its screens are decorative).

## 12. Fixed programs

| Program | Path | What it does | AI |
|---|---|---|---|
| youtuber | `programas/youtuber/youtuber.py`, `md_a_html.py`, `plantilla.html`; plugin `hermes/plugins/youtuber/`; queue `hermes/scripts/youtuber_cola.py` | Reads the video or playlist, Gemini transcribes in 5-minute segments, Claude Sonnet writes the guide, explained and detailed summaries, builds a PDF from the template and sends it on Telegram. Normal or batch mode. | Only for transcribing and writing |
| sesiones-claude | `programas/sesiones-claude/sesiones.py`; plugin `hermes/plugins/sesiones-claude/` | Lists the server's Claude Code chats, reads their replies and writes to them through their official inbox (or by typing into their tmux); if they are slow, a separate process alerts on Telegram. | No |
| Document map | `hud/server/documentos.py`; plugin `hermes/plugins/mapa-documentos/` | Index of Jarvis, your agents, each folder in `~/proyectos` and your documents: built automatically, and shown in the app in 3D or 2D; never shows secrets or program folders. Saving from the app makes a `.bak` copy and records it in the shared log. | No |
| Newspaper | `periodico/` (`CLAUDE.md`, `SECCIONES.md`, `herramientas/editar`, `maquetar.py`, `imagen`, `periodico.css`); `systemd/periodico.timer` (5:30) | Claude Code (Opus, subscription) writes the edition following `CLAUDE.md`; `maquetar.py` checks sources, sections and repeats and builds the PDF. Respects the subscription's usage limits. | Writing |
| File index | `hermes/scripts/mapa_indice.py` | Generates `~/.hermes/MAPA-INDICE.md` every hour so Jarvis can `grep` instead of crawling folders. | No |
| Health watcher | `programas/bin/vigilante-salud.py` (cron, every 10 min) | Checks Jarvis, Mauricio, Claude sessions, Google, keys, disk, memory, tasks and services; alerts only when something turns bad (after 2 checks) and when it is fixed. | No |
| Lookout | `hud/vigia/vigia.sh` (`systemd/vigia.service`) | Logs memory and processes every 30 s to diagnose crashes. | No |
| Claude always on | `hud/claude-siempre/bucle.sh`, `bucle-general.sh` (`systemd/claude-tmux.service`) | Keeps Claude Code chats alive in tmux, always resuming the same conversation. | — |
| Utilities | `programas/bin/pdftexto`, `pdfimagen`, `voz-activa` | Text and images from a PDF; whether the owner is currently talking by voice (to avoid restarting mid-call). | No |
| App keys | `herramientas/poner-claves-apps.sh` | Stores the Spotify or Discord Client ID/Secret without displaying them. | No |

## 13. The Jarvis HUD app

Electron 33 for Windows (`hud/app/`, version in `package.json`). Dependencies: `three` (3D graphics) and `vosk-browser` (local "Hey Jarvis" detection).

| File | What it does |
|---|---|
| `main.js` | Main process: floating window, SSH tunnel, bridge password, calls to the bridge, PC command queue. |
| `actualizador.js`, `carga/` | Switching app versions: download, progress screen (a second process while the app is closed), the PowerShell script that swaps the folders, and rollback. |
| `fallos.js` | Records app failures on the server, technical data only. |
| `preload.js` | Safe bridge between the UI and the main process (exposes only specific functions). |
| `pc.js` | PC commands (level 1), with fixed PowerShell; game gestures with `SendInput`. |
| `ligero.js` | Start-up: whether the app closed properly (if not, safe mode) and whether the graphics card can handle the full look. |
| `manos.js` | Starts and watches Windows-MCP and the second tunnel. |
| `manos_puerta.js` | Gate in front of Windows-MCP: warns before acting and makes it let go of the mouse and keyboard after every action. Without it, Windows-MCP 0.9.1 holds them with no time limit. |
| `discord.js` | Discord over local RPC. |
| `renderer/hud.js` | UI logic: states, "Hey Jarvis", conversation, requests, parked voice, hanging up. |
| `renderer/live.js` | Real-time voice over WebRTC (adapted from the Hermes Desktop voice client). |
| `renderer/wake.js` | "Hey Jarvis" detection with Vosk and a recogniser watchdog. |
| `renderer/recorder.js` | Recorder for the hearing system. |
| `renderer/core.js`, `core3d.js`, `nucleo.js` | The animated core (2D, 3D and GPU particles). |
| `renderer/hud-paneles.js` | Tabs inside/outside, big mode and PC figures. |
| `renderer/mapa3d.js`, `mapa.html` | 3D document map. |
| `renderer/chats.js`, `chats.html` | Claude Code chats window. |
| `renderer/capacidades.js`, `capacidades.html` | "What I can do": generated by the server (`hud/server/capacidades.py`), which reads the plugins' `SCHEMA` and `EJEMPLOS` with `ast`, without running them. It never goes out of date. |
| `renderer/office3d.js`, `office-app.js`, `figura3d.js`, `salamercados3d.js`, `office.html` | 3D office. |
| `renderer/mapa2d.js`, `oficina2d.js` | The map and office of the light look: the same data and commands, without WebGL, drawing only when something changes. |
| `renderer/fly3d.js`, `flymap.js`, `mosca-simple.js` | The fly in the 3D office: its body, what it learns about the place and the rules it decides with. |
| `renderer/sounds.js` | Sounds synthesised with Web Audio. |
| `fondo/` | Optional integration with an animated wallpaper (Wallpaper Engine). |

## 14. Catalogue by folder

### Hermes plugins (`hermes/plugins/`)

| Plugin | Tools | Hooks | Summary |
|---|---|---|---|
| `hilo-comun` | `nueva_conversacion`, `registro_acciones` | `pre_llm_call`, `post_llm_call`, `pre_tool_call`, `post_tool_call`, `pre_command`, `pre_gateway_dispatch` | Omnipresence and shared action log. |
| `voz-telegram` | — | `pre_llm_call` | Coordinates voice and Telegram when used at the same time. |
| `recuerdos` | — | `pre_llm_call` | Automatic memories from the local index. |
| `autoajuste` | `regla`, `ajuste`, `mis_herramientas`, `programar`, `mision`, `decir_al_dueno` | `pre_llm_call`, `pre_tool_call` | Rules, settings, own tools, workshop, missions and PC notice. |
| `pc-control` | `pc` | — | Closed PC commands. |
| `rutinas` | `rutinas` | `pre_llm_call` | AI-free routines. |
| `pendientes` | `pendiente` | — | Future tasks. |
| `vigilantes-correo` | `vigilante_correo` | — | Email watchers. |
| `youtuber` | `youtuber` | — | YouTube summaries. |
| `sesiones-claude` | `sesiones_claude` | — | Secretary for Claude Code chats. |
| `mapa-documentos` | `mapa_documentos` | — | Document map in the app. |
| `oficina` | `oficina` | — | Customises the app's office: looks, seats, rooms, furniture, signs and the fly. `hud/server/oficina_mia.py` validates it and stores it in `~/.config/jarvis/oficina.json` (data only, with undo history); `oficina-mia.js` and `oficina2d.js` draw it. |
| `actualizar-jarvis` | `actualizar_jarvis` | — | See, find, install or undo Jarvis versions. |

Profile plugins: `hermes/profiles/disenador/plugins/html-pdf`, `hermes/profiles/economista/plugins/mercado`, `hermes/profiles/mauricio/plugins/{mauricio,mercado}`.

### systemd units (`systemd/`, all user units)

| Unit | What it starts | Listens on |
|---|---|---|
| `hermes-gateway.service` | Hermes: Telegram + API server | `127.0.0.1` |
| `jarvis-hud-bridge.service` | `hud/server/bridge.py` with Hermes's Python | `127.0.0.1` (two ports) |
| `jarvis-cada-minuto.timer/.service` | `hermes/scripts/cada_minuto.py` | — |
| `jarvis-recuerdos.service` | `recuerdos/recuerdos.py servidor` | `127.0.0.1` |
| `jarvis-oido-whisper.service` | whisper.cpp on the GPU | `whisper.sock` |
| `jarvis-oido-directo.service` | `oido/directo.py` | — |
| `jarvis-oido-sombra.service` | `oido/sombra.py` | — |
| `periodico.timer/.service` | `periodico/herramientas/editar` at 5:30 | — |
| `claude-tmux.service` | Always-on Claude Code chat in tmux | — |
| `vigia.service` | `hud/vigia/vigia.sh` | — |

Everything listens **only on 127.0.0.1**: from outside you can only get in over SSH or through `tailscale serve`.

### Where each folder ends up after installing

The installer (`install.sh`) replaces the example name "Tony" with yours, `/home/usuario` with your home folder and the time zone, and copies:

| Repository | Installed in |
|---|---|
| `hermes/plugins`, `skills`, `scripts`, `agent-hooks`, `propio` | `~/.hermes/…` |
| `hermes/profiles/<profile>` | `~/.hermes/profiles/<profile>` (if the profile exists) |
| `hud/server`, `mobile`, `app`, `claude-siempre`, `vigia` | `~/jarvis-hud/…` |
| `oido` | `~/.local/share/oido/programa` |
| `recuerdos` | `~/.local/share/recuerdos` |
| `programas/youtuber`, `programas/sesiones-claude` | `~/.local/share/…` |
| `programas/bin` | `~/.local/bin` |
| `periodico` | `~/proyectos/periodico` |
| `systemd` | `~/.config/systemd/user` (not started) |

## 15. AI models

| Part | Model | Why |
|---|---|---|
| Jarvis (Hermes) | Claude Sonnet 5.5 (previously Haiku 5.5, for cost) | Haiku answered from memory and struggled with long conversations; Sonnet follows open-ended goals better. |
| Fallback if Anthropic fails | xAI Grok | So Jarvis never goes silent. |
| Reflexes | Claude Sonnet 5.5, direct API | Few instructions and few tools: fast without losing judgement. |
| Intern and specialists | Claude Sonnet 5.5 | In-depth work. |
| Weekly reviewer | Claude Opus 5.5 | Careful, independent judgement, once a week. |
| Workshop and missions | Claude Opus 5.5 via Claude Code (subscription) | Long autonomous work without per-token API cost; guarded by `limite-claude`. |
| Fast pilot | Sonnet or Haiku (configurable in `plan.json`) | Decide in 1-2 s from a screenshot. |
| Newspaper | Claude Opus via Claude Code (subscription) | Long, fact-checked edition; it would be expensive over the API. |
| Real-time voice | OpenAI `gpt-live-1` (WebRTC) | Full duplex: reacts instantly and can be interrupted. It only converses and delegates. |
| Fixed phrases and fast path | OpenAI `gpt-audio-1.5` (fallback `gpt-4o-mini-tts`) | Reads the exact text and starts playing in ~1 s. |
| Confirm "Hey Jarvis" | Groq `whisper-large-v3-turbo` (fallback local whisper.cpp) | Fast and cheap; the local one covers Groq's rate limits. |
| Detect "Hey Jarvis" | Vosk (local on the PC) | Free, and no continuous audio upload. |
| Live hearing | Silero VAD, whisper.cpp large-v3-turbo, WeSpeaker (sherpa-onnx), multilingual MiniLM + logistic regression | All local; the custom judge is instant and free. |
| Hearing teacher and judge's doubts | Claude Sonnet 5.5 (teacher in batch) | Labels with context; the regression learns from those labels. |
| Goodbyes | MiniLM + logistic regression (data from Sonnet) | Instant and local. |
| Memories | Multilingual MiniLM + FTS5 (local) | No per-search cost. |
| Nightly facts | Claude Sonnet 5.5 (low effort) | One cheap pass a day. |
| "Important" email watchers | Claude Haiku 5.5 | Filtering is simple: cheapest option. |
| YouTube | Gemini (`gemini-3.8-flash`) transcribes; Claude Sonnet 5.5 writes | Gemini "watches" video; Claude writes better. |
| Telegram (voice notes) | Groq (transcription, in Spanish) and xAI (voice) | Configured in Hermes. |
| X searches | xAI | Hermes integration. |

## 16. Design decisions and why

- **One brain, on the server.** The PC and the phone do not think: that keeps Jarvis the same on every channel, keeps keys on the server and keeps the app light.
- **The voice delegates.** gpt-live is excellent at conversation but has none of Jarvis's memory, tools or rules. So it decides nothing: it delegates to Hermes. That way there are never "two Jarvises".
- **Reflexes in front, full mind behind.** The full Jarvis loads tens of thousands of tokens and takes seconds. A direct command does not need that. The reflexes are the same Jarvis with less baggage; when in doubt, they hand the request over silently.
- **What must always happen is guaranteed by a program.** The notice before using the PC, memories before every reply, the owner's rules on every turn and "when X happens" do not depend on the model remembering: a hook or a watcher does them.
- **Closed tools instead of a terminal.** Each tool validates arguments against closed lists and calls a fixed program without a shell. Safer, cheaper (fewer reasoning tokens) and works in unattended tasks.
- **AI only where it adds value.** Email watchers: the program decides what is new, the AI only judges importance. YouTube: the program runs the steps, the AI transcribes and writes. Routines: no AI except the "jarvis" step.
- **Instructions with goals, not recipes.** Skills explain what matters to the owner and why. Vague rules do not get followed; rules tied to an objective condition do. Examples in the instructions illustrate a class of things, they are not literal orders.
- **Rules outside SOUL.md.** Since Hermes freezes the instructions when each conversation starts, new rules go into a notebook injected on every turn: they apply immediately.
- **The judge learns by itself.** Labelling phrases by hand does not scale. A large model labels at night (cheap, in batch) and a small model learns from it and decides live for free. Shadow mode allows testing it without risk.
- **Saving on voice.** The app hangs up after silence and parks the voice while Jarvis works, because real-time voice bills for every second the line is open.
- **No sudo.** Everything runs as user services and listens on 127.0.0.1. Anything needing privileges (system packages, firewall) is outside Jarvis.

## 17. Security

- **Keys** live only on the server (`~/.hermes/.env`, `~/.config/jarvis-apps/`, with 600/700 permissions). The PC receives SDP answers, short-lived tokens or the Client ID, never secrets.
- **Ports** only on `127.0.0.1`. The PC gets in through an SSH tunnel (SSH key + bridge password). The phone gets in through `tailscale serve` with an allow-list of accounts and a custom header against requests from foreign websites.
- **Hands** without PowerShell, registry, files or processes; only on the PC's `127.0.0.1`, with a password; the owner takes control back by moving the mouse.
- **Delicate actions** need explicit confirmation (`confirmado=true` after asking). Window-closing shortcuts are not sent on their own.
- **Someone else's voice**: if the phrase behind a request was not said by the owner (voiceprint), any action on the PC is blocked.
- **The CEO** can only write to its own folder; the programmer does not read Jarvis's files or deploy without permission.
- **Email**: watchers only read; an account can be read-only; sending to third parties requires confirmation.
- **Document map**: never lists, reads or downloads secrets (`.env`, keys, tokens…).

## 18. Costs

Rough figures; they depend on usage and on each provider's prices.

- Every Jarvis reply and every team job is a paid API call. The team costs much more than Jarvis alone.
- Real-time voice: about 3 USD per hour of open line. That is why the app hangs up after 45 s of silence, parks the voice after 8 s while Jarvis works and caps each session at 20 minutes.
- YouTube summaries: ~1.2 USD per hour of video (half in batch).
- Nightly memory facts: ~0.02-0.06 USD per day.
- Local pieces (memories, judge, server Whisper, routines, watchers) have no per-use cost.
- The newspaper, workshop and missions use the Claude **subscription**, not the API; `limite-claude` and the `limite.*` settings share out that limit.
- Hermes's internal cost counter underestimates real spending: the reference is each provider's console.
- `hermes/scripts/aviso_saldo.py` alerts when a provider runs out of credit (avoiding hundreds of silent retries).

## 19. Known limitations

- The app is **Windows 11** only; the server is Linux with systemd user services.
- Several pieces contain example data tailored to the author (newspaper sections, email accounts in the skill): adapt them.
- The workshop and missions need Claude Code installed and logged in; their scripts are in `mantenimiento/taller/` (installed to `~/mantenimiento-jarvis/taller/`).
- Hermes scheduled tasks (scheduled routines, trading report, YouTuber queue, file index, health watcher) must be registered by hand.
- On Telegram, instruction changes only apply after sending `/new`.

## Added on 24 December 2026

- **Installer** (`instalar.sh` → `instalador/asistente.py` → `install.sh`): asks, copies and checks. It leaves your answers (no keys) and each file's fingerprint in `~/.hermes/propio/instalacion/`, so it can update and remove without touching what's yours.
- **Updater** (`instalador/actualizar.py`, `jarvis-actualizar.timer`): downloads only the newest `vX.Y.Z` tag and checks its SSH signature against `instalador/firmantes` (the copy already installed, not the downloaded one), that the signed name and the `VERSION` file match, and that it is newer than what's installed. It keeps a copy, installs with `asistente.py --aplicar`, checks the services and rolls back if anything fails or is interrupted. State and copies are in `~/.local/share/jarvis-actualizar/`.
- **Ports** (`programas/agentes/puertos.py`): each user of the machine has their own in `~/.config/jarvis/puertos.env`, and everything reads from there. Whatever listens on `127.0.0.1` asks for a password (bridge, Hermes API) or checks with the Linux kernel that the caller is the same user (memories and phone page). Whisper goes through a file in your folder (`whisper.sock`).
- **Agents** (`programas/agentes/`, plugin `agentes`): `motores.py` talks to Claude Code, Codex or Gemini CLI; `agentes.py` runs each agent (folder, instructions, memory, conversation, schedule) with systemd; `ia_api.py` translates the short calls to Anthropic, OpenAI or Gemini. API keys are removed from the engines' environment so they use the person's own sign-in. The modes that skip permissions are never used.
- **Welcome** (plugin `bienvenida`, skill `primer-encuentro`): while `~/.hermes/propio/bienvenida-pendiente` exists, each reply carries the goal and what is already known. The profile ends up in `SOUL.md`.
- **Claude subscription mode** (`modo-claude/`): no Hermes. `jarvis-claude` keeps the official, unmodified Claude Code open with the person's own sign-in and the official Telegram channel. Jarvis doesn't read or copy that sign-in, and `auth.adopt_external_logins: false` keeps Hermes from using it too.
- **Written chat** (`hud/app/renderer/chat.js`, `hud/server/chat_escrito.py`): the bridge says whether there is voice (yes or no) in `/health`. Without voice, the app and the phone page show the chat. With Hermes it uses the same API as voice, in `chat-…` conversations that the shared thread joins with Telegram; in subscription mode it writes into the Claude Code conversation that is already open.
- **Brake for the hands** (`programas/agentes/freno_manos.py`): uses the last `Snapshot` to decide whether an action goes ahead, needs a yes or belongs to the person, and masks keys. In Hermes the `freno-manos` plugin applies it (Hermes' own approval); in subscription mode, a Claude Code `PreToolUse` hook (its own permission request) and `manos_proxy.py`, which connects to Windows-MCP without showing the password and with the same tools excluded.
