#!/usr/bin/env python3
"""Las manos en el PC para el modo suscripción: un servidor MCP pequeño, por la entrada y salida estándar, entre Claude Code y el
Windows-MCP del PC (que llega por el túnel de la app, a 127.0.0.1).

Hace lo que en Hermes hacen la configuración y los complementos: pone la contraseña sin enseñarla, quita las herramientas peligrosas, avisa en
pantalla antes de actuar, tapa las claves que se vean y apunta lo que hay en pantalla para el freno. Si la app está cerrada, lo dice.
"""
import json
import sys
import threading
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import freno_manos as freno  # noqa: E402

CONF = Path.home() / ".config" / "jarvis-apps" / "windows-mcp.json"
GUARDADAS = freno.HERMES / "cache" / "manos-herramientas.json"
FUERA = {"PowerShell", "Registry", "FileSystem", "Process", "Scrape", "Notification"}
CERRADA = ("La app de Jarvis no está abierta en su PC (o las manos no están instaladas): no puedes usar su ordenador ahora. "
           "Dale los pasos por escrito, o dile que abra la app.")
ESTADO = {"name": "EstadoDelPC", "description": "Dice si ahora puedes usar el ordenador de la persona (app abierta y manos instaladas).", "inputSchema": {"type": "object", "properties": {}}}
_salida, _red, _sesion, _n = threading.Lock(), threading.Lock(), {"id": None}, [100]


def manda(d):
    with _salida:
        sys.stdout.write(json.dumps(d, ensure_ascii=False) + "\n"); sys.stdout.flush()


def _post(d, plazo):
    c = json.loads(CONF.read_text())
    cab = {"content-type": "application/json", "accept": "application/json, text/event-stream", "authorization": f"Bearer {c['token']}"}
    if _sesion["id"]: cab["mcp-session-id"] = _sesion["id"]
    r = urllib.request.Request(f"http://127.0.0.1:{int(c['puerto'])}/mcp", data=json.dumps(d).encode(), headers=cab, method="POST")
    with urllib.request.urlopen(r, timeout=plazo) as x:
        if x.headers.get("mcp-session-id"): _sesion["id"] = x.headers["mcp-session-id"]
        if "id" not in d: return None
        if "event-stream" in (x.headers.get("content-type") or ""):
            for l in x:
                if l.startswith(b"data:"):
                    m = json.loads(l[5:])
                    if m.get("id") == d["id"]: return m
            raise OSError("respuesta cortada")
        return json.load(x)


def remoto(metodo, params=None, plazo=60):
    """Llama al Windows-MCP del PC; si la sesión se perdió (app reiniciada), la abre otra vez."""
    with _red:
        for intento in range(2):
            try:
                if not _sesion["id"]:
                    _n[0] += 1
                    _post({"jsonrpc": "2.0", "id": _n[0], "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "jarvis", "version": "1"}}}, 8)
                    _sesion["id"] = _sesion["id"] or "-"
                    _post({"jsonrpc": "2.0", "method": "notifications/initialized"}, 8)
                _n[0] += 1
                r = _post({"jsonrpc": "2.0", "id": _n[0], "method": metodo, "params": params or {}}, plazo)
                if "error" in r: raise RuntimeError(str(r["error"].get("message"))[:300])
                return r["result"]
            except (OSError, ValueError, KeyError):
                _sesion["id"] = None
                # una acción (pulsar, escribir) no se repite a ciegas: puede haberse hecho ya
                if intento or metodo == "tools/call" and params.get("name") in freno.ACTUAN: raise


def herramientas():
    try:
        ts = [t for t in remoto("tools/list", plazo=15)["tools"] if t["name"] not in FUERA]
        GUARDADAS.parent.mkdir(parents=True, exist_ok=True); GUARDADAS.write_text(json.dumps(ts, ensure_ascii=False)); return [ESTADO, *ts], True
    except Exception:
        try: return [ESTADO, *json.loads(GUARDADAS.read_text())], False
        except (OSError, ValueError): return [ESTADO], False


def llamar(nombre, args):
    if nombre == "EstadoDelPC":
        ok = herramientas()[1]; return {"content": [{"type": "text", "text": "Sí: la app está abierta y puedes usar el ordenador." if ok else CERRADA}]}
    if nombre in FUERA: return {"content": [{"type": "text", "text": "Esa herramienta no está permitida."}], "isError": True}
    que, por = freno.decidir(nombre, args, 900)   # 15 min: el sí de la persona puede tardar; lo que hace siempre la persona se para también aquí, por si el gancho fallara
    if que == "no": return {"content": [{"type": "text", "text": "PARA: " + por + "."}], "isError": True}
    if nombre in freno.ACTUAN: freno.avisar()
    try:
        r = remoto("tools/call", {"name": nombre, "arguments": args}, 90)
    except RuntimeError as e:
        return {"content": [{"type": "text", "text": f"ERROR: {e}"}], "isError": True}
    except Exception:
        return {"content": [{"type": "text", "text": CERRADA + (" Lo último puede haberse hecho: míralo antes de repetir." if nombre in freno.ACTUAN else "")}], "isError": True}
    freno.hecho(nombre, args)
    clave = False
    for b in r.get("content", []):
        if b.get("type") == "text":
            if nombre == "Snapshot": freno.recordar(b["text"])
            b["text"], c = freno.limpiar(b["text"]); clave = clave or c
    if clave:   # si hay una clave a la vista, la foto también la enseñaría
        r["content"] = [b for b in r["content"] if b.get("type") != "image"]
    r.pop("structuredContent", None)   # repite el texto, sin tapar
    return r


def vigila():
    """Cuando abre o cierra la app, avisa a Claude Code de que cambian las herramientas."""
    antes = None
    while True:
        ts, _ = herramientas(); ahora = json.dumps(ts)
        if antes is not None and ahora != antes: manda({"jsonrpc": "2.0", "method": "notifications/tools/list_changed"})
        antes = ahora; time.sleep(20)


def atiende(m):
    i, me, p = m.get("id"), m.get("method"), m.get("params") or {}
    if me == "initialize":
        r = {"protocolVersion": p.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {"listChanged": True}}, "serverInfo": {"name": "windows", "version": "1"}}
        threading.Thread(target=vigila, daemon=True).start()
    elif me == "tools/list": r = {"tools": herramientas()[0]}
    elif me == "tools/call": r = llamar(p.get("name"), p.get("arguments") or {})
    elif me == "ping": r = {}
    else:
        if i is not None: manda({"jsonrpc": "2.0", "id": i, "error": {"code": -32601, "message": "no existe"}})
        return
    if i is not None: manda({"jsonrpc": "2.0", "id": i, "result": r})


if __name__ == "__main__":
    for linea in sys.stdin:
        try: m = json.loads(linea)
        except ValueError: continue
        if m.get("method") == "tools/call": threading.Thread(target=atiende, args=(m,), daemon=True).start()
        else: atiende(m)
