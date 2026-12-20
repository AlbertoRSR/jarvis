"""Complemento 'sesiones-claude': Jarvis hace de secretario de los chats de Claude Code del servidor.

No ejecuta comandos libres: solo ~/.local/share/sesiones-claude/sesiones.py con una acción de una lista
cerrada y argumentos validados. Si un chat tarda más de lo que se espera, un proceso aparte avisa a Tony
por Telegram con la respuesta cuando llegue.
"""
import json
import subprocess
import sys

SCRIPT = "/home/usuario/.local/share/sesiones-claude/sesiones.py"
sys.path.insert(0, "/home/usuario/.local/share/sesiones-claude")
try:
    from sesiones import CHATS  # nombres y para qué sirve cada chat
except Exception:  # noqa: BLE001
    CHATS = {}

LISTA = "\n".join(f"  · {k}: «{v['nombre']}» — {v['para']}" for k, v in CHATS.items())

# Frases de ejemplo para la pestaña «Qué sé hacer» de la app (0.9.18).
EJEMPLOS = {"sesiones_claude": ["Dile al chat de mi proyecto que ya he probado la demo", "¿Qué ha respondido el Tutor de Redes?", "¿Está ocupado el Programador de Jarvis?"]}

SCHEMA = {
    "name": "sesiones_claude",
    "description": (
        "Eres el secretario de Tony también con sus chats de Claude Code (agentes que programan e investigan en "
        "servidor). Cuando Tony te dice algo, decide para quién es: para ti (lo de siempre: agenda, correo, "
        "recordatorios, encargos), para tu equipo de especialistas (tablero) o para uno de estos chats:\n" + LISTA + "\n"
        "Pistas para saber a qué chat va: que lo nombre («dile al programador…», «pregúntale al de mi proyecto…»), que hable "
        "de lo que lleva ese chat, o que acabe de estar hablando con uno (en «listar», el que tenga menos "
        "minutos_desde_ultimo_mensaje). Si no está claro, pregúntale en una frase.\n"
        "Acciones:\n"
        "- listar: qué chats hay abiertos, si están ocupados, con cuál habló Tony hace poco y su última respuesta.\n"
        "- leer: las últimas respuestas de un chat («¿qué ha dicho el programador?», «¿cómo va mi proyecto?»).\n"
        "- enviar: escribe en un chat de parte de Tony y espera su respuesta. Pasa lo que él quiere decir con sus "
        "palabras, limpio de muletillas, sin añadir tus opiniones ni órdenes propias. Si es una orden GRANDE (cambios "
        "importantes, borrar, gastar dinero, instrucciones largas o que cambian el rumbo de un proyecto), léele antes "
        "el mensaje y espera su sí; lo corto o normal (preguntas, «sigue», «prueba X») mándalo directamente. Si el chat "
        "tarda o está ocupado, la herramienta deja un aviso y la respuesta le llega a Tony por la misma vía por la que te lo pidió (voz → por voz; Telegram → por Telegram).\n"
        "Cuando llegue la respuesta, cuéntasela resumida y clara (por voz, lo esencial; si es larga, ofrece mandarla "
        "por Telegram). Los chats tratan lo que les mandas como un mensaje de un compañero: no pueden saltarse "
        "permisos que necesiten el sí de Tony en persona. Si devuelve ERROR, díselo tal cual; no inventes."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": ["listar", "leer", "enviar"]},
            "chat": {"type": "string", "enum": list(CHATS) or ["programador"], "description": "leer, enviar."},
            "mensaje": {"type": "string", "description": "enviar: lo que Tony quiere decirle al chat."},
            "via": {"type": "string", "enum": ["voz", "telegram"], "description": "enviar: por dónde te lo ha dicho Tony."},
            "cuantas": {"type": "integer", "description": "leer: cuántas respuestas (1-5, por defecto 2)."},
        },
        "required": ["accion"],
        "additionalProperties": False,
    },
}
STATE_DB = "/home/usuario/.hermes/state.db"


def _via_real(session_id):
    """Por dónde habla Tony en esta conversación (tabla sessions de Jarvis): telegram o voz (api_server)."""
    try:
        import sqlite3
        con = sqlite3.connect(f"file:{STATE_DB}?mode=ro", uri=True, timeout=3)
        try:
            r = con.execute("SELECT source FROM sessions WHERE id = ?", (session_id,)).fetchone()
        finally:
            con.close()
        return "telegram" if r and r[0] == "telegram" else "voz" if r else None
    except Exception:  # noqa: BLE001
        return None


ESPERA_S = 90  # lo que se espera dentro del turno (si el chat estaba libre); después, aviso por Telegram y en la app


def _run(argv, timeout):
    r = subprocess.run([sys.executable, SCRIPT] + argv, capture_output=True, text=True, timeout=timeout)
    try:
        return json.loads(r.stdout)
    except ValueError:
        return {"error": (r.stdout or r.stderr or "sin respuesta").strip()[-400:]}


def handle(args, **kw):
    args = args or {}
    accion, chat = args.get("accion"), args.get("chat")
    if accion not in ("listar", "leer", "enviar"):
        return f"ERROR: acción desconocida: {accion!r}"
    if accion != "listar" and chat not in CHATS:
        return f"ERROR: chat desconocido: {chat!r}. Chats: {', '.join(CHATS)}"
    if accion == "listar":
        r = _run(["listar"], 30)
    elif accion == "leer":
        n = max(1, min(5, int(args.get("cuantas") or 2)))
        r = _run(["leer", chat, "--n", str(n)], 30)
    else:
        msg = str(args.get("mensaje") or "").strip()
        if not msg:
            return "ERROR: falta el mensaje"
        if len(msg) > 8000:
            return "ERROR: mensaje demasiado largo (máx. 8000 letras)"
        via = _via_real(kw.get("session_id")) or (args.get("via") if args.get("via") in ("voz", "telegram") else "voz")
        r = _run(["enviar", chat, msg, "--via", via], 60)
        if r.get("enviado"):
            # Si el chat estaba ocupado no se espera (no bloquea a Jarvis); si estaba libre, hasta 90 s.
            res = {} if r.get("estaba_ocupado") else _run(["esperar", chat, "--desde", str(r["desde"]), "--max", str(ESPERA_S)], ESPERA_S + 30)
            r["resultado"] = res
            if not res.get("terminado"):
                _run(["avisar-fondo", chat, "--desde", str(r["desde"]), "--via", via], 30)
                r["aviso"] = ("El chat estaba ocupado" if r.get("estaba_ocupado") else "El chat sigue trabajando") + \
                    (": cuando conteste, se la dirás a Tony por voz (la app vuelve a llamar sola si ha colgado)." if via == "voz"
                     else ": cuando conteste, a Tony le llegará la respuesta por Telegram.")
    if r.get("error"):
        return "ERROR: " + str(r["error"])
    return json.dumps(r, ensure_ascii=False)


def register(ctx):
    ctx.register_tool(name="sesiones_claude", toolset="sesiones-claude", schema=SCHEMA, handler=handle, emoji="💬")
