"""Complemento 'oficina': cambiar la oficina de la app hablando con Jarvis. Todo lo que se comprueba y se guarda está en ~/jarvis-hud/server/oficina_mia.py."""
import json
import subprocess
import sys
from pathlib import Path

PROGRAMA = Path.home() / "jarvis-hud" / "server" / "oficina_mia.py"
EJEMPLOS = {"oficina": ["Pon una planta en la sala de estar", "Haz una sala nueva para la tienda", "Quita la mosca de la oficina", "Ponle gafas al programador"]}

SCHEMA = {
    "name": "oficina",
    "description": (
        "La oficina de la app Jarvis HUD (en 3D y en 2D): cambiarla a gusto de Tony. Los agentes de verdad salen solos, con lo que hacen; aquí se les cambia el aspecto y el sitio. "
        "Los personajes que se añaden aquí son DECORATIVOS: no trabajan ni gastan. No los confundas nunca. Si pide «añade un agente que lleve las facturas», quiere a alguien que "
        "trabaje: ofrécele crearlo de verdad (con su sí, porque gasta; herramienta agentes) y, cuando exista, dale sitio aquí. Acciones:\n"
        "- ver: quién hay, salas, muebles con su número y si se puede deshacer.\n"
        "- persona (nombre; aspecto, sala, nombre_nuevo): cambia a alguien. Con decorativo=true y papel, añade un personaje decorativo. quitar_persona (nombre): solo decorativos.\n"
        "- sala (nombre; color, suelo, nombre_nuevo): crea una sala nueva o cambia una que haya. quitar_sala (nombre): solo las nuevas.\n"
        "- mueble (tipo, sala, sitio; color, giro, texto): pone un mueble o un cartel; con id, cambia uno. quitar_mueble (id).\n"
        "- mosca (si): la mosca de la oficina. deshacer: quita el último cambio. fabrica: la oficina como venía (también se puede deshacer).\n"
        "Haz el cambio y dilo en una frase. Si devuelve ERROR, corrígelo o cuéntaselo."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": ["ver", "persona", "quitar_persona", "sala", "quitar_sala", "mueble", "quitar_mueble", "mosca", "deshacer", "fabrica"]},
            "nombre": {"type": "string", "description": "De la persona o de la sala, como sale en «ver»."},
            "nombre_nuevo": {"type": "string"},
            "decorativo": {"type": "boolean", "description": "persona: true solo si quiere un personaje de adorno, que no trabaja."},
            "papel": {"type": "string", "description": "persona decorativa: qué hace de mentira («riega las plantas»)."},
            "aspecto": {"type": "object", "description": "Colores (#rrggbb o su nombre: rojo, azul oscuro, rubio…) y complementos.", "properties": {
                **{k: {"type": "string"} for k in ("ropa", "camisa", "pantalon", "pelo", "piel", "detalle")},
                "complementos": {"type": "array", "items": {"type": "string", "enum": ["gafas", "barba", "boina", "capucha", "bufanda", "corbata", "chaleco", "tirantes", "pelo largo"]}}}},
            "sala": {"type": "string", "description": "persona, mueble: en qué sala, por su nombre."},
            "intercambiar": {"type": "boolean", "description": "persona: true para cambiarle el sitio a quien esté en ese despacho."},
            "color": {"type": "string", "description": "sala: color del rótulo. mueble: su color."},
            "suelo": {"type": "string", "description": "sala: color del suelo."},
            "tipo": {"type": "string", "enum": ["mesa", "silla", "sofa", "sillon", "planta", "lampara", "estanteria", "pizarra", "alfombra", "cartel"]},
            "sitio": {"type": "string", "description": "mueble: fondo, centro, entrada, izquierda, derecha, o «fondo izquierda», «entrada derecha»… Si está ocupado, se pone al lado."},
            "giro": {"type": "integer", "enum": [0, 90, 180, 270]},
            "texto": {"type": "string", "description": "mueble cartel: lo que pone (hasta 40 letras)."},
            "id": {"type": "integer", "description": "mueble, quitar_mueble: su número en «ver»."},
            "si": {"type": "boolean", "description": "mosca: true la pone, false la quita."},
        },
        "required": ["accion"],
        "additionalProperties": False,
    },
}


def handle(args, **_kw):
    if not PROGRAMA.exists(): return "ERROR: la oficina va con la app Jarvis HUD, y aquí no está instalada."
    try: p = subprocess.run([sys.executable, "-I", str(PROGRAMA), "-"], input=json.dumps(args or {}), capture_output=True, text=True, timeout=20)
    except subprocess.TimeoutExpired: return "ERROR: la oficina no contesta; prueba otra vez"
    return p.stdout.strip() or "ERROR: la oficina ha fallado: " + p.stderr.strip()[-200:]


def register(ctx):
    ctx.register_tool(name="oficina", toolset="oficina", schema=SCHEMA, handler=handle, emoji="🏢")
