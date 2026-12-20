#!/usr/bin/env python3
"""Viernes 22:35: prepara el expediente A de la semana y encarga al revisor la fase A (a ciegas). Sin IA.
No imprime nada si va bien; si algo falla, lo imprime (y se envía a Tony por Telegram)."""
import datetime as dt
import subprocess
import sys

sys.path.insert(0, "/home/usuario/.hermes/scripts")
from revision_trading_comun import PROG, REV, crear_tarea, viernes_de  # noqa: E402

v = viernes_de(dt.date.today())
try:
    r = subprocess.run([PROG, "A", "--semana", v], capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        print(f"⚠️ Revisión semanal: no se pudo preparar el expediente A ({(r.stderr or r.stdout).strip()[-300:]})"); sys.exit(0)
    crear_tarea(f"Revisión A semana {v}",
                f"Fase A (a ciegas) de la revisión semanal del economista, semana que termina el viernes {v}.\n\n"
                f"Carpeta: {REV}/{v}/A/ — empieza por expediente.md. Lee SOLO esa carpeta. "
                f"Escribe tu nota en {REV}/{v}/A/nota-A.md y termina con kanban_complete. Sigue tu método de la fase A.",
                f"revision-A-{v}")
except Exception as e:  # noqa: BLE001
    print(f"⚠️ Revisión semanal: fallo al lanzar la fase A ({type(e).__name__}: {str(e)[:200]})")
