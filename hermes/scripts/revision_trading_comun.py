"""Piezas comunes de las tareas automáticas de la revisión semanal (sin IA)."""
import datetime as dt
import json
import os
import subprocess

HERMES = "/home/usuario/.local/bin/hermes"
PROG = "/home/usuario/.local/bin/revision-trading"
REV = "/home/usuario/proyectos/trading/revision"
ESTADO = "/home/usuario/.cache/revision_trading"
DESTINO = "telegram"


def viernes_de(fecha):
    return (fecha - dt.timedelta(days=fecha.weekday()) + dt.timedelta(days=4)).isoformat()


def ultima_semana(ahora):
    """Viernes de la última semana cuya revisión ya ha empezado (la fase A se lanza el viernes a las 22:35):
    el viernes de hoy desde las 22:35; si no, el viernes anterior."""
    d = ahora.date() - dt.timedelta(days=(ahora.weekday() - 4) % 7)
    if d == ahora.date() and (ahora.hour, ahora.minute) < (22, 35):
        d -= dt.timedelta(days=7)
    return d


def marca(nombre):
    return os.path.join(ESTADO, nombre)


def hecho(nombre):
    return os.path.exists(marca(nombre))


def marcar(nombre):
    os.makedirs(ESTADO, exist_ok=True)
    open(marca(nombre), "w").close()


def tarea(titulo):
    """Estado de la tarea del revisor con ese título ('no existe' si no hay)."""
    r = subprocess.run([HERMES, "kanban", "list", "--assignee", "revisor", "--json"], capture_output=True, text=True, timeout=120)
    t = [x for x in json.loads(r.stdout or "[]") if x.get("title") == titulo]
    return t[-1] if t else None


def crear_tarea(titulo, cuerpo, clave):
    r = subprocess.run([HERMES, "kanban", "create", titulo, "--assignee", "revisor", "--body", cuerpo,
                        "--created-by", "revision-automatica", "--max-runtime", "90m", "--idempotency-key", clave],
                       capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError("no se pudo crear la tarea: " + (r.stderr or r.stdout)[-300:])


def enviar(*args):
    r = subprocess.run([HERMES, "send", "-q", "-t", DESTINO, *args], capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError("hermes send falló: " + (r.stderr or r.stdout)[-200:])
