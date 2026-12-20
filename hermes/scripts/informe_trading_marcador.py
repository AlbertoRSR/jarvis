#!/usr/bin/env python3
"""Marcador semanal del economista (viernes 22:30). Sin IA: lo calcula `mercado marcador` con precios reales.
Su salida se envía a Tony por Telegram y se guarda en ~/proyectos/trading/marcador/."""
import datetime as dt
import os
import subprocess

r = subprocess.run(["/home/usuario/.local/bin/mercado", "marcador", "7"], capture_output=True, text=True, timeout=600)
texto = (r.stdout or "").strip() or "⚠️ El marcador semanal no ha podido calcularse hoy."
os.makedirs("/home/usuario/proyectos/trading/marcador", exist_ok=True)
with open(f"/home/usuario/proyectos/trading/marcador/{dt.date.today().isoformat()}.txt", "w") as f:
    f.write(texto + "\n")
print(texto)
