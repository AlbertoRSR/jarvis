# Manual installation and optional pieces

Normally you use the guided installer: [INSTALL.md](INSTALL.md). This page explains what it does inside, step by step, and how to enable the pieces it doesn't install by itself. You need to be comfortable with a terminal.

## Contents

1. [What you will set up](#1-what-you-will-set-up)
2. [What you need](#2-what-you-need)
3. [Step 1: Hermes Agent (the engine)](#3-step-1-hermes-agent-the-engine)
4. [Step 2: install Jarvis](#4-step-2-install-jarvis)
5. [Step 3: keys and settings](#5-step-3-keys-and-settings)
6. [Step 4: start Jarvis on Telegram](#6-step-4-start-jarvis-on-telegram)
7. [Step 5: voice on the PC (HUD app)](#7-step-5-voice-on-the-pc-hud-app)
8. [The tunnel: how the PC and the server connect](#8-the-tunnel-how-the-pc-and-the-server-connect)
9. [Step 6: voice on your phone](#9-step-6-voice-on-your-phone)
10. [Optional pieces and how to enable each one](#10-optional-pieces-and-how-to-enable-each-one)
11. [Check that everything works](#11-check-that-everything-works)
12. [Common problems](#12-common-problems)
13. [How much it costs](#13-how-much-it-costs)

---

## 1. What you will set up

```
 Your PC (Windows)                       Your server (Linux, always on)
┌──────────────────────┐  SSH tunnel   ┌──────────────────────────────────────────┐
│ Jarvis HUD app       │◄────────────►│ Voice bridge   (127.0.0.1 only)          │
│  · "Hey Jarvis"      │               │ Hermes Agent = Jarvis (gateway + API)     │
│  · live voice        │               │ Plugins, skills, team, programs           │
│  · hands on the PC   │               │ Ear / voice judge, memories, newspaper    │
└──────────────────────┘               └──────────────────────────────────────────┘
 Your phone ── Tailscale (private network) ──► phone web app (127.0.0.1 only)
 Telegram ─────────────────────────────► Jarvis bot (Hermes gateway)
```

- **Server:** any Linux machine that is always on (a mini PC at home, a VPS…). This is where Jarvis lives.
- **Windows PC (optional):** the voice app with "Hey Jarvis", the 3D office and PC control.
- **Phone (optional):** voice from the browser, over a private network (Tailscale).
- **Telegram:** the main text channel. With this alone you already have a complete Jarvis.

You can install it in parts: Telegram first (steps 1-4) and voice whenever you like.

## 2. What you need

| What | What for | Required |
|---|---|---|
| Linux server (Ubuntu 24.04+ recommended), 4 GB of RAM minimum, 8+ if you use the ear | Where Jarvis lives | Yes |
| `python3`, `git`, `openssh-server` on the server | Jarvis's programs and the tunnel | Yes |
| Anthropic, OpenAI or Gemini API account with credit | The brain | Yes (or a Claude subscription: see [INSTALL.md](INSTALL.md)) |
| Telegram bot (via @BotFather) and your numeric id (via @userinfobot) | Talking to Jarvis | Yes |
| OpenAI account (API) | Live voice (gpt-live) | For voice |
| Groq account (free to start) | Transcribing voice notes and confirming "Hey Jarvis" | For voice |
| xAI account | Telegram voice, X search and fallback model | Recommended |
| Windows 10/11 PC | Voice app and PC control | Optional |
| Tailscale on server, PC and phone | Private network; no need to expose the server to the internet | Highly recommended |
| Gemini (Google AI Studio) | YouTube summaries | Optional |
| Graphics card on the server | Local ear (fast Whisper) | Optional |

Jarvis runs under a normal user on the server, **without `sudo`**. The only thing that needs an administrator is installing system packages the first time.

## 3. Step 1: Hermes Agent (the engine)

Jarvis runs on top of [Hermes Agent](https://github.com/NousResearch/hermes-agent), by Nous Research (it is not included in this repository: it belongs to its authors). On the server, with your user:

```bash
# v0.22.7 is the version Jarvis is tested with; with another one, the app's voice may not work (then you get the written chat)
curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/v0.22.7/scripts/install.sh | bash -s -- --branch v0.22.7 --skip-setup
hermes setup          # choose your AI company and connect Telegram when asked
hermes config set auth.adopt_external_logins false   # keep Hermes from using Claude Code's sign-in: Anthropic doesn't allow it
hermes doctor         # checks that everything is fine
```

## 4. Step 2: install Jarvis

```bash
git clone https://github.com/<tu-usuario>/jarvis.git
cd jarvis
./install.sh --prueba    # shows what it would do, without touching anything
./install.sh             # installs
```

`--dry-run` works too, as an alias of `--prueba`.

The installer asks for **your name** (Jarvis will call you by it; in the code the example owner is called "Tony") and your **time zone**. Then it:

- copies each piece to its place (`~/.hermes`, `~/jarvis-hud`, `~/.local/share`, `~/.local/bin`, `~/proyectos/periodico`);
- if a file already existed and changes, it first saves a `.bak-AAAAMMDD-HHMM` copy;
- **never overwrites** your `SOUL.md`, `config.yaml` or `.env`;
- enables the Jarvis plugins in Hermes;
- copies the systemd services **without starting them**;
- creates the password for the PC "hands" (`~/.config/jarvis-apps/windows-mcp.json`).

### The team of specialists

The profiles are created with Hermes and then the installer gives them their instructions:

```bash
for p in ceo investigador marketing programador disenador abogado; do hermes profile create "$p"; done
# trading team (optional):
for p in periodista economista revisor mauricio; do hermes profile create "$p"; done
./install.sh             # again, to copy their SOUL.md and plugins
```

## 5. Step 3: keys and settings

1. **Keys.** Copy the template and fill in what you are going to use:
   ```bash
   cp -n plantillas/.env.example ~/.hermes/.env    # if you already have a .env, copy only the missing lines
   chmod 600 ~/.hermes/.env
   nano ~/.hermes/.env
   ```
   `API_SERVER_HOST` must be `127.0.0.1`: that way the Jarvis API is only reachable from inside the server (and through the tunnel).
2. **Settings.** `plantillas/config.example.yaml` contains the settings Jarvis uses, with explanations. Don't copy it over yours: apply the keys with `hermes config set <clave> <valor>` or edit them by hand (after making a backup).
3. **Personality.** Edit `~/.hermes/SOUL.md`. Fill in the "who you are" paragraph: the more specific it is, the better Jarvis understands you.

## 6. Step 4: start Jarvis on Telegram

```bash
hermes gateway install            # creates the Hermes user service
hermes gateway start
systemctl --user enable --now jarvis-cada-minuto.timer   # pending tasks, email watchers, reminders
loginctl enable-linger "$USER"    # (with sudo) so it stays alive without an open session
```

Message your bot on Telegram. If you change `SOUL.md`, the skills or the memory, send **`/new`**: Hermes stores the instructions at the start of each conversation and doesn't reread them until the next one.

## 7. Step 5: voice on the PC (HUD app)

### 7.1 On the server: the bridge

```bash
systemctl --user enable --now jarvis-hud-bridge.service
cat ~/.config/jarvis/puertos.env                          # your Jarvis' ports
curl -s http://127.0.0.1:<JARVIS_HUD_PORT>/health         # "no autorizado" (not authorised) means it's alive
```

The first time, the bridge creates its password in `~/jarvis-hud/server/hud_token` (only your user can read it). The app fetches it on its own over SSH: you don't need to copy it.

### 7.2 Build the app

`~/jarvis-hud/construir-app.sh` does this whole section, and `hud/instalar-windows.ps1` installs it on the PC. By hand:

The app is Electron. It can be built on the server or on the PC (Node.js 20+ required):

```bash
cd ~/jarvis-hud/app
npm install
# "Hey Jarvis" voice model (Vosk, Spanish, ~40 MB), packaged as .tar.gz:
curl -LO https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip
python3 -c "import zipfile,tarfile;z=zipfile.ZipFile('vosk-model-small-es-0.42.zip');z.extractall('/tmp/vosk');t=tarfile.open('assets/vosk-model-small-es-0.42.tar.gz','w:gz');t.add('/tmp/vosk/vosk-model-small-es-0.42',arcname='vosk-model-small-es-0.42');t.close()"
npm run pack:win                          # creates dist/Jarvis HUD-win32-x64/
```

Copy the `dist/Jarvis HUD-win32-x64` folder to your PC (for example with `scp`, see section 8) and open `Jarvis HUD.exe`.

> The 3D office includes a 3D fly that uses large data files from another project (`assets/conectoma.bin.gz`, `atlas.json.gz`, `regiones.json.gz`), which are not in the repository. Without them the office works, but without the fly.

### 7.3 Configure the app

The first time you open it, it creates its settings file at `%APPDATA%\Jarvis HUD\config.json`. Close the app and change:

```json
{
  "host": "mi-servidor",        // server name or IP (with Tailscale, its name on the private network)
  "user": "usuario",            // your user on the server
  "port": 22,
  "remoteBridgePort": 21010,    // the JARVIS_HUD_PORT in ~/.config/jarvis/puertos.env
  "identityFile": ""            // empty = your default key (C:\Users\<you>\.ssh\id_ed25519)
}
```

For the app to connect you need the tunnel, explained next.

## 8. The tunnel: how the PC and the server connect

### 8.1 What it is and why

The voice bridge and the Jarvis API **only listen inside the server** (`127.0.0.1`). No port is open to the internet. For the PC app to reach them, it opens an **SSH** connection (encrypted, with your key) and passes the traffic through it. That is called a *tunnel*.

The app opens **two tunnels** on its own every time it starts, and reopens them if they drop:

(21010 is an example: your port is `JARVIS_HUD_PORT` in `~/.config/jarvis/puertos.env`. The one for the hands is `JARVIS_MANOS_PORT`.)

| Tunnel | Direction | Equivalent command | What for |
|---|---|---|---|
| Main | PC → server | `ssh -N -L 127.0.0.1:18770:127.0.0.1:21010 usuario@mi-servidor` | The app talks to the bridge: voice, tasks, panels, notifications |
| Hands | server → PC (reverse) | `ssh -N -R 127.0.0.1:21014:127.0.0.1:21014 usuario@mi-servidor` | Jarvis uses Windows-MCP on your PC (reading and clicking buttons in any window) |

Also, when connecting, the app reads the bridge password with `ssh usuario@mi-servidor cat ~/jarvis-hud/server/hud_token`. That password only travels inside SSH and is never stored on the PC.

The only thing you have to prepare is that **the PC can log into the server over SSH with a key, without a password**.

### 8.2 Step by step

**1. (Recommended) Private network with Tailscale.** Install Tailscale on the server and the PC and sign in with the same account:
- server: `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`
- PC: `winget install Tailscale.Tailscale` and sign in with your account.

The server will have a name on your private network (for example `mi-servidor`) and you don't need to open router ports. If you don't use Tailscale, port 22 on the server must be reachable from the PC.

**2. SSH on the server.** Check that it is installed and running:
```bash
sudo apt install openssh-server      # if it isn't
systemctl status ssh
```
The tunnels need `AllowTcpForwarding yes`, which is the OpenSSH default. If you changed it in `/etc/ssh/sshd_config`, set it back.

**3. Create the key on the PC.** In PowerShell (OpenSSH already comes with Windows 10/11):
```powershell
ssh-keygen -t ed25519            # press Enter for everything (or set a passphrase and use ssh-agent)
```

**4. Authorize the key on the server** (it will ask for your server password one last time):
```powershell
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh usuario@mi-servidor "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
```

**5. Check that it logs in without a password:**
```powershell
ssh usuario@mi-servidor echo ok        # must print "ok" without asking for anything
```
The first time it asks whether you trust the server: answer `yes`. The app uses `StrictHostKeyChecking=accept-new`: it accepts a new server, but refuses to connect if its fingerprint changes later (protection against impersonation).

**6. Test the main tunnel by hand** (optional, to understand it). Leave this window open:
```powershell
ssh -N -L 127.0.0.1:18770:127.0.0.1:21010 usuario@mi-servidor
```
and in another window:
```powershell
curl.exe http://127.0.0.1:18770/health
```
If it replies with JSON, the tunnel works. Close the first window: from now on the app opens it.

**7. Open the app.** With `host` and `user` set correctly in `config.json`, the app connects on its own. In its log (`%APPDATA%\Jarvis HUD\jarvis-hud.log`) you will see `puente: contraseña obtenida`.

### 8.3 Enable the hands (Windows-MCP)

The "hands" let Jarvis use any program like a person would. The app starts and monitors them. To enable them:

1. On the PC, install `uv` and Windows-MCP:
   ```powershell
   winget install astral-sh.uv
   uv tool install windows-mcp==0.9.1
   ```
2. On the server, the installer already created `~/.config/jarvis-apps/windows-mcp.json` with a password and its port. The guided installer puts them into Hermes' settings if you said you wanted the app; by hand, section `mcp_servers.windows` (see `plantillas/config.example.yaml`) and restart Jarvis (`hermes gateway restart`).
3. Open the app. In its log you will see `manos: Windows-MCP en marcha` and `manos: túnel de vuelta abierto`. On the server, `ss -tln | grep <JARVIS_MANOS_PORT>` should show the port listening.

Security: Windows-MCP only listens on the PC's `127.0.0.1`, requires a password and starts **without** the dangerous tools (PowerShell, Windows registry, files, processes, web capture, notifications). Before each visible action, the app warns you on screen and by voice. If you move the mouse, you get control back instantly.

To disable PC control: in the app, set `"pcJarvis": false` in `config.json`.

### 8.4 Copy files from the server to the PC

With the same key:
```powershell
scp -r "usuario@mi-servidor:~/jarvis-hud/app/dist/Jarvis HUD-win32-x64" $env:USERPROFILE\Downloads\
```

## 9. Step 6: voice on your phone

The bridge also serves a web page for the phone on `127.0.0.1` (port `JARVIS_HUD_MOBILE_PORT`), which is published **only inside your Tailscale private network**:

```bash
echo "tu-cuenta@ejemplo.com" > ~/jarvis-hud/server/mobile_allowed   # Tailscale accounts allowed in
sudo tailscale serve --bg <JARVIS_HUD_MOBILE_PORT>   # the one in ~/.config/jarvis/puertos.env
tailscale serve status                                         # gives you the https://...ts.net address
```

Open that address on your phone (with Tailscale on) and add it to your home screen. The bridge checks the `Tailscale-User-Login` header: if your account is not in `mobile_allowed`, it doesn't respond.

## 10. Optional pieces and how to enable each one

| Piece | What it does | How to enable it |
|---|---|---|
| Pending tasks and email watchers | "When X happens, do Y"; email alerts | `systemctl --user enable --now jarvis-cada-minuto.timer` |
| Extra email over IMAP | Two mailboxes in addition to Gmail (`proyecto` and `negocio`, the second read-only) | Install [himalaya](https://github.com/pimalaya/himalaya) v2 and create the accounts with those names in `~/.config/himalaya/config.toml` (`imap.*` format) |
| Gmail and Calendar | Reading email, calendar | Hermes `google-workspace` skill: `hermes skills` and follow its OAuth setup |
| Memories | Memory of days and weeks, with no cost per search | Python environment (see below) + `systemctl --user enable --now jarvis-recuerdos.service` |
| Ear and voice judge | Tells whether a sentence was meant for Jarvis | whisper.cpp + Python environment (see below) + `jarvis-oido-whisper`, `jarvis-oido-directo` (and `jarvis-oido-sombra` for testing) |
| Newspaper | Personal PDF newspaper every morning | Edit `~/proyectos/periodico/SECCIONES.md` + `systemctl --user enable --now periodico.timer` |
| Youtuber | PDF summaries of videos | `GEMINI_API_KEY` and `ANTHROPIC_API_KEY` in `.env` (Gemini watches the video and Claude writes) |
| Claude Code chats | Jarvis talks to your Claude Code chats | [Claude Code](https://claude.com/claude-code) installed; your chats in `programas/sesiones-claude/sesiones.py` (CHATS) and on the map (`hud/server/documentos.py`); always-on maintenance chat with `claude-general.service` |
| Workshop and missions | Jarvis hands programs and long goals to your agent engine | An engine installed and signed in ([INSTALL.md](INSTALL.md), "Agent engines"). Missions that use the PC run on Claude Code; with another engine Jarvis does them itself; scripts in `~/mantenimiento-jarvis/taller/`; the usage-limit guard (`limite-claude`, `guardar-limites`) keeps it from draining your subscription |
| Discord and Spotify on the PC | Mute, call, music | Create your app on Discord/Spotify and save its details with `herramientas/poner-claves-apps.sh discord` or `spotify` |
| Watchman | Checks that the services are still alive and alerts you | Review `hud/vigia/vigia.sh` + `systemctl --user enable --now vigia.service` |
| Trading team | Daily report, alerts, reviewer | Trading profiles + market data keys in `.env` + tasks with `hermes cron` (see `hermes/scripts/informe_trading_*.py`) |

### Python environment for the ear and the memories

The guided installer leaves these out because they load models into memory: Whisper can take up to 3 GB and the memories about 600 MB (their limits in `systemd/`).

```bash
python3 -m venv ~/.local/share/oido/venv
~/.local/share/oido/venv/bin/pip install numpy anthropic tokenizers faster-whisper sherpa-onnx onnxruntime soundfile
```

### Whisper server (ear)

```bash
git clone https://github.com/ggml-org/whisper.cpp ~/.local/opt/whisper.cpp
cd ~/.local/opt/whisper.cpp && cmake -B build && cmake --build build -j   # add -DGGML_VULKAN=1 or CUDA if you have a graphics card
mkdir -p ~/.local/share/oido/modelos/whispercpp
# download ggml-large-v3-turbo-q8_0.bin into that folder (see the whisper.cpp README)
systemctl --user enable --now jarvis-oido-whisper.service
```

The judge learns from your sentences: in the first few days it is less accurate. Every night, Claude Sonnet (needs `ANTHROPIC_API_KEY`) labels the day's sentences (`oido/noche.py`) and the judge is retrained (`oido/juez.py entrenar`). Your voiceprint is created with `oido/huella.py`.

### Scheduled tasks

Some pieces need something to wake them up on time:

- **Your user crontab** (`crontab -e`): routines, health watchdog, nightly memories, voice-judge training and game deals. A commented example is in `~/mantenimiento-jarvis/crontab.example`. Copy only the lines for what you use.
- **Hermes tasks without AI** (whatever they print is delivered to the `--deliver` target; use `telegram` to see it, `local` otherwise):
  ```bash
  hermes cron create --script mapa_indice.py  --no-agent --deliver local "0 * * * *"     # file index, hourly
  hermes cron create --script youtuber_cola.py --no-agent --deliver local "*/5 * * * *"  # YouTube summary queue
  ```
  The trading team has its own (`informe_trading_*.py`, `revision_trading_*.py`, `vigilar_alertas.py`, `explorador_diario.py`): create them the same way with the schedule you want.
- **Hermes tasks with AI**, for example a morning briefing:
  ```bash
  hermes cron create --deliver telegram "0 9 * * *" "Good morning: summarise today's agenda, important emails and the weather. If today's newspaper exists at ~/proyectos/periodico/hemeroteca/hoy/periodico.pdf, send it to me."
  ```
  (See `hermes cron create --help` for your version's options.)
- **User systemd:** `jarvis-cada-minuto.timer` (pending actions and email watchers) and `periodico.timer` (newspaper at 05:30).

> `voz-telegram` is an old plugin replaced by `hilo-comun`. It is included for reference and does not need to be enabled.

## 11. Check that everything works

```bash
hermes doctor                                  # Hermes configuration
hermes gateway status                          # Jarvis alive
hermes plugins list                            # Jarvis plugins active
systemctl --user list-timers | grep jarvis     # the every-minute timer
./instalar.sh --comprobar                      # all of the above at once
tail -n 50 ~/.hermes/logs/agent.log            # latest logs
```

And the real test: write "what can you do?" on Telegram and say "Hey Jarvis" in front of the PC.

## 12. Common problems

| Symptom | Likely cause | Solution |
|---|---|---|
| Jarvis doesn't pick up SOUL changes on Telegram | Instructions are fixed when the conversation starts | Send `/new` |
| The app says it can't connect | SSH key missing or `host`/`user` set incorrectly | `ssh usuario@mi-servidor echo ok` from PowerShell |
| `Permission denied (publickey)` | The key is not in `authorized_keys` | Repeat step 8.2.4 |
| `remote port forwarding failed for listen port …` | An old SSH connection is still holding the port | On the server, `ss -tlnp \| grep <JARVIS_MANOS_PORT>` and close that connection; or restart the app after a minute |
| The hands don't work | Windows-MCP not installed or no password in `config.yaml` | Check the app log (`manos:` lines) |
| Transcription comes out in English | Language missing in `stt` | `hermes config set stt.groq.language es` |
| "Hey Jarvis" is slow | Vosk gives the result when the sentence ends | Say "Hey Jarvis" and pause briefly |
| Jarvis goes down when the server restarts | *Linger* missing or the service is not enabled | `loginctl enable-linger $USER` and `hermes gateway install` |

## 13. How much it costs

Every message costs money in the APIs. As a rough guide:

- **Jarvis on Sonnet** works best. Haiku is several times cheaper, but skips more rules.
- **The team and the intern** use Sonnet; the trading reviewer uses Opus. Give them work when it pays off.
- **Live voice (gpt-live)** charges per minute of open session, even in silence. That's why the app hangs up on its own after a few seconds of silence and parks the call while Jarvis is working.
- **Very long conversations** are expensive: `session_reset` starts a new one every day at 4:00, and the memories and the shared thread keep continuity.
- The Hermes cost counter **falls short**: the real reference is each provider's console. Set a monthly spending limit on each one.
