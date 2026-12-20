"""Registro común de acciones de Jarvis (el "coordinador" de la revisión de Codex).

Cada acción con efectos (enviar algo, encargar un resumen, crear un aviso o una tarea…) queda apuntada con quién la
hizo, por qué vía, su estado y su resultado. Lo usan:
- el guardián de `hilo-comun` (antes de cada herramienta): impide que otra vía repita la misma acción mientras se
  está haciendo o justo después de hacerse;
- el vigilante de pendientes (sus ejecuciones);
- la herramienta `registro_acciones` de Jarvis (para responder «¿ya lo has enviado?» con datos).

Base de datos: ~/.hermes/acciones/registro.db (SQLite, solo de este usuario). Sin IA.
"""
import os
import sqlite3
import time
import uuid
from pathlib import Path

HOME = Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")
DB = HOME / "acciones" / "registro.db"
VENTANA_HECHA_S = 600       # una acción hecha bloquea su repetición desde otra vía durante 10 min
CADUCA_EN_MARCHA_S = 1800   # "en marcha" sin cierre durante 30 min → resultado desconocido
ESTADOS = ("en_marcha", "hecha", "fallida", "desconocida")


def _con():
    DB.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(DB.parent, 0o700)  # contiene descripciones de acciones (direcciones, títulos): solo este usuario
    c = sqlite3.connect(DB, timeout=10, isolation_level=None)
    for f in DB.parent.glob(DB.name + "*"):  # solo el registro (y sus archivos -wal/-shm), no el resto
        try:
            os.chmod(f, 0o600)
        except OSError:
            pass
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("""CREATE TABLE IF NOT EXISTS acciones (
        id TEXT PRIMARY KEY, huella TEXT NOT NULL, herramienta TEXT, descripcion TEXT, sesion TEXT, via TEXT,
        estado TEXT NOT NULL, creada REAL NOT NULL, actualizada REAL NOT NULL, resultado TEXT)""")
    c.execute("CREATE INDEX IF NOT EXISTS i_huella ON acciones (huella, creada)")
    c.execute("CREATE INDEX IF NOT EXISTS i_creada ON acciones (creada)")
    return c


def reclamar(huella, herramienta, descripcion, sesion, via):
    """Apunta una acción como «en marcha». Si OTRA conversación tiene la misma en marcha o la hizo hace poco,
    no la apunta y devuelve (fila_previa, None). Si no, devuelve (None, id_nuevo). Todo en una transacción."""
    ahora = time.time()
    c = _con()
    try:
        c.execute("BEGIN IMMEDIATE")
        c.execute("UPDATE acciones SET estado='desconocida', actualizada=? WHERE estado='en_marcha' AND creada < ?",
                  (ahora, ahora - CADUCA_EN_MARCHA_S))
        prev = c.execute(
            "SELECT id, herramienta, descripcion, sesion, via, estado, creada, actualizada, resultado FROM acciones "
            "WHERE huella=? AND sesion != ? AND (estado='en_marcha' OR (estado='hecha' AND actualizada > ?)) "
            "ORDER BY creada DESC LIMIT 1", (huella, sesion, ahora - VENTANA_HECHA_S)).fetchone()
        if prev:
            c.execute("COMMIT")
            claves = ("id", "herramienta", "descripcion", "sesion", "via", "estado", "creada", "actualizada", "resultado")
            return dict(zip(claves, prev)), None
        nid = uuid.uuid4().hex[:12]
        c.execute("INSERT INTO acciones VALUES (?,?,?,?,?,?, 'en_marcha', ?, ?, NULL)",
                  (nid, huella, herramienta, (descripcion or "")[:500], sesion, via, ahora, ahora))
        c.execute("COMMIT")
        return None, nid
    except Exception:
        c.execute("ROLLBACK")
        raise
    finally:
        c.close()


def cerrar(nid, ok, resultado=""):
    c = _con()
    try:
        c.execute("UPDATE acciones SET estado=?, actualizada=?, resultado=? WHERE id=?",
                  ("hecha" if ok else "fallida", time.time(), (resultado or "")[:600], nid))
    finally:
        c.close()


def abierta(huella, sesion):
    """Id de la acción «en marcha» más reciente de esta conversación con esa huella (para cerrarla después)."""
    c = _con()
    try:
        r = c.execute("SELECT id FROM acciones WHERE huella=? AND sesion=? AND estado='en_marcha' ORDER BY creada DESC LIMIT 1",
                      (huella, sesion)).fetchone()
        return r[0] if r else None
    finally:
        c.close()


def apuntar(herramienta, descripcion, via, estado, resultado="", huella=None, sesion=""):
    """Para quien no pasa por el guardián (p. ej. el vigilante de pendientes): apunta una acción ya resuelta."""
    ahora = time.time()
    c = _con()
    try:
        c.execute("INSERT INTO acciones VALUES (?,?,?,?,?,?,?,?,?,?)",
                  (uuid.uuid4().hex[:12], huella or f"{herramienta}:{uuid.uuid4().hex}", herramienta, (descripcion or "")[:500],
                   sesion, via, estado, ahora, ahora, (resultado or "")[:600]))
    finally:
        c.close()


def listar(n=20, texto=""):
    c = _con()
    try:
        q = ("SELECT creada, via, herramienta, descripcion, estado, resultado FROM acciones "
             + ("WHERE descripcion LIKE ? OR resultado LIKE ? " if texto else "") + "ORDER BY creada DESC LIMIT ?")
        args = ((f"%{texto}%", f"%{texto}%", n) if texto else (n,))
        return c.execute(q, args).fetchall()
    finally:
        c.close()
