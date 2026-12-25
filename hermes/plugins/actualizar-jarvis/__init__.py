"""Complemento 'actualizar-jarvis': la versión de Jarvis, hablando con él. Todo el trabajo (firma, copia, vuelta atrás) es de actualizar.py."""
import json
import subprocess
import sys
from pathlib import Path

PROGRAMA = Path.home() / ".local/share/jarvis-actualizar/actualizar.py"
EJEMPLOS = {"actualizar_jarvis": ["¿Hay una versión nueva de Jarvis?", "¿Qué hay de nuevo?", "Actualízate", "Avísame antes de actualizarte", "Vuelve a la versión anterior", "Enséñame el informe del fallo"]}

SCHEMA = {
    "name": "actualizar_jarvis",
    "description": (
        "Tu propia versión: la del Jarvis de Tony, en el servidor. La app del PC se pone al día después, sola. Acciones:\n"
        "- estado: qué versión hay, si espera una nueva, qué trae, si te actualizas solo o avisas antes, y las «novedades» de la que ya tienes. Si pregunta qué hay de nuevo, cuéntaselo con tus palabras y sin tecnicismos.\n"
        "- buscar: mira ahora si hay una nueva.\n"
        "- instalar: solo cuando Tony diga que sí. Si la nueva necesita algo suyo («necesita»), cuéntaselo antes. Se hace cuando terminéis de hablar y avisa por Telegram.\n"
        "- modo (modo: solo | avisar): actualizarse solo, o preguntar cada vez.\n"
        "- volver: a la versión anterior, si la nueva no le va bien.\n"
        "- informe: el último fallo (al actualizar, o la app que se cerró mal), sin datos personales, y un enlace para contárselo a quien hace Jarvis. Enséñaselo entero ANTES y dale el enlace solo si dice que sí; lo envía la persona, tú no."
    ),
    "parameters": {"type": "object", "properties": {
        "accion": {"type": "string", "enum": ["estado", "buscar", "instalar", "modo", "volver", "informe"]},
        "modo": {"type": "string", "enum": ["solo", "avisar"]}}, "required": ["accion"], "additionalProperties": False},
}


def handle(args, **_kw):
    if not PROGRAMA.exists(): return "ERROR: aquí no está instalado el actualizador; se pone con ./instalar.sh --actualizar"
    try: p = subprocess.run([sys.executable, "-I", str(PROGRAMA), "pedir", json.dumps(args or {})], capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired: return "ERROR: GitHub no contesta; prueba más tarde"
    return p.stdout.strip() or "ERROR: " + p.stderr.strip()[-200:]


def register(ctx):
    ctx.register_tool(name="actualizar_jarvis", toolset="actualizar-jarvis", schema=SCHEMA, handler=handle, emoji="⬆️")
