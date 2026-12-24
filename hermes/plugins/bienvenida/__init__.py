"""Complemento 'bienvenida': la primera conversación, una sola vez y la misma por todas las vías.

El instalador deja ~/.hermes/propio/bienvenida-pendiente solo en instalaciones nuevas. Mientras exista, cada respuesta de
Jarvis a su dueño lleva delante el objetivo y lo que ya se sabe (perfil.json), así que da igual si empieza por Telegram y
sigue por voz. Al terminar se escribe el perfil en SOUL.md y la marca desaparece.
"""
import json
import os
import re
import time
from pathlib import Path

HOME = Path(os.environ.get("HERMES_HOME") or Path(__file__).resolve().parents[2])
PENDIENTE, PERFIL, SOUL = HOME / "propio" / "bienvenida-pendiente", HOME / "propio" / "perfil.json", HOME / "SOUL.md"
VIAS = {"telegram", "api_server", "cli", "tui"}   # las conversaciones con su dueño; ni tareas programadas ni subagentes
CAMPOS = {"nombre": "cómo se llama y cómo quiere que le llames", "trabajo": "a qué se dedica", "quita_tiempo": "qué le quita más tiempo",
          "idioma": "en qué idioma habláis", "intereses": "gustos y proyectos", "notas": "lo demás que ayude"}
INI, FIN = "<!-- perfil:inicio (lo escribe la herramienta `bienvenida`) -->", "<!-- perfil:fin -->"


def _perfil():
    try:
        return json.loads(PERFIL.read_text())
    except (OSError, ValueError):
        return {}


def _guardar(d):
    PERFIL.parent.mkdir(parents=True, exist_ok=True)
    t = PERFIL.with_suffix(".tmp"); t.write_text(json.dumps(d, ensure_ascii=False, indent=1)); t.replace(PERFIL)


def _al_soul(p):
    """Pone (o cambia) el bloque del perfil en SOUL.md. Hermes lo lee en la siguiente conversación."""
    if not SOUL.exists(): return
    una = lambda k: re.sub(r"\s+", " ", str(p.get(k) or "")).strip()
    l = [f"Tu dueño o dueña se llama {una('nombre') or 'Tony'}."]
    if una("nombre") and una("nombre") != "Tony": l.append(f"Donde tus instrucciones digan «Tony» es esa persona; háblale con el género que use.")
    if una("idioma"): l.append(f"Le hablas siempre en {una('idioma')} (manda sobre cualquier otro idioma que diga este archivo).")
    for k, t in (("trabajo", "Trabajo"), ("quita_tiempo", "Lo que más tiempo le quita"), ("intereses", "Le interesa"), ("notas", "Además")):
        if una(k): l.append(f"{t}: {una(k)}.".replace("..", "."))
    bloque = f"{INI}\n{' '.join(l)}\n{FIN}"
    s = SOUL.read_text()
    if INI in s and FIN in s: s = s[:s.index(INI)] + bloque + s[s.index(FIN) + len(FIN):]
    else:
        cab, sep, resto = s.partition("\n## ")
        s = cab.rstrip() + "\n\n" + bloque + "\n" + (sep + resto if sep else "")
    SOUL.write_text(s)


SCHEMA = {
    "name": "bienvenida",
    "description": ("Guarda lo que Tony te va contando de sí en la primera conversación y la da por terminada. Guarda cada dato en cuanto lo sepas: "
                    "si sigue por otra vía, no se lo vuelves a preguntar. También sirve más adelante para corregir su perfil."),
    "parameters": {"type": "object", "properties": {
        "accion": {"type": "string", "enum": ["ver", "guardar", "terminar", "borrar"], "description": "borrar: olvida lo que ha contado de sí (se queda solo el nombre). terminar: ya os conocéis y le has dado ideas (o ha preferido ir al grano)."},
        **{k: {"type": "string", "description": v} for k, v in CAMPOS.items()}}, "required": ["accion"], "additionalProperties": False}}


def bienvenida(args=None, **_kw):
    a = args or {}; p = _perfil()
    if a.get("accion") == "borrar":
        p = {k: v for k, v in p.items() if k in ("nombre", "bienvenida_hecha")}; _guardar(p); a = {"accion": "terminar"}
    nuevos = {k: str(a[k]).strip()[:1500] for k in CAMPOS if str(a.get(k) or "").strip()}
    if nuevos:
        p.update(nuevos); p["actualizado"] = time.strftime("%Y-%m-%d %H:%M"); _guardar(p)
    if a.get("accion") == "terminar":
        PENDIENTE.unlink(missing_ok=True)
        p["bienvenida_hecha"] = p.get("bienvenida_hecha") or time.strftime("%Y-%m-%d %H:%M"); _guardar(p)
    if nuevos or a.get("accion") == "terminar":
        try:
            _al_soul(p)
        except OSError as e:
            return f"ERROR: guardado en el perfil, pero no en SOUL.md: {e}"
    return json.dumps({"perfil": {k: p.get(k, "") for k in CAMPOS}, "primera_conversacion": "pendiente" if PENDIENTE.exists() else "hecha"}, ensure_ascii=False)


ORDEN = "jarvis-herramienta bienvenida '{\"accion\": \"%s\"…}'" if HOME.name == ".jarvis" else "`bienvenida %s`"   # sin Hermes se usa desde la terminal


def contexto(session_id=None, platform=None, parent_session_id=None, **_kw):
    try:
        if parent_session_id or str(platform or "").lower() not in VIAS or not PENDIENTE.exists(): return None
        p = _perfil(); sabes = {k: p[k] for k in CAMPOS if p.get(k)}
        return {"context": (
            "[Primera conversación PENDIENTE: esta persona acaba de instalarte y todavía no os conocéis. Carga la skill `primer-encuentro` si no lo "
            "has hecho en esta conversación y hazla tuya. Si viene con algo urgente o concreto, atiéndelo primero. Lo que ya sabes (no lo vuelvas a preguntar): "
            + (json.dumps(sabes, ensure_ascii=False) if sabes else "nada todavía")
            + ". Guarda cada dato con " + ORDEN % "guardar" + " y, cuando os conozcáis y le hayas dado ideas, " + ORDEN % "terminar" + ".]")}
    except Exception:   # nunca romper un turno por esto
        return None


def register(ctx):
    ctx.register_tool(name="bienvenida", toolset="bienvenida", schema=SCHEMA, handler=bienvenida, emoji="👋")
    ctx.register_hook("pre_llm_call", contexto)
