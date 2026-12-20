#!/usr/bin/env python3
"""Cada 15 min, cualquier día, pero nunca antes del sábado a las 10:00: envía a Tony el resumen y el informe de la
revisión semanal de la última semana en cuanto estén. Avisa una vez si a las 10:00 no está lista, otra a las 13:45 si
sigue sin llegar, y si llega tarde la manda igualmente con «llega con retraso». Sin IA; envía él mismo con `hermes send`.
Prueba sin efectos: REVISION_AHORA="AAAA-MM-DD HH:MM" REVISION_SECO=1."""
import datetime as dt
import fcntl
import os
import sys

sys.path.insert(0, "/home/usuario/.hermes/scripts")
from revision_trading_comun import ESTADO, REV, enviar as _enviar, hecho, marcar as _marcar, tarea, ultima_semana  # noqa: E402

hoy = dt.datetime.fromisoformat(os.environ["REVISION_AHORA"]) if os.environ.get("REVISION_AHORA") else dt.datetime.now()
seco = bool(os.environ.get("REVISION_SECO"))
enviar = (lambda *a: print("[prueba] enviaría:", *a)) if seco else _enviar
marcar = (lambda n: print("[prueba] marcaría:", n)) if seco else _marcar
vd = ultima_semana(hoy)
v = vd.isoformat()
sabado = vd + dt.timedelta(days=1)
if hoy < dt.datetime.combine(sabado, dt.time(10, 0)) or hecho(f"{v}-enviado"):
    sys.exit(0)
os.makedirs(ESTADO, exist_ok=True)
_c = open(os.path.join(ESTADO, ".cerrojo"), "w")
try:
    fcntl.flock(_c, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    sys.exit(0)

txt, md = f"{REV}/{v}/informe-telegram.txt", f"{REV}/{v}/informe.md"
t = tarea(f"Revisión B semana {v}")
estado = (t or {}).get("status", "no existe")
if estado == "done" and os.path.exists(txt) and os.path.exists(md):
    tarde = any(hecho(f"{v}-{x}") for x in ("aviso", "aviso-sin-A", "aviso-final"))
    if tarde and not hecho(f"{v}-retraso"):
        enviar("✅ Ya está la revisión semanal del economista (llega con retraso):"); marcar(f"{v}-retraso")
    if not hecho(f"{v}-texto"):
        enviar("-f", txt); marcar(f"{v}-texto")
    if not hecho(f"{v}-archivo"):
        enviar(f"MEDIA:{md}"); marcar(f"{v}-archivo")
    marcar(f"{v}-enviado")
    sys.exit(0)
if estado in ("failed", "triage", "archived"):
    if not hecho(f"{v}-aviso-fallo"):
        enviar(f"❌ La revisión semanal del economista ha fallado ({str((t or {}).get('last_failure_error') or estado)[:200]}). "
               "Pídeme en mantenimiento que lo mire."); marcar(f"{v}-aviso-fallo")
    sys.exit(0)
if estado == "done":  # terminada pero sin los dos archivos
    if not hecho(f"{v}-aviso-archivos"):
        enviar("⚠️ El revisor terminó pero no dejó los archivos esperados de la revisión semanal."); marcar(f"{v}-aviso-archivos")
    sys.exit(0)
if not hecho(f"{v}-aviso") and estado != "no existe":
    enviar(f"⏳ La revisión semanal del economista aún no está lista (estado: {estado}). Te la mando en cuanto termine.")
    marcar(f"{v}-aviso")
elif hoy >= dt.datetime.combine(sabado, dt.time(13, 45)) and not any(hecho(f"{v}-{x}") for x in ("aviso-final", "aviso-sin-A")):
    enviar(f"⏳ La revisión semanal sigue sin estar lista (estado: {estado}). Te la mando en cuanto llegue; "
           "si pasa un par de días sin llegar, pídeme en mantenimiento que lo mire.")
    marcar(f"{v}-aviso-final")
