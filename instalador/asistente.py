#!/usr/bin/env python3
"""Asistente de instalación de Jarvis (lo abre ../instalar.sh). Solo usa la librería estándar de Python.

  --prueba       hace las preguntas y enseña lo que haría, sin instalar ni guardar nada
  --actualizar   instala la última versión publicada (firmada), con lo que ya contestaste y sin tocar lo que hayas cambiado tú
  --comprobar    solo la comprobación final
  --desinstalar  quita Jarvis (no toca lo que hayas cambiado tú, ni tus claves, ni tus proyectos)
  --idioma es|en

Para instalar sin teclado: JARVIS_RESPUESTAS=archivo.json (clave de cada pregunta → respuesta). Bórralo después: lleva claves.
"""
import argparse
import getpass
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CASA = Path.home()
HH = Path(os.environ.get("HERMES_HOME") or CASA / ".hermes")
ENV, INST = HH / ".env", HH / "propio" / "instalacion"
RUTA = os.pathsep.join([str(CASA / ".local/bin"), str(HH / "hermes-agent/.hermes/bin"), os.environ.get("PATH", "")])
os.environ["PATH"] = RUTA
RESP = json.loads(Path(os.environ["JARVIS_RESPUESTAS"]).read_text()) if os.environ.get("JARVIS_RESPUESTAS") else None
API = {"anthropic": os.environ.get("JARVIS_URL_ANTHROPIC", "https://api.anthropic.com"),   # se pueden cambiar para hacer pruebas
       "openai": os.environ.get("JARVIS_URL_OPENAI", "https://api.openai.com"),
       "gemini": os.environ.get("JARVIS_URL_GEMINI", "https://generativelanguage.googleapis.com"),
       "groq": os.environ.get("JARVIS_URL_GROQ", "https://api.groq.com/openai"),
       "telegram": os.environ.get("JARVIS_URL_TELEGRAM", "https://api.telegram.org")}
PASO = [0]
IDIOMA, PRUEBA, MODO = "es", False, "api"


def t(es, en):
    return en if IDIOMA == "en" else es


def color(c, s):
    return f"\033[{c}m{s}\033[0m" if sys.stdout.isatty() else s


def di(s=""): print(s, flush=True)
def titulo(n, s):   # los pasos se numeran solos: no todos los modos tienen los mismos
    if n: PASO[0] += 1
    di(); di(color("1;36", f"━━ {PASO[0]} · {s}" if n else f"━━ {s}"))
def bien(s): di(color("32", "  ✔ ") + s)
def ojo(s): di(color("33", "  ! ") + s)
def mal(s): di(color("31", "  ✘ ") + s)


def salir(s):
    di(); mal(s); sys.exit(1)


def pregunta(clave, texto, defecto="", secreto=False):
    if RESP is not None:
        v = str(RESP.get(clave, "") or defecto); di(f"  {texto} → {'(oculto)' if secreto and v else v}"); return v.strip()
    fin = f" [{defecto}]" if defecto else ""
    try:
        v = getpass.getpass(f"  {texto}: ") if secreto else input(f"  {texto}{fin}: ")
    except EOFError:
        salir(t("No puedo leer el teclado. Ábrelo desde una terminal: ./instalar.sh", "I can't read the keyboard. Run it from a terminal: ./instalar.sh"))
    return v.strip() or defecto


def si_no(clave, texto, defecto=True):
    while True:
        v = pregunta(clave, texto + t(" (s/n)", " (y/n)"), t("s", "y") if defecto else "n").lower()
        if v[:1] in ("s", "y"): return True
        if v[:1] == "n": return False
        if RESP is not None: return defecto


def elige(clave, texto, opciones, defecto=1):
    for i, (_, d) in enumerate(opciones, 1): di(f"    {i}. {d}")
    while True:
        v = pregunta(clave, texto, str(defecto))
        for i, (k, _) in enumerate(opciones, 1):
            if v in (str(i), k): return k
        ojo(t("Escribe uno de los números.", "Type one of the numbers."))
        if RESP is not None: return opciones[defecto - 1][0]


YO = CASA / ".local/share/jarvis-actualizar"   # el actualizador (actualizar.py)


def version():
    try: return (REPO / "VERSION").read_text().strip()
    except OSError: return "0.0.0"


def puesta():
    try: return json.loads((INST / "version.json").read_text())["version"]
    except (OSError, ValueError, KeyError): return "0.0.0"


def num(v): return tuple(int(x) for x in re.findall(r"\d+", v)[:3])


def apunta_version():
    f = INST / "version.json"
    if not f.exists():
        with open(INST / "creados.txt", "a") as c: c.write(f"{f}\n")
    f.write_text(json.dumps({"version": version(), "cuando": time.strftime("%Y-%m-%d %H:%M")}))


def al_dia(antes):
    """Cómo quiere que Jarvis se ponga al día, y el temporizador que lo mira una vez al día."""
    f = CASA / ".config/jarvis/actualizar.json"
    if not f.exists():
        m = "avisar"   # sin nadie que conteste, lo prudente
        if RESP is not None or sys.stdin.isatty():
            di(); m = elige("actualizaciones", t("Cuando haya una versión nueva de Jarvis, ¿qué hago?", "When there's a new version of Jarvis, what should I do?"),
                            [("solo", t("Actualizar solo (recomendado). Comprueba la firma, guarda una copia y, si algo falla, vuelve a la de antes", "Update by itself (recommended). It checks the signature, keeps a copy and goes back if anything fails")),
                             ("avisar", t("Avisarme antes y esperar mi sí", "Tell me first and wait for my yes"))])
        if not PRUEBA: f.parent.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps({"modo": m}))
        di(t("  Se cambia cuando quieras: díselo a Jarvis, o en el icono de la app, «Actualizaciones».", "  You can change it any time: tell Jarvis, or use \"Actualizaciones\" on the app's icon."))
    orden("systemctl", "--user", "enable", "--now", "jarvis-actualizar.timer", ver=False)


def app_al_dia():
    """Tras una actualización hecha aquí: si usa la app de Windows, se prepara la nueva y su PC la coge sola."""
    if PRUEBA or not (CASA / "jarvis-hud/jarvis-app.zip").exists(): return
    di(t("  Preparo también la app de Windows. Tarda unos minutos…", "  Building the Windows app too. This takes a few minutes…")); subprocess.run([sys.executable, str(YO / "actualizar.py"), "app"])


def orden(*a, ver=True, **k):
    """Ejecuta una orden enseñando su salida. En --prueba, solo la enseña."""
    if PRUEBA:
        di("    " + t("(prueba) ", "(dry run) ") + " ".join(map(str, a))); return 0
    return subprocess.run([str(x) for x in a], stdout=None if ver else subprocess.DEVNULL, stderr=None if ver else subprocess.DEVNULL, **k).returncode


def salida(*a, plazo=60):
    try:
        p = subprocess.run([str(x) for x in a], capture_output=True, text=True, timeout=plazo, stdin=subprocess.DEVNULL)
        return p.returncode, (p.stdout + p.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as e:
        return 1, str(e)


def web(url, cab=None, datos=None, plazo=30):
    r = urllib.request.Request(url, headers={"content-type": "application/json", "user-agent": "instalador", **(cab or {})},
                               data=json.dumps(datos).encode() if datos is not None else None)
    with urllib.request.urlopen(r, timeout=plazo) as x: return json.load(x)


# ------------------------------------------------------------------ claves (.env con permisos 600, nunca en pantalla ni en órdenes)
def env_tiene(k):
    try:
        return any(re.match(rf"{k}=\s*[^\s#]", l) for l in ENV.read_text().splitlines())
    except OSError:
        return False


def env_pon(d):
    if PRUEBA: di("    " + t("(prueba) guardaría en .env: ", "(dry run) would save to .env: ") + ", ".join(d)); return
    ENV.parent.mkdir(parents=True, exist_ok=True)
    l = ENV.read_text().splitlines() if ENV.exists() else []
    for k, v in d.items():
        v = str(v).replace("\n", "").replace("\r", ""); l = [x for x in l if not re.match(rf"{k}=", x)]; l.append(f"{k}={v}")
    fd, tmp = tempfile.mkstemp(dir=ENV.parent, prefix=".env-")   # mkstemp ya lo crea solo para tu usuario (600)
    with os.fdopen(fd, "w") as f: f.write("\n".join(l) + "\n")
    os.chmod(tmp, 0o600); os.replace(tmp, ENV)


CASA_CLAUDE, HC = CASA / "jarvis-casa", CASA / ".jarvis"   # modo suscripción de Claude: su carpeta de trabajo y sus datos
CANAL = CASA / ".claude/channels/telegram"                 # donde lo busca el canal oficial de Telegram de Claude Code
SIN_CLAVES = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN")   # con ellas, Claude Code cobraría por API

EMPRESAS = {
    "anthropic": {"nombre": "Anthropic (Claude)", "var": "ANTHROPIC_API_KEY", "hermes": "anthropic", "web": "https://console.anthropic.com/settings/keys", "precios": "https://claude.com/pricing"},
    "openai": {"nombre": "OpenAI (GPT)", "var": "OPENAI_API_KEY", "hermes": "openai-api", "web": "https://platform.openai.com/api-keys", "precios": "https://openai.com/api/pricing"},
    "gemini": {"nombre": "Google (Gemini)", "var": "GEMINI_API_KEY", "hermes": "gemini", "web": "https://aistudio.google.com/apikey", "precios": "https://ai.google.dev/gemini-api/docs/pricing"},
}


def modelos(e, clave):
    """Lista de modelos de esa cuenta (sirve para comprobar la clave). El recomendado, el primero."""
    if e == "anthropic":
        d = web(API[e] + "/v1/models?limit=100", {"x-api-key": clave, "anthropic-version": "2023-06-01"})["data"]
        ids = [m["id"] for m in d]   # vienen del más nuevo al más antiguo
        return [m for f in ("sonnet", "opus", "haiku") for m in ids if f in m][:12] or ids[:12]
    if e == "openai":
        d = web(API[e] + "/v1/models", {"authorization": f"Bearer {clave}"})["data"]
        fuera = r"audio|realtime|image|search|transcribe|tts|codex|instruct|\d{4}-\d{2}-\d{2}|-pro|preview"
        return [m["id"] for m in sorted(d, key=lambda m: ("sol" not in m["id"], -m.get("created", 0))) if re.match(r"gpt-\d", m["id"]) and not re.search(fuera, m["id"])][:12]
    d = web(API[e] + "/v1beta/models?pageSize=200", {"x-goog-api-key": clave})["models"]
    ids = [m["name"].split("/")[-1] for m in d if "generateContent" in m.get("supportedGenerationMethods", [])]
    ids = [i for i in ids if re.match(r"gemini-\d", i) and not re.search(r"image|tts|live|argon|audio|embedding|-\d{3}$|lite|robotics|computer", i)]
    return sorted(ids, key=lambda i: ("preview" in i, [-float(x) for x in re.findall(r"\d+\.?\d*", i)[:1]]))[:12]


def pide_clave(clave_resp, texto, var, comprobar):
    """Pide una clave sin enseñarla y la comprueba. Devuelve (valor, resultado); valor None = se queda la que había."""
    if env_tiene(var) and not si_no(clave_resp + "_cambiar", t(f"Ya hay una {var} guardada. ¿Quieres cambiarla?", f"{var} is already saved. Change it?"), False):
        return None, None
    for _ in range(3):
        v = pregunta(clave_resp, texto + t(" (no se verá al pegarla; Intro para dejarlo)", " (hidden while you paste; Enter to skip)"), secreto=True)
        if not v: return "", None
        try:
            r = comprobar(v); bien(t("Funciona.", "It works.")); return v, r
        except urllib.error.HTTPError as e:
            mal(t(f"No la aceptan (error {e.code}). Cópiala entera, sin espacios.", f"It was rejected (error {e.code}). Copy it whole, with no spaces."))
        except Exception as e:
            mal(t(f"No he podido comprobarla: {type(e).__name__}. ¿Hay internet?", f"I couldn't check it: {type(e).__name__}. Is the internet working?"))
        if RESP is not None: break
    return "", None


# ------------------------------------------------------------------ pasos
def como_pagas(antes):
    titulo(1, t("¿Clave de API o tu suscripción?", "API key or your subscription?"))
    di(t("  Con una clave de API pagas por lo que uses. Con tu suscripción (Claude o ChatGPT) usas la cuota que ya pagas, con sus límites y sin voz.",
         "  With an API key you pay for what you use. With your subscription (Claude or ChatGPT) you use the plan you already pay for, within its limits and without voice."))
    ops = [("api", t("Clave de API (Anthropic, OpenAI o Gemini)", "API key (Anthropic, OpenAI or Gemini)")), ("claude", t("Mi suscripción de Claude", "My Claude subscription")), ("chatgpt", t("Mi suscripción de ChatGPT", "My ChatGPT subscription"))]
    m = elige("modo", t("¿Qué quieres usar?", "What do you want to use?"), ops, [o[0] for o in ops].index(antes.get("modo", "api")) + 1)
    if m == "chatgpt":
        ojo(t("OpenAI documenta este inicio de sesión para sus propios programas; no dice si otros, como Hermes, pueden usarlo.", "OpenAI documents this sign-in for its own programs; it doesn't say whether others, like Hermes, may use it."))
    return m


def requisitos(modo="api"):
    titulo(2, t("Miro si este ordenador vale", "Checking this computer"))
    if sys.version_info < (3, 9): salir(t("Hace falta Python 3.9 o más nuevo.", "Python 3.9 or newer is required."))
    wsl = "microsoft" in Path("/proc/version").read_text().lower() if Path("/proc/version").exists() else False
    bien("Linux" + (" (WSL2)" if wsl else "") + f", Python {sys.version.split()[0]}")
    try:
        ram = int(re.search(r"MemTotal:\s+(\d+)", Path("/proc/meminfo").read_text()).group(1)) / 1048576
        (bien if ram >= 3.5 else ojo)(t(f"Memoria: {ram:.0f} GB", f"Memory: {ram:.0f} GB") + ("" if ram >= 3.5 else t(" (se recomiendan 4 o más)", " (4 or more recommended)")))
    except (OSError, AttributeError): pass
    libre = shutil.disk_usage(CASA).free / 1e9
    (bien if libre >= 10 else ojo)(t(f"Disco libre: {libre:.0f} GB", f"Free disk: {libre:.0f} GB") + ("" if libre >= 10 else t(" (se recomiendan 10 o más)", " (10 or more recommended)")))
    faltan = [p for p, q in ((("tmux", "tmux"), ("unzip", "unzip")) if modo == "claude" else (("jq", "jq"), ("xz", "xz-utils"))) if not shutil.which(p) for p in (q,)]
    if faltan:
        ojo(t("Faltan programas del sistema: ", "Missing system programs: ") + ", ".join(faltan))
        if shutil.which("apt-get") and shutil.which("sudo"):
            di(t("    Para instalarlos hace falta permiso de administrador (sudo). La orden es:", "    Installing them needs administrator permission (sudo). The command is:"))
            di(f"      sudo apt-get install -y {' '.join(faltan)}")
            if si_no("sudo_paquetes", t("¿La ejecuto? Te pedirá la contraseña de este ordenador", "Shall I run it? It will ask for this computer's password")):
                orden("sudo", "apt-get", "install", "-y", *faltan)
        else: ojo(t("Instálalos con el gestor de paquetes de tu sistema.", "Install them with your system's package manager."))
    c, _ = salida("systemctl", "--user", "show-environment")
    if c:
        ojo(t("No encuentro los servicios de usuario (systemd). Jarvis funcionará mientras lo dejes abierto, pero no arrancará solo.",
              "User services (systemd) are not available. Jarvis will work while you keep it open, but won't start by itself."))
        if wsl: di(t("    En WSL2: escribe [boot] y debajo systemd=true en /etc/wsl.conf y ejecuta «wsl --shutdown» en PowerShell.",
                     "    On WSL2: put [boot] and, below it, systemd=true in /etc/wsl.conf and run \"wsl --shutdown\" in PowerShell."))
    else: bien(t("Servicios de usuario (systemd)", "User services (systemd)"))
    return c == 0


HERMES_VERSION = "v0.22.7"   # con la que está probado Jarvis. Con otra, la voz de la app puede no funcionar (entonces, por escrito)


def hermes():
    titulo(3, t("Hermes Agent, el motor de Jarvis", "Hermes Agent, Jarvis' engine"))
    if shutil.which("hermes"):
        c, v = salida("hermes", "--version"); bien(t("Ya está instalado: ", "Already installed: ") + v.splitlines()[0] if v else "ok"); return True
    di(t("  Jarvis funciona encima de Hermes Agent, un programa libre de Nous Research. No lo tienes.\n"
         "  Puedo descargarlo e instalarlo con su instalador oficial, en tu carpeta personal:",
         "  Jarvis runs on top of Hermes Agent, a free program by Nous Research. You don't have it.\n"
         "  I can download and install it with its official installer, inside your home folder:"))
    guion = f"https://raw.githubusercontent.com/NousResearch/hermes-agent/{HERMES_VERSION}/scripts/install.sh"
    di("      " + guion)
    di(t("  Tarda unos minutos y descarga bastante. Si le falta alguna librería del sistema, ese instalador puede pedir tu contraseña (sudo).",
         "  It takes a few minutes and downloads quite a lot. If a system library is missing, that installer may ask for your password (sudo)."))
    if not si_no("instalar_hermes", t("¿Lo instalo?", "Install it?")): salir(t("Sin Hermes no puedo seguir. Vuelve cuando quieras.", "I can't continue without Hermes. Come back any time."))
    if PRUEBA: di("    " + t("(prueba) descargaría y ejecutaría ese instalador", "(dry run) would download and run that installer")); return True
    with tempfile.TemporaryDirectory() as d:
        g = Path(d) / "install.sh"
        try:
            with urllib.request.urlopen(guion, timeout=60) as r: g.write_bytes(r.read())
        except Exception as e: salir(t(f"No he podido descargarlo ({type(e).__name__}). Mira la conexión.", f"Download failed ({type(e).__name__}). Check the connection."))
        orden("bash", g, "--skip-setup", "--branch", HERMES_VERSION, stdin=subprocess.DEVNULL if RESP is not None else None)
    if not shutil.which("hermes"): salir(t("Hermes no ha quedado instalado. Lo que ha fallado está en ~/.hermes/logs/install.log", "Hermes was not installed. See ~/.hermes/logs/install.log"))
    bien(t("Hermes instalado", "Hermes installed")); return True


def persona(antes):
    titulo(4, t("Sobre ti", "About you"))
    while True:
        n = pregunta("nombre", t("¿Cómo te llamas? Jarvis te llamará así", "What's your name? Jarvis will call you that"), antes.get("nombre", ""))
        if n and re.fullmatch(r"[\w \-]{1,40}", n): break
        ojo(t("Solo letras, espacios y guiones.", "Letters, spaces and hyphens only."))
        if RESP is not None: salir("nombre")
    tz = antes.get("zona") or (salida("timedatectl", "show", "-p", "Timezone", "--value")[1] if shutil.which("timedatectl") else "") or "Europe/Madrid"
    while True:
        z = pregunta("zona", t("Zona horaria (p. ej. Europe/Madrid, America/Mexico_City)", "Time zone (e.g. Europe/London, America/New_York)"), tz if re.fullmatch(r"[\w+\-/]+", tz) else "Europe/Madrid")
        if re.fullmatch(r"[A-Za-z0-9_+\-/]+", z) and ".." not in z and (Path("/usr/share/zoneinfo") / z).is_file() or z == "UTC": break
        ojo(t("No conozco esa zona.", "Unknown time zone."))
        if RESP is not None: salir("zona")
    return n, z


def cerebro(cfg):
    titulo(5, t("La IA que usará Jarvis", "The AI Jarvis will use"))
    di(t("  Jarvis piensa con la IA de una empresa, y esa empresa te cobra por lo que uses. Necesitas una cuenta de API con saldo\n"
         "  (es distinta de la suscripción de ChatGPT, Claude o Gemini). Ponle un límite de gasto mensual en su web.",
         "  Jarvis thinks with a company's AI, and that company charges you for what you use. You need an API account with credit\n"
         "  (it's separate from a ChatGPT, Claude or Gemini subscription). Set a monthly spending limit on their website."))
    e = elige("empresa", t("¿Cuál quieres?", "Which one?"), [(k, v["nombre"] + (t(" · con la que está hecho y más probado", " · the one Jarvis was built and tested with") if k == "anthropic" else "")) for k, v in EMPRESAS.items()],
              list(EMPRESAS).index(cfg.get("empresa", "anthropic")) + 1)
    E = EMPRESAS[e]; di(t(f"  Crea tu clave aquí y cópiala: {E['web']}", f"  Create your key here and copy it: {E['web']}"))
    v, lista = pide_clave("clave_ia", t("Pega la clave", "Paste the key"), E["var"], lambda k: modelos(e, k))
    if v: env_pon({E["var"]: v})
    elif v == "": ojo(t("Sin clave Jarvis no puede contestar. Puedes ponerla otro día con ./instalar.sh", "Jarvis can't answer without a key. You can add it later with ./instalar.sh"))
    m = cfg.get("modelo") if cfg.get("empresa") == e else ""
    if lista:
        di(t(f"  El precio cambia mucho de un modelo a otro: {E['precios']}", f"  Prices vary a lot between models: {E['precios']}"))
        m = elige("modelo", t("¿Qué modelo?" + (" El primero es el recomendado" if e == "anthropic" else ""), "Which model?" + (" The first one is recommended" if e == "anthropic" else "")), [(x, x) for x in lista])
    return e, m


def cerebro_chatgpt():
    titulo(5, t("Tu cuenta de ChatGPT", "Your ChatGPT account"))
    di(t("  Se abre el menú de Hermes. Elige «ChatGPT or Codex Subscription», entra en la página que te diga con el código que te dé y escoge un modelo.",
         "  Hermes' menu will open. Pick \"ChatGPT or Codex Subscription\", open the page it shows, type the code it gives you and choose a model."))
    if si_no("entrar_chatgpt", t("¿Lo abro?", "Open it?")): orden("hermes", "model")


def no_tomar_sesiones():
    """Anthropic no permite que otros programas usen la sesión de una suscripción de Claude. Hermes, de fábrica, la cogería sola si la
    encuentra en este ordenador (auth.adopt_external_logins): se lo quitamos antes de que haga nada, y se comprueba."""
    if orden("hermes", "config", "set", "auth.adopt_external_logins", "false", ver=False):
        salir(t("No he podido impedir que Hermes use la sesión de Claude Code, y sin eso no sigo. Actualiza Hermes (hermes update) y repite.",
                "I couldn't stop Hermes from using Claude Code's sign-in, so I won't continue. Update Hermes (hermes update) and try again."))


def telegram():
    titulo(6, "Telegram")
    ya = (CANAL / ".env").exists() and (CANAL / "access.json").exists() if MODO == "claude" else env_tiene("TELEGRAM_BOT_TOKEN") and env_tiene("TELEGRAM_ALLOWED_USERS")
    if ya and not si_no(
            "telegram_cambiar", t("Telegram ya está conectado. ¿Quieres cambiarlo?", "Telegram is already connected. Change it?"), False): return True
    if not si_no("telegram", t("¿Conectamos Telegram? Es la forma más fácil de hablar con Jarvis desde el móvil", "Connect Telegram? It's the easiest way to talk to Jarvis from your phone")): return False
    di(t("  1. En Telegram, busca @BotFather (con la marca azul) y ábrelo.\n  2. Escríbele /newbot. Te pedirá un nombre («Jarvis») y un usuario que acabe en «bot».\n"
         "  3. Te dará un código largo (token). Es la llave de tu bot: no se lo des a nadie.",
         "  1. In Telegram, search for @BotFather (with the blue tick) and open it.\n  2. Send /newbot. It asks for a name (\"Jarvis\") and a username ending in \"bot\".\n"
         "  3. It gives you a long code (token). It's the key to your bot: don't share it."))
    api = lambda tok, m, **k: web(f"{API['telegram']}/bot{tok}/{m}", datos=k)["result"]
    # al quitar la clave guardada se vuelve a preguntar, porque se ha dicho que sí a cambiarla
    tok, bot = "", None
    for _ in range(3):
        tok = pregunta("telegram_token", t("Pega el código (no se verá)", "Paste the code (hidden)"), secreto=True)
        if not tok: return False
        try:
            if not re.fullmatch(r"\d+:[\w-]{20,}", tok): raise ValueError
            bot = api(tok, "getMe"); bien(f"@{bot['username']}"); break
        except Exception:
            mal(t("Ese código no vale. Cópialo entero.", "That code doesn't work. Copy it whole."))
            if RESP is not None: return False
    if not bot: return False
    marca = str(secrets.randbelow(9000) + 1000) if RESP is None else str(RESP.get("telegram_codigo", "1234"))
    di(t(f"  Ahora abre t.me/{bot['username']}, pulsa «Iniciar» y escríbele este número: ", f"  Now open t.me/{bot['username']}, press Start and send it this number: ") + color("1", marca))
    di(t("  Así sé cuál es tu cuenta, y Jarvis solo te hará caso a ti. Espero hasta 5 minutos…", "  That tells me which account is yours, so Jarvis only obeys you. Waiting up to 5 minutes…"))
    quien, desde, fin = None, 0, time.time() + (300 if RESP is None else 10)
    while time.time() < fin and not quien:
        try:
            for u in api(tok, "getUpdates", offset=desde, timeout=20 if RESP is None else 0):
                desde = u["update_id"] + 1; m = u.get("message") or {}
                if m.get("chat", {}).get("type") == "private" and marca in (m.get("text") or ""): quien = m["from"]
        except urllib.error.HTTPError as e:
            if e.code == 409: mal(t("Otro programa está usando ese bot. Páralo (hermes gateway stop) y repite.", "Another program is using that bot. Stop it (hermes gateway stop) and retry.")); return False
            time.sleep(2)
        except Exception: time.sleep(2)
    if not quien: mal(t("No me ha llegado el número. Puedes repetir este paso con ./instalar.sh", "I didn't get the number. You can repeat this step with ./instalar.sh")); return False
    bien(t(f"Eres {quien.get('first_name', '')}. Jarvis solo atenderá a tu cuenta.", f"You are {quien.get('first_name', '')}. Jarvis will only answer your account."))
    try: api(tok, "getUpdates", offset=desde, timeout=0)   # ese número ya está leído: que Jarvis no lo vea como un mensaje
    except Exception: pass
    if MODO != "claude": env_pon({"TELEGRAM_BOT_TOKEN": tok, "TELEGRAM_ALLOWED_USERS": quien["id"], "TELEGRAM_HOME_CHANNEL": quien["id"]})
    elif not PRUEBA:   # los dos archivos del canal oficial, con su formato: solo tú en la lista y nadie más puede emparejarse
        CANAL.mkdir(parents=True, exist_ok=True); CANAL.chmod(0o700)
        for n, c in ((".env", f"TELEGRAM_BOT_TOKEN={tok}\n"), ("access.json", json.dumps({"dmPolicy": "allowlist", "allowFrom": [str(quien["id"])], "groups": {}, "pending": {}}, indent=2))):
            fd = os.open(CANAL / n, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600); os.write(fd, c.encode()); os.close(fd); os.chmod(CANAL / n, 0o600)
    return True


MOTOR = {
    "claude": ("Claude Code", "claude", "curl -fsSL https://claude.ai/install.sh | bash", ["claude", "auth", "login"]),
    "codex": ("Codex (OpenAI)", "codex", "npm install -g --prefix ~/.local @openai/codex", ["codex", "login"]),
    "gemini": ("Gemini CLI (Google)", "gemini", "npm install -g --prefix ~/.local @google/gemini-cli", ["gemini"]),
}


PERIODICO = lambda: t("¿Quieres un periódico en PDF cada mañana? Gasta bastante de tu suscripción; las secciones se eligen hablando con Jarvis",
                      "Want a daily PDF newspaper? It uses a fair amount of your subscription; you choose the sections by talking to Jarvis")


APP = lambda: t("¿Quieres también la app de Jarvis para tu PC con Windows y la web para el móvil?", "Do you also want the Jarvis app for your Windows PC and the web app for your phone?")


def opcionales(cfg):
    titulo(7, t("Partes opcionales", "Optional parts"))
    di(t("  Di que no a lo que no tengas claro: todo se puede añadir otro día repitiendo este instalador.", "  Say no if unsure: you can add anything later by running this installer again."))
    o = {}
    di(); di(t("  Agentes: Jarvis puede crear IA propias para un trabajo (llevar facturas, un proyecto…), hacer encargos largos y prepararte\n"
               "  un periódico. Para eso hace falta una suscripción o cuenta de Claude, OpenAI o Gemini y su programa.",
               "  Agents: Jarvis can create dedicated AIs for a job (invoices, a project…), do long tasks and prepare a daily newspaper.\n"
               "  That needs a Claude, OpenAI or Gemini subscription or account, plus their program."))
    o["motor"] = elige("motor", t("¿Con cuál?", "Which one?"), [("no", t("Ninguna por ahora", "None for now"))] + [(k, v[0]) for k, v in MOTOR.items()], ["no", *MOTOR].index(cfg.get("motor", "no")) + 1)
    if o["motor"] != "no":
        nombre, prog, inst, entrar = MOTOR[o["motor"]]
        if not shutil.which(prog):
            di(t(f"  {nombre} no está instalado. Su instalación oficial es:", f"  {nombre} is not installed. Its official install command is:")); di("      " + inst)
            if "npm" in inst and not shutil.which("npm"): ojo(t("Antes necesitas Node.js (https://nodejs.org). Sáltalo y repite luego.", "You need Node.js first (https://nodejs.org). Skip it and come back later."))
            elif si_no("instalar_motor", t("¿La ejecuto?", "Run it?")): orden("bash", "-c", inst)
        if (shutil.which(prog) or PRUEBA) and si_no("entrar_motor", t(f"¿Entramos ahora con tu cuenta de {nombre}? (si ya has entrado, di que no)", f"Sign in to {nombre} now? (say no if you already did)"), False): orden(*entrar)
        o["periodico"] = si_no("periodico", PERIODICO(), cfg.get("periodico", False))
    di(); o["pc"] = si_no("pc", APP(), cfg.get("pc", False)); o["voz"] = False
    if o["pc"]:
        di(t("  Voz (opcional): con una clave de OpenAI hablas con Jarvis de viva voz; cobra por minuto. Si no la pones, hablarás con él por escrito.",
             "  Voice (optional): with an OpenAI key you talk to Jarvis out loud; it charges per minute. Without it, you'll talk to him in writing."))
        for r, var, url, emp in (("clave_voz", "VOICE_TOOLS_OPENAI_KEY", "https://platform.openai.com/api-keys", "openai"), ("clave_groq", "GROQ_API_KEY", "https://console.groq.com/keys", "groq")):
            di(f"  {url}")
            v, _ = pide_clave(r, t({"openai": "Clave de OpenAI para la voz", "groq": "Clave de Groq (reconoce «Hey Jarvis»)"}[emp], {"openai": "OpenAI key for voice", "groq": "Groq key (recognises \"Hey Jarvis\")"}[emp]), var,
                              lambda k, emp=emp: web(API[emp] + "/v1/models", {"authorization": f"Bearer {k}"}))
            if v: env_pon({var: v})
            if v == "": break
            o["voz"] = True
    return o


def puertos():
    """Los de este Jarvis (programas/agentes/puertos.py): en una máquina con varias personas, cada una tiene los suyos."""
    try: return json.loads(salida(sys.executable, REPO / "programas/agentes/puertos.py")[1])
    except ValueError: return {}


def linger():
    """Que siga encendido sin tu sesión abierta. A veces lo tiene que autorizar el administrador del ordenador."""
    u = getpass.getuser()
    if PRUEBA or salida("loginctl", "show-user", u, "-p", "Linger", "--value")[1] == "yes" or salida("loginctl", "enable-linger", u)[0] == 0: return
    di(t("  Para que Jarvis siga encendido cuando cierres la sesión hace falta permiso de administrador. La orden es:", "  Keeping Jarvis on after you log out needs administrator permission. The command is:")); di(f"      sudo loginctl enable-linger {u}")
    if shutil.which("sudo") and si_no("sudo_linger", t("¿La ejecuto? (si no eres el administrador, di que no y pásale esa línea)", "Run it? (if you're not the administrator, say no and send them that line)"), False): orden("sudo", "loginctl", "enable-linger", u)


def periodico():
    """Las librerías del periódico, en su propio entorno de Python dentro de tu carpeta."""
    v = CASA / ".local/share/jarvis-periodico"
    if not (v / "bin/python").exists() and orden(sys.executable, "-m", "venv", v, ver=False):
        shutil.rmtree(v, ignore_errors=True); ojo(t("Para el periódico falta un programa del sistema: sudo apt-get install -y python3-venv   Después repite ./instalar.sh", "The newspaper needs a system package: sudo apt-get install -y python3-venv   Then run ./instalar.sh again")); return False
    if orden(v / "bin/python", "-m", "pip", "install", "-q", "markdown", "pymupdf", "matplotlib", "pillow"): ojo(t("No se han podido descargar las librerías del periódico.", "Couldn't download the newspaper's libraries.")); return False
    d = CASA / "proyectos/periodico"
    if not PRUEBA and not (d / ".git").exists() and d.is_dir(): salida("git", "-C", d, "init", "-q")
    return True


def ajustes(cfg):
    """Lo que Jarvis necesita en la configuración de Hermes, con su propia orden (así la valida Hermes)."""
    E = EMPRESAS[cfg["empresa"]]; k = {"session_reset.mode": "daily", "session_reset.at_hour": "4", "gateway.message_timestamps.enabled": "true"}
    k["auth.adopt_external_logins"] = "false"
    if cfg.get("modelo") and MODO == "api": k.update({"model.provider": E["hermes"], "model.default": cfg["modelo"], "delegation.provider": E["hermes"], "delegation.model": cfg["modelo"]})
    if cfg.get("voz"): k.update({"stt.enabled": "true", "stt.provider": "groq", "stt.groq.language": IDIOMA, "voice.voice_chat_mode": "gpt-live", "voice.gpt_live.model": "gpt-live-1.1", "voice.gpt_live.voice": "cedar", "voice.gpt_live.idle_timeout_s": "12",
                                 "voice.gpt_live.instructions": (REPO / "plantillas" / ("voz.en.txt" if IDIOMA == "en" else "voz.es.txt")).read_text().replace("Tony", cfg["nombre"]).strip()})
    fallos = []
    for a, b in k.items():
        if PRUEBA: orden("hermes", "config", "set", a, b); continue
        c, s = salida("hermes", "config", "set", a, b)
        if c: fallos.append(f"{a}: {s.splitlines()[-1] if s else c}")
    for f in fallos: ojo(t("Hermes no ha aceptado un ajuste: ", "Hermes rejected a setting: ") + f)
    if cfg.get("pc") and not env_tiene("API_SERVER_KEY"): env_pon({"API_SERVER_ENABLED": "true", "API_SERVER_HOST": "127.0.0.1", "API_SERVER_KEY": secrets.token_urlsafe(32)})
    if cfg.get("pc") and not PRUEBA: env_pon({"API_SERVER_PORT": puertos().get("API_SERVER_PORT", 8642)})
    w = CASA / ".config/jarvis-apps/windows-mcp.json"
    if cfg.get("pc") and w.exists() and not PRUEBA:
        d = json.loads(w.read_text()); env_pon({"JARVIS_MANOS_CLAVE": d["token"]})   # la clave, en .env; en la configuración, solo su nombre
        for a, b in (("url", f"http://127.0.0.1:{d['puerto']}/mcp"), ("headers.Authorization", "Bearer ${JARVIS_MANOS_CLAVE}"), ("lazy", "true"), ("tools.exclude", '["PowerShell","Registry","FileSystem","Process","Scrape","Notification"]')):
            if salida("hermes", "config", "set", "mcp_servers.windows." + a, b)[0]: ojo(t("Las manos del PC hay que ponerlas a mano (guía).", "PC control must be configured by hand (see guide).")); break
    if not PRUEBA:
        p = HH / "propio" / "ia.json"
        try: d = json.loads(p.read_text())
        except (OSError, ValueError): d = {}
        if MODO == "api": d["api"] = cfg["empresa"]
        if MODO == "api" and cfg.get("modelo") and cfg["empresa"] != "anthropic": d.setdefault("modelos_api", {})[cfg["empresa"]] = {"fino": cfg["modelo"], "rapido": cfg["modelo"]}
        if cfg.get("motor", "no") != "no": d["agentes"] = cfg["motor"]
        p.parent.mkdir(parents=True, exist_ok=True); p.write_text(json.dumps(d, ensure_ascii=False, indent=1))


def reinicia_puente():
    if salida("systemctl", "--user", "is-active", "jarvis-hud-bridge.service")[1].strip() == "active": orden("systemctl", "--user", "restart", "jarvis-hud-bridge.service", ver=False)


def reiniciar_hermes(ver=False):
    # sin su servicio, «gateway restart» se quedaría ejecutándose aquí mismo
    if salida("systemctl", "--user", "cat", "hermes-gateway.service")[0] == 0: orden("hermes", "gateway", "restart", ver=ver, stdin=subprocess.DEVNULL)


def programador(cfg):
    """El primer agente: el que arregla y mejora este Jarvis. Solo si hay con qué hacerlo funcionar."""
    m = cfg.get("motor", "no"); prog = CASA / ".local/share/jarvis-agentes/agentes.py"
    if m == "no" or not shutil.which(MOTOR[m][1]) or PRUEBA or (CASA / "proyectos/agentes/programador").exists(): return
    di(); di(t("  Una última cosa: puedes tener un «Programador», un chat que mantiene a Jarvis. Le cuentas en tus palabras qué falla o qué te\n"
               "  gustaría, te explica lo que va a hacer y lo hace cuando le digas que sí. Usa tu cuenta de " + MOTOR[m][0] + "." + ("\n  Se queda siempre abierto y lo tienes en la app de Claude, como un chat más (activa Remote Control)." if m == "claude" else ""),
               "  One last thing: you can have a \"Programmer\", a chat that looks after Jarvis. Tell it in your own words what's wrong or what you'd\n"
               "  like; it explains what it will do and does it once you say yes. It uses your " + MOTOR[m][0] + " account." + ("\n  It stays open and you'll find it in the Claude app, like any other chat (this turns on Remote Control)." if m == "claude" else "")))
    if not si_no("programador", t("¿Lo creo?", "Create it?")): return
    c, s = salida(sys.executable, prog, "programador", plazo=180)
    if c: ojo(s.splitlines()[-1] if s else "?")
    else:
        try: app = json.loads(s).get("app", "")
        except ValueError: app = ""
        bien(t("Creado. ", "Created. ") + app); di(t("  También a través de Jarvis: «dile al programador que…»", "  Also through Jarvis: \"tell the programmer to…\""))


def copiar_piezas(cfg):
    if PRUEBA: di(t("  Copiaría las piezas de Jarvis a tu carpeta (detalle: ./install.sh --prueba)", "  Would copy Jarvis' files to your home folder (details: ./install.sh --prueba)")); return
    reg = INST / "ultima-copia.log"; INST.mkdir(parents=True, exist_ok=True)
    with open(reg, "w") as f:
        c = subprocess.run(["bash", str(REPO / "install.sh")], stdout=f, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                           env={**os.environ, "JARVIS_NOMBRE": cfg["nombre"], "JARVIS_ZONA": cfg["zona"], "JARVIS_IDIOMA": "English" if IDIOMA == "en" else "español", "JARVIS_ASISTENTE": "1"}).returncode
    if c: di(reg.read_text()[-1500:]); salir(t(f"Ha fallado la copia. Detalle: {reg}", f"Copy failed. Details: {reg}"))
    avisos = [l for l in reg.read_text().splitlines() if "[!]" in l]
    for a in avisos: ojo(re.sub(r"\x1b\[[\d;]*m|\[!\] ?", "", a))
    bien(t("Piezas de Jarvis copiadas", "Jarvis files copied")); apunta_version()
    tuyos = (INST / "conservados.txt").read_text().splitlines()
    if tuyos: ojo(t(f"{len(tuyos)} archivos que habías cambiado tú se quedan como estaban: {INST / 'conservados.txt'}", f"{len(tuyos)} files you had changed stay as they were: {INST / 'conservados.txt'}"))
    INST.joinpath("respuestas.json").write_text(json.dumps({**cfg, "idioma": IDIOMA}, ensure_ascii=False, indent=1))   # sin claves


def arrancar(cfg, systemd, tg):
    titulo(9, t("Arrancar", "Start"))
    if not systemd:
        ojo(t("Sin servicios de usuario, arráncalo tú con: hermes gateway run", "Without user services, start it yourself with: hermes gateway run")); return False
    if not tg and not cfg.get("pc"): ojo(t("Sin Telegram ni voz, puedes hablar con Jarvis aquí escribiendo: hermes", "Without Telegram or voice, you can talk to Jarvis here by typing: hermes")); return False
    if cfg.get("periodico") and not periodico(): cfg["periodico"] = False
    lista = ["Jarvis (hermes gateway)", "jarvis-cada-minuto.timer"] + (["jarvis-hud-bridge.service"] if cfg.get("pc") else []) + (["periodico.timer"] if cfg.get("periodico") else [])
    di("  " + ", ".join(lista))
    if not si_no("arrancar", t("¿Lo arranco ahora y lo dejo para que arranque solo?", "Start it now and have it start by itself?")): return False
    if orden("hermes", "gateway", "install", stdin=subprocess.DEVNULL):
        ojo(t("Hermes no ha podido instalar su servicio (mira el mensaje de arriba). Mientras tanto: hermes gateway run", "Hermes couldn't install its service (see the message above). Meanwhile: hermes gateway run")); return False
    reiniciar_hermes(True)
    for u in lista[1:]: orden("systemctl", "--user", "enable", u, ver=False); orden("systemctl", "--user", "restart", u)   # restart: coge las claves nuevas
    al_dia(cfg)
    linger()
    return True


def comprobar(cfg, arrancado=None):
    titulo(10, t("Comprobación", "Final check")); ok = True
    if PRUEBA: di(t("  (prueba) aquí comprobaría que todo responde", "  (dry run) would check that everything answers")); return True
    piezas = [HH / "SOUL.md", HH / "plugins/bienvenida/__init__.py", CASA / ".local/share/jarvis-agentes/agentes.py"]
    if all(p.exists() for p in piezas): bien(t("Las piezas están en su sitio", "All files are in place"))
    else: ok = False; mal(t("Faltan piezas: repite ./instalar.sh", "Some files are missing: run ./instalar.sh again"))
    if ENV.exists() and ENV.stat().st_mode & 0o077: os.chmod(ENV, 0o600)
    c, s = salida("hermes", "plugins", "list", "--json"); act = s if not c else salida("hermes", "plugins", "list")[1]
    (bien if "bienvenida" in act and "hilo-comun" in act else ojo)(t("Complementos de Jarvis", "Jarvis plugins"))
    if MODO == "api" and not env_tiene(EMPRESAS[cfg.get("empresa", "anthropic")]["var"]): ok = False; mal(t("Falta la clave de la IA: Jarvis no puede contestar", "The AI key is missing: Jarvis can't answer"))
    else:
        di(t("  Le hago una pregunta a Jarvis (cuesta céntimos)…", "  Asking Jarvis a question (costs cents)…"))
        c, s = salida("hermes", "-z", t("Contesta solo con la palabra: listo", "Answer only with the word: ready"), plazo=180)
        if not c and re.search(r"listo|ready", s, re.I): bien(t("Jarvis piensa y contesta", "Jarvis thinks and answers"))
        else: ok = False; mal(t("Jarvis no ha contestado. Lo último que ha dicho Hermes:", "Jarvis didn't answer. Last words from Hermes:")); di("      " + "\n      ".join(s.splitlines()[-4:]))
    if arrancado is not False:
        c, s = salida("systemctl", "--user", "is-active", "hermes-gateway.service")
        if s.strip() == "active": bien(t("Está encendido", "It's running"))
        else: ok = ok and arrancado is None; ojo(t("El servicio no está encendido: hermes gateway start", "The service is not running: hermes gateway start"))
    if cfg.get("pc"):
        try: web(f"http://127.0.0.1:{puertos().get('JARVIS_HUD_PORT', 8770)}/health", {"authorization": "Bearer " + (CASA / "jarvis-hud/server/hud_token").read_text().strip()}, plazo=10); bien(t("Conexión para la app", "Connection for the app"))
        except Exception: ojo(t("La conexión para la app no contesta todavía: journalctl --user -u jarvis-hud-bridge", "The connection for the app isn't answering yet: journalctl --user -u jarvis-hud-bridge"))
    if cfg.get("motor", "no") != "no" and not shutil.which(MOTOR[cfg["motor"]][1]): ojo(t(f"{MOTOR[cfg['motor']][0]} no está instalado: los agentes no funcionarán hasta que lo esté", f"{MOTOR[cfg['motor']][0]} is not installed: agents won't work until it is"))
    return ok


def saludo(cfg, tg):
    if not tg or not ((HC if MODO == "claude" else HH) / "propio" / "bienvenida-pendiente").exists(): return
    if not si_no("saludo", t("¿Le digo a Jarvis que te salude por Telegram?", "Shall Jarvis say hello on Telegram?")): return
    n = cfg["nombre"]
    txt = t(f"Hola, {n}. Soy Jarvis, tu asistente. Además de contestar puedo hacer cosas: avisarte, ordenar, automatizar lo que te aburre.\n\n"
            "Para serte útil de verdad me gustaría conocerte un poco. ¿A qué te dedicas?",
            f"Hi, {n}. I'm Jarvis, your assistant. Besides answering I can do things: remind you, sort things out, automate what bores you.\n\n"
            "To be really useful I'd like to know you a little. What do you do?")
    if (orden("jarvis-telegram", txt, ver=False) if MODO == "claude" else orden("hermes", "send", "-t", "telegram", txt, ver=False)) == 0: bien(t("Mira tu Telegram.", "Check your Telegram."))
    else: ojo(t("No he podido mandarlo. Escríbele tú «hola».", "I couldn't send it. Say \"hello\" to it yourself."))


def despues(cfg):
    di(); di(color("1;32", t("Jarvis está listo.", "Jarvis is ready.")))
    di(t("  · Háblale por Telegram, o escribe «hermes» aquí.\n  · ¿Algo falla? ./instalar.sh --comprobar\n  · Actualizar: ./instalar.sh --actualizar    · Quitar: ./instalar.sh --desinstalar",
         "  · Talk to it on Telegram, or type \"hermes\" here.\n  · Problems? ./instalar.sh --comprobar\n  · Update: ./instalar.sh --actualizar    · Remove: ./instalar.sh --desinstalar"))
    if cfg.get("pc"): app_windows()


# ------------------------------------------------------------------ modo suscripción de Claude: el Claude Code oficial, con tu sesión
def limpio(): return {k: v for k, v in os.environ.items() if k not in SIN_CLAVES} | {"PATH": f"{CASA}/.bun/bin:{RUTA}"}


def sesion_claude():
    """¿Has entrado con tu suscripción? Solo se le pregunta a Claude Code; sus credenciales no se leen ni se copian."""
    try:
        p = subprocess.run(["claude", "auth", "status"], capture_output=True, text=True, env=limpio(), timeout=60); d = json.loads(p.stdout)
        return bool(d.get("loggedIn")) and d.get("authMethod") == "claude.ai"
    except (OSError, ValueError, subprocess.TimeoutExpired): return False


def preparar_claude():
    titulo(3, "Claude Code")
    di(t("  Jarvis pensará con Claude Code, el programa oficial de Anthropic, y tu sesión. Es para tu uso personal.", "  Jarvis will think with Claude Code, Anthropic's official program, and your own sign-in. It's for your personal use."))
    for prog, nom, inst in (("claude", "Claude Code", "curl -fsSL https://claude.ai/install.sh | bash"), ("bun", t("Bun (lo pide el canal de Telegram)", "Bun (the Telegram channel needs it)"), "curl -fsSL https://bun.sh/install | bash")):
        if shutil.which(prog, path=limpio()["PATH"]): bien(nom); continue
        di(t(f"  Falta {nom}. Su instalación oficial es:", f"  {nom} is missing. Its official install command is:")); di("      " + inst)
        if not si_no("instalar_" + prog, t("¿La ejecuto?", "Run it?")): salir(t("Sin eso no puedo seguir en este modo.", "I can't continue in this mode without it."))
        orden("bash", "-c", inst)
        if not PRUEBA and not shutil.which(prog, path=limpio()["PATH"]): salir(t(f"{nom} no se ha instalado. Mira el error de arriba.", f"{nom} was not installed. See the error above."))
    if PRUEBA: di("    " + t("(prueba) comprobaría tu sesión y pondría el canal de Telegram", "(dry run) would check your sign-in and add the Telegram channel")); return
    if not sesion_claude():
        di(t("  Ahora entra con tu cuenta de Claude: abre la dirección que salga, acepta y, si te da un código, pégalo aquí.", "  Now sign in to your Claude account: open the address shown, accept and, if you get a code, paste it here."))
        orden("claude", "auth", "login", "--claudeai", env=limpio())
        if not sesion_claude(): salir(t("No veo tu sesión de suscripción. Repite cuando hayas podido entrar.", "I can't see your subscription sign-in. Try again once you've signed in."))
    bien(t("Has entrado con tu suscripción", "Signed in with your subscription"))
    orden("claude", "plugin", "marketplace", "add", "anthropics/claude-plugins-official", ver=False, env=limpio(), stdin=subprocess.DEVNULL)
    if orden("claude", "plugin", "install", "telegram@claude-plugins-official", "--scope", "user", env=limpio(), stdin=subprocess.DEVNULL): salir(t("No he podido poner el canal oficial de Telegram.", "I couldn't install the official Telegram channel."))
    bien(t("Canal oficial de Telegram", "Official Telegram channel"))


def copiar_claude(cfg):
    if PRUEBA: di(t(f"  Copiaría Jarvis a {CASA_CLAUDE} y {HC}", f"  Would copy Jarvis to {CASA_CLAUDE} and {HC}")); return
    nueva = not (HC / "modo-claude").exists(); lista = []; INST.mkdir(parents=True, exist_ok=True); creados, tuyos = open(INST / "creados.txt", "w"), []
    try: huellas = {l[66:]: l[:64] for l in (INST / "manifiesto.txt").read_text().splitlines() if len(l) > 66}
    except OSError: huellas = {}
    def pon(o, d, solo_si_falta=False):
        if d.exists() and solo_si_falta: return
        x = o.read_bytes()
        try: x = re.sub(r"\bTony\b", lambda _: cfg["nombre"], x.decode()).replace("Europe/Madrid", cfg["zona"]).replace("/home/usuario", str(CASA)).encode()
        except UnicodeDecodeError: pass
        if d.exists() and d.read_bytes() != x:
            if huellas and hashlib.sha256(d.read_bytes()).hexdigest() != huellas.get(str(d)): tuyos.append(str(d)); return   # lo has cambiado tú: se queda como está
            if not huellas: shutil.copy2(d, f"{d}.bak-{time.strftime('%Y%m%d-%H%M')}")
        if not d.exists(): creados.write(f"{d}\n"); creados.flush()
        d.parent.mkdir(parents=True, exist_ok=True); d.write_bytes(x); shutil.copymode(o, d)
        if not solo_si_falta: lista.append(d)
    M = REPO / "modo-claude"; BIN = CASA / ".local/bin"
    pon(M / "CLAUDE.md", CASA_CLAUDE / "CLAUDE.md"); pon(M / "settings.json", CASA_CLAUDE / ".claude/settings.json")
    for s in ("primer-encuentro", "montar-una-ia", "usar-el-pc-como-una-persona"): pon(REPO / f"hermes/skills/jarvis/{s}/SKILL.md", CASA_CLAUDE / f".claude/skills/{s}/SKILL.md")
    for p in ("bienvenida", "agentes"):
        for f in (REPO / "hermes/plugins" / p).glob("*.*"): pon(f, HC / "plugins" / p / f.name)
    for f in (REPO / "programas/agentes").glob("*.py"): pon(f, CASA / ".local/share/jarvis-agentes" / f.name)
    pon(REPO / "plantillas/programador/AGENTS.md", CASA / ".local/share/jarvis-agentes/programador.md")
    for f in ("jarvis-herramienta", "jarvis-telegram", "ia-agente", "jarvis-programador"): pon(REPO / "programas/bin" / f, BIN / f)
    pon(M / "jarvis-claude", BIN / "jarvis-claude")
    for u in ("jarvis-claude.service", "jarvis-claude-nuevo.service", "jarvis-claude-nuevo.timer"): pon(M / u, CASA / ".config/systemd/user" / u)
    for f in ("actualizar.py", "firmantes"): pon(REPO / "instalador" / f, YO / f)
    for f in (REPO / "hermes/plugins/actualizar-jarvis").glob("*.*"): pon(f, HC / "plugins/actualizar-jarvis" / f.name)
    for u in ("jarvis-actualizar.service", "jarvis-actualizar.timer"): pon(REPO / "systemd" / u, CASA / ".config/systemd/user" / u)
    if cfg.get("periodico"):
        D = CASA / "proyectos/periodico"
        for f in (REPO / "periodico").rglob("*"):
            if f.is_file(): pon(f, D / f.relative_to(REPO / "periodico"), f.name in ("SECCIONES.md", "TITULO.txt"))
        pon(REPO / "periodico/GUSTOS.example.md", D / "GUSTOS.md", True)
        pon(REPO / "hermes/skills/jarvis/periodico-a-tu-gusto/SKILL.md", CASA_CLAUDE / ".claude/skills/periodico-a-tu-gusto/SKILL.md")
        for u in ("periodico.service", "periodico.timer"): pon(REPO / "systemd" / u, CASA / ".config/systemd/user" / u)
    if cfg.get("pc"):   # la app, con el chat escrito: el mismo puente, sin Hermes
        if not (CASA / ".config/jarvis/puertos.env").exists(): salida(sys.executable, REPO / "programas/agentes/puertos.py", "elegir")
        for x in ("server", "mobile", "app"):
            for f in (REPO / "hud" / x).rglob("*"):
                if f.is_file(): pon(f, CASA / "jarvis-hud" / x / f.relative_to(REPO / "hud" / x))
        for p in ("pc-control", "mapa-documentos", "oficina"):
            for f in (REPO / "hermes/plugins" / p).glob("*.*"): pon(f, HC / "plugins" / p / f.name)
        pon(REPO / "programas/sesiones-claude/sesiones.py", CASA / ".local/share/sesiones-claude/sesiones.py"); pon(REPO / "hud/construir-app.sh", CASA / "jarvis-hud/construir-app.sh")
        w = CASA / ".config/jarvis-apps/windows-mcp.json"   # contraseña de las manos: la leen el puente y manos_proxy.py, nunca la IA
        if not w.exists():
            w.parent.mkdir(parents=True, exist_ok=True); w.parent.chmod(0o700)
            fd = os.open(w, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600); os.write(fd, json.dumps({"token": secrets.token_urlsafe(32), "puerto": puertos().get("JARVIS_MANOS_PORT", 8775)}).encode()); os.close(fd)
        pon(M / "jarvis-hud-bridge.service", CASA / ".config/systemd/user/jarvis-hud-bridge.service")
    (CASA_CLAUDE / "programas").mkdir(exist_ok=True); (HC / "propio").mkdir(parents=True, exist_ok=True); (HC / "modo-claude").touch()
    if not (CASA_CLAUDE / "MEMORIA.md").exists(): (CASA_CLAUDE / "MEMORIA.md").write_text("# Memoria\n\n")
    perfil = CASA_CLAUDE / "PERFIL.md"
    if not perfil.exists(): perfil.write_text(f"# Perfil\n\nTu dueño o dueña se llama {cfg['nombre']}.\n")
    if not (HC / "SOUL.md").exists(): (HC / "SOUL.md").symlink_to(perfil)   # la herramienta `bienvenida` escribe ahí el perfil
    if nueva:
        (HC / "propio/bienvenida-pendiente").touch()
        (HC / "propio/perfil.json").write_text(json.dumps({"nombre": cfg["nombre"], "idioma": "English" if IDIOMA == "en" else "español"}, ensure_ascii=False))
    (HC / "propio/ia.json").write_text(json.dumps({"agentes": "claude"}))
    (HC / "manos.json").write_text(json.dumps({"mcpServers": {"windows": {"command": "python3", "args": [str(CASA / ".local/share/jarvis-agentes/manos_proxy.py")]}} if cfg.get("pc") else {}}))
    INST.mkdir(parents=True, exist_ok=True)
    CASA_CLAUDE.chmod(0o700); HC.chmod(0o700)   # solo para este usuario del ordenador
    creados.close(); INST.joinpath("conservados.txt").write_text("".join(f"{x}\n" for x in tuyos))
    huellas = {**{k: v for k, v in huellas.items() if Path(k).is_file()}, **{str(d): hashlib.sha256(d.read_bytes()).hexdigest() for d in lista}}
    INST.joinpath("manifiesto.txt").write_text("".join(f"{h}  {d}\n" for d, h in sorted(huellas.items()))); apunta_version()
    if tuyos: ojo(t(f"{len(tuyos)} archivos que habías cambiado tú se quedan como estaban: {INST / 'conservados.txt'}", f"{len(tuyos)} files you had changed stay as they were: {INST / 'conservados.txt'}"))
    INST.joinpath("respuestas.json").write_text(json.dumps({**cfg, "idioma": IDIOMA}, ensure_ascii=False, indent=1))
    orden("systemctl", "--user", "daemon-reload", ver=False); bien(t(f"Jarvis copiado en {CASA_CLAUDE}", f"Jarvis copied to {CASA_CLAUDE}"))


def comprobar_claude(cfg, encendido=True):
    titulo(10, t("Comprobación", "Final check")); ok = True
    if PRUEBA: di(t("  (prueba) aquí comprobaría que todo responde", "  (dry run) would check that everything answers")); return True
    for v, s, m in ((CASA_CLAUDE.joinpath("CLAUDE.md").exists(), t("Las piezas están en su sitio", "All files are in place"), t("Faltan piezas: repite ./instalar.sh", "Files missing: run ./instalar.sh again")),
                    (sesion_claude(), t("Tu sesión de Claude", "Your Claude sign-in"), t("No has entrado en Claude Code: claude auth login", "Not signed in to Claude Code: claude auth login")),
                    ((CANAL / "access.json").exists(), t("Telegram, solo para ti", "Telegram, only for you"), t("Telegram no está conectado: repite ./instalar.sh", "Telegram is not connected: run ./instalar.sh again"))):
        (bien if v else mal)(s if v else m); ok = ok and bool(v)
    if ok:
        di(t("  Le hago una pregunta a Jarvis (gasta un poco de tu suscripción)…", "  Asking Jarvis a question (uses a bit of your subscription)…"))
        p = subprocess.run(["claude", "-p", t("Contesta solo con la palabra: listo", "Answer only with the word: ready"), "--no-session-persistence"], cwd=CASA_CLAUDE, env={**limpio(), "HERMES_HOME": str(HC)}, capture_output=True, text=True, stdin=subprocess.DEVNULL)
        if p.returncode == 0 and re.search("listo|ready", p.stdout, re.I): bien(t("Jarvis piensa y contesta", "Jarvis thinks and answers"))
        else: ok = False; mal((p.stdout + p.stderr).strip()[-300:])
    if encendido:
        J = str(CASA / ".local/bin/jarvis-claude"); atascado = False
        for _ in range(8):   # las preguntas tardan unos segundos en salir
            time.sleep(2); atascado = salida(J, "atascado")[0] == 0
            if atascado: break
        if atascado: ok = False; mal(t("Está esperando una respuesta en su pantalla y por eso no contesta. Escribe  jarvis-claude ver , contesta que sí y sal con Ctrl+B y después D", "It's waiting for an answer on its screen, so it can't reply. Type  jarvis-claude ver , answer yes and leave with Ctrl+B, then D"))
        elif salida("tmux", "-L", "jarvis", "has-session", "-t", "jarvis")[0] == 0: bien(t("Está encendido", "It's running"))
        else: ok = False; mal(t("No está encendido: systemctl --user start jarvis-claude.service", "It's not running: systemctl --user start jarvis-claude.service"))
    return ok


def primera_vez():
    """Claude Code pregunta cosas la primera vez. Sin contestarlas, Jarvis se queda parado en una pantalla que nadie ve."""
    if not PRUEBA and not (HC / "preguntas-hechas").exists() and RESP is None:
        di(t("  Voy a abrir Claude Code una vez, porque la primera vez hace preguntas: si te fías de la carpeta de Jarvis, si activas Remote Control… Contesta que sí a todas («Yes» o «y»). Cuando veas el cuadro para escribir, escribe /exit.",
             "  I'll open Claude Code once, because it asks a few questions the first time: whether you trust Jarvis' folder, whether to enable Remote Control… Answer yes to all of them (\"Yes\" or \"y\"). When you see the text box, type /exit.")); pregunta("abrir", t("Pulsa Intro", "Press Enter"))
        salida("systemctl", "--user", "stop", "jarvis-claude.service"); subprocess.run([str(CASA / ".local/bin/jarvis-claude"), "primera"], cwd=CASA_CLAUDE, env=limpio()); (HC / "preguntas-hechas").touch()


def instalar_claude(antes, systemd):
    cfg = dict(antes, modo="claude"); preparar_claude(); cfg["nombre"], cfg["zona"] = persona(antes); tg = telegram()
    if not tg: salir(t("En este modo se habla con Jarvis por Telegram: hace falta conectarlo.", "In this mode you talk to Jarvis on Telegram, so it must be connected."))
    titulo(7, t("Partes opcionales", "Optional parts"))
    cfg["periodico"] = si_no("periodico", PERIODICO(), cfg.get("periodico", False)); cfg["pc"] = si_no("pc", APP(), cfg.get("pc", False))
    titulo(8, t("Instalar", "Install"))
    if not si_no("instalar", t("Ya lo tengo todo. ¿Copio Jarvis en tu carpeta personal?", "I have everything. Copy Jarvis into your home folder?")): return
    copiar_claude(cfg)
    if cfg["periodico"] and periodico() and systemd: orden("systemctl", "--user", "enable", "--now", "periodico.timer")
    titulo(9, t("Arrancar", "Start"))
    primera_vez()
    enc = systemd and si_no("arrancar", t("¿Lo arranco ahora y lo dejo para que arranque solo?", "Start it now and have it start by itself?"))
    if enc:
        orden("systemctl", "--user", "enable", "--now", "jarvis-claude.service", "jarvis-claude-nuevo.timer")
        if cfg.get("pc"): orden("systemctl", "--user", "enable", "jarvis-hud-bridge.service", ver=False); orden("systemctl", "--user", "restart", "jarvis-hud-bridge.service")
        al_dia(cfg); linger()
    elif not systemd: ojo(t("Arráncalo tú con: jarvis-claude iniciar", "Start it yourself with: jarvis-claude iniciar"))
    ok = comprobar_claude(cfg, enc)
    if ok: programador({**cfg, "motor": "claude"}); saludo(cfg, tg)
    if not PRUEBA:
        di(); di(color("1;32", t("Jarvis está listo.", "Jarvis is ready.")) if ok else t("Casi está: arregla lo marcado con ✘ y ejecuta ./instalar.sh --comprobar", "Almost there: fix the lines marked ✘ and run ./instalar.sh --comprobar"))
        di(t("  · Háblale por Telegram. Cuando necesite permiso para algo, te lo preguntará allí con botones.\n  · Para verlo trabajar: jarvis-claude ver (y para salir, Ctrl+B y después D).\n  · Cambiar de modo, actualizar o quitar: ./instalar.sh, --actualizar, --desinstalar",
             "  · Talk to it on Telegram. When it needs permission, it will ask you there with buttons.\n  · To watch it work: jarvis-claude ver (to leave: Ctrl+B, then D).\n  · Change mode, update or remove: ./instalar.sh, --actualizar, --desinstalar"))
        if cfg.get("pc"): app_windows()


def app_windows():
    di(t("  · App de Windows: 1) aquí, ejecuta  ~/jarvis-hud/construir-app.sh   2) en el PC, sigue docs/es/INSTALACION.md, «La app de Windows».",
         "  · Windows app: 1) here, run  ~/jarvis-hud/construir-app.sh   2) on the PC, follow docs/en/INSTALL.md, \"The Windows app\"."))


def desinstalar():
    titulo("", t("Quitar Jarvis", "Remove Jarvis")); man = INST / "manifiesto.txt"
    if not man.exists(): salir(t("No encuentro la lista de lo instalado.", "I can't find the list of installed files."))
    archivos = [(l[:64], Path(l[66:])) for l in man.read_text().splitlines() if len(l) > 66]
    di(t(f"  Voy a parar sus servicios y a borrar los {len(archivos)} archivos que puse.\n  No toco: lo que hayas cambiado tú, tus claves (.env), tu SOUL.md, la memoria, tus agentes, tus proyectos ni Hermes.",
         f"  I'll stop its services and delete the {len(archivos)} files I installed.\n  I won't touch: anything you changed, your keys (.env), SOUL.md, memory, your agents, your projects or Hermes."))
    if not si_no("desinstalar", t("¿Sigo?", "Continue?"), False): return
    ud = CASA / ".config/systemd/user"
    unidades = [p.name for _, p in archivos if p.parent == ud] + [p.name for g in ("jarvis-agente-*", "jarvis-aviso-*") for p in ud.glob(g)]
    if unidades: orden("systemctl", "--user", "disable", "--now", *unidades, ver=False)
    if not PRUEBA:
        for g in ("jarvis-agente-*", "jarvis-aviso-*"):   # sin los programas de Jarvis, estos avisos ya no harían nada
            for p in ud.glob(g): p.unlink()
    for p in sorted({p.relative_to(HH / "plugins").parts[0] for _, p in archivos if (HH / "plugins") in p.parents}): orden("hermes", "plugins", "disable", p, ver=False, stdin=subprocess.DEVNULL)
    tuyos, n = [], 0
    for h, p in archivos:
        if not p.is_file(): continue
        if hashlib.sha256(p.read_bytes()).hexdigest() != h: tuyos.append(p); continue
        if not PRUEBA:
            p.unlink(); d = p.parent
            while d != CASA and CASA in d.parents:
                if d.name == "__pycache__": break
                pc = d / "__pycache__"
                if pc.is_dir(): shutil.rmtree(pc, ignore_errors=True)
                try: d.rmdir()
                except OSError: break
                d = d.parent
        n += 1
    if not PRUEBA:
        (HH / "propio" / "bienvenida-pendiente").unlink(missing_ok=True); man.rename(man.with_name(f"manifiesto-desinstalado-{time.strftime('%Y%m%d-%H%M')}.txt")); orden("systemctl", "--user", "daemon-reload", ver=False)
    bien(t(f"{n} archivos {'se borrarían' if PRUEBA else 'borrados'}", f"{n} files {'would be deleted' if PRUEBA else 'deleted'}"))
    if tuyos:
        di(t("  Estos los has cambiado tú y los dejo:", "  You changed these, so I left them:"))
        for p in tuyos[:20]: di(f"      {p}")
    if MODO == "claude":
        if not PRUEBA: (HC / "modo-claude").unlink(missing_ok=True)
        di(t(f"  Quedan tu carpeta {CASA_CLAUDE} (memoria y programas), Claude Code y la conexión de Telegram ({CANAL}).\n  Si no vas a volver a usarlo, borra también el bot en @BotFather (/deletebot).",
             f"  Left in place: your folder {CASA_CLAUDE} (memory and programs), Claude Code and the Telegram connection ({CANAL}).\n  If you won't use it again, delete the bot too in @BotFather (/deletebot).")); return
    reiniciar_hermes()
    di(t("  Hermes sigue instalado. Para quitarlo: hermes uninstall   (con --full borra también claves y memoria)\n  En las webs de cada empresa, borra las claves que ya no uses.",
         "  Hermes is still installed. To remove it: hermes uninstall   (--full also deletes keys and memory)\n  Delete the keys you no longer use on each company's website."))


def main():
    global IDIOMA, PRUEBA, MODO, INST
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for o in ("prueba", "actualizar", "comprobar", "desinstalar"): p.add_argument("--" + o, action="store_true")
    p.add_argument("--aplicar", action="store_true", help=argparse.SUPPRESS)   # lo usa actualizar.py: copia las piezas, sin preguntar ni arrancar nada
    p.add_argument("--dry-run", dest="prueba", action="store_true"); p.add_argument("--idioma", choices=("es", "en")); a = p.parse_args(); PRUEBA = a.prueba
    if (HC / "modo-claude").exists(): INST = HC / "propio" / "instalacion"
    try: antes = json.loads((INST / "respuestas.json").read_text())
    except (OSError, ValueError): antes = {}
    IDIOMA = a.idioma or antes.get("idioma") or ""
    if not IDIOMA:
        di("1. Español   2. English"); IDIOMA = "en" if pregunta("idioma", "Idioma / Language", "1") in ("2", "en") else "es"
    MODO = antes.get("modo", "api")
    if a.aplicar:
        if not antes: salir("sin instalar")
        return (copiar_claude if MODO == "claude" else copiar_piezas)(antes)
    ya = YO / "versiones" / puesta() / "instalador/asistente.py"
    if num(version()) < num(puesta()) and ya.is_file() and not PRUEBA: os.execv(sys.executable, [sys.executable, str(ya), *sys.argv[1:]])   # esta carpeta se ha quedado antigua: sigue la versión instalada
    if a.desinstalar: return desinstalar()
    if a.comprobar and not antes: salir(t("Todavía no está instalado: ejecuta ./instalar.sh", "Not installed yet: run ./instalar.sh"))
    if a.comprobar: return sys.exit(0 if (comprobar_claude if MODO == "claude" else comprobar)(antes) else 1)
    if a.actualizar:
        if not antes: salir(t("Todavía no está instalado: ejecuta ./instalar.sh", "Not installed yet: run ./instalar.sh"))
        titulo("", t("Actualizar Jarvis", "Update Jarvis"))
        if (YO / "actualizar.py").exists():   # lo normal: solo versiones publicadas y firmadas, con copia y vuelta atrás
            if PRUEBA: di(salida(sys.executable, YO / "actualizar.py", "pedir", '{"accion": "buscar"}', plazo=300)[1]); return
            al_dia(antes); sys.exit(subprocess.run([sys.executable, str(YO / "actualizar.py"), "ahora"]).returncode)
        # instalaciones de antes de que hubiera actualizador: esta vez, con lo que se acaba de descargar; desde ahora, con él
        if MODO == "claude":
            copiar_claude(antes); al_dia(antes); primera_vez(); orden("systemctl", "--user", "restart", "jarvis-claude.service", ver=False); reinicia_puente(); comprobar_claude(antes); app_al_dia()
            if (CASA / "proyectos/agentes/programador").exists():   # los de antes no salían en la app de Claude
                c, x = salida(sys.executable, CASA / ".local/share/jarvis-agentes/agentes.py", "encender", "programador", plazo=180)
                try: d = json.loads(x); (bien if d.get("donde") else ojo)(t("Programador. ", "Programmer. ") + (d.get("donde") or d.get("aviso", "")))
                except ValueError: ojo(x[-300:])
            else: programador({**antes, "motor": "claude"})
            return
        copiar_piezas(antes); al_dia(antes); reiniciar_hermes(); reinicia_puente(); comprobar(antes); app_al_dia(); return
    di(color("1;36", "J A R V I S")); di(t("Te guío paso a paso. Puedes parar cuando quieras (Ctrl+C) y repetirlo: no se pierde nada.", "I'll guide you step by step. You can stop any time (Ctrl+C) and run it again: nothing is lost."))
    if PRUEBA: ojo(t("Modo de prueba: no se instala ni se guarda nada.", "Dry run: nothing is installed or saved."))
    MODO = como_pagas(antes); systemd = requisitos(MODO)
    if MODO != "claude" and (HC / "modo-claude").exists() and not PRUEBA:   # cambia de modo: el otro Jarvis se apaga (dos a la vez se pelearían por el bot)
        orden("systemctl", "--user", "disable", "--now", "jarvis-claude.service", "jarvis-claude-nuevo.timer", ver=False); (HC / "modo-claude").unlink()
    if MODO == "claude":
        INST = HC / "propio" / "instalacion"
        if shutil.which("hermes") and salida("systemctl", "--user", "is-active", "hermes-gateway.service")[1].strip() == "active":
            ojo(t("Ya tienes Jarvis con Hermes encendido. Usa otro bot de Telegram, o páralo antes: hermes gateway stop", "Jarvis with Hermes is already running. Use another Telegram bot, or stop it first: hermes gateway stop"))
        return instalar_claude(antes, systemd)
    INST = HH / "propio" / "instalacion"; hermes(); no_tomar_sesiones(); cfg = dict(antes, modo=MODO)
    cfg["nombre"], cfg["zona"] = persona(antes)
    if MODO == "chatgpt": cerebro_chatgpt()
    else: cfg["empresa"], cfg["modelo"] = cerebro(antes)
    tg = telegram(); cfg.update(opcionales(antes))
    titulo(8, t("Instalar", "Install"))
    if not si_no("instalar", t("Ya lo tengo todo. ¿Copio Jarvis en tu carpeta personal?", "I have everything. Copy Jarvis into your home folder?")): salir(t("De acuerdo, lo dejo aquí. Tus claves ya guardadas se quedan en ~/.hermes/.env", "OK, stopping here. Keys already saved stay in ~/.hermes/.env"))
    copiar_piezas(cfg); ajustes(cfg); arr = arrancar(cfg, systemd, tg); ok = comprobar(cfg, arr)
    if ok: programador(cfg); saludo(cfg, tg)
    if not PRUEBA: despues(cfg) if ok else di(t("\nCasi está: arregla lo marcado con ✘ y ejecuta ./instalar.sh --comprobar", "\nAlmost there: fix the lines marked ✘ and run ./instalar.sh --comprobar"))


if __name__ == "__main__":
    try: main()
    except KeyboardInterrupt: di(); di(t("Parado. Puedes seguir cuando quieras con ./instalar.sh", "Stopped. Continue any time with ./instalar.sh"))
