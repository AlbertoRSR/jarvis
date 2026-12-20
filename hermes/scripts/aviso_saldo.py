#!/usr/bin/env python3
"""Aviso de «sin saldo» (sin IA; se ejecuta cada minuto desde cada_minuto.py).

Cuando Anthropic o xAI se quedan sin saldo, Hermes y el equipo reintentan cientos de veces sin que Tony se entere
(13-16/11: el revisor 602 intentos y una pasada de 1,89 $ perdida; la reserva de xAI tampoco tenía saldo).
Este programa lee lo NUEVO de los registros y manda UN aviso por Telegram al detectar el primer error de saldo de
cada proveedor, y otro cuando vuelve a haber llamadas correctas. Estado: ~/.hermes/aviso_saldo.json
"""
import datetime as dt
import glob
import json
import re
import subprocess
from pathlib import Path

HOME = Path.home() / ".hermes"
ESTADO = HOME / "aviso_saldo.json"
HERMES = str(Path.home() / ".local/bin/hermes")
PROVEEDORES = {
    "Anthropic": {"error": re.compile(r"credit balance is too low", re.I),
                  "ok": re.compile(r"API call #\d+: model=\S+ provider=anthropic ")},
    "xAI": {"error": re.compile(r"used all available credits|xai/grok credential pool is exhausted", re.I),
            "ok": re.compile(r"API call #\d+: model=\S+ provider=xai ")},
}
FECHA = re.compile(r"^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})")


def archivos():
    pat = [str(HOME / "logs/errors.log"), str(HOME / "logs/agent.log"),
           str(HOME / "profiles/*/logs/errors.log"), str(HOME / "profiles/*/logs/agent.log"),
           str(HOME / "vigilantes/vigilante.log")]
    return [p for g in pat for p in glob.glob(g)]


def leer_nuevo(ruta, offsets):
    """Líneas añadidas desde la última vez (si el archivo rotó y es más pequeño, se empieza de cero)."""
    try:
        tam = Path(ruta).stat().st_size
    except OSError:
        return []
    ini = offsets.get(ruta)
    if ini is None:  # primera vez: no se mira el pasado
        offsets[ruta] = tam
        return []
    if tam < ini:
        ini = 0
    if tam == ini:
        return []
    with open(ruta, "rb") as f:
        f.seek(ini)
        datos = f.read(min(tam - ini, 20_000_000))
    offsets[ruta] = ini + len(datos)
    return datos.decode("utf-8", errors="replace").splitlines()


def enviar(texto):
    for _ in range(2):
        r = subprocess.run([HERMES, "send", "-t", "telegram", texto], capture_output=True, text=True, timeout=120)
        if r.returncode == 0 and "Sent" in (r.stdout + r.stderr):
            return True
    return False


def main():
    try:
        st = json.loads(ESTADO.read_text())
    except (OSError, ValueError):
        st = {}
    offsets = st.setdefault("offsets", {})
    prov = st.setdefault("proveedores", {})
    ultimo_error, ultimo_ok = {}, {}
    for ruta in archivos():
        es_vigilante = ruta.endswith("vigilante.log")
        for linea in leer_nuevo(ruta, offsets):
            for nombre, p in PROVEEDORES.items():
                if p["error"].search(linea):
                    m = FECHA.match(linea)
                    ultimo_error[nombre] = max(ultimo_error.get(nombre, ""), m.group(1) if m else dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
                elif not es_vigilante and p["ok"].search(linea):
                    m = FECHA.match(linea)
                    if m:
                        ultimo_ok[nombre] = max(ultimo_ok.get(nombre, ""), m.group(1))
    for nombre in PROVEEDORES:
        e = prov.setdefault(nombre, {"sin_saldo": False})
        if nombre in ultimo_error:
            e["ultimo_error"] = max(e.get("ultimo_error", ""), ultimo_error[nombre])
        if nombre in ultimo_ok:
            e["ultimo_ok"] = max(e.get("ultimo_ok", ""), ultimo_ok[nombre])
        if not e["sin_saldo"] and nombre in ultimo_error and ultimo_error[nombre] > e.get("ultimo_ok", ""):
            reserva = " La reserva (Grok) solo funciona si xAI tiene saldo." if nombre == "Anthropic" else ""
            if enviar(f"💳 {nombre} se ha quedado sin saldo (desde las {ultimo_error[nombre][11:16]} del "
                      f"{ultimo_error[nombre][8:10]}/{ultimo_error[nombre][5:7]}). Lo que use {nombre} está parado "
                      f"hasta que se recargue.{reserva} Te aviso cuando vuelva a funcionar."):
                e["sin_saldo"] = True
                e["desde"] = ultimo_error[nombre]
        elif e["sin_saldo"] and e.get("ultimo_ok", "") > e.get("ultimo_error", ""):
            if enviar(f"✅ {nombre} vuelve a funcionar: ya hay llamadas correctas (desde las {e['ultimo_ok'][11:16]})."):
                e["sin_saldo"] = False
                e.pop("desde", None)
    tmp = ESTADO.with_suffix(".tmp")
    tmp.write_text(json.dumps(st, ensure_ascii=False, indent=1))
    tmp.replace(ESTADO)


if __name__ == "__main__":
    main()
