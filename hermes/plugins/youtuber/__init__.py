"""Complemento 'youtuber': deja a Jarvis encargar y gestionar resúmenes de vídeos/listas de YouTube.

No ejecuta comandos libres: solo /home/usuario/.local/bin/youtuber con una acción de una lista
cerrada y argumentos validados (enlace de YouTube, hora, id de encargo).
"""
import re
import subprocess

SCRIPT = "/home/usuario/.local/bin/youtuber"
URL = re.compile(r"^https?://(www\.|m\.|music\.)?(youtube\.com|youtu\.be)/[\w\-./?=&%#:+]{1,300}$")
CUANDO = re.compile(r"^(noche|ahora|\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2} \d{1,2}:\d{2})$")
ID = re.compile(r"^\d{8}-\d{4}-[0-9a-f]{4}$")

ACCIONES = {
    "consultar": "Mira qué hay en un enlace (título, vídeos, duración) y lo que costaría y tardaría con cada opción "
                 "(NORMAL o POR LOTES), SIN encargar nada. Necesita url.",
    "encargar": "Encarga el resumen con la opción que haya elegido Tony. Necesita url y modo: 'normal' (precio "
                "completo; con cuando: 'ahora', 'noche' = de madrugada, 'HH:MM' o 'AAAA-MM-DD HH:MM') o 'lotes' "
                "(mitad de precio; empieza ya pero tarda más, normalmente 1-3 h, sin garantía: en el peor caso hasta unos 2 días; no lleva hora). "
                "El PDF llega solo por Telegram al terminar.",
    "cola": "Encargos pendientes o en marcha (con su id, hora y coste estimado) y los últimos terminados con su "
            "coste real. Para «¿cómo van mis vídeos?», «¿qué tengo pendiente?», «¿cuánto ha costado?», o para "
            "averiguar el id de un encargo antes de cambiarlo.",
    "cambiar_hora": "Cambia cuándo empieza un encargo que está en cola: «adelántalo», «hazlo ya», «mejor a las "
                    "18:00», «déjalo para la noche». Necesita id y cuando ('ahora' lo arranca al momento).",
    "cancelar": "Quita de la cola un encargo que aún no ha empezado: «cancela…», «ya no lo quiero». Necesita id.",
    "reintentar": "Vuelve a lanzar un encargo que falló, aprovechando lo ya hecho (no se paga dos veces). "
                  "Necesita id.",
    "reenviar": "Vuelve a mandar por Telegram el PDF de un resumen terminado: «mándamelo otra vez», «no me "
                "llegó el PDF». Necesita id (búscalo con historial).",
    "historial": "Lista de resúmenes ya terminados (fecha, título, coste, ruta del PDF). Para «¿qué resúmenes "
                 "tengo?», «el de la semana pasada», o para encontrar el id de uno.",
}

SCHEMA = {
    "name": "youtuber",
    "description": (
        "Resúmenes en PDF de vídeos o listas de YouTube: una guía de lectura (resumen breve de cada apartado), "
        "un resumen explicado (más corto: lo importante del vídeo bien explicado) y un resumen detallado, que llegan a Tony por Telegram. Gemini ve los vídeos y Claude redacta; "
        "cuesta dinero (~1,2 $ por hora de vídeo; la mitad por lotes) y a Tony le importa saber el coste y decidir cuándo. Es "
        "la ÚNICA forma de resumir vídeos: no intentes verlos tú. Hay dos opciones de precio: NORMAL (rápido, a la "
        "hora que elija) y POR LOTES (mitad de precio, pero tarda: normalmente 1-3 h, sin garantía, en el peor caso hasta unos 2 días; puede salir algo por encima de la mitad si hay que repetir trozos a precio normal). Antes de "
        "encargar, consulta y dale a Tony las dos opciones con su coste y tiempo, por la vía en la que te esté "
        "hablando, y deja que elija (y, si elige la normal, cuándo), salvo que ya lo haya dicho. Interpreta lo que "
        "pide y elige la acción:\n"
        + "\n".join(f"- {k}: {v}" for k, v in ACCIONES.items())
        + "\nSi una acción necesita un id que no sabes, consúltalo antes con cola o historial. Si devuelve "
          "ERROR, cuéntaselo a Tony tal cual; no inventes resultados."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": list(ACCIONES)},
            "url": {"type": "string", "description": "Enlace de YouTube (vídeo o lista): consultar, encargar."},
            "cuando": {"type": "string", "description": "noche | ahora | HH:MM | AAAA-MM-DD HH:MM: encargar (modo normal), cambiar_hora."},
            "modo": {"type": "string", "enum": ["normal", "lotes"], "description": "Para encargar: la opción que eligió Tony."},
            "id": {"type": "string", "description": "Id del encargo (p. ej. 20261108-2241-ad3a): cambiar_hora, "
                                                    "cancelar, reintentar, reenviar."},
        },
        "required": ["accion"],
        "additionalProperties": False,
    },
}


def _err(msg):
    return f"ERROR: {msg}"


def handle_youtuber(args, **_kw):
    args = args or {}
    accion = args.get("accion")
    if accion not in ACCIONES:
        return _err(f"acción desconocida: {accion!r}")
    argv = [SCRIPT, accion.replace("_", "-")]
    url = (args.get("url") or "").strip()
    cuando = (args.get("cuando") or "noche").strip().lower()
    tid = (args.get("id") or "").strip()
    if accion in ("consultar", "encargar"):
        if not URL.match(url):
            return _err("eso no parece un enlace de YouTube")
        argv.append(url)
    if accion in ("encargar", "cambiar_hora"):
        if not CUANDO.match(cuando):
            return _err("cuándo no válido: usa noche, ahora, HH:MM o AAAA-MM-DD HH:MM")
    if accion in ("cambiar_hora", "cancelar", "reintentar", "reenviar"):
        if not ID.match(tid):
            return _err("id de encargo no válido (míralo con cola o historial)")
        argv.append(tid)
    if accion in ("encargar", "cambiar_hora"):
        argv += ["--cuando", cuando]
    if accion == "encargar":
        modo = (args.get("modo") or "normal").strip().lower()
        if modo not in ("normal", "lotes"):
            return _err("modo no válido: normal o lotes")
        argv += ["--modo", modo]
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=300)
    except subprocess.TimeoutExpired:
        return _err("tardó demasiado en responder; inténtalo de nuevo")
    out = (r.stdout or "").strip()
    return out[:8000] or _err("el programa youtuber no respondió")


def register(ctx):
    ctx.register_tool(name="youtuber", toolset="youtuber", schema=SCHEMA, handler=handle_youtuber, emoji="📺")
