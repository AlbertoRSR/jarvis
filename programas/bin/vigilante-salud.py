#!/usr/bin/env python3
"""Vigilante de salud del servidor (3/12/2026). Programa SIN IA: no gasta nada.

Lo lanza el cron cada 10 minutos. Revisa Jarvis/Mauricio (Telegram), las sesiones de Claude, Google, las claves de
los modelos, disco y memoria, las tareas programadas de Hermes y los servicios de apoyo.

Tony: «que me avise SI HAY UN PROBLEMA, no cada 10 min». Por eso:
  - avisa por Telegram solo cuando algo pasa a estar mal (tras 2 revisiones seguidas, para no dar falsas alarmas),
  - y una vez cuando se arregla;
  - si nada cambia, no manda nada.
Los problemas abiertos quedan en ~/.local/state/vigilante-salud/problemas.md (el resumen matutino los menciona).
Estado: ~/.local/state/vigilante-salud/estado.json. Registro: vigilante.log en la misma carpeta.
Prueba sin mandar nada: vigilante-salud.py --prueba
"""
import json, os, re, shutil, subprocess, sys, time
from datetime import datetime, timezone

H = os.path.expanduser("~")
HERMES = f"{H}/.local/bin/hermes"
DIR = f"{H}/.local/state/vigilante-salud"
ESTADO = f"{DIR}/estado.json"
PROBLEMAS = f"{DIR}/problemas.md"
LOG = f"{DIR}/vigilante.log"
SEGUIDAS = 2                 # revisiones seguidas en fallo antes de avisar
PRUEBA = "--prueba" in sys.argv
os.environ["PATH"] = f"{H}/.local/bin:/usr/local/bin:/usr/bin:/bin"
# Desde el cron no hay sesión: sin esto, «systemctl --user» falla y todo parecería parado (falsa alarma del 3/12)
os.environ.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
os.environ.setdefault("DBUS_SESSION_BUS_ADDRESS", f"unix:path=/run/user/{os.getuid()}/bus")

# Sesiones de Claude que deben estar vivas: (nombre para Tony, socket de tmux, sesión de tmux)
# Rellena con tus sesiones de Claude Code en tmux: (nombre, socket de tmux, sesión de tmux)
SESIONES = [
    ("Mantenimiento", "jarvisgeneral", "jarvisgeneral"),
]
# Chats con relevo automático (13/12): uno por carpeta en chats/, se vigilan todos los que existan
import glob as _glob
# Carpetas con chats de relevo automático: (carpeta, socket de tmux, prefijo del nombre)
_CHATS_RELEVO = ()  # p. ej. (("/home/usuario/proyectos/mi-proyecto", "miproyecto", "Mi proyecto"),)
for _raiz, _sock, _pref in _CHATS_RELEVO:
    for _d in sorted(_glob.glob(f"{_raiz}/chats/*/relevo.conf")):
        _n = _d.split("/")[-2]
        SESIONES.append((f"{_pref}: {_n}", _sock, f"m-{_n}"))
# Textos en pantalla que significan «atascada esperando a Tony»
ATASCOS = [
    (r"trust this folder", "espera que aceptes «confiar en la carpeta»"),
    (r"Please run /login|Not logged in|/login to sign in", "ha perdido la sesión de Claude (hay que hacer /login)"),
    (r"Invalid API key", "clave de API no válida"),
    (r"Credit balance is too low", "sin saldo en la API"),
    (r"limit reached|Limit reached", "ha llegado al límite de uso de Claude"),
]


def sh(*a, timeout=60):
    try:
        return subprocess.run(list(a), capture_output=True, text=True, timeout=timeout)
    except Exception as e:
        return subprocess.CompletedProcess(a, 99, "", str(e))


def activo(servicio):
    out = sh("systemctl", "--user", "is-active", servicio).stdout.strip()
    return True if out == "" else out == "active"   # salida vacía = no se pudo preguntar: no es un fallo del servicio


def habilitado(servicio):
    return sh("systemctl", "--user", "is-enabled", servicio).stdout.strip() == "enabled"


def revisar():
    r = {}  # clave -> (ok, texto para Tony)

    # 1. Jarvis y Mauricio (Telegram, mismo servicio)
    ok, det = activo("hermes-gateway"), "el servicio está parado"
    if ok:
        try:
            st = json.load(open(f"{H}/.hermes/gateway_state.json"))
            tg = (st.get("platforms") or {}).get("telegram") or {}
            ok = tg.get("state") == "connected"
            det = f"Telegram está «{tg.get('state')}»" + (f": {tg.get('error_message')}" if tg.get("error_message") else "")
        except Exception as e:
            ok, det = False, f"no puedo leer su estado ({e})"
    r["jarvis"] = (ok, f"Jarvis y Mauricio no están conectados a Telegram: {det}")

    # 2. Sesiones de Claude
    try:
        pausa_tutor = time.time() < float(open(f"{H}/.claude/tutor-pausa-hasta").read().strip())
    except Exception:
        pausa_tutor = False
    for nombre, sock, ses in SESIONES:
        if nombre == "Tutor" and pausa_tutor:
            continue
        base = ["tmux", "-S", f"/tmp/tmux-{os.getuid()}/{sock}"]   # socket exacto (dentro de otro tmux, -L/por defecto se confunden)
        if sh(*base, "has-session", "-t", f"={ses}").returncode != 0:
            r[f"sesion:{nombre}"] = (False, f"La sesión «{nombre}» no está encendida")
            continue
        pantalla = sh(*base, "capture-pane", "-p", "-t", f"={ses}:").stdout
        motivo = next((m for patron, m in ATASCOS if re.search(patron, pantalla)), None)
        r[f"sesion:{nombre}"] = (motivo is None, f"La sesión «{nombre}» está atascada: {motivo}")

    # 3. Google (lo usa a diario el vigilante de correo; su registro dice si Google falla)
    ok, det = True, ""
    try:
        lineas = open(f"{H}/.hermes/vigilantes/vigilante.log", errors="ignore").read().splitlines()[-200:]
        ult = [l for l in lineas if re.match(r"\d{4}-\d\d-\d\d \d\d:\d\d", l) and ("gmail" in l.lower() or "google" in l.lower())]
        if ult:
            t = datetime.strptime(ult[-1][:19], "%Y-%m-%d %H:%M:%S").timestamp()
            texto = "\n".join(lineas[-40:])
            if "error" in ult[-1].lower() and time.time() - t < 40 * 60:
                ok = False
                det = "el permiso ha caducado: pídele a Jarvis que lo renueve" if "invalid_grant" in texto else ult[-1][20:140]
    except FileNotFoundError:
        pass
    r["google"] = (ok, f"Google (Gmail y Calendar) falla: {det}")

    # 4. Claves de los modelos (como mucho una consulta por hora; no gasta: no llama a ninguna IA)
    estado_claves = cargar().get("_claves", {})
    if time.time() - estado_claves.get("t", 0) > 3600:
        out = sh(HERMES, "auth", "list", timeout=90).stdout
        malas, prov = [], None
        for l in out.splitlines():
            m = re.match(r"^(\S+) \(\d+ credentials?\):", l)
            if m:
                prov = m.group(1)
            elif re.search(r"auth failed|exhausted|invalid|revoked", l, re.I):
                malas.append(f"{prov} ({re.search(r'(auth failed[^←]*|exhausted|invalid|revoked)', l, re.I).group(1).strip()})")
        estado_claves = {"t": time.time(), "malas": malas}
    try:
        log = open(f"{H}/.hermes/logs/agent.log", errors="ignore").read()[-400_000:]
        hace30 = datetime.now().strftime("%Y-%m-%d %H")  # hora actual
        sin_saldo = [l for l in log.splitlines()[-3000:] if "refused for billing/credits" in l and l.startswith(hace30)]
    except Exception:
        sin_saldo = []
    r["claves"] = (not estado_claves.get("malas"), "Clave de IA que falla: " + ", ".join(estado_claves.get("malas", [])) + " (mira el saldo o la clave en la consola de ese proveedor)")
    r["saldo_anthropic"] = (not sin_saldo, "Anthropic está rechazando llamadas por saldo: recarga en console.anthropic.com")

    # 5. Disco y memoria
    u = shutil.disk_usage("/")
    pct = u.used * 100 / u.total
    r["disco"] = (pct < 85, f"El disco está al {pct:.0f} % ({u.free // 2**30} GB libres)")
    mi = {l.split(":")[0]: int(l.split()[1]) for l in open("/proc/meminfo") if l.split()[1].isdigit()}
    disp = mi.get("MemAvailable", 0) / 2**20
    r["memoria"] = (disp > 1.5, f"Queda muy poca memoria libre ({disp:.1f} GB)")

    # 6. Tareas programadas de Hermes
    malas = []
    try:
        d = json.load(open(f"{H}/.hermes/cron/jobs.json"))
        jobs = d if isinstance(d, list) else d.get("jobs", d)
        jobs = list(jobs.values()) if isinstance(jobs, dict) else jobs
        ahora = datetime.now(timezone.utc)
        for j in jobs:
            if not j.get("enabled", True) or j.get("paused_at"):
                continue
            nombre = str(j.get("name") or j.get("id"))[:60]
            if j.get("last_status") not in (None, "ok") and (j.get("failure_streak") or 0) >= 1:
                malas.append(f"«{nombre}» falló ({str(j.get('last_error') or '')[:80]})")
            nr = j.get("next_run_at")
            if nr:
                try:
                    if (ahora - datetime.fromisoformat(nr)).total_seconds() > 45 * 60:
                        malas.append(f"«{nombre}» lleva más de 45 min sin ejecutarse cuando tocaba")
                except ValueError:
                    pass
    except Exception as e:
        malas.append(f"no puedo leer las tareas ({e})")
    r["tareas"] = (not malas, "Tareas programadas con problemas: " + "; ".join(malas))

    # 7. Servicios de apoyo
    for serv, nombre in [("jarvis-hud-bridge", "El puente de la app de voz (HUD)"), ("equipo-lab", "El laboratorio del Equipo Full")]:
        if habilitado(serv):
            r[f"servicio:{serv}"] = (activo(serv), f"{nombre} está parado")
    return r, estado_claves


def cargar():
    try:
        return json.load(open(ESTADO))
    except Exception:
        return {}


def registrar(txt):
    with open(LOG, "a") as f:
        f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + txt + "\n")


def telegram(txt):
    if PRUEBA:
        print("[no enviado, prueba] " + txt)
        return True
    ok = sh(HERMES, "send", "-t", "telegram", txt, timeout=60).returncode == 0
    registrar(("enviado: " if ok else "NO SE PUDO ENVIAR: ") + txt.replace("\n", " | "))
    return ok


def main():
    os.makedirs(DIR, exist_ok=True)
    estado = cargar()
    resultados, claves = revisar()
    nuevo = {"_claves": claves}
    avisos, arreglos, abiertos = [], [], []
    for k, (ok, texto) in resultados.items():
        prev = estado.get(k, {"fallos": 0, "avisado": False})
        if ok:
            if prev.get("avisado"):
                arreglos.append(prev.get("texto", k))
            nuevo[k] = {"fallos": 0, "avisado": False}
        else:
            fallos = prev.get("fallos", 0) + 1
            avisado = prev.get("avisado", False)
            if fallos >= SEGUIDAS and not avisado:
                avisos.append(texto)
                avisado = True
            nuevo[k] = {"fallos": fallos, "avisado": avisado, "texto": texto, "desde": prev.get("desde") or time.strftime("%d/%m %H:%M")}
            if avisado:
                abiertos.append(f"- {texto} (desde {nuevo[k]['desde']})")
    # Las comprobaciones que han desaparecido (p. ej. el tutor en pausa) cuentan como arregladas
    for k, v in estado.items():
        if not k.startswith("_") and k not in resultados and v.get("avisado"):
            nuevo[k] = {"fallos": 0, "avisado": False}
    if avisos:
        if not telegram("🩺 Vigilante del servidor — hay un problema:\n" + "\n".join(f"• {a}" for a in avisos)):
            for k, v in nuevo.items():   # si no se pudo enviar, se reintentará la próxima vez
                if not k.startswith("_") and v.get("texto") in avisos:
                    v["avisado"] = False
    if arreglos:
        telegram("✅ Vigilante del servidor — ya está arreglado:\n" + "\n".join(f"• {a}" for a in arreglos))
    if not PRUEBA:
        tmp = ESTADO + ".tmp"
        json.dump(nuevo, open(tmp, "w"), ensure_ascii=False, indent=1)
        os.replace(tmp, ESTADO)
        with open(PROBLEMAS, "w") as f:
            f.write("\n".join(abiertos) + ("\n" if abiertos else ""))
    else:
        for k, (ok, texto) in resultados.items():
            print(("OK   " if ok else "FALLO") + f" {k}" + ("" if ok else f" → {texto}"))


if __name__ == "__main__":
    main()
