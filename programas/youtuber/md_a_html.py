"""Convierte el resumen y la guía (Markdown de Claude) en fragmentos HTML con clases fijas
para la plantilla del diseñador. Sin dependencias.

Uso: python3 md_a_html.py <resumen.md> <guia.md> <plantilla.html> <salida.html> [titulo] [subtitulo]

Contrato de clases (lo que la plantilla debe estilizar):
  section.guia / section.resumen         las dos partes del documento
  h1.doc-titulo                          título de cada parte
  h2.apartado  id="s-N"                  apartado del resumen (§N)
  h3.subapartado id="s-N-M"              subapartado (§N.M)
  h2.anexo                               Personas clave / Cronología / Glosario
  span.tiempo                            marca de tiempo [MM:SS]
  a.ref (href="#s-N-M")                  referencia "§N.M" (enlace al resumen)
  div.bloque-guia > p.bloque-titulo + p  cada entrada de la guía
  p.de-que-trata                         introducción de la guía
  div.aviso                              nota "⚠ Dato a verificar"
  span.pantalla                          marca "(en pantalla)"
  table / ul / ol / blockquote / strong / em   elementos normales
Marcadores en la plantilla: {{TITULO}} {{SUBTITULO}} {{GUIA}} {{RESUMEN}}
"""
import html, re, sys, pathlib


PREFIJO = ""  # p. ej. "v2-" para el vídeo 2 de una lista


def id_de(num):  # "3.2" -> "s-3-2" (con prefijo: "v2-s-3-2")
    return PREFIJO + "s-" + num.strip(".").replace(".", "-")


def en_linea(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    t = re.sub(r"\[(\d{1,2}:\d{2}(?::\d{2})?)\]", r'<span class="tiempo">\1</span>', t)
    t = re.sub(r"§(\d+(?:\.\d+)?)", lambda m: f'<a class="ref" href="#{id_de(m.group(1))}">§{m.group(1)}</a>', t)
    t = re.sub(r"\(en pantalla[^)]*\)", lambda m: f'<span class="pantalla">{m.group(0)[1:-1]}</span>', t)
    return t


def convertir(md, es_guia=False, prefijo="", quitar_h1=False):
    global PREFIJO
    PREFIJO = prefijo
    out, lineas, i = [], md.splitlines(), 0
    parrafo = []

    def cerrar_parrafo():
        if parrafo:
            txt = " ".join(parrafo)
            if txt.lstrip("*").startswith("De qué trata"):
                out.append(f'<p class="de-que-trata">{en_linea(txt)}</p>')
            elif "⚠" in txt:
                out.append(f'<div class="aviso">{en_linea(txt)}</div>')
            else:
                out.append(f"<p>{en_linea(txt)}</p>")
            parrafo.clear()

    while i < len(lineas):
        l = lineas[i].rstrip()
        if not l.strip() or l.strip() in ("---", "***"):
            cerrar_parrafo(); i += 1; continue
        m = re.match(r"^(#{1,4})\s+(.*)", l)
        if m:
            cerrar_parrafo()
            nivel, txt = len(m.group(1)), m.group(2)
            num = re.match(r"^§?(\d+(?:\.\d+)*)\.?\s", txt)
            if nivel == 1 and quitar_h1:
                pass
            elif nivel == 1:
                out.append(f'<h1 class="doc-titulo">{en_linea(txt)}</h1>')
            elif num and not es_guia:
                tag, cls = ("h2", "apartado") if nivel == 2 else ("h3", "subapartado")
                out.append(f'<{tag} class="{cls}" id="{id_de(num.group(1))}">{en_linea(txt)}</{tag}>')
            else:
                tag = "h2" if nivel == 2 else "h3"
                out.append(f'<{tag} class="anexo">{en_linea(txt)}</{tag}>')
            i += 1; continue
        if l.startswith("|"):
            cerrar_parrafo()
            filas = []
            while i < len(lineas) and lineas[i].startswith("|"):
                if not re.match(r"^\|[\s:|-]+\|$", lineas[i].strip()):
                    filas.append([c.strip() for c in lineas[i].strip().strip("|").split("|")])
                i += 1
            cab, *cuerpo = filas
            out.append("<table><thead><tr>" + "".join(f"<th>{en_linea(c)}</th>" for c in cab)
                       + "</tr></thead><tbody>" + "".join(
                           "<tr>" + "".join(f"<td>{en_linea(c)}</td>" for c in f) + "</tr>" for f in cuerpo)
                       + "</tbody></table>")
            continue
        if re.match(r"^\s*([-*]|\d+\.)\s", l):
            cerrar_parrafo()
            ordenada = bool(re.match(r"^\s*\d+\.", l))
            items = []
            while i < len(lineas) and re.match(r"^\s*([-*]|\d+\.)\s|^\s{2,}\S", lineas[i]):
                x = lineas[i]
                if re.match(r"^\s*([-*]|\d+\.)\s", x):
                    items.append(re.sub(r"^\s*([-*]|\d+\.)\s", "", x))
                else:
                    items[-1] += " " + x.strip()
                i += 1
            tag = "ol" if ordenada else "ul"
            out.append(f"<{tag}>" + "".join(
                f'<li{" class=\"aviso\"" if "⚠" in it else ""}>{en_linea(it)}</li>' for it in items) + f"</{tag}>")
            continue
        if l.startswith(">"):
            cerrar_parrafo()
            bloque = []
            while i < len(lineas) and lineas[i].startswith(">"):
                bloque.append(lineas[i].lstrip("> ").rstrip()); i += 1
            txt = " ".join(bloque)
            cls = ' class="aviso"' if "⚠" in txt else ""
            out.append(f"<blockquote{cls}>{en_linea(txt)}</blockquote>")
            continue
        # Guía: "**§N.N Título** · [MM:SS] → ver §N.N" + párrafo siguiente
        if es_guia and re.match(r"^\*\*§\d", l):
            cerrar_parrafo()
            cuerpo = []
            i += 1
            while i < len(lineas) and lineas[i].strip() and not lineas[i].startswith("**§"):
                cuerpo.append(lineas[i].strip()); i += 1
            out.append(f'<div class="bloque-guia"><p class="bloque-titulo">{en_linea(l)}</p>'
                       f'<p>{en_linea(" ".join(cuerpo))}</p></div>')
            continue
        parrafo.append(l.strip()); i += 1
    cerrar_parrafo()
    return "\n".join(out)


if __name__ == "__main__":
    resumen, guia, plantilla, salida = (pathlib.Path(a) for a in sys.argv[1:5])
    titulo = sys.argv[5] if len(sys.argv) > 5 else ""
    subtitulo = sys.argv[6] if len(sys.argv) > 6 else ""
    doc = plantilla.read_text()
    for k, v in {"{{TITULO}}": html.escape(titulo), "{{SUBTITULO}}": html.escape(subtitulo),
                 "{{GUIA}}": convertir(guia.read_text(), es_guia=True),
                 "{{RESUMEN}}": convertir(resumen.read_text())}.items():
        doc = doc.replace(k, v)
    salida.write_text(doc)
    print("ok", salida, len(doc))
