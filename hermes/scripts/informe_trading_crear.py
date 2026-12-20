#!/usr/bin/env python3
"""Crea a las 7:30 (L-V) la tarea del informe diario de mercados para el economista.
Sin IA. No imprime nada si va bien (la salida se envía a Tony por Telegram solo si hay error)."""
import datetime as dt
import subprocess
import sys

HERMES = "/home/usuario/.local/bin/hermes"
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]

hoy = dt.date.today()
if hoy.weekday() >= 5:
    sys.exit(0)

# Foto de las reglas y lecciones vigentes hoy: el revisor semanal juzga cada día con las reglas de ESE día
import shutil  # noqa: E402
try:
    import os
    os.makedirs("/home/usuario/proyectos/trading/datos/reglas", exist_ok=True)
    for origen, nombre in (("/home/usuario/.hermes/profiles/economista/SOUL.md", "economista"),
                           ("/home/usuario/proyectos/trading/lecciones.md", "lecciones")):
        shutil.copy2(origen, f"/home/usuario/proyectos/trading/datos/reglas/{hoy.isoformat()}-{nombre}.md")
except OSError as e:
    print(f"⚠️ No se pudo guardar la foto de las reglas del economista de hoy ({e}); el informe sigue adelante.")

cuerpo = (f"Informe diario de mercados de hoy ({hoy.isoformat()}, {DIAS[hoy.weekday()]}).\n\n"
          f"Sigue tu método completo (ronda 0, rondas con el periodista, registro y los dos entregables con fecha {hoy.isoformat()}). "
          "El mensaje y el archivo se los envía a Tony otro programa a partir de las 8:15: no envíes nada tú. "
          "Intenta terminar antes de las 8:15.")
if hoy.weekday() == 0:
    cuerpo += (f"\n\nHoy es LUNES: en la ronda 1 encarga también al periodista la agenda de la semana "
               f"(/home/usuario/proyectos/trading/agenda/semana-{hoy.isoformat()}.md).")

try:
    r = subprocess.run([HERMES, "kanban", "create", f"Informe diario de mercados {hoy.isoformat()}",
                        "--assignee", "economista", "--body", cuerpo, "--created-by", "informe-automatico",
                        "--max-runtime", "30m", "--idempotency-key", f"informe-{hoy.isoformat()}"],
                       capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        print("⚠️ No se pudo crear la tarea del informe de mercados de hoy. Detalle: " + (r.stderr or r.stdout)[-300:])
except Exception as e:  # noqa: BLE001
    print(f"⚠️ No se pudo crear la tarea del informe de mercados de hoy ({type(e).__name__}).")
