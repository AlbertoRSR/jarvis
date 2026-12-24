# Instalación a mano y piezas opcionales

Lo normal es usar el instalador guiado: [INSTALACION.md](INSTALACION.md). Aquí está lo que hace por dentro, paso a paso, y cómo activar las piezas que no instala solo. Hace falta manejarse con una terminal.

## Índice

1. [Qué vas a montar](#1-qué-vas-a-montar)
2. [Lo que necesitas](#2-lo-que-necesitas)
3. [Paso 1: Hermes Agent (el motor)](#3-paso-1-hermes-agent-el-motor)
4. [Paso 2: instalar Jarvis](#4-paso-2-instalar-jarvis)
5. [Paso 3: claves y ajustes](#5-paso-3-claves-y-ajustes)
6. [Paso 4: arrancar Jarvis en Telegram](#6-paso-4-arrancar-jarvis-en-telegram)
7. [Paso 5: la voz en el PC (app HUD)](#7-paso-5-la-voz-en-el-pc-app-hud)
8. [El túnel: cómo se conectan el PC y el servidor](#8-el-túnel-cómo-se-conectan-el-pc-y-el-servidor)
9. [Paso 6: la voz en el móvil](#9-paso-6-la-voz-en-el-móvil)
10. [Piezas opcionales y cómo activar cada una](#10-piezas-opcionales-y-cómo-activar-cada-una)
11. [Comprobar que todo funciona](#11-comprobar-que-todo-funciona)
12. [Problemas frecuentes](#12-problemas-frecuentes)
13. [Cuánto cuesta](#13-cuánto-cuesta)

---

## 1. Qué vas a montar

```
 Tu PC (Windows)                         Tu servidor (Linux, encendido siempre)
┌──────────────────────┐   túnel SSH   ┌──────────────────────────────────────────┐
│ App Jarvis HUD       │◄────────────►│ Puente de voz  (solo en 127.0.0.1)       │
│  · «Hey Jarvis»      │               │ Hermes Agent = Jarvis (gateway + API)     │
│  · voz en directo    │               │ Complementos, skills, equipo, programas   │
│  · manos en el PC    │               │ Oído / juez de voz, recuerdos, periódico  │
└──────────────────────┘               └──────────────────────────────────────────┘
 Tu móvil ── Tailscale (red privada) ──► web del móvil (solo en 127.0.0.1)
 Telegram ─────────────────────────────► bot de Jarvis (gateway de Hermes)
```

- **Servidor:** cualquier Linux que esté siempre encendido (un mini PC en casa, un VPS…). Aquí vive Jarvis.
- **PC con Windows (opcional):** la app de voz con «Hey Jarvis», la oficina 3D y el control del PC.
- **Móvil (opcional):** voz desde el navegador, por una red privada (Tailscale).
- **Telegram:** la vía principal de texto. Con esto solo ya tienes un Jarvis completo.

Puedes instalarlo por partes: primero Telegram (pasos 1-4) y la voz cuando quieras.

## 2. Lo que necesitas

| Qué | Para qué | Obligatorio |
|---|---|---|
| Servidor Linux (Ubuntu 24.04+ recomendado), 4 GB de RAM mínimo, 8+ si usas el oído | Donde vive Jarvis | Sí |
| `python3`, `git`, `openssh-server` en el servidor | Programas de Jarvis y túnel | Sí |
| Cuenta de API de Anthropic, OpenAI o Gemini con saldo | El cerebro | Sí (o la suscripción de Claude: ver [INSTALACION.md](INSTALACION.md)) |
| Bot de Telegram (con @BotFather) y tu id numérico (con @userinfobot) | Hablar con Jarvis | Sí |
| Cuenta de OpenAI (API) | Voz en directo (gpt-live) | Para la voz |
| Cuenta de Groq (gratis para empezar) | Transcribir notas de voz y confirmar «Hey Jarvis» | Para la voz |
| Cuenta de xAI | Voz de Telegram, búsqueda en X y modelo de reserva | Recomendado |
| PC con Windows 10/11 | App de voz y control del PC | Opcional |
| Tailscale en servidor, PC y móvil | Red privada; no abrir el servidor a internet | Muy recomendado |
| Gemini (Google AI Studio) | Resúmenes de YouTube | Opcional |
| Tarjeta gráfica en el servidor | Oído en local (Whisper rápido) | Opcional |

Jarvis usa un usuario normal del servidor, **sin `sudo`**. Lo único que necesita administrador es instalar paquetes del sistema la primera vez.

## 3. Paso 1: Hermes Agent (el motor)

Jarvis funciona sobre [Hermes Agent](https://github.com/NousResearch/hermes-agent), de Nous Research (no se incluye en este repositorio: es de sus autores). En el servidor, con tu usuario:

```bash
# v0.22.7 es la versión con la que está probado Jarvis; con otra, la voz de la app puede no funcionar (entonces, chat escrito)
curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/v0.22.7/scripts/install.sh | bash -s -- --branch v0.22.7 --skip-setup
hermes setup          # elige tu empresa de IA y conecta Telegram cuando te lo pida
hermes config set auth.adopt_external_logins false   # que Hermes no use la sesión de Claude Code: Anthropic no lo permite
hermes doctor         # comprueba que todo está bien
```

## 4. Paso 2: instalar Jarvis

```bash
git clone https://github.com/<tu-usuario>/jarvis.git
cd jarvis
./install.sh --prueba    # enseña qué haría, sin tocar nada
./install.sh             # instala
```

El instalador te pregunta **tu nombre** (Jarvis te llamará así; en el código el dueño de ejemplo se llama «Tony») y tu **zona horaria**. Después:

- copia cada pieza a su sitio (`~/.hermes`, `~/jarvis-hud`, `~/.local/share`, `~/.local/bin`, `~/proyectos/periodico`);
- si un archivo ya existía y cambia, guarda antes una copia `.bak-AAAAMMDD-HHMM`;
- **nunca sobrescribe** tu `SOUL.md`, `config.yaml` ni `.env`;
- activa los complementos de Jarvis en Hermes;
- copia los servicios de systemd **sin arrancarlos**;
- crea la contraseña de las «manos» del PC (`~/.config/jarvis-apps/windows-mcp.json`).

### El equipo de especialistas

Los perfiles se crean con Hermes y luego el instalador les pone sus instrucciones:

```bash
for p in ceo investigador marketing programador disenador abogado; do hermes profile create "$p"; done
# equipo de trading (opcional):
for p in periodista economista revisor mauricio; do hermes profile create "$p"; done
./install.sh             # otra vez, para copiar sus SOUL.md y complementos
```

## 5. Paso 3: claves y ajustes

1. **Claves.** Copia la plantilla y rellena lo que vayas a usar:
   ```bash
   cp -n plantillas/.env.example ~/.hermes/.env    # si ya tienes .env, copia solo las líneas que falten
   chmod 600 ~/.hermes/.env
   nano ~/.hermes/.env
   ```
   `API_SERVER_HOST` tiene que ser `127.0.0.1`: así la API de Jarvis solo es accesible desde dentro del servidor (y por el túnel).
2. **Ajustes.** `plantillas/config.example.yaml` lleva los ajustes que usa Jarvis, explicados. No lo copies encima del tuyo: aplica las claves con `hermes config set <clave> <valor>` o edítalas a mano (con copia previa).
3. **Personalidad.** Edita `~/.hermes/SOUL.md`. Rellena el párrafo de «quién eres»: cuanto más concreto, mejor te entiende.

## 6. Paso 4: arrancar Jarvis en Telegram

```bash
hermes gateway install            # crea el servicio de usuario de Hermes
hermes gateway start
systemctl --user enable --now jarvis-cada-minuto.timer   # pendientes, vigilantes de correo, avisos
loginctl enable-linger "$USER"    # (con sudo) para que siga vivo sin sesión abierta
```

Escribe a tu bot en Telegram. Si cambias el `SOUL.md`, las skills o la memoria, manda **`/new`**: Hermes guarda las instrucciones al empezar cada conversación y no las relee hasta la siguiente.

## 7. Paso 5: la voz en el PC (app HUD)

### 7.1 En el servidor: el puente

```bash
systemctl --user enable --now jarvis-hud-bridge.service
cat ~/.config/jarvis/puertos.env                          # los puertos de tu Jarvis
curl -s http://127.0.0.1:<JARVIS_HUD_PORT>/health         # «no autorizado» quiere decir que está vivo
```

La primera vez, el puente crea su contraseña en `~/jarvis-hud/server/hud_token` (solo la lee tu usuario). La app la recoge sola por SSH: no tienes que copiarla.

### 7.2 Construir la app

`~/jarvis-hud/construir-app.sh` hace todo este apartado, y `hud/instalar-windows.ps1` la instala en el PC. A mano:

La app es Electron. Se puede construir en el servidor o en el PC (hace falta Node.js 20+):

```bash
cd ~/jarvis-hud/app
npm install
# modelo de voz de «Hey Jarvis» (Vosk, español, ~40 MB), empaquetado como .tar.gz:
curl -LO https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip
python3 -c "import zipfile,tarfile;z=zipfile.ZipFile('vosk-model-small-es-0.42.zip');z.extractall('/tmp/vosk');t=tarfile.open('assets/vosk-model-small-es-0.42.tar.gz','w:gz');t.add('/tmp/vosk/vosk-model-small-es-0.42',arcname='vosk-model-small-es-0.42');t.close()"
npm run pack:win                          # crea dist/Jarvis HUD-win32-x64/
```

Copia la carpeta `dist/Jarvis HUD-win32-x64` a tu PC (por ejemplo con `scp`, ver el apartado 8) y abre `Jarvis HUD.exe`.

> La oficina 3D incluye una mosca 3D que usa datos grandes de otro proyecto (`assets/conectoma.bin.gz`, `atlas.json.gz`, `regiones.json.gz`), que no van en el repositorio. Sin ellos la oficina funciona, pero sin la mosca.

### 7.3 Configurar la app

La primera vez que la abres crea su archivo de ajustes en `%APPDATA%\Jarvis HUD\config.json`. Cierra la app y cambia:

```json
{
  "host": "mi-servidor",        // nombre o IP del servidor (con Tailscale, su nombre en la red privada)
  "user": "usuario",            // tu usuario en el servidor
  "port": 22,
  "remoteBridgePort": 21010,    // el JARVIS_HUD_PORT de ~/.config/jarvis/puertos.env
  "identityFile": ""            // vacío = tu llave por defecto (C:\Users\<tú>\.ssh\id_ed25519)
}
```

Para que la app pueda conectarse necesitas el túnel, que se explica a continuación.

## 8. El túnel: cómo se conectan el PC y el servidor

### 8.1 Qué es y por qué

El puente de voz y la API de Jarvis **solo escuchan dentro del servidor** (`127.0.0.1`). No hay ningún puerto abierto a internet. Para que la app del PC llegue a ellos, abre una conexión **SSH** (cifrada, con tu llave) y por dentro pasa el tráfico. A eso se le llama *túnel*.

La app abre **dos túneles** sola, cada vez que arranca, y los vuelve a abrir si se caen:

(El 21010 es un ejemplo: tu puerto es el `JARVIS_HUD_PORT` de `~/.config/jarvis/puertos.env`. El de las manos, `JARVIS_MANOS_PORT`.)

| Túnel | Sentido | Orden equivalente | Para qué |
|---|---|---|---|
| Principal | PC → servidor | `ssh -N -L 127.0.0.1:18770:127.0.0.1:21010 usuario@mi-servidor` | La app habla con el puente: voz, encargos, paneles, avisos |
| Manos | servidor → PC (inverso) | `ssh -N -R 127.0.0.1:21014:127.0.0.1:21014 usuario@mi-servidor` | Jarvis usa Windows-MCP en tu PC (leer y pulsar botones de cualquier ventana) |

Además, al conectar, la app lee la contraseña del puente con `ssh usuario@mi-servidor cat ~/jarvis-hud/server/hud_token`. Esa contraseña viaja solo dentro de SSH y nunca se guarda en el PC.

Lo único que tienes que preparar tú es que **el PC pueda entrar por SSH al servidor con una llave, sin contraseña**.

### 8.2 Paso a paso

**1. (Recomendado) Red privada con Tailscale.** Instala Tailscale en el servidor y en el PC y entra con la misma cuenta:
- servidor: `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`
- PC: `winget install Tailscale.Tailscale` y entra con tu cuenta.

El servidor tendrá un nombre en tu red privada (por ejemplo `mi-servidor`) y no hace falta abrir puertos del router. Si no usas Tailscale, necesitas que el puerto 22 del servidor sea accesible desde el PC.

**2. SSH en el servidor.** Comprueba que está instalado y en marcha:
```bash
sudo apt install openssh-server      # si no lo está
systemctl status ssh
```
Los túneles necesitan `AllowTcpForwarding yes`, que es el valor por defecto de OpenSSH. Si lo cambiaste en `/etc/ssh/sshd_config`, vuelve a ponerlo.

**3. Crear la llave en el PC.** En PowerShell (OpenSSH ya viene con Windows 10/11):
```powershell
ssh-keygen -t ed25519            # pulsa Intro en todo (o pon una frase de paso y usa ssh-agent)
```

**4. Autorizar la llave en el servidor** (te pedirá tu contraseña del servidor por última vez):
```powershell
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh usuario@mi-servidor "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
```

**5. Comprobar que entra sin contraseña:**
```powershell
ssh usuario@mi-servidor echo ok        # tiene que decir «ok» sin pedir nada
```
La primera vez pregunta si te fías del servidor: di `yes`. La app usa `StrictHostKeyChecking=accept-new`: acepta un servidor nuevo, pero se niega a conectar si su huella cambia más adelante (protección contra suplantaciones).

**6. Probar el túnel principal a mano** (opcional, para entenderlo). Deja esta ventana abierta:
```powershell
ssh -N -L 127.0.0.1:18770:127.0.0.1:21010 usuario@mi-servidor
```
y en otra ventana:
```powershell
curl.exe http://127.0.0.1:18770/health
```
Si contesta con un JSON, el túnel funciona. Cierra la primera ventana: a partir de aquí lo abre la app.

**7. Abrir la app.** Con `host` y `user` bien puestos en `config.json`, la app conecta sola. En su registro (`%APPDATA%\Jarvis HUD\jarvis-hud.log`) verás `puente: contraseña obtenida`.

### 8.3 Activar las manos (Windows-MCP)

Las «manos» dejan que Jarvis use cualquier programa como una persona. La app las arranca y vigila. Para activarlas:

1. En el PC, instala `uv` y Windows-MCP:
   ```powershell
   winget install astral-sh.uv
   uv tool install windows-mcp==0.9.1
   ```
2. En el servidor, el instalador ya creó `~/.config/jarvis-apps/windows-mcp.json` con una contraseña y su puerto. El instalador guiado los pone en la configuración de Hermes si le dijiste que querías la app; a mano, sección `mcp_servers.windows` (ver `plantillas/config.example.yaml`) y reinicia Jarvis (`hermes gateway restart`).
3. Abre la app. En su registro verás `manos: Windows-MCP en marcha` y `manos: túnel de vuelta abierto`. En el servidor, `ss -tln | grep <JARVIS_MANOS_PORT>` debe enseñar el puerto escuchando.

Seguridad: Windows-MCP solo escucha en `127.0.0.1` del PC, pide contraseña y arranca **sin** las herramientas peligrosas (PowerShell, registro de Windows, archivos, procesos, captura web, notificaciones). Antes de cada acción visible, la app avisa en pantalla y por voz. Si mueves el ratón, recuperas el control al instante.

Para desactivar el control del PC: en la app, pon `"pcJarvis": false` en `config.json`.

### 8.4 Pasar archivos del servidor al PC

Con la misma llave:
```powershell
scp -r "usuario@mi-servidor:~/jarvis-hud/app/dist/Jarvis HUD-win32-x64" $env:USERPROFILE\Downloads\
```

## 9. Paso 6: la voz en el móvil

El puente también sirve una web para el móvil en `127.0.0.1` (puerto `JARVIS_HUD_MOBILE_PORT`), que se publica **solo dentro de tu red privada** de Tailscale:

```bash
echo "tu-cuenta@ejemplo.com" > ~/jarvis-hud/server/mobile_allowed   # cuentas de Tailscale que pueden entrar
sudo tailscale serve --bg <JARVIS_HUD_MOBILE_PORT>   # el de ~/.config/jarvis/puertos.env
tailscale serve status                                         # te da la dirección https://...ts.net
```

Abre esa dirección en el móvil (con Tailscale activo) y añádela a la pantalla de inicio. El puente comprueba la cabecera `Tailscale-User-Login`: si tu cuenta no está en `mobile_allowed`, no responde.

## 10. Piezas opcionales y cómo activar cada una

| Pieza | Qué hace | Cómo se activa |
|---|---|---|
| Pendientes y vigilantes de correo | «Cuando pase X, haz Y»; avisos de correo | `systemctl --user enable --now jarvis-cada-minuto.timer` |
| Correo extra por IMAP | Dos buzones además de Gmail (`proyecto` y `negocio`, el segundo de solo lectura) | Instala [himalaya](https://github.com/pimalaya/himalaya) v2 y crea las cuentas con esos nombres en `~/.config/himalaya/config.toml` (formato `imap.*`) |
| Gmail y Calendar | Leer correo, agenda | Skill `google-workspace` de Hermes: `hermes skills` y sigue su configuración OAuth |
| Recuerdos | Memoria de días y semanas, sin coste por búsqueda | Entorno de Python (ver abajo) + `systemctl --user enable --now jarvis-recuerdos.service` |
| Oído y juez de voz | Distingue si una frase iba para Jarvis | whisper.cpp + entorno de Python (ver abajo) + `jarvis-oido-whisper`, `jarvis-oido-directo` (y `jarvis-oido-sombra` para pruebas) |
| Periódico | Periódico personal en PDF cada mañana | Edita `~/proyectos/periodico/SECCIONES.md` + `systemctl --user enable --now periodico.timer` |
| Youtuber | Resúmenes en PDF de vídeos | `GEMINI_API_KEY` y `ANTHROPIC_API_KEY` en `.env` (Gemini ve el vídeo y Claude redacta) |
| Chats de Claude Code | Jarvis habla con tus chats de Claude Code | [Claude Code](https://claude.com/claude-code) instalado; tus chats en `programas/sesiones-claude/sesiones.py` (CHATS) y en el mapa (`hud/server/documentos.py`); chat de mantenimiento siempre vivo con `claude-general.service` |
| Taller y misiones | Jarvis encarga programas y objetivos largos a tu motor de agentes | Un motor instalado y con sesión iniciada ([INSTALACION.md](INSTALACION.md), «Motores de los agentes»). Las misiones que usan el PC van con Claude Code; con otro motor las hace el propio Jarvis; scripts en `~/mantenimiento-jarvis/taller/`; el control de límites (`limite-claude`, `guardar-limites`) evita agotar tu suscripción |
| Discord y Spotify en el PC | Silenciar, llamar, música | Crea tu app en Discord/Spotify y guarda sus datos con `herramientas/poner-claves-apps.sh discord` o `spotify` |
| Vigía | Vigila que los servicios sigan vivos y avisa | Revisa `hud/vigia/vigia.sh` + `systemctl --user enable --now vigia.service` |
| Equipo de trading | Informe diario, alertas, revisor | Perfiles de trading + claves de datos de mercado en `.env` + tareas con `hermes cron` (ver `hermes/scripts/informe_trading_*.py`) |

### Entorno de Python para el oído y los recuerdos

El instalador guiado no pone estas piezas porque cargan modelos en memoria: Whisper puede ocupar hasta 3 GB y los recuerdos, unos 600 MB (son sus topes en `systemd/`).

```bash
python3 -m venv ~/.local/share/oido/venv
~/.local/share/oido/venv/bin/pip install numpy anthropic tokenizers faster-whisper sherpa-onnx onnxruntime soundfile
```

### Servidor de Whisper (oído)

```bash
git clone https://github.com/ggml-org/whisper.cpp ~/.local/opt/whisper.cpp
cd ~/.local/opt/whisper.cpp && cmake -B build && cmake --build build -j   # añade -DGGML_VULKAN=1 o CUDA si tienes gráfica
mkdir -p ~/.local/share/oido/modelos/whispercpp
# descarga ggml-large-v3-turbo-q8_0.bin en esa carpeta (ver README de whisper.cpp)
systemctl --user enable --now jarvis-oido-whisper.service
```

El juez aprende de tus frases: los primeros días acierta menos. Cada noche, Claude Sonnet (necesita `ANTHROPIC_API_KEY`) etiqueta las frases del día (`oido/noche.py`) y el juez se vuelve a entrenar (`oido/juez.py entrenar`). La huella de tu voz se crea con `oido/huella.py`.

### Tareas programadas

Algunas piezas necesitan que algo las despierte a su hora:

- **Crontab de tu usuario** (`crontab -e`): rutinas, vigilante de salud, recuerdos nocturnos, entrenamiento del juez y ofertas de juegos. Tienes el ejemplo comentado en `~/mantenimiento-jarvis/crontab.example`. Copia solo las líneas de lo que uses.
- **Tareas de Hermes sin IA** (lo que impriman se entrega al destino de `--deliver`; pon `telegram` si quieres verlo, `local` si no):
  ```bash
  hermes cron create --script mapa_indice.py  --no-agent --deliver local "0 * * * *"     # índice de archivos, cada hora
  hermes cron create --script youtuber_cola.py --no-agent --deliver local "*/5 * * * *"  # cola de resúmenes de YouTube
  ```
  El equipo de trading tiene las suyas (`informe_trading_*.py`, `revision_trading_*.py`, `vigilar_alertas.py`, `explorador_diario.py`): créalas igual con el horario que quieras.
- **Tareas de Hermes con IA**, por ejemplo un resumen matutino:
  ```bash
  hermes cron create --deliver telegram "0 9 * * *" "Buenos días: resúmeme la agenda de hoy, los correos importantes y el tiempo. Si hay periódico de hoy en ~/proyectos/periodico/hemeroteca/hoy/periodico.pdf, mándamelo."
  ```
  (Mira `hermes cron create --help` para las opciones de tu versión.)
- **Systemd de usuario:** `jarvis-cada-minuto.timer` (pendientes y vigilantes de correo) y `periodico.timer` (periódico a las 05:30).

> `voz-telegram` es un complemento antiguo, sustituido por `hilo-comun`. Se incluye como referencia y no hay que activarlo.

## 11. Comprobar que todo funciona

```bash
hermes doctor                                  # configuración de Hermes
hermes gateway status                          # Jarvis vivo
hermes plugins list                            # complementos de Jarvis activos
systemctl --user list-timers | grep jarvis     # el de cada minuto
./instalar.sh --comprobar                      # todo lo anterior, de una vez
tail -n 50 ~/.hermes/logs/agent.log            # últimos registros
```

Y la prueba real: escribe «¿qué puedes hacer?» por Telegram y di «Hey Jarvis» delante del PC.

## 12. Problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| Jarvis no coge cambios del SOUL en Telegram | Las instrucciones se fijan al empezar la conversación | Manda `/new` |
| La app dice que no conecta | Falta la llave SSH o `host`/`user` mal puestos | `ssh usuario@mi-servidor echo ok` desde PowerShell |
| `Permission denied (publickey)` | La llave no está en `authorized_keys` | Repite el paso 8.2.4 |
| `remote port forwarding failed for listen port …` | Una conexión SSH antigua sigue ocupando el puerto | En el servidor, `ss -tlnp \| grep <JARVIS_MANOS_PORT>` y cierra esa conexión; o reinicia la app pasado un minuto |
| Las manos no funcionan | Windows-MCP sin instalar o sin contraseña en `config.yaml` | Mira el registro de la app (líneas `manos:`) |
| La transcripción sale en inglés | Falta el idioma en `stt` | `hermes config set stt.groq.language es` |
| «Hey Jarvis» tarda | Vosk da el resultado al acabar la frase | Di «Hey Jarvis» y haz una pausa corta |
| Jarvis se cae al reiniciar el servidor | Falta *linger* o el servicio no está habilitado | `loginctl enable-linger $USER` y `hermes gateway install` |

## 13. Cuánto cuesta

Cada mensaje gasta dinero en las API. Orientativo:

- **Jarvis en Sonnet** es lo que mejor funciona. Haiku es varias veces más barato, pero se salta más reglas.
- **El equipo y el becario** usan Sonnet; el revisor de trading, Opus. Encárgales trabajo cuando compense.
- **La voz en directo (gpt-live)** cobra por minuto de sesión abierta, también en silencio. Por eso la app cuelga sola a los pocos segundos de silencio y aparca la llamada mientras Jarvis trabaja.
- **Conversaciones larguísimas** son caras: `session_reset` empieza una nueva cada día a las 4:00, y los recuerdos y el hilo común mantienen la continuidad.
- El contador de coste de Hermes **se queda corto**: la referencia real es la consola de cada proveedor. Pon un límite de gasto mensual en cada una.
