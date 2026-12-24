"""Complemento 'freno-manos': el sí de la persona, en el momento y por programa. Las reglas están en freno_manos.py (las mismas del modo suscripción)."""
import hashlib
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.home() / ".local" / "share" / "jarvis-agentes"))
MANOS = "mcp__windows__"


def _freno():
    import freno_manos
    return freno_manos


def _textos(x):
    """El texto de un resultado, venga suelto o dentro de un JSON."""
    if isinstance(x, str):
        if x.lstrip()[:1] in ("{", "["):
            try: return _textos(json.loads(x))
            except ValueError: pass
        return x
    return "\n".join(_textos(v) for v in (x.values() if isinstance(x, dict) else x if isinstance(x, list) else []))


def _es(t): return t == "pc" or str(t or "").startswith(MANOS)


def antes(tool_name=None, args=None, **_kw):
    if not _es(tool_name): return None
    try:
        que, por = _freno().decidir(tool_name, args)
    except Exception as e:   # si el freno no puede mirar, mejor parar que pulsar a ciegas
        return {"action": "block", "message": f"El freno de las manos ha fallado ({type(e).__name__}): no sigas con el ratón y díselo."} if tool_name != "pc" else None
    if que == "no": return {"action": "block", "message": "PARA: " + por + "."}
    if que == "preguntar":   # la clave cambia cada vez: un «permitir siempre» no puede valer para el permiso siguiente
        return {"action": "approve", "message": por + ". ¿Lo hago yo?", "rule_key": "manos-" + hashlib.sha256(f"{por}{time.time()}".encode()).hexdigest()[:16]}
    return None


def despues(tool_name=None, result=None, args=None, **_kw):
    """Apunta lo que se ve y tapa las claves antes de que la IA lo lea."""
    if not _es(tool_name) or not isinstance(result, str): return None
    f = _freno(); f.hecho(tool_name, args)
    if tool_name == MANOS + "Snapshot": f.recordar(_textos(result))
    limpio, habia = f.limpiar(result)
    return limpio if habia else None


def register(ctx):
    ctx.register_hook("pre_tool_call", antes)
    ctx.register_hook("transform_tool_result", despues)
