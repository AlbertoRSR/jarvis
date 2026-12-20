"""Complemento 'mauricio': tool `diario` = importador y diario de operaciones (sin IA, sin comandos libres)."""
import os
import re
import subprocess

SCRIPT = "/home/usuario/.local/bin/mauricio"
OP_ID = re.compile(r"^(?!.*\.\.)[A-Za-z0-9/.=\-]{1,24}-\d{8}T\d{4}(-\d{2,4})?$")  # -SS si dos aperturas en el mismo minuto
SIMBOLO = re.compile(r"^[A-Za-z0-9/.=\-]{1,20}$")
FASES = ("entrada", "salida", "ajuste", "toda", "plan")
RAICES_PDF = ("/home/usuario/.hermes/", "/home/usuario/proyectos/trading/mauricio/pdf/")

SCHEMA = {
    "name": "diario",
    "description": (
        "Diario de operaciones de Tony en Quantfury (datos reales; no inventes nada que no salga de aquí). comando: "
        "'importar' (ruta del PDF de Quantfury que te ha mandado: añade SOLO lo nuevo y dice qué falta por explicar); "
        "'pendientes' (qué falta por explicar); "
        "'explicar' (guarda lo que cuenta Tony, con sus palabras: op_id, fase, texto). Fases: entrada; salida (cierre total); "
        "ajuste (un añadido o una reducción parcial: pon 'movimiento' = su nº en 'ver'); toda (vale para la operación entera, "
        "p. ej. 'fue emocional'); plan (su plan, reglas o condiciones: stop, objetivo, qué hará si pasa X). "
        "corrige=true sustituye lo guardado antes en esa fase (si lo apuntaste mal o Tony lo rectifica); "
        "'nota' (lo mismo cuando la operación aún no está en el PDF: simbolo, fase, texto; se une sola al importar); "
        "'operaciones' (recientes, con resultado y si coinciden con una idea del economista); 'posiciones' (abiertas); "
        "'ver' (detalle de una operación); 'estado-pdf' (cuándo se importó el último PDF)."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "comando": {"type": "string", "enum": ["importar", "pendientes", "explicar", "nota", "operaciones", "posiciones", "ver", "estado-pdf"]},
            "ruta_pdf": {"type": "string", "description": "Solo importar: ruta del PDF recibido."},
            "op_id": {"type": "string", "description": "explicar / ver: id como NVDA-20261105T1947."},
            "fase": {"type": "string", "enum": ["entrada", "salida", "ajuste", "toda", "plan"]},
            "movimiento": {"type": "integer", "minimum": 1, "maximum": 500, "description": "Solo explicar con fase ajuste: nº del movimiento en 'ver'."},
            "corrige": {"type": "boolean", "description": "Solo explicar: sustituye lo guardado antes en esa fase."},
            "simbolo": {"type": "string", "description": "Solo nota: BTC, NVDA, ETH…"},
            "texto": {"type": "string", "description": "explicar / nota: el motivo con las palabras de Tony."},
            "dias": {"type": "integer", "minimum": 1, "maximum": 365},
        },
        "required": ["comando"],
        "additionalProperties": False,
    },
}


def _err(m):
    return f"ERROR: {m}"


def handle_diario(args, **_kw):
    a = args or {}
    c = a.get("comando")
    argv = [SCRIPT, c]
    if c == "importar":
        r = os.path.realpath(str(a.get("ruta_pdf") or ""))
        if not r.lower().endswith(".pdf") or not r.startswith(RAICES_PDF) or not os.path.isfile(r):
            return _err("ruta de PDF no válida (debe ser el PDF recibido de Quantfury)")
        argv.append(r)
    elif c in ("explicar", "ver"):
        op = str(a.get("op_id") or "")
        if not OP_ID.match(op):
            return _err("op_id no válido; mira 'pendientes' u 'operaciones'")
        argv.append(op)
        if c == "explicar":
            if a.get("fase") not in FASES or not str(a.get("texto") or "").strip():
                return _err("explicar necesita fase (entrada|salida|ajuste|toda|plan) y texto")
            argv += ["--fase", a["fase"], "--texto", str(a["texto"])[:4000]]
            if a.get("movimiento") is not None:
                argv += ["--mov", str(int(a["movimiento"]))]
            if a.get("corrige") is True:
                argv.append("--corrige")
    elif c == "nota":
        s = str(a.get("simbolo") or "")
        if not SIMBOLO.match(s) or a.get("fase") not in FASES or not str(a.get("texto") or "").strip():
            return _err("nota necesita simbolo, fase (entrada|salida|ajuste|toda|plan) y texto")
        argv += ["--simbolo", s, "--fase", a["fase"], "--texto", str(a["texto"])[:4000]]
    elif c == "operaciones":
        argv += ["--dias", str(int(a.get("dias") or 7))]
    elif c not in ("pendientes", "posiciones", "estado-pdf"):
        return _err(f"comando desconocido: {c!r}")
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return _err("el diario tardó demasiado")
    return ((r.stdout or "").strip() or (r.stderr or "").strip()[-500:] or _err("sin respuesta"))[:20000]


def avisos_recientes(**_kw):
    """Los avisos de alertas los manda un programa (no pasan por tu conversación): para que sepas qué le llegó a
    Tony, cada turno se te recuerdan los de las últimas 48 h."""
    import datetime as _dt
    import json as _json
    import time as _time
    try:
        al = _json.load(open("/home/usuario/proyectos/trading/datos/alertas.json"))
    except (OSError, ValueError):
        return None
    hace = _time.time() - 48 * 3600
    rec = [a for a in al if a.get("perfil") == "mauricio" and a.get("estado") == "cumplida" and a.get("disparada_ts", 0) > hace]
    if not rec:
        return None
    hora = lambda ts: _dt.datetime.fromtimestamp(ts).strftime("%d/%m %H:%M")
    lineas = [f"- {a['id']} {a['simbolo']} {a['dato']}{a.get('periodo', '')} {a['marco']} {a['cond']} {a['nivel']:g}: "
              f"se cumplió {hora(a['disparada_ts'])} ({a.get('detalle', '')}); "
              + (f"avisado a Tony {hora(a['enviada_ts'])}" if a.get("enviada_ts") else "aviso aún sin enviar (madrugada)")
              + (f"; su nota: {a['nota']}" if a.get("nota") else "") for a in rec]
    return {"context": "[Alertas de mercado cumplidas en las últimas 48 h (ya avisadas por tu bot; si Tony habla de ellas, "
                       "es esto):\n" + "\n".join(lineas) + "]"}


def register(ctx):
    ctx.register_tool(name="diario", toolset="mauricio", schema=SCHEMA, handler=handle_diario, emoji="📒")
    ctx.register_hook("pre_llm_call", avisos_recientes)
