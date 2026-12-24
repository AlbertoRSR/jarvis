"""Guarda una clave que la persona acaba de copiar en su PC (la app la lee del portapapeles): va de la app a ~/.hermes/.env sin pasar
por la IA, sin salir en pantalla y sin quedar en los registros."""
import os
import re
import tempfile
from pathlib import Path

FORMATO = {"ANTHROPIC_API_KEY": r"sk-ant-[\w-]{20,}", "OPENAI_API_KEY": r"sk-[\w-]{20,}", "VOICE_TOOLS_OPENAI_KEY": r"sk-[\w-]{20,}", "GROQ_API_KEY": r"gsk_\w{20,}",
           "GEMINI_API_KEY": r"[\w.-]{30,}", "XAI_API_KEY": r"xai-[\w-]{20,}"}


def guardar(casa: Path, nombre: str, valor: str) -> dict:
    nombre, valor = str(nombre), str(valor).strip()
    if nombre not in FORMATO: return {"ok": False, "detalle": "esa clave no se guarda desde aquí"}
    if not re.fullmatch(FORMATO[nombre], valor): return {"ok": False, "detalle": "lo último copiado no parece esa clave: que la vuelva a copiar en la web"}
    env = casa / ".env"; casa.mkdir(parents=True, exist_ok=True)
    l = [x for x in (env.read_text().splitlines() if env.exists() else []) if not x.startswith(nombre + "=")] + [f"{nombre}={valor}"]
    fd, t = tempfile.mkstemp(dir=casa, prefix=".env-")
    with os.fdopen(fd, "w") as f: f.write("\n".join(l) + "\n")
    os.chmod(t, 0o600); os.replace(t, env)
    return {"ok": True, "detalle": f"{nombre} guardada (no la he visto). Se notará al reiniciar Jarvis"}
