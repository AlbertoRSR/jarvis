#!/usr/bin/env python3
"""Mantiene Jarvis al día desde GitHub. Solo instala versiones publicadas (etiquetas vX.Y.Z) firmadas con la clave de «firmantes».

  actualizar.py servicio              lo que hace el temporizador, una vez al día: mira y, según lo que hayas elegido, instala o avisa
  actualizar.py pedir '{"accion": …}' estado | buscar | instalar | modo (con "modo": solo | avisar) | volver   (Jarvis y la app)
  actualizar.py ahora                 mira e instala ya, a la vista (./instalar.sh --actualizar)

Qué no hace nunca: instalar algo sin firma o firmado por otra clave, volver a una versión anterior a la que hay, tocar lo que hayas cambiado tú,
ni reiniciar Jarvis mientras lo usas. Antes guarda una copia, después comprueba, y si algo falla vuelve solo a la de antes.
"""
import contextlib
import fcntl
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

CASA = Path.home()
YO = CASA / ".local/share/jarvis-actualizar"
FIRMANTES, ESTADO, VERSIONES, COPIAS, REPO, CURSO = (YO / x for x in ("firmantes", "estado.json", "versiones", "copias", "repo.git", "en-curso.json"))
AJUSTES = CASA / ".config/jarvis/actualizar.json"
URL = os.environ.get("JARVIS_REPO", "https://github.com/AlbertoRSR/jarvis.git")
CLAUDE = (CASA / ".jarvis/modo-claude").exists()
HH = CASA / (".jarvis" if CLAUDE else ".hermes")
INST = HH / "propio/instalacion"
SERVICIOS = ["hermes-gateway.service", "jarvis-claude.service", "jarvis-hud-bridge.service"]
os.environ["PATH"] = os.pathsep.join([str(CASA / ".local/bin"), str(HH / "hermes-agent/.hermes/bin"), str(CASA / ".bun/bin"), os.environ.get("PATH", "")])


class Mal(Exception): pass


def lee(p, d=None):
    try: x = json.loads(p.read_text()); return x if isinstance(x, dict) else (d or {})
    except (OSError, ValueError): return dict(d or {})


def pon(p, x):
    p.parent.mkdir(parents=True, exist_ok=True); t = p.with_name(p.name + ".tmp")
    with open(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f: json.dump(x, f, ensure_ascii=False, indent=1); f.flush(); os.fsync(f.fileno())
    os.replace(t, p)


def apunta(**k): pon(ESTADO, {**lee(ESTADO), **k})
def num(v): return tuple(int(x) for x in v.split("."))
def vale(v): return bool(re.fullmatch(r"(0|[1-9]\d{0,3})(\.(0|[1-9]\d{0,3})){2}", str(v or "")))
def instalada(): v = lee(INST / "version.json").get("version"); return v if vale(v) else "0.0.0"
def modo(): return "solo" if lee(AJUSTES).get("modo") == "solo" else "avisar"
def ingles(): return lee(INST / "respuestas.json").get("idioma") == "en"
def t(es, en): return en if ingles() else es
def huella(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def dice(s): print(time.strftime("%H:%M:%S ") + s, flush=True)


def corre(*a, plazo=120, **k):
    try: p = subprocess.run([str(x) for x in a], capture_output=True, text=True, timeout=plazo, stdin=subprocess.DEVNULL, **k); return p.returncode, p.stdout, p.stderr
    except (OSError, subprocess.TimeoutExpired) as e: return 1, "", str(e)


def avisa(s):
    dice(s)
    if CLAUDE: corre(CASA / ".local/bin/jarvis-telegram", s, plazo=60)
    else: corre("hermes", "send", "-t", "telegram", s, plazo=90)


# ------------------------------------------------------------------ mirar, bajar y comprobar la firma
def git(*a, plazo=300, sueltos=()):
    """git sin la configuración de nadie: ni ganchos, ni otros programas, ni más caminos que el de la dirección de siempre."""
    env = {"PATH": os.environ["PATH"], "HOME": str(YO), "LANG": "C", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null", "GIT_TERMINAL_PROMPT": "0"}
    proto = "file" if URL.startswith(("/", "file://")) else "https"
    return corre("git", "-c", "protocol.allow=never", "-c", f"protocol.{proto}.allow=always", "-c", "core.hooksPath=/dev/null", "-c", "transfer.fsckObjects=true",
                 "-c", "http.lowSpeedLimit=500", "-c", "http.lowSpeedTime=60", *sueltos, *a, plazo=plazo, env=env)


def publicadas():
    c, o, e = git("ls-remote", "--tags", "--refs", URL, "refs/tags/v*", plazo=90)
    if c: raise Mal(t("no he podido mirar GitHub", "I couldn't check GitHub"))
    vs = {m.group(1) for l in o.splitlines() if (m := re.search(r"\trefs/tags/v(\S+)$", l)) and vale(m.group(1))}
    return sorted(vs, key=num, reverse=True)


def comprobada(v):
    """Baja la etiqueta vX.Y.Z y comprueba quién la firma y que sea de verdad la de esa versión. Devuelve el commit, o lanza Mal."""
    ref = f"refs/tags/v{v}"
    if not (REPO / "HEAD").exists(): REPO.parent.mkdir(parents=True, exist_ok=True); git("init", "-q", "--bare", REPO)
    c, _, e = git("-C", REPO, "fetch", "-q", "--depth", "1", "--no-tags", "--force", URL, f"{ref}:{ref}", plazo=1200)
    if c: raise Mal(t("la descarga se ha cortado", "the download was interrupted"))
    if git("-C", REPO, "cat-file", "-t", ref)[1].strip() != "tag": raise Mal(t("no está firmada", "it isn't signed"))
    _, cab, _ = git("-C", REPO, "cat-file", "tag", ref); cab = cab.split("\n\n", 1)[0].splitlines()
    # el nombre firmado tiene que ser el mismo: así nadie puede enseñar una versión vieja, bien firmada, como si fuera nueva
    if f"tag v{v}" not in cab or "type commit" not in cab: raise Mal(t("la firma es de otra versión", "the signature is for another version"))
    if not FIRMANTES.is_file(): raise Mal(t("falta la clave con la que se comprueban las firmas", "the key used to check signatures is missing"))
    c, o, e = git("-C", REPO, "verify-tag", "--raw", ref, sueltos=("-c", "gpg.format=ssh", "-c", f"gpg.ssh.allowedSignersFile={FIRMANTES}", "-c", "gpg.ssh.program=ssh-keygen"))
    if c or not re.search(r'^Good "git" signature for \S+ with ', e + o, re.M): raise Mal(t("la firma no es la de Jarvis", "the signature isn't Jarvis' own"))
    commit = next(l[7:] for l in cab if l.startswith("object ")); c, o, _ = git("-C", REPO, "show", f"{commit}:VERSION")
    if c or o.strip() != v: raise Mal(t("el contenido no corresponde a esa versión", "the contents don't match that version"))
    return commit


def busca():
    """La versión más nueva que se puede instalar: {version, commit, resumen, necesita} o None. Nunca una anterior ni igual a la que hay."""
    hay, est = instalada(), lee(ESTADO); malas = []
    for v in [v for v in publicadas() if num(v) > num(hay)][:5]:
        if v in est.get("fallidas", []): continue
        try: commit = comprobada(v)
        except Mal as e:
            if "corta" in str(e) or "interrupted" in str(e): raise
            malas.append(f"{v}: {e}"); dice(f"descartada la {v}: {e}"); continue
        ficha = {}
        c, o, _ = git("-C", REPO, "show", f"{commit}:publicacion.json")
        with contextlib.suppress(ValueError): ficha = json.loads(o) if not c else {}
        linea = lambda k: " ".join(str(ficha.get(k + ("_en" if ingles() else "")) or ficha.get(k) or "").split())[:300]
        apunta(mirado=time.time(), nueva={"version": v, "commit": commit, "resumen": linea("resumen"), "necesita": linea("necesita")}, malas=malas); return lee(ESTADO)["nueva"]
    if malas and malas != est.get("malas"): avisa(t("He visto en GitHub una versión de Jarvis que no puedo dar por buena, y no la instalo (", "I found a Jarvis version on GitHub that I can't trust, so I won't install it (") + malas[0] + ").")
    apunta(mirado=time.time(), nueva=None, malas=malas); return None


def saca(v, commit):
    """Los archivos de esa versión, en su carpeta. Hasta que no están todos no lleva su nombre definitivo."""
    d = VERSIONES / v; tmp = VERSIONES / f".{v}.a-medias"
    shutil.rmtree(tmp, ignore_errors=True); shutil.rmtree(d, ignore_errors=True); tmp.mkdir(parents=True)
    env = {"PATH": os.environ["PATH"], "HOME": str(YO), "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null"}
    p = subprocess.run(["git", "-C", str(REPO), "archive", "--format=tar", commit], capture_output=True, env=env, timeout=300)
    if p.returncode: raise Mal(t("la descarga no está entera", "the download is incomplete"))
    with tarfile.open(fileobj=io.BytesIO(p.stdout)) as a:
        for m in a.getmembers():   # nada que se salga de su carpeta, ni enlaces
            if not (m.isfile() or m.isdir()) or m.name.startswith("/") or ".." in Path(m.name).parts: raise Mal(t("trae archivos raros", "it contains suspicious files"))
        a.extractall(tmp, **({"filter": "data"} if hasattr(tarfile, "data_filter") else {}))
    tmp.rename(d); return d


# ------------------------------------------------------------------ no molestar
def en_uso(quieto=600):
    """Por qué no es buen momento, o ''."""
    ahora = time.time(); reciente = lambda p: p.exists() and ahora - p.stat().st_mtime < quieto
    c, o, _ = corre("journalctl", "--user", "-u", "jarvis-hud-bridge", "--since", f"-{quieto} sec", "--no-pager", "-o", "cat")
    if re.search(r"POST /(voz-transcripcion|ask|ask-stream|live/session|verify)\b", o): return "conversación en la app"
    if CLAUDE:
        d = CASA / ".claude/projects" / re.sub(r"[^A-Za-z0-9]", "-", str(CASA / "jarvis-casa"))
        if d.is_dir() and any(reciente(f) for f in d.glob("*.jsonl")): return "conversación"
    else:
        try: cola = (HH / "logs/agent.log").read_bytes()[-200_000:].decode(errors="replace")
        except OSError: cola = ""
        desde = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora - quieto))
        if any(l[:19] >= desde and re.search(r"agent\.(conversation_loop|tool_executor)", l) for l in cola.splitlines() if re.match(r"\d{4}-", l)): return "Jarvis está trabajando"
    for f in (CASA / "proyectos/agentes").glob("*/.agente/turno.lock"):
        with contextlib.suppress(OSError), open(f) as fh:
            try: fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError: return "un agente está con un encargo"
    for u in ("periodico.service",):
        if corre("systemctl", "--user", "is-active", u)[1].strip() in ("active", "activating"): return "se está haciendo el periódico"
    B = CASA / ".cache/jarvis-docs"   # la app dice cada poco cuánto lleva el PC sin usarse
    with contextlib.suppress(OSError, ValueError):
        if ahora - float((B / "app-latido").read_text()) < 90 and float((B / "app-quieto").read_text()) < quieto: return "estás con el ordenador"
    return ""


# ------------------------------------------------------------------ copia, instalar, comprobar y volver
def manifiesto():
    try: return {l[66:]: l[:64] for l in (INST / "manifiesto.txt").read_text().splitlines() if len(l) > 66}
    except OSError: return {}


def guarda(v):
    """Copia de todo lo que puso el instalador y de sus ajustes. Solo la puede leer esta persona."""
    COPIAS.mkdir(parents=True, exist_ok=True); COPIAS.chmod(0o700); f = COPIAS / f"{instalada()}-{time.strftime('%Y%m%d-%H%M%S')}-{time.time_ns() % 10**6}.tar"
    que = {Path(p) for p in manifiesto()} | set(INST.glob("*")) | {HH / "config.yaml", HH / "manos.json", HH / "propio/ia.json", YO / "actualizar.py", FIRMANTES}
    os.close(os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
    with tarfile.open(f, "w") as a:
        for p in sorted(que):
            if p.is_file() and CASA in p.parents: a.add(p, arcname=str(p.relative_to(CASA)), recursive=False)
    for vieja in sorted(COPIAS.glob("*.tar"), key=lambda p: p.stat().st_mtime)[:-3]: vieja.unlink()
    return f


def activos(): return [s for s in SERVICIOS if corre("systemctl", "--user", "is-active", s)[1].strip() == "active"]


def reinicia(ss):
    corre("systemctl", "--user", "daemon-reload")
    for s in ss:
        if s == "hermes-gateway.service": corre("hermes", "gateway", "restart", plazo=180)
        else: corre("systemctl", "--user", "restart", s, plazo=120)


def sano(ss, espera=90):
    """'' si todo responde; si no, qué falla. No gasta IA."""
    for p in manifiesto():
        if p.endswith(".py") and Path(p).is_file():
            try: compile(Path(p).read_bytes(), p, "exec")
            except (SyntaxError, ValueError) as e: return f"{Path(p).name}: {e}"
    fin, falta = time.time() + espera, ""; seguidas = 0
    puerto = 8770
    with contextlib.suppress(OSError): puerto = int((re.search(r"JARVIS_HUD_PORT=(\d+)", (CASA / ".config/jarvis/puertos.env").read_text()) or [0, 8770])[1])
    while time.time() < fin:
        falta = next((s for s in ss if corre("systemctl", "--user", "is-active", s)[1].strip() != "active"), "")
        if not falta and "jarvis-hud-bridge.service" in ss:
            try:
                r = urllib.request.Request(f"http://127.0.0.1:{puerto}/health", headers={"authorization": "Bearer " + (CASA / "jarvis-hud/server/hud_token").read_text().strip()})
                with urllib.request.urlopen(r, timeout=8) as x: falta = "" if x.status == 200 else "la conexión de la app"
            except Exception: falta = "la conexión de la app"
        seguidas = 0 if falta else seguidas + 1
        if seguidas >= 3: return ""   # tres veces seguidas: uno que se cae y se levanta sin parar no cuenta como bueno
        time.sleep(float(os.environ.get("JARVIS_PAUSA", 5)))
    return falta


def vuelve(copia, ss):
    """Deja los archivos como estaban: quita los que se crearon y repone la copia."""
    try: creados = (INST / "creados.txt").read_text().splitlines()
    except OSError: creados = []
    with tarfile.open(copia) as a:
        dentro = set(a.getnames())
        for c in creados:
            p = Path(c)
            if CASA in p.parents and str(p.relative_to(CASA)) not in dentro and p.is_file(): p.unlink()
        for m in a.getmembers():
            if not m.isfile() or m.name.startswith("/") or ".." in Path(m.name).parts: continue
            p = CASA / m.name; p.parent.mkdir(parents=True, exist_ok=True); x = p.with_name(p.name + ".vuelta")
            with open(os.open(x, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, m.mode & 0o777), "wb") as f: shutil.copyfileobj(a.extractfile(m), f)
            os.chmod(x, m.mode & 0o777); os.replace(x, p)
    (INST / "creados.txt").unlink(missing_ok=True); reinicia(ss)


def recupera():
    """Si la última vez se quedó a medias (se fue la luz, se apagó el servidor), primero se vuelve a lo de antes."""
    c = lee(CURSO)
    if not c: return
    dice("una actualización se quedó a medias: vuelvo a la de antes"); vuelve(Path(c["copia"]), c["servicios"]); CURSO.unlink()
    apunta(fallidas=[*lee(ESTADO).get("fallidas", []), c["version"]][-10:]); avisa(t(f"La actualización a la {c['version']} se quedó a medias y he vuelto a la {instalada()}. Todo sigue como estaba.", f"The update to {c['version']} was interrupted, so I went back to {instalada()}. Everything is as it was."))


def _pone(v, d, ss):
    """Copia la versión con su propio instalador, reinicia y comprueba. '' si todo va bien."""
    with open(YO / "ultima.log", "w") as f:
        try: c = subprocess.run([sys.executable, str(d / "instalador/asistente.py"), "--aplicar"], stdout=f, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=1800, env={**os.environ, "JARVIS_NOVEDADES": "1"}).returncode
        except subprocess.TimeoutExpired: c = 1
    if c: return t("no se ha podido copiar entera", "it couldn't be copied completely")
    if instalada() != v: return t("no ha quedado bien puesta", "it wasn't installed properly")
    reinicia(ss); return sano(ss)


def instala(n):
    v = n["version"]
    if not vale(v) or num(v) <= num(instalada()): raise Mal(t("esa versión no es más nueva que la que hay", "that version isn't newer than the one installed"))
    d = saca(v, comprobada(v)); antes, ss = instalada(), activos(); copia = guarda(v)
    (INST / "creados.txt").unlink(missing_ok=True); pon(CURSO, {"version": v, "copia": str(copia), "servicios": ss, "desde": time.time()})
    try: fallo = _pone(v, d, ss)
    except Exception as e: fallo = f"{type(e).__name__}: {e}"[:200]   # disco lleno, permisos…: también se vuelve atrás
    if fallo:
        dice("falla: " + fallo); vuelve(copia, ss); CURSO.unlink(missing_ok=True); apunta(fallidas=[*lee(ESTADO).get("fallidas", []), v][-10:], nueva=None); peor = sano(ss)
        avisa(t(f"He probado la versión {v} de Jarvis y algo no iba bien ({fallo}), así que he vuelto a la {antes}. ", f"I tried Jarvis {v} and something was wrong ({fallo}), so I went back to {antes}. ")
              + (t("Pero ahora no responde " + peor + ": hay que mirarlo.", peor + " isn't responding now and needs a look.") if peor else t("Todo sigue como estaba.", "Everything is as it was."))); return False
    CURSO.unlink(missing_ok=True); (INST / "creados.txt").unlink(missing_ok=True); apunta(nueva=None, anterior={"version": antes, "copia": str(copia)}, instalada_el=time.time())
    for x in VERSIONES.iterdir():
        if x.name not in (v, antes): shutil.rmtree(x, ignore_errors=True)
    try: tuyos = len((INST / "conservados.txt").read_text().splitlines())
    except OSError: tuyos = 0
    app = rehaz_app()
    nuevo = novedades(d / "hud/app/novedades.json", antes, v)
    cuenta = t(" Esto es lo nuevo:", " Here's what's new:") + "".join(f"\n\n• {x}" for x in nuevo) + "\n\n" if nuevo else " " + n.get("resumen", "")
    avisa(t(f"Me he actualizado a la {v}.", f"I've updated to {v}.") + cuenta + (t(f" He dejado como estaban {tuyos} archivos que habías cambiado tú.", f" I left {tuyos} files you had changed as they were.") if tuyos else "") + app); return True


def novedades(lista, antes, v):
    """Lo nuevo desde «antes» hasta «v», en frases para personas (hud/app/novedades.json). Primero, lo de la más reciente."""
    todas = lee(lista); vs = sorted((x for x in todas if vale(x) and num(antes) < num(x) <= num(v)), key=num, reverse=True)
    return [str(f) for x in vs if isinstance(todas[x], dict) for f in todas[x].get("en" if ingles() else "es", [])][:12]


def rehaz_app():
    """La app de Windows, solo si la usa y si ha cambiado. El PC la coge después con su propio actualizador (comprueba la suma y sabe volver atrás)."""
    H = CASA / "jarvis-hud"; con = H / "construir-app.sh"
    if not con.exists() or not ((H / "jarvis-app.zip").exists() or list((H / "dist").glob("JarvisHUD-v*.zip"))): return ""
    f = hashlib.sha256(con.read_bytes())
    for p in sorted(Path(x) for x in manifiesto() if x.startswith(str(H / "app") + "/")):
        if p.is_file(): f.update(str(p.relative_to(H)).encode() + b"\0" + p.read_bytes())
    with contextlib.suppress(OSError):
        if (H / "dist/fuente.txt").read_text() == f.hexdigest(): return ""
    dice("construyo la app de Windows"); c, o, e = corre("nice", "-n", "15", "bash", con, plazo=3600)
    if c: dice((o + e)[-800:]); return t(" La app del PC no he podido prepararla: sigue la de antes.", " I couldn't build the PC app, so you still have the previous one.")
    (H / "dist").mkdir(exist_ok=True); (H / "dist/fuente.txt").write_text(f.hexdigest())
    return t(" La app del PC se cambiará sola esta noche, o cuando me lo pidas.", " The PC app will update itself tonight, or when you ask me to.")


# ------------------------------------------------------------------ quién lo pide
def servicio():
    recupera(); est = lee(ESTADO); pedida = est.get("pedida"); apunta(pedida=None)
    if pedida == "volver": return volver()
    try: n = busca()
    except Mal as e:
        dice(str(e))
        if pedida: avisa(t("No he podido actualizarme: ", "I couldn't update: ") + str(e) + ".")
        return
    if not n:
        if pedida: avisa(t(f"Ya tengo la última versión, la {instalada()}.", f"I already have the latest version, {instalada()}."))
        return
    if not pedida and (modo() == "avisar" or n["necesita"]):
        if est.get("avisada") != n["version"]:
            avisa(t(f"Hay una versión nueva de Jarvis, la {n['version']}. ", f"There's a new version of Jarvis, {n['version']}. ") + n["resumen"] + (t(" Necesita algo de ti: ", " It needs something from you: ") + n["necesita"] if n["necesita"] else "") + t(" ¿La instalo?", " Shall I install it?")); apunta(avisada=n["version"])
        return
    fin = time.time() + float(os.environ.get("JARVIS_ESPERA", 3 * 3600))
    while por := en_uso(90 if pedida else 600):
        dice("espero: " + por)
        if time.time() > fin: return dice("hoy no ha habido un buen momento; mañana lo intento otra vez")
        time.sleep(float(os.environ.get("JARVIS_PAUSA", 60)))
    try: instala(n)
    except Mal as e: avisa(t("No he instalado la versión nueva: ", "I didn't install the new version: ") + str(e) + ".")


def volver():
    a = lee(ESTADO).get("anterior") or {}
    if not a or not Path(a["copia"]).is_file(): return avisa(t("No tengo guardada ninguna versión anterior.", "I don't have a previous version saved."))
    while en_uso(90): time.sleep(20)
    v, ss = instalada(), activos(); vuelve(Path(a["copia"]), ss); m = sano(ss); apunta(anterior=None, fallidas=[*lee(ESTADO).get("fallidas", []), v][-10:]); ajusta("avisar")
    avisa(t(f"He vuelto a la versión {instalada()}. Desde ahora te aviso antes de actualizar.", f"I'm back on version {instalada()}. From now on I'll ask before updating.") + (t(" Pero no responde ", " But this isn't responding: ") + m + "." if m else ""))


def ajusta(m):
    if m not in ("solo", "avisar"): raise Mal("modo: solo | avisar")
    pon(AJUSTES, {**lee(AJUSTES), "modo": m})


def pedir(a):
    ac = a.get("accion"); est = lee(ESTADO)
    if ac == "modo": ajusta(a.get("modo")); ac = "estado"
    if ac == "estado":
        n = est.get("nueva") or None
        return {"instalada": instalada(), "modo": modo(), "nueva": {k: n[k] for k in ("version", "resumen", "necesita")} if n and num(n["version"]) > num(instalada()) else None,
                "mirado": time.strftime("%Y-%m-%d %H:%M", time.localtime(est["mirado"])) if est.get("mirado") else "todavía no", "novedades": novedades(CASA / "jarvis-hud/app/novedades.json", "0.0.0", instalada())[:6], "se_puede_volver_a": (est.get("anterior") or {}).get("version")}
    if ac == "buscar":
        with cerrojo(): busca()
        return pedir({"accion": "estado"})
    if ac in ("instalar", "volver"):
        apunta(pedida=ac); c, _, e = corre("systemctl", "--user", "start", "--no-block", "jarvis-actualizar.service")
        if c: raise Mal("no he podido ponerlo en marcha: " + e.strip()[:200])
        return {"hecho": "En marcha. Espera a que terminemos de hablar, se hace solo y avisa por Telegram al acabar."}
    raise Mal("accion: estado | buscar | instalar | modo (solo o avisar) | volver")


@contextlib.contextmanager
def cerrojo():
    YO.mkdir(parents=True, exist_ok=True)
    with open(YO / ".cerrojo", "w") as f:
        try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError: raise Mal("ya hay una actualización en marcha")
        yield


def main():
    que = sys.argv[1] if len(sys.argv) > 1 else ""
    try:
        if que == "servicio":
            with cerrojo(): servicio()
        elif que == "ahora":
            with cerrojo():
                recupera(); n = busca()
                if not n: dice(t(f"Ya tienes la última versión, la {instalada()}.", f"You already have the latest version, {instalada()}.")); return 0
                dice(f"{n['version']}: {n['resumen']}")
                if n["necesita"] and input(t("Necesita algo de ti: ", "It needs something from you: ") + n["necesita"] + t(" ¿Sigo? (s/n) ", " Continue? (y/n) ")).strip().lower()[:1] not in ("s", "y"): return 0
                return 0 if instala(n) else 1
        elif que == "app":
            with cerrojo(): dice(rehaz_app().strip() or t("La app ya estaba al día.", "The app was already up to date."))
        elif que == "pedir": print(json.dumps(pedir(json.loads(sys.argv[2] if len(sys.argv) > 2 else "{}")), ensure_ascii=False))
        else: print(__doc__)
    except Mal as e: print(f"ERROR: {e}"); return 1
    return 0


if __name__ == "__main__": sys.exit(main())
