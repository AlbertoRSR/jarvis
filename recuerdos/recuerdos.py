"""Recuerdos de Jarvis (4/12/2026): índice local de TODO lo hablado con Tony (Telegram y voz) para que, antes de cada
respuesta, Jarvis tenga delante lo que viene al caso aunque fuera hace días. Sin coste: todo en el servidor.

Cómo funciona
- Trozos: cada mensaje de Tony y de Jarvis (Telegram y voz) y lo hablado en las llamadas se parte en trozos de
  unas pocas frases.
- Dos buscadores a la vez:
  1) por SIGNIFICADO: MiniLM multilingüe (la misma IA de las despedidas) convierte cada trozo en 384 números;
     la pregunta también; se comparan (coseno). Encuentra «riego cada 3 días» aunque se diga «regar las plantas».
  2) por PALABRAS (SQLite FTS5, BM25): nombres propios y palabras raras («Zelda», «bonsái»).
- Servidor HTTP en 127.0.0.1:8656. GET /buscar?q=...&sesion=<id actual>&hasta=<epoch>&k=4
  Antes de buscar, añade lo nuevo (incremental, milisegundos).

Uso: recuerdos.py servidor | recuerdos.py reindexar | recuerdos.py buscar "texto"
"""
import json, os, re, sqlite3, sys, threading, time, unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer

H = Path.home()
DB_HERMES = H / ".hermes/state.db"
VOZ_HABLADO = H / ".hermes/cache/voz_hablado"
BASE = H / ".local/share/recuerdos"
INDICE = BASE / "indice.db"
DATOS = BASE / "datos.jsonl"     # datos estables de Tony que saca el proceso de cada noche (fase B)
M = H / ".local/share/oido/modelos/minilm"
import sys as _sys; _sys.path.insert(0, str(Path.home() / ".local/share/jarvis-agentes")); import puertos
PUERTO = puertos.puerto("JARVIS_RECUERDOS_PORT")
NOTA = re.compile(r"^\[Note: this message is a delegation.*?\]\n(\[Recent spoken conversation.*?\]\n)?\n?", re.S)

_tok = _ses = None
_lock = threading.Lock()


def embeddings(frases):
    global _tok, _ses
    if _ses is None:
        _tok = Tokenizer.from_file(f"{M}/tokenizer.json"); _tok.enable_padding(); _tok.enable_truncation(128)
        o = ort.SessionOptions(); o.intra_op_num_threads = 2
        _ses = ort.InferenceSession(f"{M}/model_qint8_avx512_vnni.onnx", o, providers=["CPUExecutionProvider"])
    out = []
    for i in range(0, len(frases), 32):
        enc = _tok.encode_batch(frases[i:i + 32])
        ids = np.array([e.ids for e in enc], dtype=np.int64); m = np.array([e.attention_mask for e in enc], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": m}
        if "token_type_ids" in [x.name for x in _ses.get_inputs()]:
            feed["token_type_ids"] = np.zeros_like(ids)
        h = _ses.run(None, feed)[0]
        v = (h * m[..., None]).sum(1) / m.sum(1, keepdims=True)
        out.append(v / np.linalg.norm(v, axis=1, keepdims=True))
    return np.vstack(out).astype(np.float32) if out else np.zeros((0, 384), np.float32)


def limpiar(rol, texto):
    t = NOTA.sub("", texto or "").strip()
    t = re.sub(r"(?m)^Fuente:.*$", "", t)
    t = re.sub(r"[*_`#>]+", "", t)
    return re.sub(r"\s+", " ", t).strip()


def trocear(t, largo=380):
    """Trozos de unas frases (MiniLM solo «lee» ~128 palabras)."""
    frases, trozos, cur = re.split(r"(?<=[.!?¿¡])\s+", t), [], ""
    for f in frases:
        if len(cur) + len(f) > largo and cur:
            trozos.append(cur.strip()); cur = ""
        cur += " " + f
    if cur.strip():
        trozos.append(cur.strip())
    return [x[:600] for x in trozos if len(x) > 12]


def abrir():
    BASE.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(INDICE, check_same_thread=False)
    c.executescript("""
      CREATE TABLE IF NOT EXISTS trozos(id INTEGER PRIMARY KEY, clave TEXT, sesion TEXT, via TEXT, ts REAL, rol TEXT,
                                        texto TEXT, mostrar TEXT, vec BLOB);
      CREATE INDEX IF NOT EXISTS trozos_clave ON trozos(clave);
      CREATE VIRTUAL TABLE IF NOT EXISTS trozos_fts USING fts5(texto, content='trozos', content_rowid='id',
                                                               tokenize='unicode61 remove_diacritics 2');
      CREATE TABLE IF NOT EXISTS hecho(clave TEXT PRIMARY KEY, valor TEXT);
    """)
    return c


def _ya(c, clave):
    return c.execute("SELECT 1 FROM trozos WHERE clave = ? LIMIT 1", (clave,)).fetchone() is not None


def _meter(c, filas):
    """filas: (clave, sesion, via, ts, rol, texto_limpio, mostrar)"""
    nuevas = []
    for clave, ses, via, ts, rol, t, mostrar in filas:
        for i, tr in enumerate(trocear(t)):
            nuevas.append((f"{clave}:{i}", ses, via, ts, rol, tr, mostrar))
    if not nuevas:
        return 0
    V = embeddings([n[5] for n in nuevas])
    for n, v in zip(nuevas, V):
        cur = c.execute("INSERT INTO trozos(clave, sesion, via, ts, rol, texto, mostrar, vec) VALUES (?,?,?,?,?,?,?,?)",
                        (*n, v.tobytes()))
        c.execute("INSERT INTO trozos_fts(rowid, texto) VALUES (?, ?)", (cur.lastrowid, n[5]))
    c.commit()
    return len(nuevas)


def actualizar(c):
    """Añade lo nuevo de Hermes (mensajes) y de las llamadas (lo hablado) y los datos de la noche."""
    hecho = dict(c.execute("SELECT clave, valor FROM hecho").fetchall())
    ult_id = int(hecho.get("ult_msg_id", 0))
    h = sqlite3.connect(f"file:{DB_HERMES}?mode=ro", uri=True, timeout=5)
    filas, previo, max_id = [], {}, ult_id
    for mid, ses, via, rol, txt, ts in h.execute(
            """SELECT m.id, m.session_id, s.source, m.role, m.content, m.timestamp FROM messages m
               JOIN sessions s ON s.id = m.session_id
               WHERE m.id > ? AND s.source IN ('telegram', 'api_server') AND m.role IN ('user', 'assistant')
                 AND m.content IS NOT NULL ORDER BY m.id""", (ult_id,)):
        max_id = max(max_id, mid)
        t = limpiar(rol, txt)
        if len(t) < 3:
            continue
        via_n = "voz" if via == "api_server" else "Telegram"
        if rol == "user":
            previo[ses] = t
            mostrar = f"Tony: {t[:500]}"
        else:
            antes = previo.get(ses, "")
            mostrar = (f"Tony: {antes[:220]} → " if antes else "") + f"Tú: {t[:520]}"
        filas.append((f"m{mid}", ses, via_n, ts, rol, t, mostrar))
    h.close()
    n = _meter(c, filas)
    # Lo hablado en las llamadas (incluye lo que la voz contestó sin preguntar a Jarvis)
    vistos = json.loads(hecho.get("hablado", "{}"))
    fil2 = []
    for f in sorted(VOZ_HABLADO.glob("*.json")) if VOZ_HABLADO.exists() else []:
        try:
            d = json.loads(f.read_text())
        except (OSError, ValueError):
            continue
        ses = str(d.get("sesion_hermes") or f.stem)
        for x in d.get("turnos", []):
            clave = f"h{f.stem}#{x.get('id', x.get('ts'))}"
            largo = len(x.get("texto") or "")
            if vistos.get(clave, 0) >= largo or largo < 3:
                continue
            if vistos.get(clave):  # creció: se reindexa entero
                for (rid,) in c.execute("SELECT id FROM trozos WHERE clave LIKE ?", (clave + ":%",)).fetchall():
                    c.execute("INSERT INTO trozos_fts(trozos_fts, rowid, texto) SELECT 'delete', id, texto FROM trozos WHERE id = ?", (rid,))
                    c.execute("DELETE FROM trozos WHERE id = ?", (rid,))
            vistos[clave] = largo
            quien = "Tony" if x.get("quien") == "Tony" else "Voz de Jarvis (tú)"
            t = limpiar("", x["texto"])
            fil2.append((clave, ses, "voz (hablado)", float(x.get("ts") or 0), "user" if quien == "Tony" else "hablado",
                         t, f"{quien}: {t[:500]}"))
    n += _meter(c, fil2)
    # Datos estables de Tony (fase B): se sincronizan (si un dato cambia o se borra, su recuerdo también)
    import hashlib
    actuales = {}
    if DATOS.exists():
        for l in DATOS.read_text().splitlines():
            try:
                d = json.loads(l)
            except ValueError:
                continue
            actuales["d%s-%s" % (d.get("id"), hashlib.md5(d["dato"].encode()).hexdigest()[:8])] = d
    en_indice = {r[0].split(":")[0] for r in c.execute("SELECT clave FROM trozos WHERE via = 'dato de Tony'")}
    for viejo in en_indice - set(actuales):
        for (rid,) in c.execute("SELECT id FROM trozos WHERE clave LIKE ?", (viejo + ":%",)).fetchall():
            c.execute("INSERT INTO trozos_fts(trozos_fts, rowid, texto) SELECT 'delete', id, texto FROM trozos WHERE id = ?", (rid,))
            c.execute("DELETE FROM trozos WHERE id = ?", (rid,))
    fil3 = [(k, "", "dato de Tony", float(d.get("ts") or 0), "dato", d["dato"], f"Dato apuntado ({d.get('tema', '')}): {d['dato']}")
            for k, d in actuales.items() if k not in en_indice]
    n += _meter(c, fil3)
    c.execute("INSERT OR REPLACE INTO hecho VALUES ('ult_msg_id', ?)", (str(max_id),))
    c.execute("INSERT OR REPLACE INTO hecho VALUES ('hablado', ?)", (json.dumps(vistos),))
    c.commit()
    return n


_cache = {"n": -1, "V": None, "ids": None}

PARADA = set("""de la que el en y a los se del las un por con no una su para es al lo como mas más pero sus le ya o este
si porque esta entre cuando muy sin sobre tambien también me hasta hay donde quien desde todo nos durante todos uno les ni
contra otros ese eso ante ellos e esto mi antes algunos que unos yo otro otras otra el tanto esa estos mucho quienes nada
muchos cual poco ella estar estas algunas algo nosotros mis tu te ti tus ellas nosotras vosotros vosotras os mio mia tuyo
tuya suyo suya nuestro vale bueno pues hombre oye mira entonces sabes osea tengo tiene tienes puedo puedes quiero hacer
dime dijiste dije decir sobre sabe saber hace jarvis dueno""".split())


def buscar(c, q, sesion="", hasta=None, k=4, minimo=0.50, excluir=""):
    with _lock:
        actualizar(c)
        n = c.execute("SELECT COUNT(*) FROM trozos").fetchone()[0]
        if _cache["n"] != n:
            filas = c.execute("SELECT id, vec FROM trozos ORDER BY id").fetchall()
            _cache.update(n=n, ids=np.array([f[0] for f in filas]),
                          V=np.vstack([np.frombuffer(f[1], np.float32) for f in filas]) if filas else np.zeros((0, 384), np.float32))
    q = limpiar("user", q)[-600:]
    if not q or _cache["V"] is None or not len(_cache["ids"]):
        return []
    cos = _cache["V"] @ embeddings([q])[0]
    puntos = {int(i): float(s) for i, s in zip(_cache["ids"], cos)}
    # palabras: las raras pesan más (BM25)
    pal = [w for w in re.findall(r"\w{4,}", unicodedata.normalize("NFD", q.lower()).encode("ascii", "ignore").decode())
           if w not in PARADA][:12]
    if pal:
        try:
            fts = c.execute("SELECT rowid, bm25(trozos_fts) FROM trozos_fts WHERE trozos_fts MATCH ? ORDER BY 2 LIMIT 40",
                            (" OR ".join(pal),)).fetchall()
        except sqlite3.OperationalError:
            fts = []
        if fts:
            mejor = min(r[1] for r in fts)
            for rid, b in fts:
                puntos[rid] = puntos.get(rid, 0) + 0.18 * (b / mejor if mejor else 0)
    fila_de = {int(i): n for n, i in enumerate(_cache["ids"])}
    def _datos_de(rid):
        return c.execute("SELECT clave, sesion, via, ts, rol, texto, mostrar FROM trozos WHERE id = ?", (rid,)).fetchone()

    def _respuesta(ses, ts, rol):
        """A una frase de Tony se le pega lo que le contestó Jarvis: ahí suele estar la información."""
        if rol != "user" or not ses:
            return ""
        for (t,) in c.execute("SELECT texto FROM trozos WHERE sesion = ? AND rol IN ('assistant', 'hablado') AND ts >= ? "
                              "AND ts <= ? ORDER BY ts, id LIMIT 6", (ses, ts, ts + 240)):
            t = re.sub(r"^(\W*(aj[aá]|mm+(-hmm)?|vale|claro|entendido|ok)\W+)+", "", t, flags=re.I)
            t = re.sub(r"^(d[eé]jame [^.]*\.|te (lo )?(miro|confirmo|digo)[^.]*\.|sigo con ello\.|un momento\.|mirado\.)\s*", "", t, flags=re.I)
            if len(t) >= 60:  # la primera respuesta con contenido (no «Ajá, déjame mirarlo»)
                return f" → Tú: {t[:450]}"
        return ""

    def _elegir(candidatos, cuantos, minimo_, solo_datos):
        elegidos, vecs = [], []
        for rid, p in candidatos:
            if p < minimo_:
                break
            clave, ses, via, ts, rol, texto, mostrar = _datos_de(rid)
            if (via == "dato de Tony") != solo_datos:
                continue
            if sesion and ses and (ses == sesion or sesion.startswith(ses.split("-g")[0]) or ses.startswith(sesion)):
                continue  # es la conversación actual: ya la tiene
            if hasta and ts > hasta:
                continue
            if excluir and ses and ses.startswith(excluir):
                continue
            v = _cache["V"][fila_de[rid]]
            if any(float(v @ w) > 0.90 for w in vecs):
                continue  # casi lo mismo que otro ya elegido (lo dicho por voz y lo pasado a Jarvis)
            vecs.append(v)
            if rol == "user":
                mostrar = f"Tony: {texto[:300]}" + _respuesta(ses, ts, rol)
            elegidos.append({"p": round(p, 3), "ts": ts, "via": via, "texto": texto, "mostrar": mostrar})
            if len(elegidos) >= cuantos:
                break
        return elegidos

    # Datos por TEMA: si la conversación nombra el tema de un dato («bonsái», «trabajo»…), ese dato entra aunque
    # la frase no «suene» parecida («¿lo riego hoy?» no se parece a «el bonsái necesita riego cada 3 días»).
    raices = {w[:5] for w in re.findall(r"\w{5,}", unicodedata.normalize("NFD", q.lower()).encode("ascii", "ignore").decode())}
    for rid, mostrar in c.execute("SELECT id, mostrar FROM trozos WHERE via = 'dato de Tony'"):
        m = re.match(r"Dato apuntado \(([^)]*)\)", mostrar or "")
        tema = unicodedata.normalize("NFD", (m.group(1) if m else "").lower()).encode("ascii", "ignore").decode()
        if tema and any(w[:5] in raices for w in re.findall(r"\w{5,}", tema)):
            puntos[rid] = puntos.get(rid, 0) + 0.15
    orden = sorted(puntos.items(), key=lambda x: -x[1])[:200]
    # Datos estables de Tony: hasta 2 plazas propias (si vienen al caso), además de los k recuerdos
    return _elegir(orden, 3, minimo + 0.05, True) + _elegir(orden, k, minimo, False)


def mismo_usuario(cliente, tambien=()):
    """24/12/2026: ¿el programa que abre esta conexión local es de este usuario de Linux (o de los uid de `tambien`)?
    127.0.0.1 es común a todos los usuarios del servidor; esto lo dice el núcleo (/proc/net/tcp)."""
    import socket
    try:
        ip, p = cliente[:2]
        quien = "".join(f"{b:02X}" for b in reversed(socket.inet_aton(ip))) + f":{p:04X}"
        for l in Path("/proc/net/tcp").read_text().splitlines()[1:]:
            c = l.split()
            if c[1] == quien:
                return int(c[7]) in {os.getuid(), *tambien}
    except (OSError, ValueError, IndexError):
        pass
    return False


class Peticion(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if not puertos.mismo_usuario(self.client_address):   # otro usuario del ordenador: no puede leer estos recuerdos
            self.send_response(403); self.end_headers(); return
        if not mismo_usuario(self.client_address):   # otro usuario del servidor: no puede leer estos recuerdos
            self.send_response(403); self.end_headers(); return
        u = urlparse(self.path); a = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path != "/buscar":
            self.send_response(404); self.end_headers(); return
        try:
            t = time.time()
            r = buscar(CON, a.get("q", ""), a.get("sesion", ""), float(a["hasta"]) if a.get("hasta") else None,
                       int(a.get("k", 4)), float(a.get("minimo", 0.50)), a.get("excluir", ""))
            cuerpo = json.dumps({"recuerdos": r, "ms": int((time.time() - t) * 1000)}, ensure_ascii=False).encode()
            self.send_response(200)
        except Exception as e:  # noqa: BLE001
            cuerpo = json.dumps({"error": str(e)[:300]}).encode(); self.send_response(500)
        self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(cuerpo)


CON = None

if __name__ == "__main__":
    a = sys.argv[1:]
    CON = abrir()
    if a[:1] == ["reindexar"]:
        t = time.time(); print("trozos nuevos:", actualizar(CON), f"en {time.time() - t:.1f} s")
    elif a[:1] == ["buscar"]:
        for r in buscar(CON, " ".join(a[1:]), k=6):
            print(f"{r['p']:.2f} {time.strftime('%d/%m %H:%M', time.localtime(r['ts']))} {r['via']}: {r['mostrar'][:260]}")
    elif a[:1] == ["servidor"]:
        actualizar(CON)
        ThreadingHTTPServer(("127.0.0.1", PUERTO), Peticion).serve_forever()
    else:
        print(__doc__)
