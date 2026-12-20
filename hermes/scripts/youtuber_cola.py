#!/usr/bin/env python3
"""Tarea programada (sin IA): mira la cola del youtuber y, si hay encargos cuya hora ha llegado,
lanza `youtuber procesar` en segundo plano (puede tardar horas; el PDF lo manda él por Telegram).
No imprime nada: el aviso al terminar lo envía el propio programa."""
import json, pathlib, subprocess, datetime as dt

trabajos = pathlib.Path.home() / "proyectos/youtuber/trabajos"
ahora = dt.datetime.now().astimezone()
pendiente = False
for p in trabajos.glob("*/trabajo.json"):
    try:
        t = json.loads(p.read_text())
        if (t.get("estado") == "en_cola" and dt.datetime.fromisoformat(t["inicio"]) <= ahora) \
                or str(t.get("estado", "")).startswith("lotes") or t.get("estado") == "procesando":  # por lotes: mirar si Google/Anthropic han terminado
            pendiente = True
            break
    except Exception:
        pass
if pendiente:
    subprocess.Popen(["/home/usuario/.local/bin/youtuber", "procesar"], stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
