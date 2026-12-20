"""Complemento 'pendientes': Jarvis solo piensa cuando le hablan. Para cumplir «cuando pase X, haz Y»
deja aquí un pendiente; el vigilante ~/.hermes/scripts/vigilar_pendientes.py (tarea programada sin IA,
cada minuto) comprueba la condición y, cuando se cumple, despierta a Jarvis con el encargo y le
manda a Tony por Telegram lo que haya hecho. Datos: ~/.hermes/pendientes/<id>.json
"""
import datetime as dt
import fcntl
import json
import os
import re
import time
import uuid
from pathlib import Path

HOME = Path(os.environ.get("HERMES_HOME") or Path(__file__).resolve().parents[2])
DIR = HOME / "pendientes"
TIPOS = {
    "hora": "a una fecha y hora (valor: 'AAAA-MM-DD HH:MM')",
    "youtuber": "cuando termine un resumen de YouTube (valor: id del encargo, o 'ultimo')",
    "tarea": "cuando termine o se bloquee una tarea del tablero del equipo (valor: id, p. ej. t_1a2b3c4d)",
    "archivo": "cuando aparezca o cambie un archivo (valor: ruta absoluta)",
    "correo": "cuando llegue a Gmail un correo nuevo que cumpla una búsqueda (valor: búsqueda de Gmail, p. ej. 'from:ana@x.com' o 'subject:factura'); para MiProyecto, MiNegocio o vigilar de forma continua usa la herramienta vigilante_correo",
}

SCHEMA = {
    "name": "pendiente",
    "description": (
        "Encargos para el futuro. Tú solo piensas cuando Tony te habla: si te pide (o tú le prometes) hacer algo "
        "CUANDO pase algo o a una hora («cuando esté el PDF, mándalo a…», «avísame cuando conteste Ana», «cuando el "
        "equipo termine, revísalo», «a las 18:00 recuérdame…»), créalo aquí en ese mismo momento; si no, no ocurrirá. "
        "Un vigilante sin IA comprueba la condición cada minuto y, al cumplirse, te despierta con el encargo; tú lo "
        "haces y a Tony le llega por Telegram lo que hayas hecho. Nunca digas «lo haré cuando…» sin haberlo creado. "
        "Acciones: 'crear' (condicion_tipo, condicion_valor, accion, contexto, caduca_horas), 'lista' (activos y "
        "recientes), 'cancelar' (id). Tipos de condición: "
        + "; ".join(f"'{k}' = {v}" for k, v in TIPOS.items()) + "."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion_herramienta": {"type": "string", "enum": ["crear", "lista", "cancelar"]},
            "condicion_tipo": {"type": "string", "enum": list(TIPOS)},
            "condicion_valor": {"type": "string"},
            "accion": {"type": "string", "description": "Qué tendrás que hacer cuando se cumpla, con TODOS los datos "
                       "necesarios (direcciones, rutas, nombres): al despertar no recordarás esta conversación."},
            "contexto": {"type": "string", "description": "Quién lo pidió, cuándo y por qué vía, y qué aprobó Tony "
                         "(p. ej. «por voz a las 23:51; aprobó enviar sin volver a preguntar»)."},
            "caduca_horas": {"type": "integer", "minimum": 1, "maximum": 720,
                             "description": "Si no se cumple en este tiempo, se avisa a Tony y se borra (por defecto 24)."},
            "id": {"type": "string", "description": "Para cancelar."},
        },
        "required": ["accion_herramienta"],
        "additionalProperties": False,
    },
}


def _err(m):
    return f"ERROR: {m}"


def _leer_todos():
    out = []
    for p in sorted(DIR.glob("p-*.json")):
        try:
            out.append(json.loads(p.read_text()))
        except (OSError, ValueError):
            pass
    return out


def _guardar(d):
    DIR.mkdir(parents=True, exist_ok=True)
    p = DIR / f"{d['id']}.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    tmp.replace(p)


def handle(args, **kw):
    """Con el mismo cerrojo que el vigilante: crear/cancelar no se pisa con una comprobación en curso."""
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / ".cerrojo", "w") as c:
        for _ in range(100):  # espera hasta ~20 s a que termine la vuelta del vigilante
            try:
                fcntl.flock(c, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                time.sleep(0.2)
        else:
            return _err("el vigilante está ocupado; inténtalo en unos segundos")
        return _handle(args, **kw)


def _handle(args, **kw):
    args = args or {}
    a = args.get("accion_herramienta")
    if a == "lista":
        ps = _leer_todos()
        act = [p for p in ps if p["estado"] in ("activo", "en_marcha")]
        rec = [p for p in ps if p["estado"] not in ("activo", "en_marcha")][-5:]
        if not ps:
            return "No hay pendientes."
        out = ["ACTIVOS:" if act else "No hay pendientes activos."]
        out += [f"- {p['id']} [{p['estado']}] cuando {p['tipo']}={p['valor']} → {p['accion'][:120]} "
                f"(caduca {p['caduca'][5:16].replace('T', ' ')})" for p in act]
        if rec:
            out.append("RECIENTES:")
            out += [f"- {p['id']} [{p['estado']}] {p['accion'][:80]} · {p.get('resultado', '')[:120]}" for p in rec]
        return "\n".join(out)
    if a == "cancelar":
        i = (args.get("id") or "").strip()
        p = DIR / f"{i}.json"
        if not re.fullmatch(r"p-\d{8}-\d{4}-[0-9a-f]{4}", i) or not p.exists():
            return _err("id no válido (míralo con lista)")
        d = json.loads(p.read_text())
        if d["estado"] != "activo":
            return _err(f"ese pendiente está '{d['estado']}'")
        d["estado"] = "cancelado"
        _guardar(d)
        return f"Pendiente {i} cancelado."
    if a != "crear":
        return _err("acción desconocida")
    tipo = args.get("condicion_tipo")
    valor = (args.get("condicion_valor") or "").strip()
    accion = (args.get("accion") or "").strip()
    if tipo not in TIPOS:
        return _err("condicion_tipo no válido")
    if not valor or len(valor) > 300 or not accion or len(accion) > 3000:
        return _err("faltan condicion_valor o accion (o son demasiado largos)")
    if tipo == "hora":
        try:
            dt.datetime.strptime(valor, "%Y-%m-%d %H:%M")
        except ValueError:
            return _err("para 'hora' el valor es 'AAAA-MM-DD HH:MM'")
    if tipo == "youtuber" and not (valor == "ultimo" or re.fullmatch(r"\d{8}-\d{4}-[0-9a-f]{4}", valor)):
        return _err("para 'youtuber' el valor es el id del encargo o 'ultimo'")
    if tipo == "tarea" and not re.fullmatch(r"t_[0-9a-f]{6,16}", valor):
        return _err("para 'tarea' el valor es el id de la tarea (t_…)")
    if tipo == "archivo" and not valor.startswith("/"):
        return _err("para 'archivo' el valor es una ruta absoluta")
    ahora = dt.datetime.now().astimezone()
    horas = int(args.get("caduca_horas") or 24)
    if tipo == "hora":
        objetivo = dt.datetime.strptime(valor, "%Y-%m-%d %H:%M").astimezone()
        horas = max(horas, int((objetivo - ahora).total_seconds() // 3600) + 2)
    d = {"id": f"p-{ahora:%Y%m%d-%H%M}-{uuid.uuid4().hex[:4]}", "tipo": tipo, "valor": valor, "accion": accion,
         "contexto": (args.get("contexto") or "").strip()[:1500], "creado": ahora.isoformat(timespec="minutes"), "creado_ts": time.time(),
         "caduca": (ahora + dt.timedelta(hours=horas)).isoformat(timespec="minutes"), "estado": "activo",
         "via": str(kw.get("platform") or ""), "inicial": None}
    _guardar(d)
    return (f"Pendiente {d['id']} creado: cuando {TIPOS[tipo].split(' (')[0]} ({valor}) → {accion[:160]}. "
            f"Lo vigilo cada minuto; caduca en {horas} h. Cuando se cumpla me despertaré, lo haré y a Tony le "
            "llegará por Telegram lo que haya hecho.")


def register(ctx):
    ctx.register_tool(name="pendiente", toolset="pendientes", schema=SCHEMA, handler=handle, emoji="⏳")
