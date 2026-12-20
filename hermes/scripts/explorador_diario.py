#!/usr/bin/env python3
"""Explorador de candidatas (sin IA) para el informe del economista: 7:10 L-V, antes de la tarea de las 7:30 (9/12/2026).
Guarda la lista en ~/proyectos/trading/datos/explorador/AAAA-MM-DD.txt (la lee `mercado explorador`).
No imprime nada si va bien (la salida se envía a Tony por Telegram solo si hay error)."""
import datetime as dt
import os
import subprocess
import sys

hoy = dt.date.today()
if hoy.weekday() >= 5:
    sys.exit(0)
D = "/home/usuario/proyectos/trading/datos/explorador"
os.makedirs(D, exist_ok=True)
try:
    r = subprocess.run(["/home/usuario/.local/bin/explorador"], capture_output=True, text=True, timeout=900)
    salida = r.stdout or ""
except subprocess.TimeoutExpired:
    salida, r = "", None
if salida.startswith("== EXPLORADOR"):
    with open(f"{D}/{hoy.isoformat()}.txt", "w") as fh:
        fh.write(salida)
else:
    with open(f"{D}/{hoy.isoformat()}-ERROR.txt", "w") as fh:
        fh.write(salida + ((r.stderr or "") if r else "tardó más de 15 min"))
    print("⚠️ El explorador de candidatas no ha podido generar la lista de hoy; el economista sigue con su método normal.")
