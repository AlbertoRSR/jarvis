#!/usr/bin/env python3
"""Los puertos de ESTE Jarvis, en un solo archivo: ~/.config/jarvis/puertos.env. Todo lee de ahí.

127.0.0.1 es de todos los usuarios de la máquina: dos personas con su Jarvis en el mismo ordenador no pueden usar los mismos.
  puertos.py elegir   crea el archivo con puertos libres (si ya existe, no lo cambia)
  puertos.py ver
Y quien contesta en local comprueba que quien llama es el mismo usuario de Linux (mismo_usuario).
"""
import http.client
import json
import os
import socket
import sys
from pathlib import Path

ARCHIVO = Path.home() / ".config" / "jarvis" / "puertos.env"
DE_FABRICA = {"JARVIS_HUD_PORT": 8770, "JARVIS_HUD_MOBILE_PORT": 8771, "API_SERVER_PORT": 8642, "JARVIS_RECUERDOS_PORT": 8656, "JARVIS_MANOS_PORT": 8775}
WHISPER_SOCK = str(Path.home() / ".local/share/oido/whisper.sock")   # Whisper no pide contraseña: va por un archivo de tu carpeta, no por un puerto


def todos():
    d = dict(DE_FABRICA)
    try:
        for l in ARCHIVO.read_text().splitlines():
            k, _, v = l.partition("=")
            if k in d and v.strip().isdigit(): d[k] = int(v)
    except OSError:
        pass
    return d


def puerto(k):
    return todos()[k]


def a_su_hora(cuando):
    """Una hora para systemd en la zona horaria de la persona (el servidor puede estar en otra)."""
    import subprocess
    casa = Path.home()
    for f in (casa / ".jarvis/propio/instalacion/respuestas.json", casa / ".hermes/propio/instalacion/respuestas.json"):
        try:
            con = f"{cuando} {json.loads(f.read_text())['zona']}"
        except (OSError, ValueError, KeyError):
            continue
        if subprocess.run(["systemd-analyze", "calendar", con], capture_output=True).returncode == 0: return con
    return cuando


def libre(p):
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", p)); return True
        except OSError:
            return False


def elegir():
    if ARCHIVO.exists(): return todos()
    # cada usuario empieza a buscar en su propia franja: así no chocan aunque el otro Jarvis esté apagado en este momento
    p, d = 21000 + (os.getuid() % 1000) * 10, {}
    for k in DE_FABRICA:
        while not libre(p): p += 1
        d[k] = p; p += 1
    ARCHIVO.parent.mkdir(parents=True, exist_ok=True)
    ARCHIVO.write_text("# Puertos de este Jarvis (los eligió el instalador). Si cambias uno, reinicia los servicios y mira también la app del PC.\n"
                       + "".join(f"{k}={v}\n" for k, v in d.items())); ARCHIVO.chmod(0o600)
    return d


def mismo_usuario(cliente, tambien=()):
    """¿El programa que ha abierto esta conexión local es de este mismo usuario (o de los uid de `tambien`)? Lo dice el núcleo de Linux."""
    try:
        ip, p = cliente[:2]
        quien = "".join(f"{b:02X}" for b in reversed(socket.inet_aton(ip))) + f":{p:04X}"
        for l in Path("/proc/net/tcp").read_text().splitlines()[1:]:
            c = l.split()
            if c[1] == quien: return int(c[7]) in {os.getuid(), *tambien}
    except (OSError, ValueError, IndexError):
        pass
    return False


def whisper(cuerpo, tipo, plazo=30):
    """Transcribe con el Whisper local (servicio jarvis-oido-whisper)."""
    c = http.client.HTTPConnection("localhost", timeout=plazo)
    c.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM); c.sock.settimeout(plazo); c.sock.connect(WHISPER_SOCK)
    try:
        c.request("POST", "/inference", cuerpo, {"Content-Type": tipo}); r = c.getresponse(); t = r.read()
        if r.status != 200: raise OSError(f"whisper: {r.status}")
        return json.loads(t)
    finally:
        c.close()


if __name__ == "__main__":
    print(json.dumps(elegir() if sys.argv[1:] == ["elegir"] else todos(), indent=1))
