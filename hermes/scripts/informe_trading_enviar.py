#!/usr/bin/env python3
"""Envía a Tony el informe diario de mercados (mensaje corto + archivo) a partir de las 8:15 (L-V).
Se ejecuta cada 5 minutos de 8:15 a 10:55. Sin IA. Avisa si a las 9:15 no está listo o si falla.
Envía él mismo con `hermes send`; no imprime nada salvo errores inesperados."""
import datetime as dt
import fcntl
import json
import os
import subprocess
import sys

HERMES = "/home/usuario/.local/bin/hermes"
DESTINO = "telegram"
BASE = "/home/usuario/proyectos/trading/informes"
ESTADO = "/home/usuario/.cache/informe_trading"

ahora = dt.datetime.now()
hoy = ahora.date()
if hoy.weekday() >= 5 or ahora.time() < dt.time(8, 15):
    sys.exit(0)

os.makedirs(ESTADO, exist_ok=True)
# una sola ejecución a la vez (si una vuelta se alarga, la siguiente no envía lo mismo en paralelo)
_cerrojo = open(os.path.join(ESTADO, ".cerrojo"), "w")
try:
    fcntl.flock(_cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    sys.exit(0)


def marca(nombre):
    return os.path.join(ESTADO, f"{hoy.isoformat()}-{nombre}")


def hecho(nombre):
    return os.path.exists(marca(nombre))


def marcar(nombre):
    open(marca(nombre), "w").close()
    # limpieza de marcas de más de 10 días
    for f in os.listdir(ESTADO):
        try:
            if dt.date.fromisoformat(f[:10]) < hoy - dt.timedelta(days=10):
                os.remove(os.path.join(ESTADO, f))
        except ValueError:
            pass


def enviar(*args):
    r = subprocess.run([HERMES, "send", "-q", "-t", DESTINO, *args], capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError("hermes send falló: " + (r.stderr or r.stdout)[-200:])


if hecho("enviado"):
    sys.exit(0)

titulo = f"Informe diario de mercados {hoy.isoformat()}"
r = subprocess.run([HERMES, "kanban", "list", "--assignee", "economista", "--json"], capture_output=True, text=True, timeout=120)
tareas = [t for t in json.loads(r.stdout or "[]") if t.get("title") == titulo]
tarea = tareas[-1] if tareas else None
estado = tarea["status"] if tarea else "no existe"

txt = os.path.join(BASE, f"{hoy.isoformat()}-telegram.txt")
md = os.path.join(BASE, f"{hoy.isoformat()}.md")
tarde = ahora.time() >= dt.time(9, 15)
ultimo = ahora.time() >= dt.time(10, 50)

if estado == "done":
    if os.path.exists(txt) and os.path.exists(md):
        # cada parte se marca al confirmarse su envío: si falla la segunda, no se repite la primera
        if hecho("aviso") and not hecho("retraso"):
            enviar("✅ Ya está el informe de mercados de hoy (llega con retraso):")
            marcar("retraso")
        if not hecho("texto"):
            enviar("-f", txt)
            marcar("texto")
        if not hecho("archivo"):
            enviar(f"MEDIA:{md}")
            marcar("archivo")
        marcar("enviado")
    elif not hecho("aviso-archivos"):
        enviar("⚠️ El economista terminó el informe de hoy pero no dejó los archivos esperados. Pídele a Jarvis que lo revise.")
        marcar("aviso-archivos")
    sys.exit(0)

if estado in ("failed", "triage", "archived"):
    if not hecho("aviso-fallo"):
        motivo = (tarea or {}).get("last_failure_error") or estado
        enviar(f"❌ Hoy no hay informe de mercados: la tarea del economista ha fallado ({str(motivo)[:200]}). "
               "Pídele a Jarvis que lo revise.")
        marcar("aviso-fallo")
    sys.exit(0)

if estado == "no existe":
    if not hecho("aviso-sin-tarea"):
        enviar("❌ Hoy no hay informe de mercados: no se creó la tarea de las 7:30. Pídele a Jarvis que lo revise.")
        marcar("aviso-sin-tarea")
    sys.exit(0)

if tarde and not hecho("aviso"):
    enviar(f"⏳ El informe de mercados de hoy todavía no está listo (estado: {estado}). Te lo mando en cuanto termine.")
    marcar("aviso")
elif ultimo and not hecho("aviso-final"):
    enviar(f"❌ Hoy no ha salido el informe de mercados a tiempo (estado: {estado}). Pídele a Jarvis que lo revise.")
    marcar("aviso-final")
