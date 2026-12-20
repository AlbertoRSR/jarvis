#!/usr/bin/env python3
"""Lo que hay que mirar cada minuto, sin IA, en un solo proceso ligero (temporizador de usuario de systemd
`jarvis-cada-minuto.timer`; antes eran dos tareas de Hermes que arrancaban Hermes entero cada minuto).
Cada parte tiene su propio cerrojo y sus errores no paran a las demás. Registro de fallos: ~/.hermes/logs/cada_minuto.log
"""
import datetime as dt
import importlib.util
import traceback
from pathlib import Path

SCRIPTS = Path.home() / ".hermes/scripts"
LOG = Path.home() / ".hermes/logs/cada_minuto.log"
# Orden: lo rápido primero; los vigilantes de correo (IMAP e IA) al final.
PARTES = ["vigilar_pendientes", "filtro_tablero", "aviso_saldo", "vigilar_correo"]


def main():
    for nombre in PARTES:
        try:
            s = importlib.util.spec_from_file_location(nombre, str(SCRIPTS / f"{nombre}.py"))
            m = importlib.util.module_from_spec(s)
            s.loader.exec_module(m)
            m.main()
        except Exception:
            with open(LOG, "a") as f:
                f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {nombre} falló:\n{traceback.format_exc()[-1500:]}\n")


if __name__ == "__main__":
    main()
