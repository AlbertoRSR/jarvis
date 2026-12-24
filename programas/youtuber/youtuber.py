#!/usr/bin/env python3
"""youtuber — resúmenes en PDF de vídeos y listas de YouTube.

Proceso (sin IA dirigiendo; la IA solo está en los pasos 2 y 3):
  1. Lee la lista o el vídeo (página pública de YouTube): títulos y duraciones.
  2. Gemini "ve" cada vídeo por tramos de 5 min y lo transcribe (literal; si Google lo bloquea
     por derechos de autor, relato fiel). Nunca resume ni añade.
  3. Claude (Sonnet) redacta por vídeo un resumen detallado, una guía de lectura y un resumen explicado
     (más corto: entiende el vídeo y cuenta bien lo fundamental).
  4. Monta un único PDF con la plantilla del diseñador y lo manda por Telegram.

Uso:
  youtuber encargar <url> [--cuando noche|ahora|HH:MM|AAAA-MM-DD HH:MM]
  youtuber cola                 encargos pendientes y últimos terminados
  youtuber cancelar <id>
  youtuber procesar [--id ID]   ejecuta los encargos cuya hora ha llegado (lo llama la tarea programada)
  youtuber reintentar <id>      vuelve a poner en cola un encargo con error (reaprovecha lo ya hecho)
  youtuber consultar <url>      vídeos, duración y coste estimado, sin encargar nada
  youtuber cambiar-hora <id> --cuando …   adelantar/retrasar un encargo en cola
  youtuber reenviar <id>        vuelve a mandar el PDF por Telegram
  youtuber historial            resúmenes terminados con su PDF

Datos: ~/proyectos/youtuber/trabajos/<id>/   Registro: ~/proyectos/youtuber/youtuber.log
"""
import argparse, concurrent.futures as cf, datetime as dt, fcntl, html, json, os, pathlib
import re, subprocess, sys, time, traceback, urllib.error, urllib.parse, urllib.request, uuid

BASE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
import md_a_html  # noqa: E402

HOME = pathlib.Path.home()
TRABAJOS = HOME / "proyectos/youtuber/trabajos"
LOG = HOME / "proyectos/youtuber/youtuber.log"
CERROJO = HOME / "proyectos/youtuber/.procesando.lock"
ENV = HOME / ".hermes/.env"
PLANTILLA = BASE / "plantilla.html"
# 24/12/2026: en el servidor no hay snap; se usa el chromium de Playwright (el más nuevo), el mismo que el periódico
CHROMIUM = next((str(p) for p in sorted((pathlib.Path.home() / ".cache/ms-playwright").glob("chromium-*/chrome-linux64/chrome"), reverse=True)), "/snap/bin/chromium")

HORA_NOCHE = (1, 0)          # la cola nocturna arranca a la 01:00
TRAMO = 300                  # segundos por tramo de Gemini
PARALELO = 4                 # tramos a la vez
MAX_TRAMOS_CLAUDE = 9        # ~45 min de vídeo por llamada a Claude; más largo se parte
MODELO_GEMINI = "gemini-3.8-flash"
MODELO_CLAUDE = "claude-sonnet-5-6"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

# Precios en $ por millón de tokens (comprobados el 2026-11-08).
def precios_gemini(hoy=None):
    hoy = hoy or dt.date.today()
    return (0.75, 3.75) if hoy < dt.date(2027, 1, 1) else (1.50, 7.50)
PRECIO_CLAUDE = (2.0, 10.0)
# Consumo medido en la prueba del Rover Lunar (41 min), por minuto de vídeo:
TOK_MIN = {"g_in": 5600, "g_out": 720, "c_in": 680, "c_out": 950}  # medido en 2 encargos reales (8/11)
# + resumen explicado (12/11): relee la transcripción (~500 tokens/min) y escribe ~250 palabras/10 min más su
#   razonamiento. PROVISIONAL hasta medirlo en un encargo real.
TOK_MIN["c_in"] += 500; TOK_MIN["c_out"] += 150
DESCUENTO_LOTES = 0.5   # Gemini Batch y Anthropic Message Batches: mitad de precio
TIEMPO_LOTES = ("normalmente 1-3 h, sin garantía: Google y Anthropic lo hacen uno detrás de otro y cada uno "
                "puede tardar hasta 24 h (en el peor caso, unos 2 días)")


# ----------------------------------------------------------------------------- utilidades
def ahora():
    return dt.datetime.now().astimezone()


def log(msg):
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a") as f:
        f.write(f"{ahora():%Y-%m-%d %H:%M:%S} {msg}\n")


def clave(nombre):
    for l in ENV.read_text().splitlines():
        if l.startswith(nombre + "="):
            return l.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit(f"ERROR: falta {nombre} en {ENV}")


def mmss(seg):
    seg = int(seg)
    h, r = divmod(seg, 3600)
    return f"{h}:{r // 60:02d}:{r % 60:02d}" if h else f"{r // 60}:{r % 60:02d}"


def duracion_txt(seg):
    h, m = divmod(int(seg) // 60, 60)
    return f"{h} h {m} min" if h else f"{m} min"


def http(url, datos=None, cabeceras=None, timeout=60, intentos=4):
    """GET/POST con reintentos ante errores pasajeros (429, 5xx, red)."""
    for i in range(intentos):
        req = urllib.request.Request(url, data=datos, headers={"User-Agent": UA, **(cabeceras or {})},
                                     method="POST" if datos is not None else "GET")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            cuerpo = e.read().decode(errors="replace")[:800]
            if e.code in (429, 500, 502, 503, 504, 529) and i < intentos - 1:
                time.sleep(20 * (i + 1)); continue
            raise RuntimeError(f"HTTP {e.code}: {cuerpo}")
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if i < intentos - 1:
                time.sleep(20 * (i + 1)); continue
            raise RuntimeError(f"red: {e}")


# ----------------------------------------------------------------------------- 1. YouTube
def ids_de_url(url):
    u = urllib.parse.urlparse(url.strip())
    if not re.search(r"(^|\.)(youtube\.com|youtu\.be)$", u.netloc):
        raise ValueError("no es un enlace de YouTube")
    q = urllib.parse.parse_qs(u.query)
    lista = (q.get("list") or [None])[0]
    video = (q.get("v") or [None])[0]
    if u.netloc.endswith("youtu.be"):
        video = u.path.strip("/").split("/")[0] or None
    m = re.match(r"^/(shorts|live|embed)/([\w-]{11})", u.path)
    if m:
        video = m.group(2)
    if lista and not re.fullmatch(r"[\w-]{10,64}", lista):
        lista = None
    if video and not re.fullmatch(r"[\w-]{11}", video):
        video = None
    return video, lista


def pagina(url):
    return http(url, cabeceras={"Accept-Language": "es-ES,es;q=0.9"}).decode("utf-8", "replace")


def datos_iniciales(h):
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", h, re.S)
    return json.loads(m.group(1)) if m else {}


def info_video(vid):
    h = pagina(f"https://www.youtube.com/watch?v={vid}")
    estado = re.search(r'"playabilityStatus":\{"status":"([A-Z_]+)"', h)
    dur = re.search(r'"lengthSeconds":"(\d+)"', h)
    tit = re.search(r'<meta name="title" content="([^"]*)"', h) or re.search(r"<title>(.*?) - YouTube</title>", h)
    canal = re.search(r'"ownerChannelName":"([^"]*)"', h) or re.search(r'"author":"([^"]*)"', h)
    oculto = re.search(r'"isUnlisted":(true|false)', h)
    return {"id": vid, "titulo": html.unescape(tit.group(1)) if tit else vid,
            "canal": canal.group(1) if canal else "", "segundos": int(dur.group(1)) if dur else 0,
            "estado": estado.group(1) if estado else "?", "oculto": bool(oculto and oculto.group(1) == "true")}


def info_lista(lid):
    h = pagina(f"https://www.youtube.com/playlist?list={lid}")
    d = datos_iniciales(h)
    vistos, videos = set(), []

    def recorrer(o):
        if isinstance(o, dict):
            if "lockupViewModel" in o and o["lockupViewModel"].get("contentType") == "LOCKUP_CONTENT_TYPE_VIDEO":
                l = o["lockupViewModel"]; s = json.dumps(l, ensure_ascii=False)
                vid = l.get("contentId")
                t = re.search(r'"title":\s*\{\s*"content":\s*"((?:[^"\\]|\\.)*)"', s)
                dur = re.search(r'"text":\s*"(\d{1,2}(?::\d{2}){1,2})"', s)
                if vid and vid not in vistos:
                    vistos.add(vid)
                    seg = 0
                    if dur:
                        for p in dur.group(1).split(":"):
                            seg = seg * 60 + int(p)
                    videos.append({"id": vid, "titulo": json.loads(f'"{t.group(1)}"') if t else vid, "segundos": seg})
            if "playlistVideoRenderer" in o:  # formato antiguo
                r = o["playlistVideoRenderer"]; vid = r.get("videoId")
                if vid and vid not in vistos:
                    vistos.add(vid)
                    videos.append({"id": vid, "titulo": "".join(x.get("text", "") for x in r.get("title", {}).get("runs", [])),
                                   "segundos": int(r.get("lengthSeconds") or 0)})
            for v in o.values():
                recorrer(v)
        elif isinstance(o, list):
            for v in o:
                recorrer(v)

    recorrer(d.get("contents", d))
    tit = re.search(r'<meta property="og:title" content="([^"]*)"', h)
    total = re.search(r'"(\d+) v[íi]deos?"', h)
    return {"titulo": html.unescape(tit.group(1)) if tit else "Lista de YouTube", "videos": videos,
            "total_anunciado": int(total.group(1)) if total else None}


# ----------------------------------------------------------------------------- coste
def estimar(segundos, lotes=False):
    if lotes:
        return estimar(segundos) * DESCUENTO_LOTES
    m = segundos / 60
    gi, go = precios_gemini()
    ci, co = PRECIO_CLAUDE
    return (m * TOK_MIN["g_in"] * gi + m * TOK_MIN["g_out"] * go + m * TOK_MIN["c_in"] * ci + m * TOK_MIN["c_out"] * co) / 1e6


def anotar(t, g_in=0, g_out=0, c_in=0, c_out=0, lotes=False):
    """Apunta el consumo de UNA llamada en el momento (y lo guarda), con la tarifa de hoy. Así un fallo
    posterior no pierde el gasto ya hecho."""
    if "coste_acum" not in t:  # encargo empezado antes de este sistema: parte de lo ya contado
        t["coste_acum"] = coste_real(t)
    gi, go = precios_gemini()
    ci, co = PRECIO_CLAUDE
    f = DESCUENTO_LOTES if lotes else 1.0
    s = "_l" if lotes else ""
    for k, n in (("g_in", g_in), ("g_out", g_out), ("c_in", c_in), ("c_out", c_out)):
        if n:
            t["uso"][k + s] = t["uso"].get(k + s, 0) + n
    t["coste_acum"] = t.get("coste_acum", 0.0) + f * (g_in * gi + g_out * go + c_in * ci + c_out * co) / 1e6
    guardar(t)


def coste_real(t):
    if "coste_acum" in t:
        return t["coste_acum"]
    u = t.get("uso", {})
    gi, go = precios_gemini()
    ci, co = PRECIO_CLAUDE
    normal = (u.get("g_in", 0) * gi + u.get("g_out", 0) * go + u.get("c_in", 0) * ci + u.get("c_out", 0) * co)
    lotes = (u.get("g_in_l", 0) * gi + u.get("g_out_l", 0) * go + u.get("c_in_l", 0) * ci + u.get("c_out_l", 0) * co)
    return (normal + lotes * DESCUENTO_LOTES) / 1e6


# ----------------------------------------------------------------------------- encargos
def ruta(tid):
    return TRABAJOS / tid / "trabajo.json"


def leer(tid):
    return json.loads(ruta(tid).read_text())


def guardar(t):
    p = ruta(t["id"]); p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp"); tmp.write_text(json.dumps(t, ensure_ascii=False, indent=1)); tmp.replace(p)


def todos():
    out = []
    for p in sorted(TRABAJOS.glob("*/trabajo.json")):
        try:
            out.append(json.loads(p.read_text()))
        except Exception:
            pass
    return out


def hora_inicio(cuando):
    n = ahora()
    c = (cuando or "noche").strip().lower()
    if c in ("noche", "esta noche", ""):
        h = n.replace(hour=HORA_NOCHE[0], minute=HORA_NOCHE[1], second=0, microsecond=0)
        return h if h > n else h + dt.timedelta(days=1)
    if c in ("ahora", "ya"):
        return n
    m = re.fullmatch(r"(\d{4}-\d{2}-\d{2})[ t](\d{1,2}):(\d{2})", c)
    if m:
        f = dt.datetime.fromisoformat(f"{m.group(1)} {int(m.group(2)):02d}:{m.group(3)}").astimezone()
        if f < n - dt.timedelta(minutes=5):
            raise ValueError("esa fecha ya ha pasado")
        return f
    m = re.fullmatch(r"(\d{1,2})[:.h](\d{2})?", c)
    if m:
        h = n.replace(hour=int(m.group(1)), minute=int(m.group(2) or 0), second=0, microsecond=0)
        return h if h > n - dt.timedelta(minutes=5) else h + dt.timedelta(days=1)
    raise ValueError("cuándo no válido: usa noche, ahora, HH:MM o AAAA-MM-DD HH:MM")


def resolver(url):
    """Lee qué hay en el enlace (vídeos, duración) sin encargar nada."""
    video, lista = ids_de_url(url)
    avisos = []
    if lista and not lista.startswith(("RD", "UL", "LL", "WL")):
        il = info_lista(lista)
        if not il["videos"]:
            raise ValueError("no he podido leer los vídeos de esa lista (¿es privada?)")
        titulo, videos, tipo = il["titulo"], il["videos"], "lista"
        if il["total_anunciado"] and il["total_anunciado"] > len(videos):
            avisos.append(f"La lista anuncia {il['total_anunciado']} vídeos pero solo puedo leer los primeros {len(videos)}.")
        canal = ""
    elif video:
        iv = info_video(video)
        if iv["estado"] != "OK":
            raise ValueError(f"YouTube dice que el vídeo no está disponible ({iv['estado']})")
        if iv["oculto"]:
            raise ValueError("el vídeo es oculto (no listado): Gemini solo puede ver vídeos públicos")
        titulo, videos, tipo, canal = iv["titulo"], [iv], "video", iv["canal"]
    else:
        raise ValueError("no encuentro un vídeo ni una lista en ese enlace")
    sin_dur = [v for v in videos if not v["segundos"]]
    for v in sin_dur:  # duración que no venía en la lista
        try:
            v.update({k: x for k, x in info_video(v["id"]).items() if k in ("segundos", "canal")})
        except Exception:
            pass
    total = sum(v["segundos"] for v in videos)
    if any(v["segundos"] == 0 for v in videos):
        avisos.append("Algún vídeo no tiene duración conocida (¿directo?); el coste puede variar.")
    return titulo, videos, tipo, canal, total, avisos


def describir(titulo, videos, tipo, canal, total, avisos):
    lineas = [f"{'Lista' if tipo == 'lista' else 'Vídeo'}: {titulo}" + (f" ({canal})" if canal else ""),
              f"Vídeos: {len(videos)} · duración total {duracion_txt(total)}",
              f"Opción NORMAL: ~{estimar(total):.2f} $ · empieza cuando Tony diga (ahora, a una hora o "
              f"de madrugada) y tarda unos {max(3, round(total / 60 * 0.12))} min",
              f"Opción POR LOTES: ~{estimar(total, True):.2f} $ (mitad de precio; puede salir algo más caro si Google "
              f"no devuelve algún trozo y hay que repetirlo a precio normal) · empieza al momento pero Google y "
              f"Anthropic lo hacen cuando tienen hueco: {TIEMPO_LOTES}"]
    if tipo == "lista":
        lineas += [f"  {i}. {v['titulo']} ({mmss(v['segundos'])})" for i, v in enumerate(videos[:15], 1)]
        if len(videos) > 15:
            lineas.append(f"  … y {len(videos) - 15} más")
    return lineas + [f"AVISO: {a}" for a in avisos]


def consultar(url):
    datos = resolver(url)
    return "\n".join(["CONSULTA (no se ha encargado nada):"] + describir(*datos))


def encargar(url, cuando, modo="normal"):
    lotes = modo == "lotes"
    inicio = ahora() if lotes else hora_inicio(cuando)
    titulo, videos, tipo, canal, total, avisos = resolver(url)
    tid = f"{ahora():%Y%m%d-%H%M}-{uuid.uuid4().hex[:4]}"
    t = {"id": tid, "url": url, "tipo": tipo, "titulo": titulo, "canal": canal, "videos": videos,
         "segundos": total, "estimado_usd": round(estimar(total, lotes), 2), "modo": "lotes" if lotes else "normal", "creado": ahora().isoformat(timespec="minutes"), "creado_ts": time.time(),
         "inicio": inicio.isoformat(timespec="minutes"), "estado": "en_cola", "uso": {}, "avisos": avisos}
    guardar(t)
    log(f"{tid} encargado: {tipo} '{titulo}' {len(videos)} vídeos {mmss(total)} ~{t['estimado_usd']} $ inicio {t['inicio']}")
    if inicio <= ahora() + dt.timedelta(minutes=1):
        subprocess.Popen([sys.executable, "-I", str(BASE / "youtuber.py"), "procesar", "--id", tid],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
                         start_new_session=True)
        cuando_txt = ("ahora mismo, POR LOTES (" + TIEMPO_LOTES + ")") if lotes else "ahora mismo"
    else:
        cuando_txt = f"el {inicio:%d/%m} a las {inicio:%H:%M}"
    return "\n".join([f"ENCARGO {tid} en cola. Empieza: {cuando_txt}; el PDF llegará por Telegram al terminar."]
                     + describir(titulo, videos, tipo, canal, total, avisos))


def cola():
    ts = todos()
    pend = [t for t in ts if t["estado"] in ("en_cola", "procesando") or t["estado"].startswith("lotes")]
    fin = [t for t in ts if t not in pend][-5:]
    out = ["PENDIENTES:" if pend else "No hay encargos pendientes."]
    for t in pend:
        legible = {"lotes_gemini": "por lotes: Google transcribiendo", "lotes_transcrito": "por lotes: preparando la redacción",
                   "lotes_claude": "por lotes: Anthropic redactando", "lotes_redactado": "por lotes: montando el PDF"}
        if t["estado"] in legible:
            extra = f" · {legible[t['estado']]} desde {t.get('empezado', '')[11:16]}"
        elif t["estado"] == "procesando":
            extra = f" (vídeo {t.get('progreso', '')})"
        else:
            extra = f" · empieza {t['inicio'][5:16].replace('T', ' ')}" + (" · por lotes" if t.get("modo") == "lotes" else "")
        out.append(f"- {t['id']} [{t['estado']}{extra}] {t['titulo']} · {len(t['videos'])} vídeos · "
                   f"{duracion_txt(t['segundos'])} · ~{t['estimado_usd']:.2f} $")
    if fin:
        out.append("ÚLTIMOS TERMINADOS:")
        for t in fin:
            out.append(f"- {t['id']} [{t['estado']}] {t['titulo']} · coste real ~{coste_real(t):.2f} $"
                       + (f" · {t.get('error', '')[:150]}" if t["estado"] == "error" else ""))
    return "\n".join(out)


def cancelar(tid):
    t = leer(tid)
    if t["estado"] != "en_cola":
        return f"ERROR: el encargo {tid} está '{t['estado']}', solo se pueden cancelar los que están en cola."
    t["estado"] = "cancelado"; guardar(t); log(f"{tid} cancelado")
    return f"Encargo {tid} cancelado ({t['titulo']})."


def reintentar(tid):
    t = leer(tid)
    if t["estado"] not in ("error", "cancelado", "parcial"):
        return f"ERROR: el encargo {tid} está '{t['estado']}'."
    fase = t.pop("fase_al_fallar", None)
    t["estado"] = fase or "en_cola"  # lotes: se retoma el lote ya enviado
    t["inicio"] = ahora().isoformat(timespec="minutes"); t.pop("error", None); t.pop("errores_lote", None)
    for v in t["videos"]:  # lo ya hecho se conserva (tramos y resúmenes en disco); se reintenta lo que falló
        v.pop("error", None)
    guardar(t); log(f"{tid} reintentar")
    subprocess.Popen([sys.executable, "-I", str(BASE / "youtuber.py"), "procesar", "--id", tid],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return f"Encargo {tid} reintentándose ahora (aprovecha lo ya hecho)."


def cambiar_hora(tid, cuando):
    t = leer(tid)
    if t["estado"] != "en_cola":
        return f"ERROR: el encargo {tid} está '{t['estado']}', solo se puede cambiar la hora de los que están en cola."
    inicio = hora_inicio(cuando)
    t["inicio"] = inicio.isoformat(timespec="minutes"); guardar(t); log(f"{tid} nueva hora {t['inicio']}")
    if inicio <= ahora() + dt.timedelta(minutes=1):
        subprocess.Popen([sys.executable, "-I", str(BASE / "youtuber.py"), "procesar", "--id", tid],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return f"Encargo {tid} ({t['titulo']}) adelantado: empieza ahora mismo (~{t['estimado_usd']:.2f} $)."
    return f"Encargo {tid} ({t['titulo']}) cambiado: empieza el {inicio:%d/%m} a las {inicio:%H:%M}."


def reenviar(tid):
    t = leer(tid)
    if t["estado"] not in ("terminado", "parcial") or not t.get("pdf") or not pathlib.Path(t["pdf"]).exists():
        return f"ERROR: el encargo {tid} no tiene PDF terminado."
    telegram(f"📺 {t['titulo']} (reenvío)", pathlib.Path(t["pdf"]))
    return f"PDF de «{t['titulo']}» reenviado por Telegram."


def historial():
    ts = [t for t in todos() if t["estado"] in ("terminado", "parcial")]
    if not ts:
        return "Todavía no hay resúmenes terminados."
    out = ["RESÚMENES TERMINADOS (más recientes al final):"]
    for t in ts[-30:]:
        out.append(f"- {t['id']} · {t.get('terminado', '')[:10]} · {t['titulo']} · {len(t['videos'])} vídeos · "
                   f"{duracion_txt(t['segundos'])} · {t.get('coste_usd', 0):.2f} $ · PDF: {t.get('pdf', '')}")
    return "\n".join(out)


# ----------------------------------------------------------------------------- 2. Gemini
PROMPT_GEMINI = """Eres los "ojos y oídos" de un sistema de resúmenes. NO resumes ni explicas nada:
solo registras con exactitud lo que hay en el vídeo. Otra IA redactará después los resúmenes
usando SOLO tu registro, sin ver el vídeo. No es un resumen: debe ocupar casi tanto como lo
que se dice en el vídeo.

REGLA PRINCIPAL: todo lo que escribas debe estar en el vídeo (dicho o visible en pantalla).
- PROHIBIDO añadir conocimientos propios: ni fechas exactas, ni nombres, ni cifras, ni
  aclaraciones entre paréntesis, ni explicaciones que el vídeo no dé, aunque sean ciertas.
- Si el vídeo dice "verano de 1971", escribe "verano de 1971", no una fecha concreta.
- Si no entiendes una palabra o nombre, escribe [inaudible] o [dudoso: ...]. No lo completes.

Solo tienes un TRAMO del vídeo, desde {ini} hasta {fin}. Usa marcas de tiempo del vídeo
completo (la primera debe ser {ini} o posterior).

Formato (Markdown, en el idioma del vídeo), sin cabeceras ni títulos:
{modo}
Divídelo en párrafos de unos 30-60 segundos, cada uno precedido de su marca de tiempo `[MM:SS]`
(o `[H:MM:SS]` pasada la hora). Si hablan varias voces, indica quién habla cuando se sepa.
Intercala en su sitio, en líneas aparte:
  > 🖼 [MM:SS] EN PANTALLA: ...
solo para información visual relevante que NO se dice en voz: textos, rótulos, tablas
(copia sus datos), gráficos, planos, mapas, fotos o metraje de archivo identificable por un
rótulo. Describe lo que se ve, sin interpretar. Omite planos decorativos."""

MODO_LITERAL = "TRANSCRIPCIÓN LITERAL palabra por palabra de todo lo que se dice en el tramo."
MODO_RELATO = ("RELATO FIEL Y EXHAUSTIVO de todo lo que se dice en el tramo, reformulado con tus propias "
               "palabras frase a frase (no copies el texto literal). No te saltes ni condenses NADA: cada idea, "
               "dato, causa, consecuencia, matiz, comparación, razonamiento y opinión debe aparecer. Usa "
               "exactamente las mismas expresiones de fecha, cifra y nombre que el vídeo.")


def gemini_tramo(vid, ini, fin, modo, clave_g):
    cuerpo = {
        "contents": [{"parts": [
            {"file_data": {"file_uri": f"https://www.youtube.com/watch?v={vid}", "mime_type": "video/*"},
             "video_metadata": {"start_offset": f"{ini}s", "end_offset": f"{fin}s"}},
            {"text": PROMPT_GEMINI.format(ini=mmss(ini), fin=mmss(fin),
                                          modo=MODO_LITERAL if modo == "literal" else MODO_RELATO)}]}],
        "generationConfig": {"mediaResolution": "MEDIA_RESOLUTION_LOW", "maxOutputTokens": 16000, "temperature": 0.0},
    }
    r = json.loads(http(f"https://generativelanguage.googleapis.com/v1beta/models/{MODELO_GEMINI}:generateContent",
                        json.dumps(cuerpo).encode(), {"Content-Type": "application/json", "x-goog-api-key": clave_g},
                        timeout=600))
    return leer_gemini(r)


def cuerpo_gemini(vid, ini, fin, modo):
    return {
        "contents": [{"parts": [
            {"file_data": {"file_uri": f"https://www.youtube.com/watch?v={vid}", "mime_type": "video/*"},
             "video_metadata": {"start_offset": f"{ini}s", "end_offset": f"{fin}s"}},
            {"text": PROMPT_GEMINI.format(ini=mmss(ini), fin=mmss(fin),
                                          modo=MODO_LITERAL if modo == "literal" else MODO_RELATO)}]}],
        "generationConfig": {"mediaResolution": "MEDIA_RESOLUTION_LOW", "maxOutputTokens": 16000, "temperature": 0.0},
    }


def leer_gemini(r):
    """(texto | None, (tokens_entrada, tokens_salida), motivo_si_falla) de una respuesta de Gemini."""
    u = r.get("usageMetadata", {})
    uso = (u.get("promptTokenCount", 0), u.get("candidatesTokenCount", 0) + u.get("thoughtsTokenCount", 0))
    if not r.get("candidates") or not r["candidates"][0].get("content"):
        motivo = r.get("promptFeedback", {}).get("blockReason") or (r.get("candidates") or [{}])[0].get("finishReason")
        return None, uso, motivo or "vacío"
    c = r["candidates"][0]
    texto = "".join(p.get("text", "") for p in c["content"].get("parts", []) if not p.get("thought"))
    if c.get("finishReason") != "STOP" or not texto.strip():  # MAX_TOKENS = cortado: no se acepta
        return None, uso, c.get("finishReason") or "vacío"
    return texto, uso, None


def tramos_de(v):
    dur = v["segundos"] or 0
    if not dur:
        raise RuntimeError("duración desconocida")
    tramos = [(s, min(s + TRAMO, dur)) for s in range(0, dur, TRAMO)]
    if len(tramos) > 1 and tramos[-1][1] - tramos[-1][0] < 30:
        tramos[-2] = (tramos[-2][0], tramos[-1][1]); tramos.pop()
    return tramos


def transcribir(t, i, v, clave_g, carpeta):
    """Transcribe un vídeo por tramos (reaprovecha tramos ya hechos). Devuelve texto o None."""
    d = carpeta / "tramos"; d.mkdir(parents=True, exist_ok=True)
    dur = v["segundos"] or 0
    if not dur:
        raise RuntimeError("duración desconocida")
    tramos = [(s, min(s + TRAMO, dur)) for s in range(0, dur, TRAMO)]
    if len(tramos) > 1 and tramos[-1][1] - tramos[-1][0] < 30:  # tramo final de pocos segundos: se une al anterior
        tramos[-2] = (tramos[-2][0], tramos[-1][1]); tramos.pop()

    def rango(ini, fin, usos, nivel=0):
        """Texto de [ini, fin]. Si Gemini lo devuelve cortado, se parte en dos mitades (hasta tramos de ~1 min)."""
        ultimo = None
        for modo in ("literal", "relato", "relato"):
            texto, uso, motivo = gemini_tramo(v["id"], ini, fin, modo, clave_g)
            usos.append(uso)
            if texto:
                return texto.strip(), modo, None
            ultimo = motivo
            if motivo == "MAX_TOKENS" and fin - ini > 60 and nivel < 3:
                mitad = (ini + fin) // 2
                a, ma, fa = rango(ini, mitad, usos, nivel + 1)
                b, mb, fb = rango(mitad, fin, usos, nivel + 1)
                if a and b:
                    return a + "\n\n" + b, ma, None
                return None, None, fa or fb
        return None, None, f"Falta el tramo {mmss(ini)}–{mmss(fin)}: Google no permitió transcribirlo ({ultimo})."

    def uno(n_ini_fin):
        n, (ini, fin) = n_ini_fin
        f = d / f"{n:03d}.md"
        if f.exists() and f.stat().st_size > 50:
            return n, None, [], None
        usos = []
        texto, modo, fallo = rango(ini, fin, usos)
        if texto:
            f.write_text(texto + "\n")
        elif fallo:
            fallo = f"Falta el tramo {mmss(ini)}–{mmss(fin)}: Google no permitió transcribirlo completo."
        return n, modo, usos, fallo

    fallos, modos = [], {}
    with cf.ThreadPoolExecutor(PARALELO) as ex:
        for n, modo, usos, fallo in ex.map(uno, enumerate(tramos)):
            for u in usos:
                anotar(t, g_in=u[0], g_out=u[1])
            if modo:
                modos[n] = modo
            if fallo:
                fallos.append(fallo)
    guardar(t)
    partes = []
    for n, (ini, fin) in enumerate(tramos):
        f = d / f"{n:03d}.md"
        if f.exists():
            txt = "\n".join(l for l in f.read_text().splitlines() if not re.match(r"^#{1,3} ", l))
            partes.append(txt)
        else:
            partes.append(f"\n[FALTA EL TRAMO {mmss(ini)}-{mmss(fin)}: Google no permitió transcribirlo]\n")
    texto = "\n\n".join(partes)
    (carpeta / "transcripcion.md").write_text(texto)
    return texto, tramos, fallos


# ----------------------------------------------------------------------------- 3. Claude
SISTEMA_CLAUDE = """Redactas resúmenes de vídeos en español de España, claros y bien escritos.
Trabajas SOLO con la transcripción que te dan (la hizo otra IA viendo el vídeo, por tramos de
5 minutos; puede haber frases cortadas o repetidas en los cortes). NO añadas nada que no esté
en la transcripción, aunque lo sepas y sea cierto: ni fechas, ni nombres, ni aclaraciones.
Respeta las expresiones del vídeo ("verano de 1971" no se convierte en una fecha exacta).
Si la transcripción se contradice de verdad (dos cifras distintas para lo mismo), no elijas:
indícalo con «⚠ Dato a verificar: …». No marques como contradicción cosas que simplemente
se mencionan en sitios distintos. Si falta un tramo, dilo en el apartado correspondiente."""

PETICION_CLAUDE = """Vídeo: «{titulo}»{canal}, duración {dur}.{parte}

Transcripción (dicho + lo que se ve EN PANTALLA):

<transcripcion>
{texto}
</transcripcion>

Escribe DOS documentos en Markdown, separados exactamente por una línea con `=====GUIA=====`.

DOCUMENTO 1 — RESUMEN DETALLADO, CONTADO POR EL PROTAGONISTA
- Objetivo: que quien lo lea no necesite ver el vídeo y, sobre todo, que ENTIENDA los conceptos
  y sus detalles. Conserva TODOS los datos concretos (cifras, fechas, nombres, lugares) y los
  razonamientos: causas, consecuencias, limitaciones, comparaciones y opiniones.
- Voz: escríbelo en PRIMERA PERSONA, como si el protagonista del vídeo (quien lo presenta o
  narra) se lo explicara él mismo al lector, con su forma de razonar y su tono. Si es una
  mujer, en femenino; si no se sabe, usa formas que no marquen el género. Lo que dicen otras
  personas del vídeo se atribuye a ellas («como me contó…», «según X…»). Si no hay un
  protagonista claro (por ejemplo, un documental con voz en off), habla la voz que narra.
- Es una reconstrucción fiel, no una invención: el protagonista solo dice, opina y recuerda lo
  que está en la transcripción. No le pongas anécdotas, opiniones ni datos nuevos.
- En PROSA, explicando y enlazando las ideas (no una lista de apuntes); listas o tablas solo
  para datos que de verdad lo necesiten (por ejemplo, una serie de cifras).
- Estructura numerada: `## {n0}. Título`, `### {n0}.1 Subtítulo`.{numeracion} Cada apartado
  empieza con su marca de tiempo del vídeo entre corchetes, p. ej. `[07:21]`.
- Incluye lo relevante que solo se ve en pantalla (gráficos, planos, tablas), marcándolo con
  «(en pantalla)» (o con naturalidad: «como se ve en pantalla…»). Omite memes y chistes salvo
  que aporten información.
{anexos}
DOCUMENTO 2 — GUÍA DE LECTURA
- Escrita en tercera persona, neutra (no con la voz del protagonista).
- Sirve para que el lector decida él mismo qué le interesa. TÚ NO DECIDES qué es importante:
  nada de «lo esencial», «lo más destacado» ni recomendaciones de qué leer.
- {intro}
- Después, UN bloque por CADA apartado y subapartado del documento 1, en el mismo orden y sin
  saltarte ninguno:
  `**§N.N Título** · [MM:SS] → ver §N.N`
  seguido de un resumen muy breve (2-4 frases) de lo que cuenta ese apartado, con sus datos
  principales, para que el lector sepa si quiere ampliarlo.
- No pongas título (# …) a ninguno de los dos documentos.
"""

ANEXOS_SI = "- Al final: `## Personas clave`, `## Cronología` (tabla fecha → hecho) y `## Glosario`.\n"
ANEXOS_PIDE = """Con este resumen detallado de un vídeo, escribe SOLO tres anexos en Markdown, sin añadir nada
que no esté en el texto: `## Personas clave` (nombre: papel), `## Cronología` (tabla fecha → hecho,
solo fechas que aparezcan) y `## Glosario` (términos técnicos con su explicación según el texto).

<resumen>
{texto}
</resumen>"""


PETICION_EXPLICADO = """Vídeo: «{titulo}»{canal}, duración {dur}.

Transcripción completa (dicho + lo que se ve EN PANTALLA):

<transcripcion>
{texto}
</transcripcion>

Escribe en Markdown un RESUMEN EXPLICADO del vídeo.

Para qué sirve: hay otro resumen muy detallado que no pierde nada, pero leerlo cuesta casi lo
mismo que ver el vídeo. Este es para quien quiere saber lo importante del vídeo y ENTENDERLO sin
dedicarle todo ese tiempo.

Cómo hacerlo:
- Primero comprende el vídeo entero: de qué va, qué quiere explicar o defender, cuáles son sus
  ideas principales, cómo se apoyan unas en otras y a qué conclusión llega.
- Después explícalo por sus partes o ideas principales, en prosa clara y bien enlazada. Lo
  fundamental, explicado BIEN: el porqué, el cómo y lo que implica, con los datos que sostienen
  cada idea (cifras, nombres, fechas clave). Se pueden perder solo los detalles menores:
  ejemplos repetidos, anécdotas secundarias, cifras que no cambian la idea, digresiones.
- Ni un apunte telegráfico ni una versión larga: lo bastante para que quien lo lea sepa y entienda
  lo importante del vídeo. Como orientación, unas 200-300 palabras por cada 10 minutos de vídeo
  (menos si el vídeo repite mucho; algo más si es muy denso).
- Voz: en PRIMERA PERSONA, como si el propio protagonista del vídeo (quien lo presenta o narra)
  le hiciera al lector un resumen explicado de su vídeo, con su forma de razonar y su tono. Si es
  una mujer, en femenino; si no se sabe, formas que no marquen el género. Lo que dicen otras
  personas se les atribuye («según X…»). Sin protagonista claro (voz en off), habla la voz que
  narra. Es una reconstrucción fiel: solo dice, opina y recuerda lo que está en la transcripción.
- En PROSA, explicando y enlazando las ideas (no una lista de apuntes); listas o tablas solo para
  datos que de verdad lo necesiten.
- Estructura: empieza con «**En pocas palabras:**» (2-3 frases con la idea central y la
  conclusión). Luego un apartado `## Título` por cada parte o idea principal, cada uno con la
  marca de tiempo de donde empieza en el vídeo entre corchetes, p. ej. `[07:21]`. Si el vídeo
  defiende una tesis o llega a conclusiones, termina con `## Conclusiones`.
- Lo que solo se ve en pantalla y sea importante, menciónalo («como se ve en pantalla…»).
- Sin título general (# …) y sin añadir nada que no esté en la transcripción.
"""


def peticion_explicado(v, texto):
    return PETICION_EXPLICADO.format(titulo=v["titulo"], canal=f" ({v.get('canal')})" if v.get("canal") else "",
                                     dur=mmss(v["segundos"]), texto=texto)


def explicar(t, v, texto, clave_c, carpeta):
    """Resumen explicado de un vídeo: UNA llamada con la transcripción entera (para entenderlo en conjunto)."""
    fe = carpeta / "explicado.md"
    if fe.exists():
        return fe.read_text()
    salida, fin = claude(SISTEMA_CLAUDE, peticion_explicado(v, texto), clave_c, t, 32000)
    if fin == "max_tokens" or not salida.strip():
        raise RuntimeError("el resumen explicado de Claude salió incompleto")
    fe.write_text(salida.strip() + "\n")
    return salida


def claude(sistema, peticion, clave_c, t, max_tokens=48000):
    """Llamada a Claude por streaming (respuestas largas sin cortes de red)."""
    cuerpo = {"model": MODELO_CLAUDE, "max_tokens": max_tokens, "system": sistema, "stream": True,
              "messages": [{"role": "user", "content": peticion}]}
    for intento in range(4):
        req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(cuerpo).encode(),
                                     method="POST", headers={"content-type": "application/json", "x-api-key": clave_c,
                                                             "anthropic-version": "2023-06-01"})
        trozos, uso_in, uso_out, fin = [], 0, 0, None
        try:
            with urllib.request.urlopen(req, timeout=900) as r:
                for linea in r:
                    linea = linea.decode().strip()
                    if not linea.startswith("data:"):
                        continue
                    ev = json.loads(linea[5:])
                    tipo = ev.get("type")
                    if tipo == "message_start":
                        uso_in = ev["message"]["usage"].get("input_tokens", 0)
                    elif tipo == "content_block_delta" and ev["delta"].get("type") == "text_delta":
                        trozos.append(ev["delta"]["text"])
                    elif tipo == "message_delta":
                        uso_out = ev.get("usage", {}).get("output_tokens", uso_out)
                        fin = ev.get("delta", {}).get("stop_reason") or fin
                    elif tipo == "error":
                        raise RuntimeError(f"Claude: {ev.get('error')}")
            anotar(t, c_in=uso_in, c_out=uso_out)
            return "".join(trozos), fin
        except urllib.error.HTTPError as e:
            cuerpo_err = e.read().decode(errors="replace")[:500]
            if e.code in (429, 500, 502, 503, 504, 529) and intento < 3:
                time.sleep(30 * (intento + 1)); continue
            raise RuntimeError(f"Claude HTTP {e.code}: {cuerpo_err}")
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError, ValueError) as e:
            if uso_in:  # se cortó a mitad: lo recibido también se paga (salida estimada por caracteres)
                anotar(t, c_in=uso_in, c_out=max(uso_out, len("".join(trozos)) // 3))
                log(f"{t['id']} Claude cortado a mitad (intento {intento + 1}); gasto estimado apuntado")
            if intento < 3:
                time.sleep(30 * (intento + 1)); continue
            raise RuntimeError(f"Claude red: {e}")


def redactar(t, v, texto, tramos, clave_c, carpeta):
    """Resumen + guía de un vídeo. Vídeos largos: por partes de ~45 min con numeración continua."""
    fr, fg = carpeta / "resumen.md", carpeta / "guia.md"
    if fr.exists() and fg.exists():
        return fr.read_text(), fg.read_text()
    # partir la transcripción por tramos
    tramos_txt = sorted((carpeta / "tramos").glob("*.md"))
    grupos = [tramos_txt[i:i + MAX_TRAMOS_CLAUDE] for i in range(0, len(tramos_txt), MAX_TRAMOS_CLAUDE)] or [[]]
    cola_g, unico = list(grupos), len(grupos) == 1
    resumenes, guias, n0, k = [], [], 1, 0
    while cola_g:
        grupo = cola_g.pop(0); k += 1
        varias = not unico
        txt = texto if unico else "\n\n".join(f.read_text() for f in grupo)
        pet = PETICION_CLAUDE.format(
            titulo=v["titulo"], canal=f" ({v.get('canal')})" if v.get("canal") else "", dur=mmss(v["segundos"]),
            parte=(f" Esta es la PARTE {k} del vídeo (las otras se redactan aparte)." if varias else ""),
            texto=txt, n0=n0,
            numeracion=(f" Empieza la numeración en §{n0} (continúa la de la parte anterior)." if n0 > 1 else ""),
            anexos="" if varias else ANEXOS_SI,
            intro=("Empieza con «De qué trata el vídeo:» (2-3 frases neutras)." if k == 1 else
                   "No pongas introducción: empieza directamente por los bloques."))
        salida, fin = claude(SISTEMA_CLAUDE, pet, clave_c, t)
        r, sep, g = salida.partition("=====GUIA=====")
        if fin == "max_tokens" or not sep or not r.strip() or not g.strip():
            # salida cortada o sin guía: NUNCA se acepta; se repite en trozos más pequeños
            if len(grupo) > 1:
                mitad = len(grupo) // 2
                cola_g[:0] = [grupo[:mitad], grupo[mitad:]]
                unico, k = False, k - 1
                log(f"{t['id']} redacción incompleta en {v['id']} ({fin}); se repite en dos trozos")
                continue
            raise RuntimeError("la redacción de Claude salió incompleta incluso con un solo tramo de 5 min")
        resumenes.append(r.strip()); guias.append(g.strip())
        nums = [int(x) for x in re.findall(r"^##\s+(\d+)\.", r, re.M)]
        n0 = (max(nums) + 1) if nums else n0 + 1
    resumen = "\n\n".join(resumenes)
    if not unico:
        anexos, _ = claude("Redactas en español de España.", ANEXOS_PIDE.format(texto=resumen), clave_c, t, 16000)
        resumen += "\n\n" + anexos.strip()
    guia = "\n\n".join(guias)
    fr.write_text(resumen + "\n"); fg.write_text(guia + "\n")
    return resumen, guia


# ----------------------------------------------------------------------------- 4. PDF y Telegram
def montar_pdf(t):
    carpeta = TRABAJOS / t["id"]
    varios = len(t["videos"]) > 1
    expl_html = ['<h1 class="doc-titulo">Resumen explicado</h1>',
                 '<p class="nota-voz">Lo importante del vídeo, contado en primera persona como si quien lo protagoniza '
                 'te lo resumiera y explicara. Reconstrucción fiel; omite solo detalles menores (todo el detalle, en el resumen detallado).</p>']
    hay_expl = any((carpeta / f"video{i:02d}" / "explicado.md").exists() for i in range(1, len(t["videos"]) + 1))
    guia_html, res_html = ['<h1 class="doc-titulo">Guía de lectura</h1>'], [
        '<h1 class="doc-titulo">Resumen detallado</h1>',
        '<p class="nota-voz">Contado en primera persona, como si lo explicara quien protagoniza el vídeo. '
        'Es una reconstrucción fiel a partir del vídeo, no una cita literal de sus palabras.</p>']
    for i, v in enumerate(t["videos"], 1):
        cv = carpeta / f"video{i:02d}"
        enlace = f"https://www.youtube.com/watch?v={v['id']}"
        cab = (f'<h2 class="video-titulo">{"Vídeo " + str(i) + " · " if varios else ""}{html.escape(v["titulo"])}</h2>'
               f'<p class="video-datos">{html.escape(v.get("canal") or "")}{" · " if v.get("canal") else ""}'
               f'{mmss(v["segundos"])} · <a href="{enlace}">{enlace}</a></p>')
        if not (cv / "resumen.md").exists():
            falta = f'<div class="aviso-falta">No se pudo resumir este vídeo: {html.escape(v.get("error", "error desconocido"))}</div>'
            guia_html.append(f'<div class="video">{cab}{falta}</div>'); res_html.append(f'<div class="video">{cab}{falta}</div>')
            expl_html.append(f'<div class="video">{cab}{falta}</div>')
            continue
        pre = f"v{i}-" if varios else ""
        g = md_a_html.convertir((cv / "guia.md").read_text(), es_guia=True, prefijo=pre, quitar_h1=True)
        r = md_a_html.convertir((cv / "resumen.md").read_text(), prefijo=pre, quitar_h1=True)
        aviso = "".join(f'<div class="aviso-falta">⚠ {html.escape(f)}</div>' for f in v.get("fallos", []))
        guia_html.append(f'<div class="video">{cab}{aviso}{g}</div>')
        if (cv / "explicado.md").exists():
            e = md_a_html.convertir((cv / "explicado.md").read_text(), prefijo=pre + "e-", quitar_h1=True)
            expl_html.append(f'<div class="video">{cab}{aviso}{e}</div>')
        else:
            expl_html.append(f'<div class="video">{cab}<div class="aviso-falta">Sin resumen explicado '
                             f'(encargo anterior a este resumen o no se pudo hacer).</div></div>')
        res_html.append(f'<div class="video">{cab}{aviso}{r}</div>')
    if varios:
        sub = f"{len(t['videos'])} vídeos · {duracion_txt(t['segundos'])}"
        tipo = "Resumen de lista"
    else:
        sub = f"{t['videos'][0].get('canal') or ''} · {mmss(t['segundos'])}".strip(" ·")
        tipo = "Resumen de vídeo"
    doc = PLANTILLA.read_text()
    for k, val in {"{{TIPO}}": tipo, "{{TITULO}}": html.escape(t["titulo"]), "{{SUBTITULO}}": html.escape(sub),
                   "{{GUIA}}": "\n".join(guia_html), "{{RESUMEN}}": "\n".join(res_html),
                   "{{EXPLICADO}}": ('<section class="explicado">\n' + "\n".join(expl_html) + "\n</section>") if hay_expl else "",
                   "{{INDICE_EXPLICADO}}": "<span>Resumen explicado</span>" if hay_expl else ""}.items():
        doc = doc.replace(k, val)
    nombre = re.sub(r"[^\w\- ]", "", t["titulo"], flags=re.UNICODE).strip().replace(" ", "-")[:60] or "resumen"
    fh, fp = carpeta / "documento.html", carpeta / f"{nombre}.pdf"
    fh.write_text(doc)
    subprocess.run([CHROMIUM, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={fp}", f"file://{fh}"], capture_output=True, timeout=600)
    if not fp.exists() or fp.stat().st_size < 1000:
        raise RuntimeError("Chromium no generó el PDF")
    return fp


def telegram(texto, archivo=None):
    token, chat = clave("TELEGRAM_BOT_TOKEN"), clave("TELEGRAM_HOME_CHANNEL")
    if archivo is None:
        http(f"https://api.telegram.org/bot{token}/sendMessage",
             urllib.parse.urlencode({"chat_id": chat, "text": texto[:4000]}).encode(), timeout=60)
        return
    lim = uuid.uuid4().hex
    partes = []
    for k, v in (("chat_id", chat), ("caption", texto[:1000])):
        partes.append(f'--{lim}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    partes.append(f'--{lim}\r\nContent-Disposition: form-data; name="document"; filename="{archivo.name}"\r\n'
                  f"Content-Type: application/pdf\r\n\r\n".encode() + archivo.read_bytes() + b"\r\n")
    partes.append(f"--{lim}--\r\n".encode())
    http(f"https://api.telegram.org/bot{token}/sendDocument", b"".join(partes),
         {"Content-Type": f"multipart/form-data; boundary={lim}"}, timeout=300)


# ----------------------------------------------------------------------------- 3 bis. Modo por lotes (mitad de precio)
# Estados: en_cola → lotes_gemini (Google transcribe) → lotes_claude (Anthropic redacta) → terminado.
# Cada llamada a `procesar` (tarea programada cada 5 min) mira en qué punto está y lo hace avanzar.
GEMINI_API = "https://generativelanguage.googleapis.com/v1beta"
CLAUDE_API = "https://api.anthropic.com/v1/messages/batches"


def renumerar(texto, desplazamiento):
    """Suma `desplazamiento` a los números de apartado (## N., ### N.M, §N y §N.M)."""
    if not desplazamiento:
        return texto
    texto = re.sub(r"^(##\s+)(\d+)\.", lambda m: f"{m.group(1)}{int(m.group(2)) + desplazamiento}.", texto, flags=re.M)
    texto = re.sub(r"^(###\s+)(\d+)\.(\d+)", lambda m: f"{m.group(1)}{int(m.group(2)) + desplazamiento}.{m.group(3)}",
                   texto, flags=re.M)
    return re.sub(r"§(\d+)", lambda m: f"§{int(m.group(1)) + desplazamiento}", texto)


def texto_completo(carpeta):
    """Transcripción entera de un vídeo a partir de sus tramos (sin las cabeceras de tramo)."""
    return "\n\n".join("\n".join(l for l in f.read_text().splitlines() if not re.match(r"^#{1,3} ", l))
                       for f in sorted((carpeta / "tramos").glob("*.md")))


def peticiones_claude(v, carpeta):
    """Una petición por parte (~45 min de vídeo), todas numeradas desde §1 (luego se renumeran)."""
    tramos_txt = sorted((carpeta / "tramos").glob("*.md"))
    grupos = [tramos_txt[i:i + MAX_TRAMOS_CLAUDE] for i in range(0, len(tramos_txt), MAX_TRAMOS_CLAUDE)] or [[]]
    falta = {int(f.stem) for f in tramos_txt}
    out = []
    for k, grupo in enumerate(grupos, 1):
        txt = "\n\n".join("\n".join(l for l in f.read_text().splitlines() if not re.match(r"^#{1,3} ", l)) for f in grupo)
        varias = len(grupos) > 1
        out.append(PETICION_CLAUDE.format(
            titulo=v["titulo"], canal=f" ({v.get('canal')})" if v.get("canal") else "", dur=mmss(v["segundos"]),
            parte=(f" Esta es la PARTE {k} de {len(grupos)} del vídeo (las otras se redactan aparte)." if varias else ""),
            texto=txt, n0=1, numeracion="", anexos="" if varias else ANEXOS_SI,
            intro=("Empieza con «De qué trata el vídeo:» (2-3 frases neutras)." if k == 1 else
                   "No pongas introducción: empieza directamente por los bloques.")))
    return out


def lotes_enviar_gemini(t):
    clave_g = clave("GEMINI_API_KEY")
    peticiones = []
    for i, v in enumerate(t["videos"], 1):
        try:
            tr = tramos_de(v)
        except RuntimeError as e:
            v["error"] = str(e); continue
        d = TRABAJOS / t["id"] / f"video{i:02d}" / "tramos"
        for n, (ini, fin) in enumerate(tr):
            if not (d / f"{n:03d}.md").exists():
                peticiones.append({"request": cuerpo_gemini(v["id"], ini, fin, "literal"),
                                   "metadata": {"key": f"v{i:02d}-t{n:03d}"}})
    if not peticiones:
        t["estado"] = "lotes_transcrito"; guardar(t); return
    cuerpo = {"batch": {"display_name": f"youtuber-{t['id']}",
                        "input_config": {"requests": {"requests": peticiones}}}}
    r = json.loads(http(f"{GEMINI_API}/models/{MODELO_GEMINI}:batchGenerateContent", json.dumps(cuerpo).encode(),
                        {"Content-Type": "application/json", "x-goog-api-key": clave_g}, timeout=300))
    t["lote_gemini"] = r["name"]; t["claves_gemini"] = [p["metadata"]["key"] for p in peticiones]
    t["estado"] = "lotes_gemini"; t["empezado"] = ahora().isoformat(timespec="minutes"); guardar(t)
    log(f"{t['id']} lote de Google enviado ({len(peticiones)} tramos): {r['name']}")


def lotes_revisar_gemini(t):
    clave_g = clave("GEMINI_API_KEY")
    r = json.loads(http(f"{GEMINI_API}/{t['lote_gemini']}", cabeceras={"x-goog-api-key": clave_g}, timeout=120))
    estado = r.get("state") or r.get("metadata", {}).get("state", "")
    if not estado.endswith(("SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED")):
        return False
    respuestas = ((r.get("response") or r.get("dest") or r.get("metadata", {}).get("output") or {})
                  .get("inlinedResponses") or {})
    if isinstance(respuestas, dict):
        respuestas = respuestas.get("inlinedResponses", [])
    claves = t.get("claves_gemini", [])
    for n, item in enumerate(respuestas):
        k = (item.get("metadata") or {}).get("key") or (claves[n] if n < len(claves) else None)
        if not k or "response" not in item:
            continue
        texto, uso, _ = leer_gemini(item["response"])
        anotar(t, g_in=uso[0], g_out=uso[1], lotes=True)
        if texto:
            i, tn = (int(x) for x in k[1:].split("-t"))
            d = TRABAJOS / t["id"] / f"video{i:02d}" / "tramos"; d.mkdir(parents=True, exist_ok=True)
            (d / f"{tn:03d}.md").write_text(texto.strip() + "\n")
    log(f"{t['id']} lote de Google terminado: {estado}, {len(respuestas)} respuestas")
    t["estado"] = "lotes_transcrito"; guardar(t)
    return True


def lotes_enviar_claude(t):
    """Completa (sin lotes) los tramos que Google no devolvió, y manda a Anthropic la redacción de todo."""
    clave_g, clave_c = clave("GEMINI_API_KEY"), clave("ANTHROPIC_API_KEY")
    peticiones = []
    for i, v in enumerate(t["videos"], 1):
        if v.get("error"):
            continue
        carpeta = TRABAJOS / t["id"] / f"video{i:02d}"
        try:
            _, tramos, fallos = transcribir(t, i, v, clave_g, carpeta)  # solo hace los que falten (normal)
            v["fallos"] = fallos
            if len(fallos) == len(tramos):
                raise RuntimeError("Google no dejó transcribir ningún tramo")
        except Exception as e:
            v["error"] = str(e)[:300]; continue
        if not (carpeta / "explicado.md").exists():
            peticiones.append({"custom_id": f"v{i:02d}-e", "params": {
                "model": MODELO_CLAUDE, "max_tokens": 32000, "system": SISTEMA_CLAUDE,
                "messages": [{"role": "user", "content": peticion_explicado(v, texto_completo(carpeta))}]}})
        if (carpeta / "resumen.md").exists():
            continue
        for k, pet in enumerate(peticiones_claude(v, carpeta), 1):
            peticiones.append({"custom_id": f"v{i:02d}-p{k}", "params": {
                "model": MODELO_CLAUDE, "max_tokens": 48000, "system": SISTEMA_CLAUDE,
                "messages": [{"role": "user", "content": pet}]}})
    guardar(t)
    if not peticiones:
        t["estado"] = "lotes_redactado"; guardar(t); return
    r = json.loads(http(CLAUDE_API, json.dumps({"requests": peticiones}).encode(),
                        {"content-type": "application/json", "x-api-key": clave_c, "anthropic-version": "2023-06-01"},
                        timeout=300))
    t["lote_claude"] = r["id"]; t["estado"] = "lotes_claude"; guardar(t)
    log(f"{t['id']} lote de Anthropic enviado ({len(peticiones)} partes): {r['id']}")


def lotes_revisar_claude(t):
    clave_c = clave("ANTHROPIC_API_KEY")
    cab = {"x-api-key": clave_c, "anthropic-version": "2023-06-01"}
    r = json.loads(http(f"{CLAUDE_API}/{t['lote_claude']}", cabeceras=cab, timeout=120))
    if r.get("processing_status") != "ended":
        return False
    partes = {}
    for linea in http(r["results_url"], cabeceras=cab, timeout=300).decode().splitlines():
        if not linea.strip():
            continue
        res = json.loads(linea)
        if res.get("result", {}).get("type") != "succeeded":
            log(f"{t['id']} parte {res.get('custom_id')} sin resultado: {str(res.get('result'))[:200]}")
            continue
        m = res["result"]["message"]
        anotar(t, c_in=m["usage"].get("input_tokens", 0), c_out=m["usage"].get("output_tokens", 0), lotes=True)
        texto_p = "".join(b.get("text", "") for b in m["content"] if b.get("type") == "text")
        if res["custom_id"].endswith("-e"):
            if m.get("stop_reason") != "max_tokens" and texto_p.strip():
                i_e = int(res["custom_id"][1:3])
                (TRABAJOS / t["id"] / f"video{i_e:02d}" / "explicado.md").write_text(texto_p.strip() + "\n")
            continue
        rs, sep, gs = texto_p.partition("=====GUIA=====")
        if m.get("stop_reason") == "max_tokens" or not sep or not rs.strip() or not gs.strip():
            log(f"{t['id']} parte {res['custom_id']} incompleta en el lote; se rehará sin lotes")
            continue
        partes[res["custom_id"]] = texto_p
    for i, v in enumerate(t["videos"], 1):
        carpeta = TRABAJOS / t["id"] / f"video{i:02d}"
        if not v.get("error") and not (carpeta / "explicado.md").exists():  # falló en el lote: sin lotes
            try:
                explicar(t, v, texto_completo(carpeta), clave_c, carpeta)
            except Exception as e:
                log(f"{t['id']} vídeo {i} sin resumen explicado: {e}")
        if v.get("error") or (carpeta / "resumen.md").exists():
            continue
        claves = sorted((k for k in partes if k.startswith(f"v{i:02d}-")), key=lambda k: int(k.split("-p")[1]))
        n_partes = len(peticiones_claude(v, carpeta))
        if len(claves) < n_partes:  # alguna parte falló en el lote: se redacta sin lotes
            try:
                redactar(t, v, "\n\n".join(f.read_text() for f in sorted((carpeta / "tramos").glob("*.md"))),
                         None, clave_c, carpeta)
            except Exception as e:
                v["error"] = str(e)[:300]
            continue
        resumenes, guias, despl = [], [], 0
        for k in claves:
            rs, _, gs = partes[k].partition("=====GUIA=====")
            resumenes.append(renumerar(rs.strip(), despl)); guias.append(renumerar(gs.strip(), despl))
            nums = [int(x) for x in re.findall(r"^##\s+(\d+)\.", rs, re.M)]
            despl += max(nums) if nums else 1
        resumen = "\n\n".join(resumenes)
        if len(claves) > 1:  # anexos de todo el vídeo (llamada normal, pequeña)
            anexos, _ = claude("Redactas en español de España.", ANEXOS_PIDE.format(texto=resumen), clave_c, t, 16000)
            resumen += "\n\n" + anexos.strip()
        (carpeta / "resumen.md").write_text(resumen + "\n"); (carpeta / "guia.md").write_text("\n\n".join(guias) + "\n")
    t["estado"] = "lotes_redactado"; guardar(t)
    log(f"{t['id']} lote de Anthropic terminado")
    return True


def avanzar_lotes(t):
    """Un paso del modo por lotes. Devuelve True si el encargo ha terminado."""
    if t["estado"] == "en_cola":
        t["t0"] = time.time(); lotes_enviar_gemini(t)
    if t["estado"] == "lotes_gemini" and not lotes_revisar_gemini(t):
        return False
    if t["estado"] == "lotes_transcrito":
        lotes_enviar_claude(t)
    if t["estado"] == "lotes_claude" and not lotes_revisar_claude(t):
        return False
    if t["estado"] == "lotes_redactado":
        hechos = sum(1 for i, v in enumerate(t["videos"], 1)
                     if (TRABAJOS / t["id"] / f"video{i:02d}" / "resumen.md").exists())
        terminar(t, hechos, t.get("t0") or time.time())
        return True
    return False


# ----------------------------------------------------------------------------- procesar
def procesar_uno(t):
    t0 = time.time()
    t["estado"] = "procesando"; t["empezado"] = ahora().isoformat(timespec="minutes"); guardar(t)
    log(f"{t['id']} empieza ({len(t['videos'])} vídeos)")
    clave_g, clave_c = clave("GEMINI_API_KEY"), clave("ANTHROPIC_API_KEY")
    hechos = 0
    for i, v in enumerate(t["videos"], 1):
        t["progreso"] = f"{i}/{len(t['videos'])}"; guardar(t)
        carpeta = TRABAJOS / t["id"] / f"video{i:02d}"
        try:
            texto, tramos, fallos = transcribir(t, i, v, clave_g, carpeta)
            v["fallos"] = fallos
            if len(fallos) == len(tramos):
                raise RuntimeError("Google no dejó transcribir ningún tramo")
            redactar(t, v, texto, tramos, clave_c, carpeta)
            try:
                explicar(t, v, texto, clave_c, carpeta)
            except Exception as e:  # no tira el vídeo: el PDF sale con el aviso
                log(f"{t['id']} vídeo {i} sin resumen explicado: {e}")
            hechos += 1
            v.pop("error", None)
        except Exception as e:
            v["error"] = str(e)[:300]
            log(f"{t['id']} vídeo {i} ({v['id']}) error: {e}")
        guardar(t)
    terminar(t, hechos, t0)


def terminar(t, hechos, t0):
    if not hechos:
        raise RuntimeError("no se pudo resumir ningún vídeo: " + "; ".join(v.get("error", "") for v in t["videos"])[:400])
    pdf = montar_pdf(t)
    fallidos = [f"{i}" for i, v in enumerate(t["videos"], 1) if v.get("error")]
    t["pdf"] = str(pdf); t["estado"] = "parcial" if fallidos else "terminado"
    t["terminado"] = ahora().isoformat(timespec="minutes")
    t["coste_usd"] = round(coste_real(t), 2); guardar(t)
    minutos = round((time.time() - t0) / 60)
    tiempo = f"{minutos} min de proceso" if minutos < 120 else f"{minutos / 60:.1f} h (por lotes)"
    texto = (f"📺 Resumen {'PARCIAL' if fallidos else 'listo'}: {t['titulo']}\n{len(t['videos'])} vídeo(s) · {duracion_txt(t['segundos'])} · "
             f"{tiempo}\nCoste: {t['coste_usd']:.2f} $ (estimado: {t['estimado_usd']:.2f} $)")
    if fallidos:
        texto += (f"\n⚠ No se pudo resumir: vídeo(s) {', '.join(fallidos)} (explicado en el PDF). Se puede "
                  f"reintentar el encargo {t['id']}: solo se rehace lo que falta.")
    if any(v.get("fallos") for v in t["videos"]):
        texto += "\n⚠ Algún tramo no se pudo transcribir (marcado en el PDF)"
    telegram(texto, pdf)
    log(f"{t['id']} terminado en {minutos} min, {t['coste_usd']} $, PDF {pdf}")


def fallar(t, e):
    t = leer(t["id"])
    if t["estado"].startswith("lotes"):
        t["fase_al_fallar"] = t["estado"]  # para retomar el MISMO lote al reintentar (no se paga dos veces)
    t["estado"] = "error"; t["error"] = str(e)[:500]
    t["coste_usd"] = round(coste_real(t), 2); guardar(t)
    log(f"{t['id']} ERROR: {e}\n{traceback.format_exc()}")
    try:
        telegram(f"⚠ El resumen de «{t['titulo']}» ha fallado: {str(e)[:300]}\n"
                 f"Gastado hasta el fallo: {t['coste_usd']:.2f} $. Se puede reintentar (encargo {t['id']}).")
    except Exception:
        pass


def procesar(solo=None):
    CERROJO.parent.mkdir(parents=True, exist_ok=True)
    with open(CERROJO, "w") as c:
        if solo:
            fcntl.flock(c, fcntl.LOCK_EX)  # "ahora": espera a que acabe otro encargo en marcha
        else:
            try:
                fcntl.flock(c, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return  # ya hay uno procesando; la tarea programada volverá a mirar
        # Con el cerrojo en la mano nadie más puede estar trabajando: un "procesando" es de un proceso que
        # murió (reinicio, caída). Vuelve a la cola y sigue donde iba (lo hecho está en disco).
        for h in [x for x in todos() if x["estado"] == "procesando"]:
            h["estado"] = "en_cola"; h["inicio"] = ahora().isoformat(timespec="minutes"); guardar(h)
            log(f"{h['id']} estaba a medias de un proceso que se cortó: se reanuda")
            try:
                telegram(f"🔄 El resumen de «{h['titulo']}» se cortó (reinicio o caída) y se reanuda donde iba.")
            except Exception:
                pass
        for t in [x for x in todos() if x.get("modo") == "lotes" and (x["estado"] == "en_cola" or x["estado"].startswith("lotes"))]:
            if solo and t["id"] != solo:
                continue
            try:
                avanzar_lotes(t)
                if t.get("errores_lote"):
                    t["errores_lote"] = 0; guardar(t)
            except Exception as e:
                t = leer(t["id"]); t["errores_lote"] = t.get("errores_lote", 0) + 1; guardar(t)
                log(f"{t['id']} error consultando el lote ({t['errores_lote']}/12): {e}")
                if t["errores_lote"] >= 12:  # ~1 h con la tarea cada 5 min
                    fallar(t, e)
        while True:
            pend = [t for t in todos() if t["estado"] == "en_cola" and t.get("modo") != "lotes"
                    and (t["id"] == solo if solo else dt.datetime.fromisoformat(t["inicio"]) <= ahora())]
            if not pend:
                return
            t = sorted(pend, key=lambda x: x["inicio"])[0]
            try:
                procesar_uno(t)
            except Exception as e:
                fallar(t, e)
            if solo:
                return


# ----------------------------------------------------------------------------- CLI
def main():
    ap = argparse.ArgumentParser(prog="youtuber", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("encargar"); e.add_argument("url"); e.add_argument("--cuando", default="noche")
    e.add_argument("--modo", choices=["normal", "lotes"], default="normal")
    k = sub.add_parser("consultar"); k.add_argument("url")
    sub.add_parser("cola")
    c = sub.add_parser("cancelar"); c.add_argument("id")
    r = sub.add_parser("reintentar"); r.add_argument("id")
    h = sub.add_parser("cambiar-hora"); h.add_argument("id"); h.add_argument("--cuando", required=True)
    v = sub.add_parser("reenviar"); v.add_argument("id")
    sub.add_parser("historial")
    p = sub.add_parser("procesar"); p.add_argument("--id")
    a = ap.parse_args()
    for x in ("id",):
        if getattr(a, x, None) and not re.fullmatch(r"\d{8}-\d{4}-[0-9a-f]{4}", getattr(a, x)):
            print("ERROR: id de encargo no válido"); sys.exit(1)
    try:
        if a.cmd == "encargar":
            print(encargar(a.url, a.cuando, a.modo))
        elif a.cmd == "consultar":
            print(consultar(a.url))
        elif a.cmd == "cola":
            print(cola())
        elif a.cmd == "cancelar":
            print(cancelar(a.id))
        elif a.cmd == "reintentar":
            print(reintentar(a.id))
        elif a.cmd == "cambiar-hora":
            print(cambiar_hora(a.id, a.cuando))
        elif a.cmd == "reenviar":
            print(reenviar(a.id))
        elif a.cmd == "historial":
            print(historial())
        elif a.cmd == "procesar":
            procesar(a.id)
    except (ValueError, FileNotFoundError) as ex:
        print(f"ERROR: {ex}"); sys.exit(1)


if __name__ == "__main__":
    main()
