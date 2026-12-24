"""Mapa de documentos de todos los proyectos para la app Jarvis HUD (lo usa bridge.py; el complemento de Jarvis lee
el índice que se guarda en disco).

- Proyectos = «burbujas» con una o varias ramas (carpetas reales). Cada nodo tiene un id «proyecto:rama/ruta/relativa».
- NUNCA aparecen, se leen, se descargan ni se escriben secretos (.env, llaves, tokens, credenciales…), ni carpetas de
  programas/librerías (node_modules, .git, venv, código interno de Hermes…).
- Guardar: solo texto, con copia «.bak-AAAAMMDD-HHMM-app» antes, aviso de conflicto si cambió en disco, apunte en el
  registro común de Jarvis y aviso al chat de Claude Code que lleva ese proyecto.
"""
from __future__ import annotations

import io, json, os, re, shutil, subprocess, sys, tempfile, threading, time, unicodedata, zipfile
from datetime import datetime
from pathlib import Path

HOME = Path.home()
INDICE = HOME / ".cache" / "jarvis-docs" / "indice.json"          # lo lee el complemento de Jarvis
CAPTURAS = HOME / ".cache" / "jarvis-docs" / "capturas"            # capturas de pantalla del PC (se borran a las 24 h)
COMANDOS = HOME / ".cache" / "jarvis-docs" / "comandos-app.jsonl"  # órdenes de Jarvis para la app (mover el mapa)
LATIDO = HOME / ".cache" / "jarvis-docs" / "app-latido"            # la app pide órdenes cada 2 s: así se sabe si está abierta
SESIONES = str(HOME / ".local/share/sesiones-claude/sesiones.py")

# proyecto: nombre, color, chat de Claude Code al que avisar, ramas [(nombre de la rama, carpeta, solo_estas)]
COLORES = ["#4fd6ff", "#7cf0c8", "#b48cff", "#ffe066", "#ff8f5c", "#ff6fa8", "#9be36b", "#6fa8ff"]


def _proyectos():
    """Lo que enseña el mapa, sin configurar nada: Jarvis, tus agentes, cada carpeta de ~/proyectos y tus documentos. Lo que no existe no sale."""
    out = {}

    def pon(pid, nombre, ramas):
        ramas = [r for r in ramas if r[1].is_dir()]
        if not ramas: return
        base = re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", pid.lower())) or "p"; k, n = base, 2
        while k in out or k == "raiz": k = f"{base}{n}"; n += 1
        out[k] = {"nombre": nombre, "color": COLORES[len(out) % len(COLORES)], "ramas": ramas}
    if (HOME / ".jarvis/modo-claude").exists():
        pon("jarvis", "Jarvis", [("Jarvis", HOME / "jarvis-casa", None)])
    else:
        pon("jarvis", "Jarvis", [
            ("Mantenimiento", HOME / "mantenimiento-jarvis", None),
            ("Cerebro (Hermes)", HOME / ".hermes", ["SOUL.md", "config.yaml", "memories", "skills", "plugins", "profiles", "scripts", "cron", "acciones"]),
            ("Oído", HOME / ".local/share/oido/programa", None)])
    pon("agentes", "Tus agentes", [(d.name.replace("-", " ").capitalize(), d, None) for d in sorted((HOME / "proyectos/agentes").glob("*")) if d.is_dir()])
    try: carpetas = sorted((d for d in (HOME / "proyectos").iterdir() if d.is_dir() and not d.is_symlink() and d.name != "agentes" and not d.name.startswith(".")), key=lambda d: d.name.lower())
    except OSError: carpetas = []
    for d in carpetas[:40]: pon(d.name, re.sub(r"[-_]", " ", d.name).capitalize(), [("Archivos", d, None)])
    pon("documentos", "Documentos", [("Documentos", HOME / n, None) for n in ("Documentos", "Documents")])
    return out


PROYECTOS = _proyectos()

DIR_FUERA = {"node_modules", ".git", "venv", ".venv", "__pycache__", "dist", "lab-dist", ".cache", "cache", "hf",
             "site-packages", "hermes-agent", "sessions", "logs", ".agente", ".claude", ".pytest_cache", ".mypy_cache", "browser"}
SECRETO = re.compile(r"(^\.env($|\.)|\.key$|\.pem$|\.pass$|token|secret|credential|client_secret|auth\.json$|^id_(rsa|ed25519)|\.p12$|\.kdbx$)", re.I)
TEXTO_EXT = {".md", ".txt", ".py", ".js", ".mjs", ".ts", ".json", ".jsonl", ".yaml", ".yml", ".toml", ".html", ".css", ".sh",
             ".csv", ".tsv", ".ini", ".cfg", ".conf", ".service", ".timer", ".log", ".xml", ".svg", ".tex", ".bib", ".r", ".sql",
             ".env.example", ".gitignore", ".patch", ".diff", ".c", ".h", ".cpp", ".rs", ".go", ".java", ".ipynb"}
IMAGEN_EXT = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}
MAX_TEXTO = 2_000_000
MAX_IMAGEN = 8_000_000
MAX_ZIP = 2_000_000_000
POR_PAGINA = 240

_lock = threading.Lock()
_indice: dict = {"nodos": {}, "hecho": 0}


def _tipo(nombre: str) -> str:
    e = os.path.splitext(nombre)[1].lower()
    if e in (".py", ".js", ".mjs", ".ts", ".sh", ".c", ".h", ".cpp", ".rs", ".go", ".java", ".css", ".html"): return "codigo"
    if e in (".md", ".txt", ".tex", ".pdf", ".docx", ".odt", ".rtf"): return "documento"
    if e in (".json", ".jsonl", ".csv", ".tsv", ".yaml", ".yml", ".toml", ".npy", ".npz", ".gz", ".bin", ".parquet", ".h5", ".db", ".sqlite"): return "datos"
    if e in IMAGEN_EXT or e in (".svg",): return "imagen"
    if e in (".webm", ".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".mkv"): return "media"
    return "otro"


def _oculto(nombre: str, es_dir: bool) -> bool:
    return (nombre in DIR_FUERA if es_dir else False) or bool(SECRETO.search(nombre)) or ".bak-" in nombre or nombre.endswith((".tmp", ".pyc"))


def _recorrer(pid, rama_id, carpeta: Path, nodos, padre_id, rel=""):
    """Añade la carpeta y todo lo de dentro al índice. Devuelve (n.º de archivos, bytes)."""
    total_n = total_b = 0
    hijos = []
    try:
        entradas = sorted(os.scandir(carpeta), key=lambda e: e.name.lower())
    except OSError:
        entradas = []
    for e in entradas:
        try:
            es_dir = e.is_dir(follow_symlinks=False)
            if e.is_symlink() or _oculto(e.name, es_dir):
                continue
            r = f"{rel}/{e.name}" if rel else e.name
            nid = f"{pid}:{rama_id}/{r}"
            if es_dir:
                n, b = _recorrer(pid, rama_id, Path(e.path), nodos, nid, r)
                nodos.setdefault(nid, {}).update({"id": nid, "nombre": e.name, "dir": True, "n": n, "b": b, "padre": padre_id,
                                                  "m": e.stat(follow_symlinks=False).st_mtime})  # «hijos» ya lo puso la vuelta de dentro
            else:
                st = e.stat(follow_symlinks=False)
                n, b = 1, st.st_size
                nodos[nid] = {"id": nid, "nombre": e.name, "dir": False, "b": b, "m": st.st_mtime, "t": _tipo(e.name), "padre": padre_id}
            hijos.append(nid); total_n += n; total_b += b
        except OSError:
            continue
    nodos.setdefault(padre_id, {})["hijos"] = hijos
    return total_n, total_b


def construir():
    global PROYECTOS
    PROYECTOS = _proyectos()   # las carpetas y los agentes nuevos salen solos
    nodos = {"raiz": {"id": "raiz", "nombre": "Todo", "dir": True, "padre": None, "hijos": []}}
    for pid, p in PROYECTOS.items():
        nodos[pid] = {"id": pid, "nombre": p["nombre"], "dir": True, "proyecto": True, "color": p["color"], "padre": "raiz", "hijos": []}
        tn = tb = 0
        for i, (nombre, carpeta, solo) in enumerate(p["ramas"]):
            if not carpeta.is_dir():
                continue
            rid = f"r{i}"
            nid = f"{pid}:{rid}"
            nodos[nid] = {"id": nid, "nombre": nombre, "dir": True, "rama": True, "padre": pid, "hijos": []}
            if solo:
                n = b = 0
                for nombre_h in solo:
                    ruta = carpeta / nombre_h
                    hid = f"{pid}:{rid}/{nombre_h}"
                    if ruta.is_dir():
                        hn, hb = _recorrer(pid, rid, ruta, nodos, hid, nombre_h)
                        nodos[hid].update({"id": hid, "nombre": nombre_h, "dir": True, "n": hn, "b": hb, "padre": nid, "m": ruta.stat().st_mtime})
                    elif ruta.is_file() and not _oculto(nombre_h, False):
                        hn, hb = 1, ruta.stat().st_size
                        nodos[hid] = {"id": hid, "nombre": nombre_h, "dir": False, "b": hb, "m": ruta.stat().st_mtime, "t": _tipo(nombre_h), "padre": nid}
                    else:
                        continue
                    nodos[nid]["hijos"].append(hid); n += hn; b += hb
            else:
                n, b = _recorrer(pid, rid, carpeta, nodos, nid)
            nodos[nid].update({"n": n, "b": b})
            nodos[pid]["hijos"].append(nid); tn += n; tb += b
        nodos[pid].update({"n": tn, "b": tb})
        nodos["raiz"]["hijos"].append(pid)
    with _lock:
        _indice.update({"nodos": nodos, "hecho": time.time()})
    INDICE.parent.mkdir(parents=True, exist_ok=True)
    tmp = INDICE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"hecho": time.time(), "nodos": {k: {kk: vv for kk, vv in v.items() if kk != "hijos"} for k, v in nodos.items()}},
                              ensure_ascii=False))
    os.replace(tmp, INDICE)
    return len(nodos)


def arrancar(cada_s=600):
    """Índice al arrancar y luego cada 10 min, en segundo plano."""
    def bucle():
        while True:
            try:
                construir()
            except Exception as exc:  # noqa: BLE001
                print("documentos: error al indexar:", exc, file=sys.stderr)
            time.sleep(cada_s)
    threading.Thread(target=bucle, name="indice-documentos", daemon=True).start()


def _nodo(nid):
    with _lock:
        return _indice["nodos"].get(nid)


def _ruta(nid: str) -> Path:
    """Ruta real de un nodo, comprobando que cae dentro de su rama y que no es secreta."""
    m = re.fullmatch(r"([a-z0-9]+):r(\d+)(?:/(.+))?", nid or "")
    if not m or m.group(1) not in PROYECTOS:
        raise ValueError("ruta no válida")
    ramas = PROYECTOS[m.group(1)]["ramas"]
    i = int(m.group(2))
    if i >= len(ramas):
        raise ValueError("ruta no válida")
    _, base, solo = ramas[i]
    rel = m.group(3) or ""
    partes = [p for p in rel.split("/") if p]
    if any(p in ("..", ".") or _oculto(p, False) or p in DIR_FUERA for p in partes):
        raise PermissionError("no permitido")
    if solo and partes and partes[0] not in solo:
        raise PermissionError("no permitido")
    real = (base / rel).resolve()
    if not str(real).startswith(str(base.resolve())):
        raise PermissionError("fuera de su carpeta")
    return real


def _ficha(n):
    return {k: n.get(k) for k in ("id", "nombre", "dir", "n", "b", "m", "t", "color", "proyecto", "rama") if n.get(k) is not None}


def lista(nid="raiz", pagina=0):
    n = _nodo(nid)
    if not n:
        if not _indice["hecho"]:
            construir(); n = _nodo(nid)
        if not n:
            raise ValueError("no existe (puede que el índice aún no lo tenga: se rehace cada 10 min)")
    hijos = [_nodo(h) for h in n.get("hijos", [])]
    hijos = [h for h in hijos if h]
    hijos.sort(key=lambda h: (not h.get("dir"), -(h.get("n") or 0) if h.get("dir") else 0, h["nombre"].lower()))
    total = len(hijos)
    trozo = hijos[pagina * POR_PAGINA:(pagina + 1) * POR_PAGINA]
    camino, p = [], n
    while p:
        camino.insert(0, {"id": p["id"], "nombre": p["nombre"]}); p = _nodo(p.get("padre")) if p.get("padre") else None
    return {"nodo": _ficha(n), "camino": camino, "hijos": [_ficha(h) for h in trozo], "total": total, "pagina": pagina,
            "paginas": max(1, -(-total // POR_PAGINA)), "indice_de": _indice["hecho"]}


def buscar(q, maximo=60):
    q = (q or "").strip().lower()
    if len(q) < 2:
        return {"resultados": []}
    with _lock:
        nodos = list(_indice["nodos"].values())
    res = []
    for n in nodos:
        if q in n.get("nombre", "").lower() and n.get("id") != "raiz":
            res.append(n)
    res.sort(key=lambda n: (not n.get("proyecto"), not n.get("rama"), not n.get("dir"), len(n["id"])))
    return {"resultados": [_ficha(n) | {"donde": _donde(n)} for n in res[:maximo]], "total": len(res)}


def _donde(n):
    partes, p = [], _nodo(n.get("padre")) if n.get("padre") else None
    while p and p["id"] != "raiz":
        partes.insert(0, p["nombre"]); p = _nodo(p.get("padre")) if p.get("padre") else None
    return " › ".join(partes)


def leer(nid):
    ruta = _ruta(nid)
    if not ruta.is_file():
        raise ValueError("no es un archivo")
    st = ruta.stat()
    ext = ruta.suffix.lower()
    if ext in IMAGEN_EXT:
        if st.st_size > MAX_IMAGEN:
            return {"tipo": "grande", "b": st.st_size}
        import base64
        return {"tipo": "imagen", "mime": IMAGEN_EXT[ext], "b64": base64.b64encode(ruta.read_bytes()).decode(), "m": st.st_mtime, "b": st.st_size}
    if st.st_size > MAX_TEXTO:
        return {"tipo": "grande", "b": st.st_size, "m": st.st_mtime}
    datos = ruta.read_bytes()
    if ext not in TEXTO_EXT and (b"\x00" in datos[:4096]):
        return {"tipo": "binario", "b": st.st_size, "m": st.st_mtime}
    try:
        texto = datos.decode("utf-8")
    except UnicodeDecodeError:
        return {"tipo": "binario", "b": st.st_size, "m": st.st_mtime}
    return {"tipo": "texto", "texto": texto, "m": st.st_mtime, "b": st.st_size}


def _chat_de(nid, ruta: Path):
    """El chat que trabaja en esa carpeta (el más concreto). Lo de Jarvis, al Programador. Si no hay ninguno, None."""
    try:
        import importlib.util
        s = importlib.util.spec_from_file_location("sesiones_jarvis", SESIONES); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
        chats = m.CHATS
    except Exception:  # noqa: BLE001
        return None
    cerca = [k for k, c in chats.items() if str(ruta).startswith(c["cwd"] + "/")]
    if cerca: return max(cerca, key=lambda k: len(chats[k]["cwd"]))
    return "programador" if nid.split(":")[0] == "jarvis" and "programador" in chats else None


def guardar(nid, texto, base_m=None):
    ruta = _ruta(nid)
    if ruta.exists() and not ruta.is_file():
        raise ValueError("no es un archivo")
    if len(texto.encode("utf-8")) > MAX_TEXTO:
        raise ValueError("demasiado grande para guardarlo desde la app")
    antes = ""
    if ruta.exists():
        st = ruta.stat()
        if base_m is not None and abs(st.st_mtime - float(base_m)) > 0.001:
            return {"conflicto": True, "m": st.st_mtime,
                    "mensaje": "El archivo ha cambiado desde que lo abriste (otro chat o programa lo tocó). Vuelve a abrirlo para no pisar esos cambios."}
        antes = ruta.read_text("utf-8", errors="replace")
        if antes == texto:
            return {"ok": True, "sin_cambios": True, "m": st.st_mtime}
        copia = ruta.with_name(ruta.name + ".bak-" + datetime.now().strftime("%Y%m%d-%H%M") + "-app")
        shutil.copy2(ruta, copia)
    tmp = ruta.with_name("." + ruta.name + ".guardando")
    tmp.write_text(texto, "utf-8")
    if ruta.exists():
        shutil.copymode(ruta, tmp)
    os.replace(tmp, ruta)
    a, q = antes.splitlines(), texto.splitlines()
    import difflib
    dif = [l for l in difflib.unified_diff(a, q, lineterm="", n=0) if l[:1] in "+-" and not l.startswith(("+++", "---"))]
    mas, menos = sum(1 for l in dif if l.startswith("+")), sum(1 for l in dif if l.startswith("-"))
    chat = _chat_de(nid, ruta)
    _avisar(nid, ruta, chat, mas, menos, dif[:40])
    try:
        construir_rapido(nid, ruta)
    except Exception:  # noqa: BLE001
        pass
    return {"ok": True, "m": ruta.stat().st_mtime, "avisado": chat, "lineas_mas": mas, "lineas_menos": menos}


def construir_rapido(nid, ruta):
    with _lock:
        n = _indice["nodos"].get(nid)
        if n:
            st = ruta.stat(); n["b"] = st.st_size; n["m"] = st.st_mtime


def _avisar(nid, ruta, chat, mas, menos, dif):
    rel = str(ruta).replace(str(HOME), "~")
    muestra = "\n".join(dif)[:1500]
    msg = (f"[Aviso de Jarvis] Tony ha modificado a mano, desde la app Jarvis HUD, el archivo {rel} "
           f"(+{mas} / −{menos} líneas). Tenlo en cuenta en lo que estés haciendo; si te afecta, revísalo.\n\nCambios:\n{muestra}")
    try:
        if chat: subprocess.Popen([sys.executable, SESIONES, "enviar", chat, msg, "--via", "la app (aviso automático)"],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError:
        pass
    try:  # para que Jarvis lo sepa por cualquier vía (registro común de acciones)
        import importlib.util
        s = importlib.util.spec_from_file_location("registro_jarvis", HOME / (".jarvis" if (HOME / ".jarvis/modo-claude").exists() else ".hermes") / "plugins/hilo-comun/registro.py")
        reg = importlib.util.module_from_spec(s); s.loader.exec_module(reg)
        reg.apuntar("app_documentos", f"Tony modificó desde la app {rel} (+{mas}/−{menos} líneas)", "app", "hecha",
                    resultado=f"avisado el chat «{chat}»" if chat else "")
    except Exception:  # noqa: BLE001
        pass


def descargar(nid):
    """(nombre, tamaño, iterador de bytes) de un archivo, o de una carpeta en ZIP."""
    ruta = _ruta(nid)
    if ruta.is_file():
        def trozos():
            with open(ruta, "rb") as f:
                while (b := f.read(1 << 20)):
                    yield b
        return ruta.name, ruta.stat().st_size, trozos()
    if not ruta.is_dir():
        raise ValueError("no existe")
    n = _nodo(nid)
    if n and (n.get("b") or 0) > MAX_ZIP:
        raise ValueError(f"la carpeta ocupa {n['b'] / 1e9:.1f} GB: demasiado para un ZIP (máx. 2 GB). Descarga carpetas de dentro.")
    tmp = tempfile.NamedTemporaryFile(prefix="jarvis-zip-", suffix=".zip", delete=False)
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, allowZip64=True) as z:
        for raiz, dirs, archivos in os.walk(ruta):
            dirs[:] = [d for d in dirs if not _oculto(d, True)]
            for a in archivos:
                if _oculto(a, False):
                    continue
                p = Path(raiz) / a
                if p.is_symlink():
                    continue
                z.write(p, p.relative_to(ruta.parent))
    tmp.close()
    tam = os.path.getsize(tmp.name)

    def trozos():
        try:
            with open(tmp.name, "rb") as f:
                while (b := f.read(1 << 20)):
                    yield b
        finally:
            os.unlink(tmp.name)
    return ruta.name + ".zip", tam, trozos()


RESULTADOS = HOME / ".cache" / "jarvis-docs" / "resultados"  # respuesta de la app a cada orden de Jarvis (las espera el complemento)


def _pelicula(jpgs: list, tiempos: list, rid: str):
    """Junta las fotos de una tanda de gestos en una rejilla de 2 columnas, cada una con su instante («t = 2,4 s»)."""
    import base64, io
    from PIL import Image, ImageDraw
    ims = []
    for j in jpgs:
        crudo = base64.b64decode(str(j)[:3_000_000], validate=False)
        if crudo[:3] != b"\xff\xd8\xff":
            continue
        ims.append(Image.open(io.BytesIO(crudo)).convert("RGB"))
    if not ims:
        raise ValueError("sin fotos válidas")
    w, h = ims[0].size
    cols = 1 if len(ims) == 1 else 2
    filas = (len(ims) + cols - 1) // cols
    hoja = Image.new("RGB", (cols * w, filas * h), (0, 0, 0))
    for i, im in enumerate(ims):
        if im.size != (w, h):
            im = im.resize((w, h))
        x, y = (i % cols) * w, (i // cols) * h
        hoja.paste(im, (x, y))
        t = tiempos[i] if i < len(tiempos) else None
        rot = f"{i + 1}/{len(ims)}" + (f"  t = {t} s" if t is not None else "")
        d = ImageDraw.Draw(hoja)
        d.rectangle([x, y, x + 8 * len(rot) + 10, y + 16], fill=(0, 0, 0))
        d.text((x + 5, y + 3), rot, fill=(255, 225, 120))
    CAPTURAS.mkdir(parents=True, exist_ok=True)
    ruta = CAPTURAS / f"{time.strftime('%Y%m%d-%H%M%S')}-{rid}-pelicula.jpg"
    hoja.save(ruta, "JPEG", quality=78)
    return ruta


def guardar_resultado(b: dict):
    rid = str(b.get("id", ""))
    if not re.fullmatch(r"[a-f0-9]{12}", rid):
        raise ValueError("id no válido")
    RESULTADOS.mkdir(parents=True, exist_ok=True)
    datos = {"ok": bool(b.get("ok")), "detalle": str(b.get("detalle", ""))[:2000], "datos": b.get("datos"), "t": time.time()}
    # 0.9.18: captura de pantalla (JPEG en base64) → archivo en el servidor; a Jarvis le llega la ruta para mirarla
    img = b.get("imagen_jpg_b64")
    if isinstance(img, str) and img:
        import base64
        CAPTURAS.mkdir(parents=True, exist_ok=True)
        crudo = base64.b64decode(img[:12_000_000], validate=False)
        if crudo[:3] != b"\xff\xd8\xff":
            raise ValueError("la captura no es un JPEG")
        ruta = CAPTURAS / f"{time.strftime('%Y%m%d-%H%M%S')}-{rid}.jpg"
        ruta.write_bytes(crudo)
        datos["datos"] = {**(datos["datos"] or {}), "captura": str(ruta)}
        for vieja in CAPTURAS.glob("*.jpg"):  # privacidad: las capturas se borran a las 24 h
            if time.time() - vieja.stat().st_mtime > 86400:
                vieja.unlink(missing_ok=True)
    # 1.6.4: «película» de una tanda de gestos (varias fotos pequeñas sacadas MIENTRAS actuaba) → una sola imagen en rejilla
    pelis = b.get("imagenes_jpg_b64")
    if isinstance(pelis, list) and pelis:
        try:
            ruta = _pelicula(pelis[:8], (b.get("datos") or {}).get("fotos_en_segundos") or [], rid)
            datos["datos"] = {**(datos["datos"] or {}), "captura": str(ruta), "pelicula": True}
        except Exception as exc:  # noqa: BLE001  — sin película, el resultado de los gestos llega igual
            datos["datos"] = {**(datos["datos"] or {}), "pelicula_error": repr(exc)[:160]}
    tmp = RESULTADOS / f".{rid}.tmp"
    tmp.write_text(json.dumps(datos, ensure_ascii=False)[:200_000])
    os.replace(tmp, RESULTADOS / f"{rid}.json")
    for viejo in RESULTADOS.glob("*.json"):  # limpieza: más de 1 h
        if time.time() - viejo.stat().st_mtime > 3600:
            viejo.unlink(missing_ok=True)
    return {"ok": True}


DIST = HOME / "jarvis-hud" / "dist"
_sha_cache: dict = {}


def _vnum(v):
    return tuple(int(x) for x in v.split("."))


def ultima_version():
    """La versión más nueva de la app que hay en ~/jarvis-hud/dist (JarvisHUD-vX.Y.Z.zip), con su tamaño y huella."""
    import hashlib
    zips = [(m.group(1), z) for z in DIST.glob("JarvisHUD-v*.zip") if (m := re.fullmatch(r"JarvisHUD-v(\d+\.\d+\.\d+(?:\.\d+)?)\.zip", z.name))]
    if not zips:
        raise ValueError("no hay versiones en el servidor")
    v, z = max(zips, key=lambda x: _vnum(x[0]))
    st = z.stat()
    clave = (str(z), st.st_mtime, st.st_size)
    if clave not in _sha_cache:
        h = hashlib.sha256()
        with open(z, "rb") as f:
            while (b := f.read(1 << 20)):
                h.update(b)
        _sha_cache[clave] = h.hexdigest()
    return {"version": v, "bytes": st.st_size, "sha256": _sha_cache[clave]}


def descargar_version(v):
    if not re.fullmatch(r"\d+\.\d+\.\d+(?:\.\d+)?", v or ""):  # 0.9.18.2: también cuatro números
        raise ValueError("versión no válida")
    z = DIST / f"JarvisHUD-v{v}.zip"
    if not z.is_file():
        raise ValueError("no existe esa versión")

    def trozos():
        with open(z, "rb") as f:
            while (b := f.read(1 << 20)):
                yield b
    return z.name, z.stat().st_size, trozos()


def comandos_pendientes(espera=0.0):
    """Órdenes que Jarvis ha dejado para la app (y se borran al entregarlas). También deja el latido de la app.
    Con `espera` (0.9.17, «long-poll»): si no hay ninguna, la petición se queda esperando hasta `espera` segundos y
    contesta EN CUANTO llega una (se mira cada 50 ms). Así la orden llega al PC al momento, no en el siguiente sondeo."""
    LATIDO.parent.mkdir(parents=True, exist_ok=True)
    fin = time.time() + max(0.0, min(float(espera or 0), 25.0))
    ultimo_latido = 0.0
    while True:
        if time.time() - ultimo_latido >= 1:
            LATIDO.write_text(str(time.time())); ultimo_latido = time.time()
        if COMANDOS.exists() or time.time() >= fin:
            break
        time.sleep(0.05)
    if not COMANDOS.exists():
        return []
    tmp = COMANDOS.with_suffix(".entregando")
    os.replace(COMANDOS, tmp)
    out = []
    for linea in tmp.read_text().splitlines():
        try:
            c = json.loads(linea)
            if time.time() - c.get("t", 0) < 120:
                out.append(c)
        except ValueError:
            pass
    tmp.unlink()
    return out
