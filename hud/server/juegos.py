"""Juegos de Tony (HUD 1.1, 10/12/2026): partidas y tiempo de juego, y configuración del modo juego.

La app del PC avisa al empezar, cada minuto y al acabar una partida (POST /app/juego). Aquí se apunta:
  ~/.hermes/juegos/partidas.jsonl  una línea por partida terminada: juego, tienda, inicio, fin, minutos
  ~/.hermes/juegos/actual.json     la partida en curso (con su último latido)
Si el PC se apaga a lo bruto, la partida se cierra con su último latido (a los 5 min sin noticias).
  ~/.hermes/juegos/config.json     {"modo_juego": true, "afterburner": {"juego": N, "normal": M}} (perfiles de MSI Afterburner)
Nada sale del servidor. Jarvis lo consulta con la herramienta pc (acción tiempo_juego).

HUD 1.3 (10/12/2026, fases 2 y 3 de los juegos):
  rendimiento.jsonl          un resumen por minuto de cada partida (FPS, temperaturas, uso, ping) y los avisos dados
  biblioteca.json            juegos instalados (llega del PC cada 30 min) + su cuenta de Steam (número público)
  actualizaciones_avisadas.json  para avisar UNA vez de cada actualización pendiente
  deseados.json              listas de deseados: Steam (su API pública), Instant Gaming y Eneba (las lee Jarvis en su navegador)
  precios.jsonl / ofertas_avisadas.json  historial de precios y ofertas ya avisadas
Programa diario (cron): `python3 juegos.py ofertas`. Recomendaciones: un programa con su historial (sin IA).
"""
import json
import time
from datetime import datetime, timedelta
from pathlib import Path

DIR = Path.home() / ".hermes" / "juegos"
PARTIDAS, ACTUAL, CONFIG = DIR / "partidas.jsonl", DIR / "actual.json", DIR / "config.json"
SIN_LATIDO_S = 300


def config() -> dict:
    try:
        c = json.loads(CONFIG.read_text())
    except (OSError, ValueError):
        c = {}
    return {"modo_juego": c.get("modo_juego", True), "afterburner": c.get("afterburner") or {},
            "vigilar_rendimiento": c.get("vigilar_rendimiento", True),
            "avisos": {"gpu_c": 88, "cpu_c": 90, "ping_ms": 150, "fps_caida": 0.55, **(c.get("avisos") or {})}}


def _leer_actual():
    try:
        return json.loads(ACTUAL.read_text())
    except (OSError, ValueError):
        return None


def _cerrar(a: dict, fin: float, por: str):
    fin = max(fin, a["inicio"])
    fila = {"juego": a["juego"], "tienda": a.get("tienda", ""), "inicio": round(a["inicio"]), "fin": round(fin),
            "minutos": round((fin - a["inicio"]) / 60, 1), "cerrada": por}
    if fila["minutos"] >= 1:  # menos de un minuto: se abrió y se cerró (o fue el lanzador)
        with open(PARTIDAS, "a") as f:
            f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    ACTUAL.unlink(missing_ok=True)


def revisar():
    """Cierra la partida en curso si el PC lleva 5 min sin dar noticias (apagado a lo bruto, sin red…)."""
    a = _leer_actual()
    if a and time.time() - a.get("ultimo", a["inicio"]) > SIN_LATIDO_S:
        _cerrar(a, a.get("ultimo", a["inicio"]), "sin noticias del PC")


def registrar(b: dict) -> dict:
    DIR.mkdir(parents=True, exist_ok=True)
    estado, juego = str(b.get("estado", "")), str(b.get("juego") or "")[:120].strip()
    t = float(b.get("t") or time.time())
    if estado not in ("empieza", "sigue", "termina") or not juego:
        raise ValueError("partida no válida")
    if abs(t - time.time()) > 600:  # reloj del PC muy desajustado: se usa el del servidor
        t = time.time()
    revisar()
    a = _leer_actual()
    if estado in ("empieza", "sigue"):
        if a and a["juego"] != juego:
            _cerrar(a, a.get("ultimo", t), "cambió de juego")
            a = None
        if not a:
            a = {"juego": juego, "tienda": str(b.get("tienda") or ""), "inicio": t}
        a["ultimo"] = t
        tmp = ACTUAL.with_suffix(".tmp"); tmp.write_text(json.dumps(a, ensure_ascii=False)); tmp.replace(ACTUAL)
    elif a and a["juego"] == juego:
        _cerrar(a, t, "al cerrar el juego")
    return {"ok": True, **config()}


def _partidas():
    out = []
    try:
        for l in open(PARTIDAS):
            try:
                out.append(json.loads(l))
            except ValueError:
                pass
    except OSError:
        pass
    return out


def resumen(periodo: str = "hoy", juego: str = "") -> dict:
    """Tiempo de juego de hoy / ayer / semana (lunes a hoy) / 7dias / mes / todo, en total y por juego."""
    revisar()
    hoy = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    desde = {"hoy": hoy, "ayer": hoy - timedelta(days=1), "semana": hoy - timedelta(days=hoy.weekday()),
             "7dias": hoy - timedelta(days=6), "mes": hoy.replace(day=1), "todo": datetime(2000, 1, 1)}.get(periodo)
    if desde is None:
        raise ValueError("periodo: hoy, ayer, semana, 7dias, mes o todo")
    hasta = hoy if periodo == "ayer" else datetime.now() + timedelta(days=1)
    d0, d1 = desde.timestamp(), hasta.timestamp()
    filas = _partidas()
    a = _leer_actual()
    if a:  # la partida en curso también cuenta
        filas.append({"juego": a["juego"], "tienda": a.get("tienda", ""), "inicio": a["inicio"], "fin": time.time(), "en_curso": True})
    por = {}
    for p in filas:
        if juego and juego.lower() not in p["juego"].lower():
            continue
        ini, fin = max(p["inicio"], d0), min(p["fin"], d1)  # solo el trozo que cae en el periodo
        if fin <= ini:
            continue
        x = por.setdefault(p["juego"], {"minutos": 0.0, "partidas": 0, "tienda": p.get("tienda", "")})
        x["minutos"] += (fin - ini) / 60; x["partidas"] += 1
    juegos = sorted(({"juego": k, "minutos": round(v["minutos"]), "partidas": v["partidas"], "tienda": v["tienda"]} for k, v in por.items()),
                    key=lambda x: -x["minutos"])
    total = sum(x["minutos"] for x in juegos)
    return {"periodo": periodo, "total_min": total, "total": f"{total // 60} h {total % 60} min", "juegos": juegos,
            "jugando_ahora": ({"juego": a["juego"], "desde": datetime.fromtimestamp(a["inicio"]).strftime("%H:%M"),
                               "minutos": round((time.time() - a["inicio"]) / 60)} if a else None),
            "nota": "Se apunta desde el 10/12/2026 (HUD 1.1)."}


# ====================================================================== HUD 1.3: rendimiento, biblioteca, recomendaciones, ofertas
import re
import subprocess
import urllib.parse
import urllib.request

RENDIMIENTO, BIBLIOTECA = DIR / "rendimiento.jsonl", DIR / "biblioteca.json"
ACT_AVISADAS, DESEADOS = DIR / "actualizaciones_avisadas.json", DIR / "deseados.json"
PRECIOS, OFERTAS_AVISADAS = DIR / "precios.jsonl", DIR / "ofertas_avisadas.json"
OFERTAS_ULTIMA, COMPROBANDO = DIR / "ofertas_ultima.json", DIR / ".comprobando-ofertas"  # 12/12: comprobar en segundo plano
HERMES = str(Path.home() / ".local/bin/hermes")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}
TIENDA = {"steam": "Steam", "epic": "Epic", "ubisoft": "Ubisoft", "ea": "EA", "xbox": "Xbox"}


def _json(p, defecto):
    try:
        return json.loads(Path(p).read_text())
    except (OSError, ValueError):
        return defecto


def _guardar(p, d):
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = Path(p).with_suffix(".tmp"); tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1)); tmp.replace(p)


def telegram(texto: str) -> bool:
    try:
        r = subprocess.run([HERMES, "send", "-t", "telegram", texto], capture_output=True, text=True, timeout=120)
        return r.returncode == 0
    except Exception:  # noqa: BLE001
        return False


def rendimiento(b: dict) -> dict:
    DIR.mkdir(parents=True, exist_ok=True)
    fila = {k: b.get(k) for k in ("juego", "t", "aviso", "texto", "fps", "fps_min", "gpu_c", "gpu_c_max", "gpu_uso", "cpu_c",
                                  "cpu_uso", "ping", "vram_mb", "gpu_w") if b.get(k) is not None}
    fila["t"] = float(fila.get("t") or time.time())
    with open(RENDIMIENTO, "a") as f:
        f.write(json.dumps(fila, ensure_ascii=False) + "\n")
    return {"ok": True}


def biblioteca(b: dict) -> dict:
    """Llega del PC cada 30 min. Avisa por Telegram (una vez) de las actualizaciones pendientes nuevas."""
    juegos = [{"nombre": str(j.get("nombre"))[:120], "tienda": str(j.get("tienda")), "id": str(j.get("id") or ""),
               "actualizar": bool(j.get("actualizar"))} for j in (b.get("juegos") or []) if j.get("nombre")]
    viejo = _json(BIBLIOTECA, {})
    steamid = str(b.get("steamid") or viejo.get("steamid") or "")
    if not re.fullmatch(r"\d{17}", steamid):
        steamid = ""
    _guardar(BIBLIOTECA, {"t": time.time(), "steamid": steamid, "juegos": juegos})
    avisadas = _json(ACT_AVISADAS, {})
    nuevas = [j for j in juegos if j["actualizar"] and f'{j["tienda"]}:{j["nombre"]}' not in avisadas]
    pendientes = {f'{j["tienda"]}:{j["nombre"]}' for j in juegos if j["actualizar"]}
    avisadas = {k: v for k, v in avisadas.items() if k in pendientes}  # las ya actualizadas se olvidan (así se avisa la siguiente)
    if nuevas:
        n = ", ".join(f'{j["nombre"]} ({TIENDA.get(j["tienda"], j["tienda"])})' for j in nuevas[:8])
        if telegram(f"🎮 Actualización pendiente: {n}. Se bajará cuando abras su tienda (o dime y te la abro)."):
            for j in nuevas:
                avisadas[f'{j["tienda"]}:{j["nombre"]}'] = time.time()
    _guardar(ACT_AVISADAS, avisadas)
    return {"ok": True, "juegos": len(juegos), "actualizaciones_nuevas": len(nuevas)}


# ---------------------------------------------------------------------- recomendaciones (programa, sin IA)
def recomendar(minutos=None, n: int = 3) -> dict:
    """«¿A qué juego?»: puntúa sus juegos instalados con su historial (a qué juega a esta hora y este tipo de día, lo que
    más le gusta, si cabe en el tiempo que tiene, si hace tiempo que no lo toca) y lo explica. Mejora con los días."""
    revisar()
    ahora = datetime.now()
    bib = _json(BIBLIOTECA, {}).get("juegos", [])
    instalados = {j["nombre"]: j for j in bib}
    partidas = [p for p in _partidas() if time.time() - p["inicio"] < 60 * 86400]
    por = {}
    for p in partidas:
        x = por.setdefault(p["juego"], {"min": 0.0, "ses": [], "horas": [], "finde": 0, "ult": 0})
        x["min"] += p["minutos"]; x["ses"].append(p["minutos"])
        d = datetime.fromtimestamp(p["inicio"]); x["horas"].append(d.hour + d.minute / 60); x["finde"] += d.weekday() >= 5
        x["ult"] = max(x["ult"], p["fin"])
    nombres = set(instalados) | set(por)
    if not nombres:
        return {"recomendaciones": [], "nota": "Aún no tengo tu biblioteca ni partidas apuntadas (llegan desde el PC con la app 1.3)."}
    max_min = max([x["min"] for x in por.values()] or [1]) or 1
    finde = ahora.weekday() >= 5
    out = []
    for nom in nombres:
        x, motivos = por.get(nom), []
        if nom not in instalados and bib:
            continue  # no instalado: no se recomienda
        if not x:  # nunca jugado desde que se apunta
            out.append({"juego": nom, "puntos": 0.30, "tienda": TIENDA.get(instalados[nom]["tienda"], ""),
                        "motivos": ["lo tienes instalado y no lo he visto jugar desde que lo apunto"]}); continue
        afinidad = (x["min"] / max_min) ** 0.5
        cerca = sum(1 for h in x["horas"] if min(abs(h - (ahora.hour + ahora.minute / 60)), 24 - abs(h - ahora.hour)) <= 2) / len(x["horas"])
        mismo_dia = (x["finde"] / len(x["ses"])) if finde else (1 - x["finde"] / len(x["ses"]))
        med = sorted(x["ses"])[len(x["ses"]) // 2]
        cabe = 1.0 if not minutos else (1.0 if med <= minutos * 1.15 else max(0.0, 1 - (med - minutos) / max(minutos, 1)))
        dias = (time.time() - x["ult"]) / 86400
        hueco = 0.4 if dias < 0.5 else 1.0 if dias < 3 else 0.8 if dias < 14 else 0.6
        puntos = 0.35 * afinidad + 0.25 * cerca + 0.10 * mismo_dia + 0.15 * cabe + 0.15 * hueco
        if minutos:  # si ha dicho cuánto tiempo tiene, lo que no cabe baja mucho
            puntos *= 0.4 + 0.6 * cabe
        if afinidad > 0.6: motivos.append(f"es de lo que más juegas ({round(x['min'] / 60, 1)} h en los últimos 60 días)")
        if cerca >= 0.4: motivos.append("sueles jugarlo a estas horas")
        if minutos and cabe >= 0.9: motivos.append(f"tus partidas suelen durar ~{round(med)} min: te cabe")
        if minutos and cabe < 0.5: motivos.append(f"ojo: tus partidas suelen ser de ~{round(med)} min")
        if 3 <= dias < 60: motivos.append(f"hace {int(dias)} días que no lo tocas")
        if dias < 0.5: motivos.append("ya le has dado hoy")
        out.append({"juego": nom, "puntos": round(puntos, 3), "tienda": TIENDA.get((instalados.get(nom) or {}).get("tienda"), ""),
                    "partida_tipica_min": round(med), "motivos": motivos or ["encaja con tus costumbres"]})
    out.sort(key=lambda r: -r["puntos"])
    return {"recomendaciones": out[:n], "minutos_disponibles": minutos,
            "nota": f"Con {len(partidas)} partidas apuntadas (desde el 10/12/2026): cuanto más juegue, mejor acierta."}


# ---------------------------------------------------------------------- listas de deseados y ofertas
def _get(url, timeout=15):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def deseados_steam() -> list:
    sid = _json(BIBLIOTECA, {}).get("steamid")
    if not sid:
        return [], {}
    d = json.loads(_get(f"https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid={sid}"))
    appids = [int(i["appid"]) for i in (d.get("response") or {}).get("items", [])]
    cache = _json(DESEADOS, {}).get("steam", {}).get("nombres", {})
    items = []
    for a in appids[:200]:
        nom = cache.get(str(a))
        if not nom:
            try:
                info = json.loads(_get(f"https://store.steampowered.com/api/appdetails?appids={a}&cc=es&l=spanish&filters=basic"))
                nom = ((info.get(str(a)) or {}).get("data") or {}).get("name") or ""
                time.sleep(1.2)
            except Exception:  # noqa: BLE001
                nom = ""
        if nom:
            cache[str(a)] = nom; items.append({"appid": a, "nombre": nom})
    return items, cache


def precios_steam(appids: list) -> dict:
    out = {}
    for i in range(0, len(appids), 40):
        grupo = appids[i:i + 40]
        d = json.loads(_get("https://store.steampowered.com/api/appdetails?appids=" + ",".join(map(str, grupo)) + "&cc=es&filters=price_overview"))
        for a in grupo:
            po = ((d.get(str(a)) or {}).get("data") or {}).get("price_overview") if isinstance((d.get(str(a)) or {}).get("data"), dict) else None
            if po:
                out[a] = {"precio": po["final"] / 100, "original": po["initial"] / 100, "descuento": po.get("discount_percent", 0)}
        time.sleep(1.5)
    return out


def _norm(t):
    import unicodedata
    return re.sub(r"[^a-z0-9 ]+", " ", unicodedata.normalize("NFD", str(t).lower()).encode("ascii", "ignore").decode()).split()


def precio_instant(nombre: str):
    """El precio más barato en Instant Gaming de ESE juego para PC (sin DLC). None si no lo encuentra."""
    html = _get("https://www.instant-gaming.com/es/busquedas/?" + urllib.parse.urlencode({"query": nombre}))
    dec, vistos, mejor = json.JSONDecoder(), set(), None
    objetivo = _norm(nombre)
    for m in re.finditer(r'"prod_id":(\d+)', html):
        if m.group(1) in vistos:
            continue
        k = m.start()
        while k > 0:
            k = html.rfind("{", 0, k)
            try:
                o, fin = dec.raw_decode(html, k)
            except ValueError:
                continue
            if fin > m.start() and isinstance(o, dict) and "prod_id" in o:
                break
        else:
            continue
        vistos.add(m.group(1))
        if o.get("is_dlc") or not o.get("has_stock") or o.get("platform") not in ("Steam", "Epic Games", "Ubisoft Connect", "EA App", "Microsoft Store", "Rockstar", "GOG.com", "Battle.net"):
            continue
        if _norm(o.get("name")) != objetivo:
            continue
        try:
            pr = float(o.get("price") or 0)
        except ValueError:
            continue
        if pr > 0 and (not mejor or pr < mejor["precio"]):
            mejor = {"precio": pr, "original": float(o.get("retail") or pr), "descuento": int(o.get("discount") or 0), "plataforma": o.get("platform"),
                     "url": f'https://www.instant-gaming.com/es/{o["prod_id"]}-comprar-{o.get("seo_name", "")}/'}
    return mejor


def deseados_guardar(tienda: str, juegos: list) -> dict:
    """Jarvis lee la lista de deseados de Instant Gaming o Eneba en el navegador de Tony y la guarda aquí (con precios si los ve)."""
    if tienda not in ("instant", "eneba", "steam"):
        raise ValueError("tienda: instant, eneba o steam")
    items = []
    for j in juegos or []:
        nom = str((j or {}).get("nombre") or "").strip()[:120]
        if not nom:
            continue
        it = {"nombre": nom}
        try:
            if j.get("precio") is not None:
                it["precio"] = float(str(j["precio"]).replace("€", "").replace(",", ".").strip())
        except ValueError:
            pass
        items.append(it)
    d = _json(DESEADOS, {}); d[tienda] = {"t": time.time(), "items": items, "nombres": d.get(tienda, {}).get("nombres", {})}
    _guardar(DESEADOS, d)
    hoy = time.time()
    with open(PRECIOS, "a") as f:
        for it in items:
            if "precio" in it:
                f.write(json.dumps({"t": hoy, "tienda": tienda, "juego": it["nombre"], "precio": it["precio"]}, ensure_ascii=False) + "\n")
    return {"ok": True, "tienda": tienda, "juegos": len(items)}


def _minimo_historico(tienda, juego):
    m = None
    try:
        for l in open(PRECIOS):
            d = json.loads(l)
            if d["tienda"] == tienda and d["juego"] == juego and (m is None or d["precio"] < m):
                m = d["precio"]
    except (OSError, ValueError):
        pass
    return m


def ofertas(avisar: bool = True) -> dict:
    """Comprueba precios de toda su lista de deseados (Steam por su API; Instant Gaming buscando cada juego; Eneba con
    lo último que leyó Jarvis) y avisa por Telegram de las buenas: ≥40 % de descuento o precio mínimo de los vistos."""
    d = _json(DESEADOS, {})
    errores, encontrados = [], []
    try:
        items, cache = deseados_steam()
        if items:
            d["steam"] = {"t": time.time(), "items": items, "nombres": cache}; _guardar(DESEADOS, d)
    except Exception as e:  # noqa: BLE001
        errores.append(f"Steam: {e!r}"[:160])
    titulos = {}
    for t in ("steam", "instant", "eneba"):
        for it in (d.get(t) or {}).get("items", []):
            titulos.setdefault(it["nombre"], set()).add(t)
    precios = {}
    try:
        st = precios_steam([it["appid"] for it in (d.get("steam") or {}).get("items", []) if it.get("appid")])
        for it in (d.get("steam") or {}).get("items", []):
            if it.get("appid") in st:
                precios.setdefault(it["nombre"], []).append({"tienda": "Steam", **st[it["appid"]], "url": f'https://store.steampowered.com/app/{it["appid"]}/'})
    except Exception as e:  # noqa: BLE001
        errores.append(f"precios Steam: {e!r}"[:160])
    for nom in list(titulos)[:120]:
        try:
            p = precio_instant(nom)
            if p:
                precios.setdefault(nom, []).append({"tienda": "Instant Gaming", **p})
            time.sleep(2)
        except Exception as e:  # noqa: BLE001
            errores.append(f"Instant Gaming ({nom}): {e!r}"[:160])
    for it in (d.get("eneba") or {}).get("items", []):
        if "precio" in it and time.time() - (d["eneba"].get("t") or 0) < 3 * 86400:
            precios.setdefault(it["nombre"], []).append({"tienda": "Eneba", "precio": it["precio"], "descuento": 0})
    ahora, avisadas = time.time(), _json(OFERTAS_AVISADAS, {})
    buenas = []
    with open(PRECIOS, "a") as f:
        for nom, ps in precios.items():
            for p in ps:
                if p["tienda"] != "Eneba":
                    f.write(json.dumps({"t": ahora, "tienda": p["tienda"], "juego": nom, "precio": p["precio"]}, ensure_ascii=False) + "\n")
    for nom, ps in precios.items():
        mejor = min(ps, key=lambda p: p["precio"])
        minimo = _minimo_historico(mejor["tienda"], nom)
        bueno = mejor.get("descuento", 0) >= 40 or (minimo is not None and mejor["precio"] <= minimo * 0.97)
        clave = f"{nom}|{mejor['tienda']}"
        previa = avisadas.get(clave)
        if bueno:
            buenas.append({"juego": nom, **mejor})
        if bueno and not (previa and ahora - previa["t"] < 7 * 86400 and mejor["precio"] >= previa["precio"] - 0.01):
            encontrados.append({"juego": nom, **mejor})
    _guardar(OFERTAS_ULTIMA, {"t": ahora, "juegos": len(titulos), "con_precio": len(precios), "errores": errores[:5],
                              "ofertas": sorted(buenas, key=lambda o: -o.get("descuento", 0))})
    if encontrados and avisar:
        lineas = [f"• {o['juego']}: {o['precio']:.2f} € en {o['tienda']}" + (f" (-{o['descuento']} %)" if o.get("descuento") else "") +
                  (f" · {o['url']}" if o.get("url") else "") for o in sorted(encontrados, key=lambda o: -o.get("descuento", 0))[:10]]
        if telegram("🔥 Ofertas de tu lista de deseados:\n" + "\n".join(lineas)):
            for o in encontrados:
                avisadas[f"{o['juego']}|{o['tienda']}"] = {"t": ahora, "precio": o["precio"]}
            _guardar(OFERTAS_AVISADAS, avisadas)
    listas_viejas = [t for t in ("instant", "eneba") if time.time() - ((d.get(t) or {}).get("t") or 0) > 7 * 86400]
    return {"juegos_en_deseados": len(titulos), "con_precio": len(precios), "ofertas": encontrados, "errores": errores[:5],
            "steam_sin_cuenta": not _json(BIBLIOTECA, {}).get("steamid"), "listas_para_releer": listas_viejas}


def resumen_ofertas() -> dict:
    """Para Jarvis: lo último sabido de su lista de deseados (sin volver a consultar las tiendas)."""
    d = _json(DESEADOS, {})
    return {t: {"juegos": len((d.get(t) or {}).get("items", [])), "leida": datetime.fromtimestamp(d[t]["t"]).strftime("%d/%m %H:%M") if d.get(t) else None}
            for t in ("steam", "instant", "eneba")} | {"avisadas": _json(OFERTAS_AVISADAS, {}), "ultima_comprobacion": _ultima_comprobacion()}


def _ultima_comprobacion() -> dict:
    u = _json(OFERTAS_ULTIMA, {})
    if not u.get("t"):
        return {"cuando": None, "nota": "todavía no hay ninguna comprobación guardada"}
    return {"cuando": datetime.fromtimestamp(u["t"]).strftime("%d/%m %H:%M"), "juegos": u.get("juegos"),
            "ofertas": u.get("ofertas", [])[:15], "errores": u.get("errores", [])}


def comprobar_fondo(precio_max=None) -> dict:
    """12/12: comprobar precios tarda 1-5 min; se hace APARTE (Jarvis no se queda bloqueado) y al terminar se le dice a
    Tony solo: por voz si la app del PC está abierta, si no por Telegram."""
    import sys
    try:
        if time.time() - float(COMPROBANDO.read_text().split()[0]) < 900:
            return {"estado": "ya se estaba comprobando: se le avisará al terminar"}
    except (OSError, ValueError, IndexError):
        pass
    DIR.mkdir(parents=True, exist_ok=True)
    COMPROBANDO.write_text(f"{time.time()}")
    log = open(DIR / "ofertas_fondo.log", "a")
    subprocess.Popen([sys.executable, "-I", str(Path(__file__).resolve()), "ofertas-fondo", str(precio_max or "")],
                     stdout=log, stderr=log, stdin=subprocess.DEVNULL, start_new_session=True)
    return {"estado": "comprobando en segundo plano (1-5 min); al terminar se le dice solo, por voz o por Telegram"}


def _euros(x: float) -> str:
    return f"{x:.2f}".replace(".", ",")


def _avisar_comprobacion(precio_max) -> None:
    u = _json(OFERTAS_ULTIMA, {})
    ofs = [o for o in u.get("ofertas", []) if precio_max is None or o["precio"] <= precio_max]
    tope = f" de {_euros(precio_max).replace(',00', '')} euros o menos" if precio_max is not None else ""
    if ofs:
        trozos = [f"{o['juego']} a {_euros(o['precio'])} en {o['tienda']}" + (f", un {o['descuento']} por ciento menos" if o.get("descuento") else "")
                  for o in ofs[:5]]
        texto = f"Ya he mirado los precios de tu lista de deseados. Ofertas buenas{tope}: " + "; ".join(trozos) + "."
    else:
        texto = f"Ya he mirado los precios de tu lista de deseados: ahora mismo no hay ninguna oferta buena{tope}."
    if u.get("errores"):
        texto += " Alguna tienda no ha respondido bien, así que puede faltar algo."
    latido = Path.home() / ".cache/jarvis-docs/app-latido"
    try:
        encendido = time.time() - float(latido.read_text()) < 60
    except (OSError, ValueError):
        encendido = False
    if encendido:  # por voz (la app lo mete en la llamada o la abre), como las rutinas
        import secrets
        cmd = Path.home() / ".cache/jarvis-docs/comandos-app.jsonl"
        with open(cmd, "a") as f:
            f.write(json.dumps({"tipo": "decir", "id": secrets.token_hex(6), "t": time.time(), "args": {"texto": texto[:1500]}}, ensure_ascii=False) + "\n")
    else:
        telegram("🎮 " + texto)


def encargar_relectura(tiendas: list) -> str:
    """Si las listas de Instant Gaming / Eneba están viejas y el PC está encendido, Jarvis las relee en su navegador."""
    latido = Path.home() / ".cache/jarvis-docs/app-latido"
    try:
        encendido = time.time() - float(latido.read_text()) < 60
    except (OSError, ValueError):
        encendido = False
    if not tiendas or not encendido:
        return "nada" if not tiendas else "PC apagado: otro día"
    import importlib.util
    spec = importlib.util.spec_from_file_location("pend", str(Path.home() / ".hermes/plugins/pendientes/__init__.py"))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    nombres = {"instant": "Instant Gaming (https://www.instant-gaming.com/es/)", "eneba": "Eneba (https://www.eneba.com/es/)"}
    accion = ("Relee las listas de deseados de Tony en " + " y ".join(nombres[t] for t in tiendas) + ", que solo se ven con su "
              "sesión iniciada. Con la herramienta pc (navegar / ir_a_pestana) abre la web en su navegador y entra en su lista de "
              "deseados desde el menú de su cuenta; míralo con tus manos (mcp__windows__, skill usar-el-pc-como-una-persona) o con "
              "ver_pantalla, bajando hasta el final. Apunta cada juego con su precio actual en euros y guárdalo con la herramienta pc, "
              "acción deseados_guardar (tienda instant o eneba). No compres nada ni toques nada más. Si no ha iniciado sesión o no "
              "aparece la lista, no insistas: díselo en una línea. Al terminar, dile en una línea cuántos juegos has leído.")
    hora = datetime.now().strftime("%Y-%m-%d %H:%M")
    return m.handle({"accion_herramienta": "crear", "condicion_tipo": "hora", "condicion_valor": hora, "accion": accion, "caduca_horas": 6,
                     "contexto": "Programa diario de ofertas (HUD 1.3, pedido por Tony el 10/12): sus listas de deseados de estas tiendas llevan más de 7 días sin leerse."})


if __name__ == "__main__":
    import sys
    if sys.argv[1:2] == ["ofertas-fondo"]:  # 12/12: lanzado por comprobar_fondo()
        try:
            pm = float(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2] else None
            r = ofertas(avisar=False)
            _avisar_comprobacion(pm)
            print(time.strftime("%Y-%m-%d %H:%M"), "fondo:", json.dumps(r, ensure_ascii=False)[:1500], flush=True)
        finally:
            COMPROBANDO.unlink(missing_ok=True)
    if sys.argv[1:2] == ["ofertas"]:
        r = ofertas()
        r["relectura"] = encargar_relectura(r.get("listas_para_releer") or [])
        print(time.strftime("%Y-%m-%d %H:%M"), json.dumps(r, ensure_ascii=False)[:3000], flush=True)
