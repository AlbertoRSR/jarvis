#!/usr/bin/env python3
"""Filtro de avisos del tablero (sin IA; se ejecuta cada minuto desde cada_minuto.py).

Hermes copia a cada subtarea la suscripción «avisar + despertar» del chat de Tony, así que cada subtarea que el
CEO reparte a un especialista despierta a Jarvis y le escribe a Tony al terminar o caerse, aunque el SOUL dice
que los resultados intermedios no se le pasan (el CEO los revisa). Hermes no permite filtrar por tipo de aviso.

Este programa:
  1. Quita esas suscripciones de las subtareas del CEO (creadas por 'ceo' y asignadas a otro) y las guarda aparte.
  2. Si una de esas subtareas se bloquea pidiendo algo (bloqueo que no sea una simple dependencia), se rinde
     (gave_up) o entra en bucle de bloqueos, vuelve a poner la suscripción justo antes de ese evento: Hermes
     despierta a Jarvis con él, como siempre, y Jarvis le traslada la pregunta a Tony.
  3. (22/11) Los avisos de tareas encargadas POR VOZ (plataforma api_server) se pasan al chat de Telegram de Tony:
     Hermes avisa solo por la vía donde se encargó, y si la voz no está abierta en ese momento el aviso se pierde.
     Así Jarvis se despierta en Telegram y se lo cuenta allí; la voz lo sabe igualmente por hilo-comun.
La entrega final del CEO no se toca. Registro: ~/.hermes/logs/filtro_tablero.log
"""
import datetime as dt
import json
import sqlite3
from pathlib import Path

HOME = Path.home() / ".hermes"
DB = HOME / "kanban.db"
GUARDADAS = HOME / "kanban-subs-filtradas.json"
LOG = HOME / "logs/filtro_tablero.log"
COLUMNAS = ("task_id", "platform", "chat_id", "thread_id", "user_id", "user_id_alt", "chat_type",
            "notifier_profile", "delivery_mode", "delivery_metadata", "created_at", "last_event_id",
            "last_ping_event_id")
IMPORTANTES = ("blocked", "gave_up", "block_loop_detected")


def log(m):
    with open(LOG, "a") as f:
        f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {m}\n")


def leer_guardadas():
    try:
        return json.loads(GUARDADAS.read_text())
    except (OSError, ValueError):
        return {}


def escribir_guardadas(d):
    tmp = GUARDADAS.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    tmp.replace(GUARDADAS)


def importante(kind, payload):
    if kind != "blocked":
        return kind in IMPORTANTES
    try:
        p = json.loads(payload or "{}")
    except ValueError:
        p = {}
    # «dependency» = el especialista espera a otra tarea; «initial_status» = se creó ya bloqueada. No piden nada.
    return p.get("kind") != "dependency" and p.get("reason") != "initial_status"


def voz_a_telegram(con):
    """Pasa a Telegram las suscripciones de la voz (api_server). El chat de Tony se toma de las suscripciones de
    Telegram que ya hay en el tablero (no hace falta leer secretos). Devuelve cuántas ha movido."""
    tg = con.execute("SELECT chat_id, user_id FROM kanban_notify_subs WHERE platform='telegram' AND chat_type='dm' "
                     "ORDER BY created_at DESC LIMIT 1").fetchone()
    if not tg:
        tg = None
        for g in leer_guardadas().values():
            f = g.get("fila", {})
            if f.get("platform") == "telegram" and f.get("chat_type") == "dm":
                tg = {"chat_id": f["chat_id"], "user_id": f["user_id"]}
                break
    filas = con.execute("SELECT * FROM kanban_notify_subs WHERE platform='api_server'").fetchall()
    if not filas:
        return 0
    if not tg:
        log("hay avisos de voz pero no sé el chat de Telegram de Tony: no se mueven")
        return 0
    for f in filas:
        nueva = {c: f[c] for c in COLUMNAS}
        nueva.update(platform="telegram", chat_id=tg["chat_id"], thread_id="", user_id=tg["user_id"],
                     user_id_alt=None, chat_type="dm", delivery_metadata='{"chat_type":"dm"}')
        with con:
            con.execute(f"INSERT OR IGNORE INTO kanban_notify_subs ({', '.join(COLUMNAS)}) "
                        f"VALUES ({', '.join('?' * len(COLUMNAS))})", tuple(nueva[c] for c in COLUMNAS))
            con.execute("DELETE FROM kanban_notify_subs WHERE task_id=? AND platform='api_server' AND chat_id=? AND thread_id=?",
                        (f["task_id"], f["chat_id"], f["thread_id"]))
        log(f"aviso de voz de {f['task_id']} pasado a Telegram")
    return len(filas)


def main():
    if not DB.exists():
        return
    guardadas = leer_guardadas()
    cambios = False
    con = sqlite3.connect(str(DB), timeout=15)
    con.row_factory = sqlite3.Row
    try:
        # 0) avisos de la voz → Telegram (también se repite al final por si se reactiva alguno de voz)
        voz_a_telegram(con)
        # 1) quitar las suscripciones heredadas por las subtareas del CEO
        filas = con.execute(
            "SELECT s.* FROM kanban_notify_subs s JOIN tasks t ON t.id = s.task_id "
            "WHERE t.created_by = 'ceo' AND COALESCE(t.assignee, '') NOT IN ('', 'ceo')").fetchall()
        for f in filas:
            clave = "|".join(str(f[c] or "") for c in ("task_id", "platform", "chat_id", "thread_id"))
            if guardadas.get(clave, {}).get("reactivada"):
                continue  # ya se reactivó por un bloqueo: se deja como está
            with con:
                con.execute("DELETE FROM kanban_notify_subs WHERE task_id=? AND platform=? AND chat_id=? AND thread_id=?",
                            (f["task_id"], f["platform"], f["chat_id"], f["thread_id"]))
            guardadas[clave] = {"fila": {c: f[c] for c in COLUMNAS}, "quitada": dt.datetime.now().isoformat(timespec="seconds")}
            cambios = True
            log(f"quitada la suscripción de la subtarea {f['task_id']} ({f['platform']})")
        # 2) reactivar si la subtarea pide algo
        for clave, g in guardadas.items():
            if g.get("reactivada") or g.get("cerrada"):
                continue
            fila = g["fila"]
            t = con.execute("SELECT status FROM tasks WHERE id=?", (fila["task_id"],)).fetchone()
            if not t:
                g["cerrada"] = True
                cambios = True
                continue
            desde = int(fila.get("last_event_id") or 0)
            for ev in con.execute("SELECT id, kind, payload FROM task_events WHERE task_id=? AND id>? ORDER BY id",
                                  (fila["task_id"], desde)).fetchall():
                if importante(ev["kind"], ev["payload"]):
                    nueva = dict(fila, last_event_id=ev["id"] - 1, last_ping_event_id=ev["id"] - 1)
                    with con:
                        con.execute(f"INSERT OR IGNORE INTO kanban_notify_subs ({', '.join(COLUMNAS)}) "
                                    f"VALUES ({', '.join('?' * len(COLUMNAS))})", tuple(nueva[c] for c in COLUMNAS))
                    g["reactivada"] = dt.datetime.now().isoformat(timespec="seconds")
                    cambios = True
                    log(f"REACTIVADA la suscripción de {fila['task_id']}: evento {ev['kind']} #{ev['id']}")
                    break
            else:
                if t["status"] in ("done", "archived"):
                    g["cerrada"] = True  # terminó sin pedir nada: ya no hay que vigilarla
                    cambios = True
        # limpieza: olvidar las cerradas de hace más de 30 días
        limite = (dt.datetime.now() - dt.timedelta(days=30)).isoformat()
        for clave in [k for k, g in guardadas.items() if (g.get("cerrada") or g.get("reactivada")) and g.get("quitada", "") < limite]:
            guardadas.pop(clave)
            cambios = True
        voz_a_telegram(con)
    finally:
        con.close()
    if cambios:
        escribir_guardadas(guardadas)


if __name__ == "__main__":
    main()
