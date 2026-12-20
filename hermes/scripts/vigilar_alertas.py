#!/usr/bin/env python3
"""Cada 5 minutos: comprueba las alertas de mercado y envía los avisos (sin IA). Todo lo hace `mercado alerta revisar`.
Solo imprime (→ Telegram) si el propio programa falla."""
import subprocess

r = subprocess.run(["/home/usuario/.local/bin/mercado", "alerta", "revisar"], capture_output=True, text=True, timeout=240)
if r.returncode != 0:
    print("⚠️ El vigilante de alertas de mercado ha fallado: " + ((r.stdout or "") + (r.stderr or "")).strip()[-300:])
