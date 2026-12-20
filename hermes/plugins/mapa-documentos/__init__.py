"""Complemento 'mapa-documentos': Jarvis busca en el mapa de documentos y lo enseña en la app del PC.

Lee el índice que mantiene el puente de la app (~/.cache/jarvis-docs/indice.json; nunca tiene secretos) y deja
órdenes en ~/.cache/jarvis-docs/comandos-app.jsonl, que la app recoge cada 2 s. No lee ni toca archivos.
"""
import json
import time
from pathlib import Path

BASE = Path.home() / ".cache" / "jarvis-docs"
INDICE, COMANDOS, LATIDO = BASE / "indice.json", BASE / "comandos-app.jsonl", BASE / "app-latido"
CHATS = ["programador", "proyecto"]  # los de programas/sesiones-claude/sesiones.py


# Frases de ejemplo para la pestaña «Qué sé hacer» de la app (0.9.18).
EJEMPLOS = {"mapa_documentos": ["Enséñame en el mapa el informe del presupuesto", "Abre el mapa de documentos", "Ábreme la ventana de chats"]}

SCHEMA = {
    "name": "mapa_documentos",
    "description": (
        "El mapa de documentos de TODOS los proyectos de Tony (los de PROYECTOS en hud/server/documentos.py), que él ve en su PC como burbujas en 3D dentro de la app Jarvis HUD. Úsalo cuando "
        "quiera VER o encontrar archivos («enséñame los archivos de MiProyecto», «llévame al plan del proyecto», «¿dónde "
        "está el SOUL?», «abre el mapa»), o ver sus chats de Claude Code en pantalla. Acciones:\n"
        "- buscar: busca por nombre (q) y devuelve ids y dónde están. No mueve nada.\n"
        "- resumen: qué hay en un proyecto o carpeta (id; sin id, todos los proyectos), con cuántos archivos.\n"
        "- mostrar: abre el mapa en el PC y vuela con animación hasta ese proyecto, carpeta o archivo (id; búscalo antes "
        "si no lo sabes). Para un proyecto entero usa su id corto (p. ej. «proyecto»).\n"
        "- inicio: abre el mapa en la vista general.\n"
        "- abrir_chats: abre en el PC la ventana de los chats de Claude Code (opcional chat).\n"
        "Solo funciona si la app está abierta en el PC: si devuelve que no lo está, díselo. Tú no ves la pantalla: "
        "cuéntale en una frase adónde le llevas. Si devuelve ERROR, díselo tal cual."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": ["buscar", "resumen", "mostrar", "inicio", "abrir_chats"]},
            "q": {"type": "string", "description": "buscar: parte del nombre del archivo o carpeta."},
            "id": {"type": "string", "description": "resumen, mostrar: id del nodo (de buscar o resumen), p. ej. «proyecto» o «proyecto:r0/PLAN.md»."},
            "texto": {"type": "string", "description": "mostrar, inicio: frase corta que verá Tony en el mapa (p. ej. «Estos son los archivos de MiProyecto»)."},
            "chat": {"type": "string", "enum": CHATS, "description": "abrir_chats: qué chat abrir (opcional)."},
        },
        "required": ["accion"],
        "additionalProperties": False,
    },
}


def _indice():
    try:
        return json.loads(INDICE.read_text())["nodos"]
    except (OSError, ValueError, KeyError):
        return None


def _donde(nodos, n):
    partes, p = [], nodos.get(n.get("padre") or "")
    while p and p.get("id") != "raiz":
        partes.insert(0, p.get("nombre", "")); p = nodos.get(p.get("padre") or "")
    return " › ".join(partes)


def _app_abierta():
    try:
        return time.time() - float(LATIDO.read_text()) < 15
    except (OSError, ValueError):
        return False


def _orden(c):
    BASE.mkdir(parents=True, exist_ok=True)
    with open(COMANDOS, "a") as f:
        f.write(json.dumps({**c, "t": time.time()}, ensure_ascii=False) + "\n")


def handle(args, **_kw):
    args = args or {}
    accion = args.get("accion")
    if accion in ("mostrar", "inicio", "abrir_chats") and not _app_abierta():
        return "ERROR: la app Jarvis HUD no está abierta (o no está conectada) en el PC de Tony ahora mismo."
    if accion == "abrir_chats":
        chat = args.get("chat") if args.get("chat") in CHATS else None
        _orden({"tipo": "chats", "chat": chat}); return json.dumps({"ok": True, "abierto": chat or "lista de chats"})
    if accion == "inicio":
        _orden({"tipo": "mapa", "accion": "inicio", "texto": str(args.get("texto") or "")[:140]}); return json.dumps({"ok": True})
    nodos = _indice()
    if nodos is None:
        return "ERROR: el índice del mapa aún no está hecho (lo hace el puente de la app al arrancar)."
    if accion == "buscar":
        q = str(args.get("q") or "").strip().lower()
        if len(q) < 2:
            return "ERROR: búsqueda demasiado corta"
        res = [n for n in nodos.values() if q in n.get("nombre", "").lower() and n.get("id") != "raiz"]
        res.sort(key=lambda n: (not n.get("proyecto"), not n.get("rama"), not n.get("dir"), len(n["id"])))
        return json.dumps({"total": len(res), "resultados": [{"id": n["id"], "nombre": n["nombre"], "carpeta": bool(n.get("dir")),
                           "archivos": n.get("n"), "donde": _donde(nodos, n)} for n in res[:25]]}, ensure_ascii=False)
    if accion == "resumen":
        nid = str(args.get("id") or "raiz")
        if nid not in nodos:
            return f"ERROR: no existe «{nid}» en el mapa"
        hijos = [n for n in nodos.values() if n.get("padre") == nid]
        hijos.sort(key=lambda n: (not n.get("dir"), -(n.get("n") or 0)))
        return json.dumps({"id": nid, "nombre": nodos[nid].get("nombre"), "archivos": nodos[nid].get("n"),
                           "contenido": [{"id": n["id"], "nombre": n["nombre"], "carpeta": bool(n.get("dir")), "archivos": n.get("n")} for n in hijos[:40]],
                           "hay_mas": max(0, len(hijos) - 40)}, ensure_ascii=False)
    if accion == "mostrar":
        nid = str(args.get("id") or "")
        if nid not in nodos:
            return f"ERROR: no existe «{nid}» en el mapa; búscalo antes con buscar"
        _orden({"tipo": "mapa", "accion": "ir", "id": nid, "texto": str(args.get("texto") or "")[:140]})
        return json.dumps({"ok": True, "mostrando": nodos[nid].get("nombre"), "donde": _donde(nodos, nodos[nid])}, ensure_ascii=False)
    return f"ERROR: acción desconocida: {accion!r}"


def register(ctx):
    ctx.register_tool(name="mapa_documentos", toolset="mapa-documentos", schema=SCHEMA, handler=handle, emoji="🗺️")
