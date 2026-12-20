#!/usr/bin/env python3
"""Cada 30 min, cualquier día: en cuanto la fase A de la última semana haya terminado (existe nota-A.md), prepara el
expediente B y encarga la fase B. Actúa una sola vez por semana. Así un retraso de la fase A (p. ej. sin créditos)
no deja la semana sin revisión. Sin IA. Solo imprime (→ Telegram) avisos o errores.
Prueba sin efectos: REVISION_AHORA="AAAA-MM-DD HH:MM" REVISION_SECO=1."""
import datetime as dt
import os
import subprocess
import sys

sys.path.insert(0, "/home/usuario/.hermes/scripts")
from revision_trading_comun import PROG, REV, crear_tarea, hecho, marcar, tarea, ultima_semana  # noqa: E402

hoy = dt.datetime.fromisoformat(os.environ["REVISION_AHORA"]) if os.environ.get("REVISION_AHORA") else dt.datetime.now()
seco = bool(os.environ.get("REVISION_SECO"))
vd = ultima_semana(hoy)
v = vd.isoformat()
if hecho(f"{v}-B-lanzada"):
    sys.exit(0)
try:
    if not os.path.exists(f"{REV}/{v}/A/nota-A.md"):
        # aviso una sola vez si el sábado a las 9:30 la fase A aún no ha terminado (la B se lanzará sola cuando termine)
        if hoy >= dt.datetime.combine(vd + dt.timedelta(days=1), dt.time(9, 30)) and not hecho(f"{v}-aviso-sin-A"):
            t = tarea(f"Revisión A semana {v}")
            print(f"⚠️ Revisión semanal: la fase A aún no ha terminado (tarea: {(t or {}).get('status', 'no existe')}). "
                  "Hoy no llegará a las 10:00; si termina más tarde, te la mando en cuanto esté. "
                  "Si no llega en un par de días, pídeme en mantenimiento que lo mire.")
            if not seco:
                marcar(f"{v}-aviso-sin-A")
        sys.exit(0)
    if seco:
        print(f"[prueba] se lanzaría la fase B de la semana {v}"); sys.exit(0)
    r = subprocess.run([PROG, "B", "--semana", v], capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        print(f"⚠️ Revisión semanal: no se pudo preparar el expediente B ({(r.stderr or r.stdout).strip()[-300:]})")
        marcar(f"{v}-B-lanzada"); sys.exit(0)
    crear_tarea(f"Revisión B semana {v}",
                f"Fase B de la revisión semanal del economista, semana que termina el viernes {v}.\n\n"
                f"Lee {REV}/{v}/B/expediente.md y tu nota {REV}/{v}/A/nota-A.md. Escribe {REV}/{v}/B/nota-B.md, "
                f"{REV}/{v}/informe.md y {REV}/{v}/informe-telegram.txt (otro programa se lo envía a Tony a partir "
                "del sábado a las 10:00; no envíes nada tú). Termina con kanban_complete. Sigue tu método de la fase B.",
                f"revision-B-{v}")
    marcar(f"{v}-B-lanzada")
except Exception as e:  # noqa: BLE001
    print(f"⚠️ Revisión semanal: fallo al lanzar la fase B ({type(e).__name__}: {str(e)[:200]})")
