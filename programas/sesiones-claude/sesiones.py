#!/usr/bin/env python3
"""Puente entre Jarvis y los chats de Claude Code del servidor (pasos fijos, sin IA).

Órdenes (salida en JSON):
  listar                         chats abiertos: nombre, si está ocupado, lo último que le dijo Tony y su última respuesta
  leer   <chat> [--n 3]          las últimas respuestas del chat
  enviar <chat> <texto> [--via voz|telegram] [--esperar S] [--respaldo]
                                 escribe en el chat por su buzón oficial (o, si falla, tecleando en su terminal tmux)
                                 y, si se pide, espera hasta S segundos a que conteste
  esperar <chat> --desde T [--max S]   espera la respuesta a un mensaje enviado en el instante T (segundos)
  avisar  <chat> --desde T [--max S]   igual, y cuando conteste manda la respuesta a Tony por Telegram
<chat> es el nombre corto del chat (ver CHATS) o cualquiera de sus nombres."""
import glob, json, os, re, socket, subprocess, sys, time
from datetime import datetime

HOME = os.path.expanduser("~")
SESIONES = f"{HOME}/.claude/sessions"
PROYECTOS = f"{HOME}/.claude/projects"
HERMES = f"{HOME}/.local/bin/hermes"
REGISTRO = f"{HOME}/.local/share/sesiones-claude/registro.log"
TMUX_SOCKETS = ["default", "jarvisgeneral"]  # sockets de tmux donde buscar tus chats
AGENTES = f"{HOME}/proyectos/agentes"
JARVIS = f"{HOME}/jarvis-casa"   # la conversación del propio Jarvis (modo suscripción): esa es la ventana principal, no un chat más


def _donde_era(ruta):
    """(carpeta, nombre) de un registro de conversación escrita en la terminal; None si no lo es."""
    cwd = nombre = None
    try:
        with open(ruta, encoding="utf-8", errors="replace") as fh:
            for i, l in enumerate(fh):
                if i > 80 or (cwd and nombre): break
                try: e = json.loads(l)
                except ValueError: continue
                if e.get("cwd") and e.get("entrypoint") == "cli": cwd = cwd or e["cwd"]
                nombre = nombre or e.get("customTitle") or e.get("agentName")
    except OSError:
        return None
    return (cwd, nombre) if cwd else None


def descubrir():
    """Tus chats, sin configurar nada: tus agentes (el Programador y los demás), los que tengas abiertos ahora y los del último mes.
    Cada chat se reconoce por su carpeta de trabajo."""
    out, vistos = {}, {JARVIS}

    def pon(cwd, nombre, para, otros=(), **mas):
        if not cwd or cwd in vistos: return
        vistos.add(cwd); base = re.sub(r"[^a-z0-9]+", "-", norm(nombre)).strip("-")[:32] or "chat"; clave, n = base, 2
        while clave in out: clave = f"{base}-{n}"; n += 1
        out[clave] = {"nombre": nombre, "cwd": cwd, "otros": list(otros), "para": para, **mas}
    for f in sorted(glob.glob(f"{AGENTES}/*/.agente/ficha.json")):
        try: d = json.load(open(f))
        except (OSError, ValueError): continue
        n = d.get("nombre") or f.split("/")[-3]; TMUX_SOCKETS.append(f"jarvis-chat-{n}")
        pon(f"{AGENTES}/{n}", n.replace("-", " ").capitalize(), d.get("para") or "Agente tuyo", ["mantenimiento", "el chat de mantenimiento"] if n == "programador" else (), agente=n)
    abiertas = []
    for f in glob.glob(f"{SESIONES}/*.json"):
        try: d = json.load(open(f))
        except (OSError, ValueError): continue
        if d.get("kind") == "interactive" and vivo(d.get("pid")): abiertas.append(d)
    for d in sorted(abiertas, key=lambda d: -d.get("updatedAt", 0)):
        cwd = d.get("cwd") or ""; pon(cwd, d.get("name") or os.path.basename(cwd) or "Chat", "En " + cwd.replace(HOME, "~"))
    recientes = []
    for c in glob.glob(f"{PROYECTOS}/*/"):
        r = max(glob.glob(c + "*.jsonl"), key=os.path.getmtime, default=None)
        if r and time.time() - os.path.getmtime(r) < 30 * 86400: recientes.append(r)
    for r in sorted(recientes, key=os.path.getmtime, reverse=True)[:40]:
        d = _donde_era(r)
        if d and os.path.isdir(d[0]) and len(out) < 40: pon(d[0], d[1] or os.path.basename(d[0]) or "Chat", "En " + d[0].replace(HOME, "~"))
    return out


CHATS = {}
if os.environ.get("SESIONES_PRUEBA_CWD"):  # solo para pruebas: un chat de usar y tirar
    CHATS["prueba"] = {"nombre": "chat de prueba", "cwd": os.environ["SESIONES_PRUEBA_CWD"], "otros": [], "para": "pruebas"}
    TMUX_SOCKETS.append("prueba")


def log(*a):
    os.makedirs(os.path.dirname(REGISTRO), exist_ok=True)
    with open(REGISTRO, "a") as f:
        f.write(datetime.now().strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a) + "\n")


def vivo(pid):
    try:
        os.kill(int(pid), 0); return True
    except (OSError, ValueError):
        return False


def norm(s):
    return re.sub(r"[^a-z0-9 ]", "", s.lower().replace("-", " ")).strip()


CHATS.update({k: v for k, v in descubrir().items() if k not in CHATS})


def registro(clave):
    """El último registro de ese chat, aunque ya esté cerrado."""
    f = ficha(clave)
    if f: return transcript(f)
    return max(glob.glob(f"{PROYECTOS}/{re.sub(r'[^A-Za-z0-9]', '-', CHATS[clave]['cwd'])}/*.jsonl"), key=os.path.getmtime, default=None)


def buscar_chat(nombre):
    n = norm(nombre)
    for clave, c in CHATS.items():
        if n in [norm(clave), norm(c["nombre"])] + [norm(x) for x in c["otros"]]:
            return clave
    raise SystemExit(json.dumps({"error": f"no conozco el chat «{nombre}». Chats: {', '.join(CHATS)}"}, ensure_ascii=False))


def ficha(clave):
    """La sesión viva de ese chat (la interactiva más reciente en su carpeta), o None."""
    cwd = CHATS[clave]["cwd"]
    mejores = []
    for f in glob.glob(f"{SESIONES}/*.json"):
        try:
            d = json.load(open(f))
        except (OSError, ValueError):
            continue
        if d.get("cwd") == cwd and d.get("kind") == "interactive" and vivo(d.get("pid")):
            mejores.append(d)
    return max(mejores, key=lambda d: d.get("updatedAt", 0)) if mejores else None


def transcript(f):
    """Ruta del registro (.jsonl) de la sesión."""
    proyecto = re.sub(r"[^A-Za-z0-9]", "-", f["cwd"])
    return f"{PROYECTOS}/{proyecto}/{f['sessionId']}.jsonl"


def ultimas_entradas(ruta, bytes_=3_000_000):
    """Las entradas del final del registro (lee solo los últimos MB: hay registros de 100 MB)."""
    try:
        with open(ruta, "rb") as fh:
            fh.seek(0, 2); tam = fh.tell(); fh.seek(max(0, tam - bytes_))
            datos = fh.read().decode("utf-8", "replace").splitlines()[1:]
    except OSError:
        return []
    out = []
    for linea in datos:
        try:
            out.append(json.loads(linea))
        except ValueError:
            pass
    return out


def ts(e):
    try:
        return datetime.fromisoformat(e["timestamp"].replace("Z", "+00:00")).timestamp()
    except (KeyError, ValueError, AttributeError):
        return 0.0


def texto_de(e):
    c = (e.get("message") or {}).get("content")
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        return "\n".join(b.get("text", "") for b in c if isinstance(b, dict) and b.get("type") == "text")
    return ""


def es_humano(e):
    """Mensaje escrito por una persona (no resultados de herramientas)."""
    if e.get("type") != "user" or e.get("isMeta"):
        return False
    c = (e.get("message") or {}).get("content")
    if isinstance(c, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in c):
        return False
    t = texto_de(e).strip()
    return bool(t) and not t.startswith("<")


def respuestas(entradas, desde=0.0):
    return [(ts(e), texto_de(e).strip()) for e in entradas
            if e.get("type") == "assistant" and ts(e) > desde and texto_de(e).strip()]


def corta(t, n):
    t = re.sub(r"\s+", " ", t).strip()
    return t if len(t) <= n else t[: n - 1] + "…"


def hora(t):
    return datetime.fromtimestamp(t).strftime("%H:%M") if t else None


# ------------------------------------------------------------------ órdenes
def listar():
    out = []
    for clave, c in CHATS.items():
        f = ficha(clave)
        item = {"chat": clave, "nombre": c["nombre"], "para_que": c["para"], "abierto": bool(f), "agente": bool(c.get("agente"))}
        ruta = registro(clave)
        if ruta:
            ent = ultimas_entradas(ruta, 3_000_000 if f else 600_000)
            hum = [e for e in ent if es_humano(e)]
            resp = respuestas(ent)
            item.update({"ocupado": bool(f) and f.get("status") == "busy",
                         "ultimo_mensaje_recibido": hora(ts(hum[-1])) if hum else None,
                         "minutos_desde_ultimo_mensaje": round((time.time() - ts(hum[-1])) / 60) if hum else None,
                         "ultimo_mensaje_texto": corta(texto_de(hum[-1]), 160) if hum else None,
                         "ultima_respuesta": corta(resp[-1][1], 240) if resp else None})
        out.append(item)
    return {"chats": out, "nota": "«minutos_desde_ultimo_mensaje» ayuda a saber con qué chat estaba hablando Tony hace poco."}


ARTEFACTO = re.compile(r"https://claude\.ai/(?:artifact|public/artifacts)/[A-Za-z0-9_-]+")
PEER = re.compile(r"<cross-session-message[^>]*>(.*?)</cross-session-message>", re.S)


def turnos_de_agente(clave, n=40):
    """Un agente que trabaja con Codex o Gemini, o que aún no ha hablado: sus encargos y respuestas."""
    out = []
    for r in sorted(glob.glob(f"{CHATS[clave]['cwd']}/.agente/respuestas/*.json"))[-n:]:
        try: d = json.load(open(r))
        except (OSError, ValueError): continue
        for quien, texto, cuando in (("jarvis", d.get("mensaje"), d.get("inicio")), ("chat", d.get("respuesta") or d.get("error"), d.get("fin"))):
            if not texto: continue
            try: t = datetime.strptime(cuando, "%Y-%m-%d %H:%M:%S")
            except (TypeError, ValueError): t = datetime.fromtimestamp(os.path.getmtime(r))
            out.append({"quien": quien, "t": t.timestamp(), "hora": t.strftime("%d/%m %H:%M"), "texto": str(texto)[:12000], "artefactos": sorted(set(ARTEFACTO.findall(str(texto))))})
    return out


def conversacion(clave, n=40):
    """Los últimos turnos legibles (Tony, Jarvis o compañeros, y el chat), con los artefactos que aparecen."""
    f = ficha(clave) or {}; ruta = registro(clave)
    if not ruta:
        return {"chat": clave, "nombre": CHATS[clave]["nombre"], "ocupado": False, "turnos": turnos_de_agente(clave, n)}
    turnos, ventana = [], 6_000_000
    while True:  # hacia atrás hasta tener n turnos (hay registros llenos de salidas enormes de herramientas)
        entradas = ultimas_entradas(ruta, ventana)
        if sum(1 for e in entradas if (e.get("type") == "assistant" and texto_de(e).strip()) or es_humano(e)) >= n or ventana >= 120_000_000:
            break
        ventana *= 3
    for e in entradas:
        t, tipo = texto_de(e).strip(), e.get("type")
        if not t:
            continue
        if tipo == "assistant":
            quien = "chat"
        elif tipo == "user" and es_humano(e):
            quien = "dueno"
        elif tipo == "user" and ((e.get("origin") or {}).get("kind") == "peer" or PEER.search(t)):
            m = PEER.search(t)
            if m:
                t = m.group(1).strip()
            else:  # «Another Claude session sent a message:\n<texto>\n\nThis came from another Claude session…»
                t = t.split("\n", 1)[-1].split("\n\nThis came from another Claude session")[0].strip()
            t = t.split("<artifact-content-authored-by-others/>")[0].strip()  # aviso técnico que añade Claude Code
            quien = "companero"
            if t.startswith("[Mensaje de Tony, dictado a Jarvis"):
                quien, t = "jarvis", t.split("]", 1)[-1].strip()
            elif t.startswith("[Aviso de Jarvis]"):
                quien = "jarvis"
        else:
            continue
        if turnos and turnos[-1]["quien"] == quien == "chat" and ts(e) - turnos[-1]["t"] < 600:
            turnos[-1]["texto"] += "\n\n" + t; turnos[-1]["t"] = ts(e)
        else:
            turnos.append({"quien": quien, "t": ts(e), "texto": t})
    turnos = turnos[-n:]
    for x in turnos:
        x["hora"] = datetime.fromtimestamp(x["t"]).strftime("%d/%m %H:%M")
        x["artefactos"] = sorted(set(ARTEFACTO.findall(x["texto"])))
        x["texto"] = x["texto"][:12000]
    return {"chat": clave, "nombre": CHATS[clave]["nombre"], "ocupado": f.get("status") == "busy", "turnos": turnos}


CACHE_ARTEFACTOS = f"{HOME}/.cache/jarvis-docs/artefactos.json"  # títulos oficiales (lo refresca el Programador)
URL_ART = re.compile(rb"(type_url\W{1,6})?(https://claude\.ai/artifact/[A-Za-z0-9_-]{10,40})")
TITULO_CERCA = re.compile(rb'title\\?"\s*:\s*\\?"([^"\\]{2,120})')


def artefactos(clave):
    """Todos los artefactos que han salido en el chat (texto y resultados de herramientas), el último primero."""
    ruta = registro(clave)
    try:
        datos = open(ruta, "rb").read()
    except (OSError, TypeError):
        return {"chat": clave, "artefactos": []}
    try:
        oficiales = json.load(open(CACHE_ARTEFACTOS)).get("artefactos", {})
    except (OSError, ValueError):
        oficiales = {}
    vistos = {}
    for m in URL_ART.finditer(datos):
        if m.group(1):  # «type_url»: es un tipo de plantilla, no un artefacto
            continue
        url = m.group(2).decode()
        v = vistos.setdefault(url, {"url": url, "veces": 0, "pos": 0, "titulo": None})
        v["veces"] += 1; v["pos"] = m.start()
        if not v["titulo"]:
            cerca = TITULO_CERCA.findall(datos[max(0, m.start() - 700): m.start()])
            if cerca:
                v["titulo"] = cerca[-1].decode("utf-8", "replace")
    out = []
    for v in sorted(vistos.values(), key=lambda x: -x["pos"]):
        of = oficiales.get(v["url"])
        out.append({"url": v["url"], "titulo": (of or {}).get("titulo") or v["titulo"] or "Artefacto " + v["url"].rsplit("/", 1)[-1][:8],
                    "tipo": (of or {}).get("tipo", "Artefacto"), "tuyo": bool(of), "veces": v["veces"]})
    return {"chat": clave, "artefactos": out[:40]}


def leer(clave, n=3):
    f = ficha(clave) or {}; ruta = registro(clave)
    if not ruta:
        return {"chat": clave, "ocupado": False, "respuestas": [{"hora": t["hora"], "texto": corta(t["texto"], 3000)} for t in turnos_de_agente(clave) if t["quien"] == "chat"][-n:]}
    resp = respuestas(ultimas_entradas(ruta))[-n:]
    return {"chat": clave, "ocupado": f.get("status") == "busy",
            "respuestas": [{"hora": hora(t), "texto": corta(x, 3000)} for t, x in resp]}


def por_buzon(f, texto):
    llaves = glob.glob(f"{SESIONES}/{f['pid']}.*.key")
    if not llaves or not f.get("messagingSocketPath"):
        raise OSError("sin buzón")
    llave = open(llaves[0]).read().strip()
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); s.settimeout(10)
    try:
        s.connect(f["messagingSocketPath"])
        s.sendall((json.dumps({"type": "auth", "token": llave}) + "\n").encode())
        s.sendall((json.dumps({"type": "user", "message": {"role": "user", "content": texto}}, ensure_ascii=False) + "\n").encode())
        s.shutdown(socket.SHUT_WR)
        try:
            s.recv(1024)
        except socket.timeout:
            pass
    finally:
        s.close()


def por_terminal(f, texto):
    """Respaldo: teclea el mensaje en la ventana de tmux donde vive la sesión y pulsa Intro."""
    for sock in TMUX_SOCKETS:
        r = subprocess.run(["tmux", "-L", sock, "list-panes", "-a", "-F", "#{pane_id} #{pane_current_path}"],
                           capture_output=True, text=True)
        for linea in r.stdout.splitlines():
            pane, _, ruta = linea.partition(" ")
            if ruta == f["cwd"]:
                plano = re.sub(r"\s*\n\s*", " ", texto)  # en la terminal, un salto de línea enviaría el mensaje a medias
                subprocess.run(["tmux", "-L", sock, "send-keys", "-t", pane, "-l", plano], check=True)
                time.sleep(0.3)
                subprocess.run(["tmux", "-L", sock, "send-keys", "-t", pane, "Enter"], check=True)
                return
    raise OSError("no encuentro su terminal")


def enviar(clave, texto, via="voz", respaldo=False):
    f = ficha(clave)
    if not f and CHATS[clave].get("agente"):   # un agente no necesita estar abierto: se despierta con el encargo y, al acabar, avisa por Telegram
        p = subprocess.run([sys.executable, f"{HOME}/.local/share/jarvis-agentes/agentes.py", "enviar", CHATS[clave]["agente"], "--esperar", "0", "--", texto], capture_output=True, text=True, timeout=60)
        if p.returncode: return {"error": (p.stderr.strip().splitlines() or ["no he podido mandárselo"])[-1].removeprefix("ERROR: ")[:300]}
        return {"enviado": True, "chat": clave, "nombre": CHATS[clave]["nombre"], "por": "encargo", "desde": round(time.time(), 3), "estaba_ocupado": False}
    if not f:
        return {"error": f"«{CHATS[clave]['nombre']}» está cerrado. Para seguirlo, ábrelo en el servidor: cd {CHATS[clave]['cwd']} && claude --continue"}
    if texto.startswith("[Aviso de Jarvis]"):  # aviso automático (p. ej. Tony editó un archivo en la app): va tal cual
        sobre = texto
    else:
        sobre = (f"[Mensaje de Tony, dictado a Jarvis (su asistente) por {via}. Respóndele con normalidad: "
                 f"Jarvis le leerá o resumirá tu respuesta.]\n\n{texto}")
    t0 = time.time()
    metodo = "terminal" if respaldo else "buzón"
    try:
        (por_terminal if respaldo else por_buzon)(f, sobre)
    except (OSError, subprocess.CalledProcessError) as e:
        if respaldo:
            return {"error": f"no pude escribir en el {CHATS[clave]['nombre']}: {e}"}
        log("buzón falló", clave, e, "→ respaldo")
        try:
            por_terminal(f, sobre); metodo = "terminal (el buzón falló)"
        except (OSError, subprocess.CalledProcessError) as e2:
            return {"error": f"no pude escribir en el {CHATS[clave]['nombre']} (buzón: {e}; terminal: {e2})"}
    log("enviado", clave, metodo, corta(texto, 120))
    return {"enviado": True, "chat": clave, "nombre": CHATS[clave]["nombre"], "por": metodo, "desde": round(t0, 3),
            "estaba_ocupado": f.get("status") == "busy"}


def esperar(clave, desde, maximo=240):
    """Espera a que el chat termine de contestar a lo enviado en «desde». Hecho = libre de nuevo y con respuesta nueva."""
    fin = time.time() + maximo
    vista_ocupado = False
    while True:
        f = ficha(clave)
        if not f:
            return {"terminado": False, "error": "el chat se ha cerrado"}
        ocupado = f.get("status") == "busy"
        vista_ocupado |= ocupado
        resp = respuestas(ultimas_entradas(transcript(f)), desde)
        if resp and not ocupado and (vista_ocupado or f.get("statusUpdatedAt", 0) / 1000 > desde):
            return {"terminado": True, "chat": clave, "respuesta": corta("\n\n".join(x for _, x in resp), 6000)}
        if time.time() > fin:
            return {"terminado": False, "chat": clave, "sigue_trabajando": True,
                    "lleva_dicho": corta(resp[-1][1], 600) if resp else None}
        time.sleep(3)


COMANDOS_APP = f"{HOME}/.cache/jarvis-docs/comandos-app.jsonl"  # la app Jarvis HUD los recoge cada 2 s


def avisar(clave, desde, maximo=3600, via="voz"):
    """Espera la respuesta del chat y se la hace llegar a Tony POR LA MISMA VÍA por la que preguntó (lo pidió así
    el 4/12): por voz → la app de su PC se la dice por voz (si había colgado, vuelve a llamar sin saludar);
    por Telegram → por Telegram. Lo escrito en la ventana de chats no lleva aviso: ya lo está leyendo."""
    r = esperar(clave, desde, maximo)
    nombre = CHATS[clave]["nombre"]
    if r.get("terminado"):
        txt = f"💬 Respuesta del {nombre}:\n\n{corta(r['respuesta'], 3500)}"
    else:
        txt = f"El {nombre} sigue trabajando en lo que le mandaste (lleva más de {maximo // 60} min)."
    if via == "telegram":
        subprocess.run([HERMES, "send", "-t", "telegram", txt], timeout=90)
    else:  # por voz: la app la dice (las órdenes caducan a los 2 min si la app no está abierta)
        try:
            os.makedirs(os.path.dirname(COMANDOS_APP), exist_ok=True)
            with open(COMANDOS_APP, "a") as f:
                f.write(json.dumps({"tipo": "aviso", "hablar": True, "chat": clave, "nombre": nombre, "terminado": bool(r.get("terminado")),
                                    "texto": corta(r.get("respuesta") or txt, 1200), "t": time.time()}, ensure_ascii=False) + "\n")
        except OSError:
            pass
    log(f"respuesta entregada por {via}", clave, "terminado" if r.get("terminado") else "sin terminar")
    return r


def avisar_fondo(clave, desde, maximo=3600, via="voz"):
    """Lanza «avisar» como servicio propio (systemd-run): así un reinicio de Jarvis o del puente no lo mata."""
    unidad = f"jarvis-avisar-{clave}-{int(time.time())}"
    orden = [sys.executable, os.path.abspath(__file__), "avisar", clave, "--desde", str(desde), "--max", str(maximo), "--via", via]
    try:
        subprocess.run(["systemd-run", "--user", "--collect", "--quiet", f"--unit={unidad}"] + orden, check=True, timeout=20,
                       capture_output=True)
        log("avisar en fondo", clave, unidad)
        return {"esperando": True, "unidad": unidad}
    except (OSError, subprocess.SubprocessError) as e:
        subprocess.Popen(orden, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        log("avisar en fondo (sin systemd-run)", clave, e)
        return {"esperando": True}


def main(a):
    if not a:
        print(__doc__); return
    orden = a[0]

    def opt(nombre, defecto):
        return a[a.index(nombre) + 1] if nombre in a else defecto
    if orden == "listar":
        r = listar()
    elif orden == "artefactos":
        r = artefactos(buscar_chat(a[1]))
    elif orden == "conversacion":
        r = conversacion(buscar_chat(a[1]), int(opt("--n", 40)))
    elif orden == "leer":
        r = leer(buscar_chat(a[1]), int(opt("--n", 3)))
    elif orden == "enviar":
        clave = buscar_chat(a[1])
        r = enviar(clave, a[2], opt("--via", "voz"), "--respaldo" in a)
        espera = int(opt("--esperar", 0))
        if r.get("enviado") and espera:
            r["resultado"] = esperar(clave, r["desde"], espera)
    elif orden == "esperar":
        r = esperar(buscar_chat(a[1]), float(opt("--desde", time.time())), int(opt("--max", 240)))
    elif orden == "avisar-fondo":
        r = avisar_fondo(buscar_chat(a[1]), float(opt("--desde", time.time())), int(opt("--max", 3600)), opt("--via", "voz"))
    elif orden == "avisar":
        r = avisar(buscar_chat(a[1]), float(opt("--desde", time.time())), int(opt("--max", 3600)), opt("--via", "voz"))
    else:
        r = {"error": f"orden desconocida: {orden}"}
    print(json.dumps(r, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:])
