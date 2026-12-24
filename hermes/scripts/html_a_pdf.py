#!/home/usuario/.local/share/html-pdf/venv/bin/python
"""HTML → PDF + imágenes de cada página (sin IA). Lo usa la herramienta `html_a_pdf` del diseñador, que no tiene
terminal (23/11/2026). Pasos fijos: chromium sin ventana imprime el HTML a PDF; pypdfium2 saca un PNG por página
para que el diseñador lo revise con `vision`. Solo trabaja dentro de ~/proyectos/.
Uso: html_a_pdf.py <html> <pdf> [dpi]   → imprime JSON.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

PROYECTOS = (Path.home() / "proyectos").resolve()
# 24/12/2026: en el servidor no hay snap; se usa el chromium de Playwright (el más nuevo), el mismo que el periódico
CHROMIUM = next((str(p) for p in sorted((Path.home() / ".cache/ms-playwright").glob("chromium-*/chrome-linux64/chrome"), reverse=True)),
                shutil.which("chromium") or "/snap/bin/chromium")


def dentro(p):
    p = Path(p).expanduser().resolve()
    if p != PROYECTOS and PROYECTOS not in p.parents:
        raise ValueError(f"solo se permiten rutas dentro de {PROYECTOS}: {p}")
    return p


def main(html, pdf, dpi=60):
    html, pdf = dentro(html), dentro(pdf)
    if html.suffix.lower() not in (".html", ".htm") or not html.is_file():
        raise ValueError(f"no existe el HTML: {html}")
    if pdf.suffix.lower() != ".pdf":
        raise ValueError("la salida debe acabar en .pdf")
    pdf.parent.mkdir(parents=True, exist_ok=True)
    tmp = pdf.with_suffix(".tmp.pdf")
    r = subprocess.run([CHROMIUM, "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                        "--virtual-time-budget=10000", f"--print-to-pdf={tmp}", html.as_uri()],
                       capture_output=True, text=True, timeout=180)
    if not tmp.exists() or tmp.stat().st_size == 0:
        raise RuntimeError("chromium no generó el PDF: " + (r.stderr or r.stdout)[-800:])
    tmp.replace(pdf)
    import pypdfium2 as pdfium
    carpeta = pdf.with_name(pdf.stem + "-paginas")
    shutil.rmtree(carpeta, ignore_errors=True)
    carpeta.mkdir()
    doc = pdfium.PdfDocument(str(pdf))
    imagenes = []
    for i in range(len(doc)):
        ruta = carpeta / f"pagina-{i + 1:02d}.png"
        doc[i].render(scale=dpi / 72).to_pil().save(ruta)
        imagenes.append(str(ruta))
    ancho, alto = doc[0].get_size() if len(doc) else (0, 0)
    return {"ok": True, "pdf": str(pdf), "paginas": len(doc), "kb": pdf.stat().st_size // 1024,
            "tamano_pagina_mm": [round(ancho / 72 * 25.4), round(alto / 72 * 25.4)], "imagenes": imagenes}


if __name__ == "__main__":
    try:
        print(json.dumps(main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 60), ensure_ascii=False))
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
