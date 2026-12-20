"""Complemento 'html-pdf' (23/11/2026): el diseñador no tiene terminal y no podía convertir su HTML en PDF ni verlo.
Esta herramienta llama a ~/.hermes/scripts/html_a_pdf.py (chromium + pypdfium2, sin IA), solo dentro de ~/proyectos/."""
import json
import subprocess
from pathlib import Path

SCRIPT = Path.home() / ".hermes/scripts/html_a_pdf.py"

SCHEMA = {
    "name": "html_a_pdf",
    "description": (
        "Convierte tu HTML maquetado en PDF (como al imprimir con Chrome: respeta @page, A4, saltos de página) y "
        "devuelve una imagen PNG de cada página. Úsala SIEMPRE que la entrega sea un PDF y, después, mira las "
        "imágenes con la herramienta de visión para comprobar cómo queda de verdad (cortes de tablas, textos que se "
        "salen, páginas casi vacías, legibilidad). Si algo está mal, corrige el HTML y vuelve a generarlo. "
        "Solo rutas dentro de ~/proyectos/. Tarda unos 15-60 s."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "html": {"type": "string", "description": "Ruta absoluta del .html de origen (dentro de ~/proyectos/)."},
            "pdf": {"type": "string", "description": "Ruta absoluta del .pdf de salida (dentro de ~/proyectos/)."},
            "dpi": {"type": "integer", "minimum": 40, "maximum": 150,
                    "description": "Resolución de las imágenes de revisión (por defecto 60; 100 para ver letra pequeña)."},
        },
        "required": ["html", "pdf"],
    },
}


def handle(args, **kwargs):
    cmd = [str(SCRIPT), str(args.get("html", "")), str(args.get("pdf", "")), str(int(args.get("dpi") or 60))]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        salida = (r.stdout or "").strip().splitlines()
        return salida[-1] if salida else json.dumps({"ok": False, "error": (r.stderr or "sin salida")[-800:]})
    except subprocess.TimeoutExpired:
        return json.dumps({"ok": False, "error": "tardó más de 5 minutos"})


def register(ctx):
    ctx.register_tool(name="html_a_pdf", toolset="html-pdf", schema=SCHEMA, handler=handle, emoji="📄")
