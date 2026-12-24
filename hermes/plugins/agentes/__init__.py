"""Complemento 'agentes': la herramienta con la que Jarvis crea agentes para Tony y habla con ellos.

Solo traduce la petición a órdenes de ~/.local/share/jarvis-agentes/agentes.py (acciones cerradas, sin comandos libres).
"""
import json
import subprocess
import sys
from pathlib import Path

PROG = Path.home() / ".local" / "share" / "jarvis-agentes" / "agentes.py"

SCHEMA = {
    "name": "agentes",
    "description": (
        "Crea y lleva agentes de IA propios de Tony: cada uno tiene su carpeta, sus instrucciones, su memoria y su conversación, y trabaja "
        "aparte con la suscripción que él o ella tenga (Claude Code, Codex o Gemini CLI). Sirve para un trabajo continuo que pide criterio "
        "(facturas, seguimiento de clientes, un proyecto de programación…). Antes de crear uno, carga la skill `montar-una-ia`: muchas veces "
        "basta con una rutina o un programa. Crear un agente, ampliar sus permisos o ponerle horario necesita el sí de Tony, porque gasta su suscripción."),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": ["listar", "crear", "cambiar", "enviar", "leer", "parar", "horario", "motor", "programador", "encender"],
                       "description": "motor: elige la empresa por defecto para agentes, taller y periódico. programador: crea el agente que mantiene a Jarvis (arregla fallos, cambia su configuración, le añade funciones). encender: deja un agente siempre abierto como chat en la app de Claude (Claude Code con suscripción); parar lo cierra. El programador ya nace encendido."},
            "nombre": {"type": "string", "description": "Nombre corto en minúsculas y guiones, p. ej. «facturas»."},
            "para": {"type": "string", "description": "crear: de qué se encarga, con las palabras y los datos del caso."},
            "instrucciones": {"type": "string", "description": "crear: reglas de ese trabajo (se añaden a las generales). cambiar: el AGENTS.md entero nuevo."},
            "motor": {"type": "string", "enum": ["claude", "codex", "gemini"], "description": "Por defecto, el que Tony tenga elegido."},
            "permiso": {"type": "string", "enum": ["leer", "editar", "programas"],
                        "description": "leer: solo mirar su carpeta. editar (por defecto): escribir archivos en ella. programas: además ejecutar programas, con las protecciones del motor."},
            "red": {"type": "boolean", "description": "Que pueda consultar internet. Por defecto no."},
            "ordenes": {"type": "array", "items": {"type": "string"}, "description": "Con permiso programas: comienzos de órdenes permitidas, p. ej. «python3 programas/leer.py». En Gemini son las únicas que puede ejecutar."},
            "carpetas": {"type": "array", "items": {"type": "string"}, "description": "Otras carpetas concretas que necesita (p. ej. donde llegan las facturas)."},
            "mensaje": {"type": "string", "description": "enviar u horario: lo que se le dice."},
            "esperar_s": {"type": "integer", "description": "enviar: segundos que esperas la respuesta (0-90, por defecto 45). Si tarda más, llega por Telegram."},
            "cuando": {"type": "string", "description": "horario: formato OnCalendar («*-*-* 21:00:00», «Mon *-*-* 09:00:00») o «quitar»."},
        },
        "required": ["accion"], "additionalProperties": False,
    },
}


def agentes(args=None, **_kw):
    a = args or {}; ac = a.get("accion"); n = str(a.get("nombre") or "")
    if ac == "motor":
        if a.get("motor") not in ("claude", "codex", "gemini"): return "ERROR: di qué motor: claude, codex o gemini"
        sys.path.insert(0, str(PROG.parent))
        import motores
        motores.guardar_config({"agentes": a["motor"]})
        return json.dumps({"motor_por_defecto": a["motor"], "instalado": bool(motores.programa(a["motor"]))}, ensure_ascii=False)
    orden, entrada, espera = [sys.executable, str(PROG), str(ac)], None, 60
    if ac == "programador":
        espera = 150
        if a.get("motor"): orden.append(f"--motor={a['motor']}")
    elif ac != "listar":
        if not n or n.startswith("-"): return "ERROR: falta el nombre del agente"
        orden.append(n)
    if ac in ("crear", "cambiar"):
        for k in ("para", "motor", "permiso"):
            if a.get(k): orden.append(f"--{k}={a[k]}")
        if a.get("red") is not None: orden.append("--red" if a["red"] else "--no-red")
        for o in a.get("ordenes") or []: orden.append(f"--orden={o}")
        for d in a.get("carpetas") or []: orden.append(f"--carpeta-extra={d}")
        if a.get("instrucciones"): orden.append("--instrucciones=-"); entrada = str(a["instrucciones"])
    elif ac == "encender": espera = 150
    elif ac == "enviar":
        s = max(0, min(int(a["esperar_s"] if a.get("esperar_s") is not None else 45), 90)); espera = s + 120
        orden += [f"--esperar={s}", "--", str(a.get("mensaje") or "")]
    elif ac == "horario":
        orden += ["--", str(a.get("cuando") or ""), str(a.get("mensaje") or "")]
    elif ac not in ("listar", "leer", "parar", "programador", "encender"):
        return "ERROR: acción desconocida"
    try:
        p = subprocess.run(orden, input=entrada, capture_output=True, text=True, timeout=espera)
    except subprocess.TimeoutExpired:
        return "ERROR: el programa de agentes no ha contestado a tiempo"
    return p.stdout.strip() if p.returncode == 0 else (p.stderr.strip()[-600:] or "ERROR: fallo desconocido")


def register(ctx):
    ctx.register_tool(name="agentes", toolset="agentes", schema=SCHEMA, handler=agentes, emoji="🤖")
