"""Complemento 'recuerdos' (4/12/2026): memoria automática de Jarvis.

Antes: Jarvis tenía que ACORDARSE de buscar (session_search) y no lo hacía («no me consta habértelo dicho»).
Ahora: antes de cada respuesta en voz o Telegram, este complemento pregunta al índice local de recuerdos
(~/.local/share/recuerdos, servicio jarvis-recuerdos) con lo que acaba de decir Tony y añade al mensaje los
3-4 fragmentos de conversaciones anteriores que vienen al caso. Lo decide un programa, no la buena voluntad del modelo.
Si el servicio no contesta en 2,5 s, el turno sigue sin recuerdos (nunca bloquea).
"""
import json, logging, os, re, sqlite3, time, urllib.parse, urllib.request
from pathlib import Path

log = logging.getLogger("recuerdos")
HOME = Path(os.environ.get("HERMES_HOME") or Path(__file__).resolve().parents[2])
DB = HOME / "state.db"
TRAZA = HOME / "cache" / "recuerdos.log"
import sys as _sys; _sys.path.insert(0, str(__import__("pathlib").Path.home() / ".local/share/jarvis-agentes")); import puertos
SERVICIO = f"http://127.0.0.1:{puertos.puerto('JARVIS_RECUERDOS_PORT')}/buscar"
FUENTES = ("telegram", "api_server")       # vías de Tony (tablero, cron y terminal no)
K, MINIMO = 4, 0.50
NOTA = re.compile(r"^\[Note: this message is a delegation.*?\]\n", re.S)
RECIENTE = re.compile(r"\[Recent spoken conversation, newest last:\n(.*?)\]\n", re.S)
MESES = "ene feb mar abr may jun jul ago sep oct nov dic".split()


def _traza(msg):
    try:
        TRAZA.parent.mkdir(parents=True, exist_ok=True)
        with open(TRAZA, "a") as f:
            f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")
    except OSError:
        pass


DIAS = "lun mar mié jue vie sáb dom".split()


def _fecha(ts):
    """Fecha fija («jue 4 dic 16:28»): nada de «ayer», que depende de cuándo se lea."""
    t = time.localtime(ts)
    return f"{DIAS[t.tm_wday]} {t.tm_mday} {MESES[t.tm_mon - 1]} {t.tm_hour:02d}:{t.tm_min:02d}"


def recordar(session_id=None, user_message=None, **_kw):
    if not session_id or not user_message:
        return None
    try:
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=3)
        try:
            fila = con.execute("SELECT source FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if not fila or fila[0] not in FUENTES:
                return None
            # «hasta»: lo último que existe en ESTA base fuera de esta conversación (en el banco de pruebas, la hora del caso)
            hasta = con.execute("SELECT MAX(timestamp) FROM messages WHERE session_id != ?", (session_id,)).fetchone()[0]
        finally:
            con.close()
        texto = NOTA.sub("", user_message)
        m = RECIENTE.search(texto)
        reciente = m.group(1)[-350:] if m else ""
        texto = RECIENTE.sub("", texto).strip()
        consulta = (reciente + "\n" + texto)[-700:]
        url = SERVICIO + "?" + urllib.parse.urlencode({"q": consulta, "sesion": session_id, "k": K, "minimo": MINIMO,
                                                       **({"hasta": hasta} if hasta else {})})
        with urllib.request.urlopen(url, timeout=2.5) as r:
            res = json.loads(r.read()).get("recuerdos") or []
        _traza(f"sesion={session_id} q={texto[:80]!r} → {[(x['p'], _fecha(x['ts'])) for x in res]}")
        if not res:
            return None
        lineas = [f"· {_fecha(x['ts'])}, {x['via']} — {x['mostrar']}" for x in sorted(res, key=lambda x: x["ts"])]
        return {"context": (
            "[Recuerdos (búsqueda automática en tus conversaciones anteriores con Tony; es lo que TÚ hablaste con él. "
            "Úsalos si vienen al caso, sin anunciarlos; si necesitas más detalle, session_search):\n"
            + "\n".join(lineas) + "\n]")}
    except Exception as exc:  # nunca romper un turno por esto
        _traza(f"ERROR {exc!r}")
        return None


def register(ctx):
    ctx.register_hook("pre_llm_call", recordar)
