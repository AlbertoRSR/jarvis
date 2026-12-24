"""Motor de rutinas de Jarvis — v2 (HUD 0.9.18.2, 5/12/2026). Solo biblioteca estándar.

Una rutina es un PROGRAMA pequeño que ejecuta este motor, sin IA salvo en el paso «jarvis»:
- se lanza por FRASE («modo peli»), por HORARIO (diario/semanal/una vez) o por EVENTO del PC (al encender, al abrir
  un juego…), con condiciones opcionales;
- sus pasos pueden ser acciones del PC, Discord, Spotify, hablarle por voz, avisos en pantalla, Telegram, esperar,
  activar un MODO con fin («hasta las 20:00», «durante 2 horas») y CONDICIONES (si… entonces… si no…).

Pasos (lista JSON, en orden):
  {accion: <pc>, …campos de la herramienta pc}   abrir_app, abrir_web, ir_a_pestana, enfocar, maximizar, atajo…
  {accion: "esperar", segundos}
  {accion: "decir", texto}                    Jarvis se lo dice por voz (abre la llamada si hace falta)
  {accion: "notificar", texto}                aviso de Windows en pantalla
  {accion: "telegram", texto}
  {accion: "jarvis", encargo, decir: true}    le pide algo a Jarvis (IA, con su memoria); su respuesta se dice por voz
  {accion: "modo", nombre, activar: true|false, hasta: "HH:MM" | minutos: N}
  {accion: "discord", que: silenciar|activar|alternar|entrar|colgar|volumen, servidor, canal, usuario, volumen}
  {accion: "spotify", que: playlist|volumen|pausa|seguir, nombre, volumen}
  {accion: "si", cond: {...}, entonces: [pasos], si_no: [pasos]}
Condiciones: {pestana: texto} (y la pone delante si existe) · {ventana: texto} · {app_abierta: nombre} ·
  {modo: nombre} · {hora_entre: ["08:00","14:00"]} · {dias: [lun…dom]} · {primera_vez_hoy: true} ·
  {dispositivo: texto} · {no: cond} · {todas: [cond…]} · {alguna: [cond…]}
Disparadores: frases (lista) · horario {tipo, hora, dias|fecha} · evento {tipo: arranque|programa|juego, cond}

Uso: motor.py tic (cron cada minuto) · motor.py ejecutar <nombre> · motor.py evento <tipo> '<json datos>'
"""
import json, os, re, secrets, subprocess, sys, threading, time, unicodedata, urllib.request
from pathlib import Path

H = Path.home()
BASE = Path(os.environ.get("HERMES_HOME") or H / ".hermes") / "rutinas"  # el gemelo de pruebas tiene las suyas
DATOS = BASE / "rutinas.json"
ESTADO = BASE / "estado.json"       # modos activos, últimas veces, último evento de arranque
REGISTRO = BASE / "registro.log"
APP = H / ".cache" / "jarvis-docs"
COMANDOS, LATIDO, RESULTADOS = APP / "comandos-app.jsonl", APP / "app-latido", APP / "resultados"
HERMES = str(H / ".local/bin/hermes")
import sys as _sys; _sys.path.insert(0, str(Path.home() / ".local/share/jarvis-agentes")); import puertos
API_SERVER = f"http://127.0.0.1:{puertos.puerto('API_SERVER_PORT')}"

ACCIONES_PC = {"abrir_app", "abrir_web", "abrir_carpeta", "escribir", "atajo", "volumen", "musica", "enfocar", "maximizar", "restaurar", "minimizar", "colocar", "navegar", "volumen_app", "clip", "simulaciones", "apagar", "estado_pc", "buscar_archivo",
               "ir_a_pestana", "cerrar_pestana", "cerrar_app", "bloquear"}
CIERRAN = {"cerrar_app", "cerrar_pestana", "apagar"}
OTROS = {"esperar", "decir", "notificar", "telegram", "jarvis", "modo", "discord", "spotify", "si"}
DIAS = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"]
EVENTOS = {"arranque", "programa", "juego"}
_locks = {}  # 0.9.18.6: un bloqueo POR RUTINA (antes uno global: «ya hay otra rutina en marcha» al apagar el modo estudio)


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "").lower()).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", s)).strip()


def log(msg):
    BASE.mkdir(parents=True, exist_ok=True)
    with open(REGISTRO, "a") as f:
        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")


def _leer_json(p, defecto):
    try:
        return json.loads(Path(p).read_text())
    except (OSError, ValueError):
        return defecto


def _guardar_json(p, d):
    BASE.mkdir(parents=True, exist_ok=True)
    tmp = Path(str(p) + ".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    tmp.replace(p)


def leer():
    return _leer_json(DATOS, {})


def guardar(d):
    _guardar_json(DATOS, d)


def estado():
    return _leer_json(ESTADO, {"modos": {}, "ultimas": {}})


def guardar_estado(e):
    _guardar_json(ESTADO, e)


def buscar(d, nombre):
    q = norm(nombre)
    for rid, r in d.items():
        if norm(r.get("nombre")) == q or rid == nombre:
            return rid, r
    cand = [(rid, r) for rid, r in d.items() if q and q in norm(r.get("nombre"))]
    return cand[0] if len(cand) == 1 else (None, None)


# ------------------------------------------------------------------ validación
def _validar_cond(c):
    if not isinstance(c, dict) or len(c) != 1:
        return "cada condición es un objeto con UNA clave (pestana, ventana, app_abierta, modo, hora_entre, dias, primera_vez_hoy, dispositivo, no, todas, alguna)"
    k, v = next(iter(c.items()))
    if k in ("pestana", "ventana", "app_abierta", "modo", "dispositivo"):
        return None if str(v or "").strip() else f"condición {k}: falta el texto"
    if k == "hora_entre":
        ok = isinstance(v, list) and len(v) == 2 and all(re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(x)) for x in v)
        return None if ok else "hora_entre: [\"HH:MM\", \"HH:MM\"]"
    if k == "dias":
        return None if isinstance(v, list) and v and all(norm(x)[:3] in DIAS for x in v) else "dias: lista de lun…dom"
    if k == "primera_vez_hoy":
        return None
    if k == "no":
        return _validar_cond(v)
    if k in ("todas", "alguna"):
        if not isinstance(v, list) or not v:
            return f"{k}: lista de condiciones"
        for x in v:
            e = _validar_cond(x)
            if e:
                return e
        return None
    return f"condición desconocida: {k}"


def validar_pasos(pasos, confirmado, _prof=0):
    """Devuelve (pasos limpios, error). Recursivo por los «si»."""
    if _prof > 4:
        return None, "demasiados «si» anidados (máx. 4)"
    if not isinstance(pasos, list) or not pasos or len(pasos) > 40:
        return None, "una lista de pasos necesita entre 1 y 40 pasos"
    limpios = []
    for p in pasos:
        if not isinstance(p, dict):
            return None, "cada paso es un objeto con «accion»"
        a = p.get("accion")
        if a == "esperar":
            s = int(p.get("segundos") or 0)
            if not 1 <= s <= 600:
                return None, "esperar: entre 1 y 600 segundos"
            limpios.append({"accion": "esperar", "segundos": s})
        elif a in ("telegram", "decir", "notificar"):
            t = str(p.get("texto") or "").strip()
            if not t or len(t) > 2000:
                return None, f"{a}: falta el texto (máx. 2000)"
            limpios.append({"accion": a, "texto": t, **({"interrumpir": True} if a == "notificar" and p.get("interrumpir") else {})})
        elif a == "jarvis":
            t = str(p.get("encargo") or "").strip()
            if not t or len(t) > 3000:
                return None, "jarvis: falta el encargo (máx. 3000)"
            limpios.append({"accion": "jarvis", "encargo": t, "decir": p.get("decir", True) is not False})
        elif a == "modo":
            n = str(p.get("nombre") or "").strip()
            if not n:
                return None, "modo: falta el nombre"
            paso = {"accion": "modo", "nombre": n, "activar": p.get("activar", True) is not False}
            if p.get("hasta"):
                if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(p["hasta"])):
                    return None, "modo: hasta = \"HH:MM\""
                paso["hasta"] = str(p["hasta"])
            if p.get("minutos"):
                paso["minutos"] = max(1, min(24 * 60, int(p["minutos"])))
            limpios.append(paso)
        elif a == "discord":
            que = p.get("que")
            if que not in ("silenciar", "activar", "alternar", "entrar", "colgar", "volumen", "ensordecer"):
                return None, "discord: que = silenciar|activar|alternar|ensordecer|entrar|colgar|volumen"
            if que == "entrar" and not p.get("canal"):
                return None, "discord entrar: falta el canal (y el servidor)"
            if que == "volumen" and (not p.get("usuario") or p.get("volumen") is None):
                return None, "discord volumen: faltan usuario y volumen (0-200)"
            limpios.append({k: p[k] for k in ("accion", "que", "servidor", "canal", "usuario", "volumen") if p.get(k) not in (None, "")})
        elif a == "spotify":
            que = p.get("que")
            if que not in ("playlist", "volumen", "pausa", "seguir", "siguiente", "estado", "dispositivo"):
                return None, "spotify: que = playlist|volumen|pausa|seguir|siguiente|estado|dispositivo"
            if que == "playlist" and not p.get("nombre"):
                return None, "spotify playlist: falta el nombre"
            if que == "volumen" and p.get("volumen") is None:
                return None, "spotify volumen: falta volumen (0-100)"
            limpios.append({k: p[k] for k in ("accion", "que", "nombre", "volumen", "dispositivo") if p.get(k) not in (None, "")})
        elif a == "si":
            e = _validar_cond(p.get("cond"))
            if e:
                return None, e
            entonces, err = validar_pasos(p.get("entonces"), confirmado, _prof + 1)
            if err:
                return None, "si → entonces: " + err
            si_no = []
            if p.get("si_no"):
                si_no, err = validar_pasos(p.get("si_no"), confirmado, _prof + 1)
                if err:
                    return None, "si → si_no: " + err
            limpios.append({"accion": "si", "cond": p["cond"], "entonces": entonces, "si_no": si_no})
        elif a in ACCIONES_PC:
            if a in CIERRAN and not confirmado:
                return None, f"el paso «{a}» cierra cosas: pregúntale a Tony y crea la rutina con confirmado=true"
            args = {k: p[k] for k in ("nombre", "url", "busqueda", "carpeta", "texto", "teclas", "ventana", "subaccion", "pasos", "lado", "que", "modo", "segundos", "programa", "nivel", "forzar") if p.get(k) not in (None, "")}
            if a in ("volumen", "musica") and not args.get("subaccion"):
                return None, f"{a}: falta subaccion"
            limpios.append({"accion": a, **args})
        else:
            return None, f"paso desconocido: {a!r}"
    return limpios, None


def validar_horario(h):
    if not h:
        return None, None
    if not isinstance(h, dict):
        return None, "horario: objeto con tipo y hora"
    tipo, hora = h.get("tipo"), str(h.get("hora") or "")
    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", hora):
        return None, "horario: hora HH:MM (24 h)"
    if tipo == "diario":
        return {"tipo": "diario", "hora": hora}, None
    if tipo == "semanal":
        dias = [norm(x)[:3] for x in (h.get("dias") or [])]
        if not dias or any(x not in DIAS for x in dias):
            return None, "horario semanal: dias = lista de lun, mar, mie, jue, vie, sab, dom"
        return {"tipo": "semanal", "hora": hora, "dias": dias}, None
    if tipo == "una_vez":
        f = str(h.get("fecha") or "")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", f):
            return None, "horario una_vez: fecha AAAA-MM-DD"
        return {"tipo": "una_vez", "hora": hora, "fecha": f}, None
    return None, "horario: tipo diario, semanal o una_vez"


def validar_evento(ev):
    if not ev:
        return None, None
    if not isinstance(ev, dict) or ev.get("tipo") not in EVENTOS:
        return None, "evento: {tipo: arranque|programa|juego, nombre (programa), cond (opcional)}"
    out = {"tipo": ev["tipo"]}
    if ev["tipo"] == "programa":
        if not ev.get("nombre"):
            return None, "evento programa: falta el nombre del programa"
        out["nombre"] = str(ev["nombre"])
    if ev.get("cond"):
        e = _validar_cond(ev["cond"])
        if e:
            return None, "evento cond: " + e
        out["cond"] = ev["cond"]
    return out, None


# ------------------------------------------------------------------ hablar con el PC
def app_abierta():
    try:
        return time.time() - float(LATIDO.read_text()) < 15
    except (OSError, ValueError):
        return False


def orden_app(tipo, accion=None, args=None, espera=25):
    """Manda una orden a la app del PC y espera su resultado → (ok, detalle, datos)."""
    rid = secrets.token_hex(6)
    APP.mkdir(parents=True, exist_ok=True)
    c = {"tipo": tipo, "id": rid, "t": time.time()}
    if accion:
        c["accion"] = accion
    if args:
        c["args"] = args
    with open(COMANDOS, "a") as f:
        f.write(json.dumps(c, ensure_ascii=False) + "\n")
    if espera <= 0:
        return True, "enviado", None
    res = RESULTADOS / f"{rid}.json"
    fin = time.time() + espera
    while time.time() < fin:
        if res.exists():
            try:
                r = json.loads(res.read_text()); res.unlink(missing_ok=True)
                return bool(r.get("ok")), str(r.get("detalle") or ""), r.get("datos")
            except ValueError:
                pass
        time.sleep(0.05)
    return False, "el PC no contestó", None


def orden_pc(paso, espera=25):
    args = {k: v for k, v in paso.items() if k not in ("accion", "subaccion")}
    if paso.get("subaccion"):
        args["accion"] = paso["subaccion"]
    if paso["accion"] == "volumen":
        args["pasos"] = max(1, min(25, int(paso.get("pasos") or 5)))
    ok, det, _ = orden_app("pc", paso["accion"], args, espera)
    return ok, det


def telegram(texto):
    r = subprocess.run([HERMES, "send", "-t", "telegram", texto], capture_output=True, text=True, timeout=60)
    return r.returncode == 0


def decir(texto):
    """Jarvis se lo dice por voz: la app lo mete en la llamada (o la abre)."""
    ok, det, _ = orden_app("decir", None, {"texto": texto[:1500]}, espera=8)
    return ok


def _clave_api():
    for linea in (H / ".hermes/.env").read_text().splitlines():  # se lee al vuelo, nunca se muestra
        if linea.startswith("API_SERVER_KEY="):
            return linea.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def preguntar_jarvis(encargo, conversacion):
    """Le pide algo a Jarvis (con su memoria, recuerdos y herramientas) por el servidor de API, como si fuera por voz."""
    nota = ("[Note: this message is a delegation from a live spoken conversation. Your reply will be spoken aloud by a "
            "voice model: answer in plain conversational sentences, keep it short, no markdown, no lists.]\n")
    cuerpo = json.dumps({"model": "hermes-agent", "input": nota + "\n" + encargo, "conversation": f"jarvis-hud-{conversacion}"}).encode()
    req = urllib.request.Request(f"{API_SERVER}/v1/responses", data=cuerpo, method="POST",
                                 headers={"Authorization": f"Bearer {_clave_api()}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        d = json.loads(r.read().decode())
    if isinstance(d.get("output_text"), str):
        return d["output_text"].strip()
    return "\n".join(c.get("text", "") for it in d.get("output") or [] for c in it.get("content") or [] if c.get("text")).strip()


def spotify(paso):
    try:
        sys.path.insert(0, str(H / "jarvis-hud" / "server"))
        import spotify as sp  # módulo del puente
        ok, det = sp.hacer(paso)
        if not ok and det.startswith("PERMISO:"):  # la primera vez: se le abre la página de Spotify para que acepte
            orden_pc({"accion": "abrir_web", "url": det.split("URL: ", 1)[1]})
            return False, "Te he abierto en el PC la página de Spotify para que me des permiso: acepta y vuelve a pedírmelo"
        return ok, det
    except Exception as e:  # noqa: BLE001
        return False, f"Spotify: {e}"


# ------------------------------------------------------------------ modos y condiciones
def modo_activo(nombre):
    m = estado()["modos"].get(norm(nombre))
    return bool(m) and (not m.get("hasta") or time.time() < m["hasta"])


def poner_modo(paso, ctx=None):
    e = estado(); n = norm(paso["nombre"])
    ctx = ctx or {}
    if not paso.get("minutos") and not paso.get("hasta"):  # la duración puede venir de la frase («hasta las 8», «durante 2 horas»)
        paso = {**paso, **{k: ctx[k] for k in ("minutos", "hasta") if ctx.get(k)}}
    if not paso.get("activar", True):
        e["modos"].pop(n, None); guardar_estado(e)
        if n == "estudio":
            orden_app("vigilar", None, {"activo": False}, espera=0)
        return f"modo {paso['nombre']} desactivado"
    hasta = None
    if paso.get("minutos"):
        hasta = time.time() + paso["minutos"] * 60
    elif paso.get("hasta"):
        hh, mm = map(int, paso["hasta"].split(":"))
        t = time.localtime(); hasta = time.mktime((t.tm_year, t.tm_mon, t.tm_mday, hh, mm, 0, 0, 0, -1))
        if hasta <= time.time():
            hasta += 86400
    e["modos"][n] = {"nombre": paso["nombre"], "desde": time.time(), **({"hasta": hasta} if hasta else {})}
    guardar_estado(e)
    if n == "estudio":  # la app vigila si se abre un juego
        orden_app("vigilar", None, {"activo": True}, espera=0)
    return f"modo {paso['nombre']} activo" + (f" hasta las {time.strftime('%H:%M', time.localtime(hasta))}" if hasta else "")


def cumple(c, ctx):
    k, v = next(iter(c.items()))
    if k == "pestana":
        ok, _ = orden_pc({"accion": "ir_a_pestana", "ventana": v}); return ok
    if k == "ventana":
        ok, det, datos = orden_app("pc", "ventanas", {})
        return any(norm(v) in norm(w.get("titulo")) or norm(v) in norm(w.get("programa")) for w in (datos or {}).get("ventanas", []))
    if k == "app_abierta":
        ok, det, datos = orden_app("pc", "ventanas", {})
        return any(norm(v) in norm(w.get("programa")) for w in (datos or {}).get("ventanas", []))
    if k == "modo":
        return modo_activo(v)
    if k == "hora_entre":
        ahora = time.strftime("%H:%M"); a, b = v
        return a <= ahora < b if a <= b else (ahora >= a or ahora < b)
    if k == "dias":
        return DIAS[time.localtime().tm_wday] in [norm(x)[:3] for x in v]
    if k == "primera_vez_hoy":
        hoy = time.strftime("%Y-%m-%d")
        return (estado()["ultimas"].get(ctx["rid"], {}) or {}).get("dia") != hoy
    if k == "dispositivo":
        dis = ctx.get("dispositivos")
        if dis is None:
            ok, det, datos = orden_app("pc", "dispositivos", {}); dis = (datos or {}).get("dispositivos", [])
            ctx["dispositivos"] = dis
        return any(norm(v) in norm(x) for x in dis)
    if k == "no":
        return not cumple(v, ctx)
    if k == "todas":
        return all(cumple(x, ctx) for x in v)
    if k == "alguna":
        return any(cumple(x, ctx) for x in v)
    return False


# ------------------------------------------------------------------ ejecutar
def _pasos(pasos, ctx, hechos, fallos):
    for p in pasos:
        a = p["accion"]
        if a == "esperar":
            time.sleep(p["segundos"]); hechos.append(f"esperé {p['segundos']} s")
        elif a == "telegram":
            (hechos if telegram(p["texto"]) else fallos).append("Telegram")
        elif a == "decir":
            texto = p["texto"].replace("{spotify}", ctx.get("spotify") or "").replace("{fin}", ctx.get("fin") or "")
            texto = re.sub(r"\s+([.,:;])", r"\1", re.sub(r"\s{2,}", " ", texto)).strip()
            (hechos if decir(texto) else fallos).append("le hablé: " + texto[:80])
        elif a == "notificar":
            ok, det, _ = orden_app("notificar", None, {"texto": p["texto"], "interrumpir": bool(p.get("interrumpir"))}, espera=8); (hechos if ok else fallos).append("aviso en pantalla")
        elif a == "jarvis":
            try:
                texto = preguntar_jarvis(p["encargo"], ctx["conversacion"])
                hechos.append("Jarvis: " + texto[:120])
                if p.get("decir", True) and texto:
                    decir(texto)
            except Exception as e:  # noqa: BLE001
                fallos.append(f"jarvis: {e}")
        elif a == "modo":
            r = poner_modo(p, ctx); hechos.append(r)
            ctx["fin"] = r.split(" activo", 1)[1].strip() if " activo hasta" in r else ""
        elif a == "discord":
            ok, det, _ = orden_app("pc", "discord", {k: v for k, v in p.items() if k != "accion"})
            (hechos if ok else fallos).append(f"discord {p['que']}: {det}")
            if not ok:
                return False
        elif a == "spotify":
            ok, det = spotify(p); (hechos if ok else fallos).append(det)
            if p["que"] in ("playlist", "dispositivo", "estado"):
                ctx["spotify"] = det if ok else f"(Spotify falló: {det})"
        elif a == "si":
            rama = p["entonces"] if cumple(p["cond"], ctx) else p.get("si_no") or []
            hechos.append(f"si {json.dumps(p['cond'], ensure_ascii=False)} → {'sí' if rama is p['entonces'] else 'no'}")
            if rama and _pasos(rama, ctx, hechos, fallos) is False:
                return False
        else:
            ok, det = orden_pc(p)
            (hechos if ok else fallos).append(f"{a}: {det}")
            if not ok and a != "ir_a_pestana":
                return False  # si un paso falla, no se sigue a ciegas
    return True


def ejecutar(rid, origen="a mano", ctx_extra=None):
    """Ejecuta una rutina. Devuelve un resumen. Una a la vez."""
    d = leer(); r = d.get(rid)
    if not r:
        return f"no existe la rutina {rid}"
    lk = _locks.setdefault(rid, threading.Lock())
    if not lk.acquire(timeout=5):
        return "esa rutina ya está en marcha"
    try:
        hechos, fallos = [], []
        necesita_pc = json.dumps(r["pasos"]).count('"accion": "') and any(
            x in json.dumps(r["pasos"]) for x in [f'"accion": "{a}"' for a in ACCIONES_PC | {"decir", "notificar", "discord"}])
        if necesita_pc and not app_abierta():
            msg = f"No he podido hacer la rutina «{r['nombre']}» ({origen}): tu PC está apagado o la app Jarvis HUD no está abierta."
            log(msg)
            if origen.startswith("horario"):
                telegram("⏰ " + msg)
            return msg
        ctx = {"rid": rid, "conversacion": f"rutina-{rid}-{time.strftime('%Y%m%d-%H%M')}", **(ctx_extra or {})}
        cond_ev = (r.get("evento") or {}).get("cond")
        if origen.startswith("evento") and cond_ev and not cumple(cond_ev, ctx):
            log(f"Rutina «{r['nombre']}» ({origen}): no se cumple {json.dumps(cond_ev, ensure_ascii=False)}; no hago nada")
            return "condición del evento no cumplida"
        _pasos(r["pasos"], ctx, hechos, fallos)
        e = estado(); e["ultimas"][rid] = {"t": time.time(), "dia": time.strftime("%Y-%m-%d")}; guardar_estado(e)
        d = leer()
        if rid in d and (d[rid].get("horario") or {}).get("tipo") == "una_vez" and origen.startswith("horario"):
            d[rid]["activa"] = False; guardar(d)
        resumen = f"Rutina «{r['nombre']}» ({origen}): " + ("; ".join(hechos) or "nada") + (f". FALLÓ: {'; '.join(fallos)}" if fallos else "")
        log(resumen)
        return resumen
    finally:
        lk.release()


def toca(rid, r, ahora):
    h = r.get("horario")
    if not h or not r.get("activa", True):
        return False
    if time.strftime("%H:%M", ahora) != h["hora"]:
        return False
    if time.time() - float((estado()["ultimas"].get(rid) or {}).get("t") or r.get("ultima") or 0) < 120:
        return False
    if h["tipo"] == "semanal":
        return DIAS[ahora.tm_wday] in h["dias"]
    if h["tipo"] == "una_vez":
        return time.strftime("%Y-%m-%d", ahora) == h["fecha"]
    return True


def _en_segundo_plano(*args):
    subprocess.Popen([sys.executable, __file__, *args], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def tic():
    ahora = time.localtime()
    for rid, r in leer().items():
        if toca(rid, r, ahora):
            _en_segundo_plano("ejecutar", rid, "horario")
    # modos que caducan: se quitan y, si era el de estudio, la app deja de vigilar
    e = estado(); cambiado = False
    for n, m in list(e["modos"].items()):
        if m.get("hasta") and time.time() >= m["hasta"]:
            e["modos"].pop(n); cambiado = True; log(f"modo {m.get('nombre', n)} terminado (hora)")
            if n == "estudio":
                orden_app("vigilar", None, {"activo": False}, espera=0)
            fin_rid, _ = buscar(leer(), f"Fin del modo {m.get('nombre', n)}")
            if fin_rid:  # 0.9.18.6: se acaba por tiempo → su rutina de fin (pausar la música…), no solo un aviso
                guardar_estado(e); cambiado = False
                _en_segundo_plano("ejecutar", fin_rid, "fin del modo por tiempo")
            else:
                decir(f"Se ha acabado el modo {m.get('nombre', n)}.")
    if cambiado:
        guardar_estado(e)


def evento(tipo, datos):
    """Un evento del PC (lo manda la app por el puente). Lanza las rutinas que lo esperan."""
    log(f"evento {tipo}: {json.dumps(datos, ensure_ascii=False)[:200]}")
    for rid, r in leer().items():
        ev = r.get("evento")
        if not ev or not r.get("activa", True) or ev["tipo"] != tipo:
            continue
        if tipo == "programa" and norm(ev.get("nombre")) not in norm(datos.get("nombre")) + " " + norm(datos.get("titulo")):
            continue
        _en_segundo_plano("ejecutar", rid, f"evento {tipo}", json.dumps(datos, ensure_ascii=False))
    # Sin rutina propia: en modo estudio, abrir un juego tiene SIEMPRE su aviso
    if tipo == "juego" and modo_activo("estudio") and not any((r.get("evento") or {}).get("tipo") == "juego" for r in leer().values()):
        nombre = datos.get("titulo") or datos.get("nombre") or "un juego"
        orden_app("notificar", None, {"texto": f"Estás en modo estudio y acabas de abrir {nombre}. ¿De verdad has terminado de estudiar?", "interrumpir": True}, espera=0)
        decir(f"Oye, Tony: estás en modo estudio y acabas de abrir {nombre}. ¿De verdad has terminado de estudiar?")


def duracion_de(texto):
    """«hasta las 8», «hasta las 20:30», «durante 2 horas», «durante 45 minutos», «una hora y media» → {hasta|minutos}."""
    t = norm(texto)
    m = re.search(r"hasta las? (\d{1,2})(?: (\d{2}))?(?: y (media|cuarto))?", t)
    if m:
        hh = int(m.group(1)); mm = int(m.group(2) or 0) + {"media": 30, "cuarto": 15}.get(m.group(3), 0)
        if hh <= 12 and "manana" not in t:  # «hasta las 8»: la PRÓXIMA vez que sean las 8, de la mañana o de la tarde
            ahora = time.localtime(); ya = ahora.tm_hour * 60 + ahora.tm_min
            hh = min((hh % 12, hh % 12 + 12), key=lambda h: (h * 60 + mm - ya) % 1440)
        return {"hasta": f"{hh % 24:02d}:{mm % 60:02d}"}
    if re.search(r"(?:durante|por|para) (?:una )?media hora", t):
        return {"minutos": 30}
    NUM = {"un": 1, "una": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8,
           "nueve": 9, "diez": 10, "once": 11, "doce": 12, "quince": 15, "veinte": 20, "veinticinco": 25, "treinta": 30,
           "cuarenta": 40, "cuarenta y cinco": 45, "cincuenta": 50, "noventa": 90, "media": 0.5}
    m = re.search(r"(?:durante|por|para) (\d+|cuarenta y cinco|" + "|".join(k for k in NUM if " " not in k) + r") (horas|hora|minutos|minuto)( y media)?", t)
    if m:
        n = NUM.get(m.group(1)) or float(m.group(1))
        minutos = n * (60 if m.group(2).startswith("hora") else 1) + (30 if m.group(3) else 0)
        return {"minutos": int(minutos)}
    return {}


def frase_lanza(texto):
    t = norm(texto)
    if not t:
        return None, None
    tw = t.split()
    mejor = (0, None, None)  # la frase más larga que encaje gana («fin del modo estudio» antes que «modo estudio»)
    for rid, r in leer().items():
        if not r.get("activa", True):
            continue
        for f in r.get("frases") or []:
            fn = norm(f)
            if not fn:
                continue
            # palabras enteras: «desmutéame en discord» NO contiene «mutéame en discord»
            encaja = t == fn or (len(fn.split()) >= 2 and f" {fn} " in f" {t} " and len(tw) <= len(fn.split()) + 6)
            if encaja and len(fn) > mejor[0]:
                mejor = (len(fn), rid, r)
    return mejor[1], mejor[2]


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["tic"]:
        tic()
    elif a[:1] == ["ejecutar"] and len(a) >= 2:
        d = leer(); rid = a[1] if a[1] in d else (buscar(d, a[1])[0] or a[1])
        extra = {"evento": json.loads(a[3])} if len(a) > 3 else None
        print(ejecutar(rid, a[2] if len(a) > 2 else "a mano", extra))
    elif a[:1] == ["evento"] and len(a) >= 2:
        evento(a[1], json.loads(a[2]) if len(a) > 2 else {})
    else:
        print(__doc__)
