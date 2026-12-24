#!/usr/bin/env python3
"""Maquetador del periódico de Tony.

Uso:  maquetar.py <carpeta de la edición>            (lee periodico.md, escribe periodico.pdf)
      maquetar.py <carpeta> --borrador               (genera aunque haya fallos, marcado BORRADOR)

Formato de periodico.md (lo escribe el redactor):

    ---
    fecha: 2026-12-15
    ---
    # Portada
    ## Titular de la noticia
    Estado: verificado            (opcional: anunciado | verificado | revisado | rumor | oficial)
    ![Pie de foto](img/foto.jpg "Crédito: Medio")
    Texto en Markdown normal…
    Fuentes: [Medio](https://…) · [Otro medio](https://…)

    # Otras noticias que te podrían interesar
    - [Titular](https://…) — Medio

- Un titular que empieza por «Sigue:» es la continuación de una historia ya contada.
- Toda noticia necesita su línea «Fuentes:» con al menos un enlace.
- Una sección sin novedades lleva un único párrafo que empiece por «Sin novedades».

Además del PDF escribe noticias.json (para la hemeroteca y para Jarvis) y titulares.txt
(para el mensaje de Telegram). Falla (código 1) si encuentra problemas, salvo con --borrador.
"""
import os as _os, sys as _s
_V = _os.path.expanduser("~/.local/share/jarvis-periodico/bin/python")   # lo crea el instalador con las librerías que hacen falta
if _os.path.exists(_V) and not _s.prefix.endswith("jarvis-periodico"): _os.execv(_V, [_V, *_s.argv])
import html, json, re, subprocess, sys, datetime, pathlib
import markdown

RAIZ = pathlib.Path(__file__).resolve().parent.parent
def _chrome():
    import glob, shutil
    h = str(pathlib.Path.home())
    for p in (h + "/.hermes/tools/chromium-*/chrome-linux*/chrome", h + "/.cache/ms-playwright/chromium-*/chrome-linux*/chrome"):
        if glob.glob(p): return sorted(glob.glob(p))[-1]
    return next((x for x in map(shutil.which, ("google-chrome", "chromium", "chromium-browser")) if x), "chromium")
CHROME = _chrome()
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
DIAS = "lunes martes miércoles jueves viernes sábado domingo".split()
ESTADOS = {"anunciado": "Anunciado, sin verificar", "verificado": "Verificado", "revisado": "Revisado por expertos",
           "rumor": "Rumor", "oficial": "Fuente oficial", "preprint": "Preprint, sin revisión"}
OTRAS = "otras noticias"
_T = RAIZ / "TITULO.txt"
TITULO = html.escape(_T.read_text().strip()) if _T.exists() and _T.read_text().strip() else "El Diario de Tony"


def secciones_obligatorias():
    p = RAIZ / "SECCIONES.md"
    out = []
    for l in p.read_text().splitlines():
        m = re.match(r"^\d+\.\s+\*\*(.+?)\*\*", l.strip())
        if m:
            out.append(m.group(1).strip())
    return out


def norm(s):
    return re.sub(r"[^a-z0-9áéíóúñü ]", "", s.lower()).strip()


def urls_previas(hasta_fecha):
    """URL ya publicadas en ediciones anteriores → (fecha, titular)."""
    vistas = {}
    for j in sorted((RAIZ / "hemeroteca").glob("*/noticias.json")):
        f = j.parent.name
        if f >= hasta_fecha:
            continue
        try:
            for n in json.loads(j.read_text())["noticias"]:
                for u in n.get("fuentes", []):
                    vistas[u.split("#")[0].rstrip("/")] = (f, n["titular"])
        except Exception:
            pass
    return vistas


def parsear(texto):
    meta = {}
    m = re.match(r"^---\n(.*?)\n---\n", texto, re.S)
    if m:
        for l in m.group(1).splitlines():
            if ":" in l:
                k, v = l.split(":", 1)
                meta[k.strip()] = v.strip()
        texto = texto[m.end():]
    secciones = []
    for bloque in re.split(r"^# ", texto, flags=re.M)[1:]:
        nombre, _, cuerpo = bloque.partition("\n")
        sec = {"nombre": nombre.strip(), "intro": "", "articulos": []}
        partes = re.split(r"^## ", cuerpo, flags=re.M)
        sec["intro"] = partes[0].strip()
        for a in partes[1:]:
            tit, _, cuerpo_a = a.partition("\n")
            art = {"titular": tit.strip(), "estado": None, "fuentes": [], "cuerpo": ""}
            lineas = []
            for l in cuerpo_a.splitlines():
                me = re.match(r"^\s*Estado:\s*(\w+)", l, re.I)
                if me and art["estado"] is None and not lineas:
                    art["estado"] = me.group(1).lower()
                    continue
                if re.match(r"^\s*Fuentes?:", l, re.I):
                    art["fuentes"] += re.findall(r"\[([^\]]+)\]\(((?:https?|file)://[^)\s]+)\)", l)
                    continue
                lineas.append(l)
            art["cuerpo"] = "\n".join(lineas).strip()
            sec["articulos"].append(art)
        secciones.append(sec)
    return meta, secciones


def md(t):
    # cada imagen en su propio párrafo, aunque el redactor la pegue al texto
    t = re.sub(r"^[ \t]*(!\[[^\]]*\]\([^)]*\))[ \t]*$", r"\n\1\n", t, flags=re.M)
    return markdown.markdown(t, extensions=["tables", "sane_lists"])


def figuras(h):
    # <p><img alt title></p> → <figure> con pie y crédito
    def rep(m):
        src, alt, tit = m.group("src"), m.group("alt"), m.group("tit") or ""
        cred = f'<span class="cred">{tit}</span>' if tit else ""
        return f'<figure><img src="{src}" alt="{alt}"><figcaption>{alt} {cred}</figcaption></figure>'
    pat = r'<p><img alt="(?P<alt>[^"]*)" src="(?P<src>[^"]+)"(?: title="(?P<tit>[^"]*)")?\s*/?></p>'
    return re.sub(pat, rep, h)


def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(2)
    ed = pathlib.Path(sys.argv[1]).resolve()
    borrador = "--borrador" in sys.argv
    meta, secs = parsear((ed / "periodico.md").read_text())
    fecha = meta.get("fecha") or ed.name
    d = datetime.date.fromisoformat(fecha)
    previas = urls_previas(fecha)
    numero_ed = len([p for p in (RAIZ / "hemeroteca").glob("*/noticias.json") if p.parent.name < fecha]) + 1

    fallos, avisos = [], []
    nombres = [norm(s["nombre"]) for s in secs]
    for ob in secciones_obligatorias():
        if norm(ob) not in nombres:
            fallos.append(f"Falta la sección obligatoria «{ob}» (si no hay nada, pon «Sin novedades…»).")

    n = 0
    noticias, cuerpo_html, indice = [], [], []
    for s in secs:
        es_otras = norm(s["nombre"]).startswith(OTRAS)
        clase = "otras" if es_otras else ("portada" if norm(s["nombre"]) == "portada" else "seccion")
        partes = [f'<section class="{clase}"><h2 class="sec"><span>{html.escape(s["nombre"])}</span></h2>']
        if es_otras:
            items = re.findall(r"^\s*[-*]\s+(.+)$", s["intro"], re.M)
            partes.append('<ol class="otras-lista" start="%d">' % (n + 1))
            for it in items:
                n += 1
                links = re.findall(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", it)
                if not links:
                    fallos.append(f"Otras noticias: «{it[:60]}» no tiene enlace.")
                tit = links[0][0] if links else it
                resto = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", "", it).strip(" —-")
                noticias.append({"numero": n, "seccion": s["nombre"], "titular": tit, "estado": None,
                                 "fuentes": [u for _, u in links], "resumen": resto, "otras": True})
                url = links[0][1] if links else "#"
                partes.append(f'<li><a href="{html.escape(url)}">{html.escape(tit)}</a> <span class="medio">{html.escape(resto)}</span></li>')
            partes.append("</ol>")
            indice.append((s["nombre"], len(items)))
        else:
            if s["intro"]:
                partes.append(f'<div class="intro">{md(s["intro"])}</div>')
                if not s["articulos"] and not s["intro"].lower().startswith("sin novedades"):
                    avisos.append(f"La sección «{s['nombre']}» tiene texto pero ninguna noticia (##).")
            partes.append('<div class="cols">')
            personal = norm(s["nombre"]).startswith(("tu día", "tu proyecto"))
            for i, a in enumerate(s["articulos"]):
                n += 1
                sigue = a["titular"].lower().startswith("sigue:")
                tit = re.sub(r"^sigue:\s*", "", a["titular"], flags=re.I)
                if not a["fuentes"]:
                    fallos.append(f"Nº {n} «{tit[:60]}»: no tiene línea «Fuentes:» con enlace.")
                for _, u in a["fuentes"]:
                    k = u.split("#")[0].rstrip("/")
                    # «Tu día» y «la mosca» citan siempre las mismas fuentes fijas (Gmail, Calendar, file://):
                    # no son noticias repetidas (cambio del redactor, 14/12/2026)
                    if k in previas and not sigue and not personal:
                        fallos.append(f"Nº {n} «{tit[:50]}»: la fuente {u} ya salió el {previas[k][0]} "
                                      f"(«{previas[k][1][:50]}»). ¿Es repetida? Si avanza, titula «Sigue: …» y cuenta solo lo nuevo.")
                for src in re.findall(r"!\[[^\]]*\]\(([^)\s]+)", a["cuerpo"]):
                    if not src.startswith("http") and not (ed / src).exists():
                        fallos.append(f"Nº {n}: la imagen {src} no existe.")
                if a["estado"] and a["estado"] not in ESTADOS:
                    avisos.append(f"Nº {n}: estado «{a['estado']}» desconocido ({', '.join(ESTADOS)}).")
                for marca in re.findall(r"<[^>\n]{1,200}>|\[(?:PENDIENTE|TODO|COMPLETAR)[^\]]*\]", a["cuerpo"]):
                    if not marca.startswith(("<br", "<sub", "<sup", "</")):
                        fallos.append(f"Nº {n}: queda un marcador sin rellenar: {marca[:60]}")
                destacado = clase == "portada" and i == 0
                etiquetas = ""
                if sigue:
                    etiquetas += '<span class="tag sigue">Sigue</span>'
                if a["estado"] in ESTADOS:
                    etiquetas += f'<span class="tag est-{a["estado"]}">{ESTADOS[a["estado"]]}</span>'
                fuentes = " · ".join(f'<a href="{html.escape(u)}">{html.escape(m)}</a>' for m, u in a["fuentes"])
                cuerpo = figuras(md(a["cuerpo"]))
                if destacado:
                    # fuera de las columnas: a todo lo ancho, con la foto arriba y el texto en dos columnas
                    fig = re.search(r"<figure>.*?</figure>", cuerpo, re.S)
                    resto_c = cuerpo.replace(fig.group(0), "") if fig else cuerpo
                    partes.insert(len(partes) - 1,
                        f'<article class="destacado"><div class="meta"><span class="num">Nº {n}</span>{etiquetas}</div>'
                        f'<h3>{html.escape(tit)}</h3>{fig.group(0) if fig else ""}<div class="cuerpo2">{resto_c}'
                        f'<p class="fuentes">Fuentes: {fuentes}</p></div></article>')
                else:
                    partes.append(
                        f'<article><div class="meta"><span class="num">Nº {n}</span>{etiquetas}</div>'
                        f'<h3>{html.escape(tit)}</h3>{cuerpo}<p class="fuentes">Fuentes: {fuentes}</p></article>')
                texto_plano = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", a["cuerpo"])
                texto_plano = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", texto_plano)
                noticias.append({"numero": n, "seccion": s["nombre"], "titular": tit, "estado": a["estado"],
                                 "sigue": sigue, "fuentes": [u for _, u in a["fuentes"]],
                                 "resumen": re.sub(r"\s+", " ", texto_plano).strip()[:600]})
            partes.append("</div>")
            indice.append((s["nombre"], len(s["articulos"])))
        partes.append("</section>")
        cuerpo_html.append("\n".join(partes))

    fecha_larga = f"{DIAS[d.weekday()].capitalize()}, {d.day} de {MESES[d.month-1]} de {d.year}"
    total = sum(c for _, c in indice)
    idx = "".join(f"<li><span>{html.escape(s)}</span><b>{c}</b></li>" for s, c in indice)
    marca_b = '<div class="borrador">BORRADOR</div>' if (borrador and fallos) else ""
    css = (RAIZ / "herramientas/periodico.css").read_text()
    doc = f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>{TITULO} · {fecha}</title>
<style>{css}</style></head><body>{marca_b}
<header class="cabecera"><div class="linea-sup"><span>Edición personal · Nº {numero_ed}</span><span>Elaborado por Jarvis</span><span>{total} noticias</span></div>
<h1>{TITULO}</h1>
<div class="linea-inf"><span>{fecha_larga}</span><span>Madrid</span><span>Ciencia · IA · Espacio · Mundo</span></div></header>
<nav class="indice"><h4>En esta edición</h4><ul>{idx}</ul>
<p class="leyenda">Etiquetas: <span class="tag est-anunciado">Anunciado, sin verificar</span> <span class="tag est-preprint">Preprint, sin revisión</span> <span class="tag est-verificado">Verificado</span> <span class="tag est-revisado">Revisado por expertos</span> <span class="tag est-oficial">Fuente oficial</span> <span class="tag sigue">Sigue</span> = historia ya contada que avanza. ¿Te interesa algo? Dile a Jarvis «me interesa la Nº …».</p></nav>
{''.join(cuerpo_html)}
<footer class="pie">{TITULO} · {fecha_larga} · Cada noticia lleva sus fuentes; las imágenes, su crédito.</footer>
</body></html>"""
    (ed / "periodico.html").write_text(doc)

    for a in avisos:
        print("AVISO:", a)
    for f in fallos:
        print("FALLO:", f)
    if fallos and not borrador:
        print(f"\n{len(fallos)} fallos. Corrígelos y vuelve a maquetar (o usa --borrador).")
        sys.exit(1)

    pdf = ed / "periodico.pdf"
    r = subprocess.run([str(CHROME), "--headless", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer",
                        "--virtual-time-budget=15000", f"--print-to-pdf={pdf}", (ed / "periodico.html").as_uri()],
                       capture_output=True, text=True, timeout=180)
    if not pdf.exists():
        print("FALLO: Chromium no generó el PDF:", r.stderr[-800:]); sys.exit(1)

    # Chromium mete las fotos sin comprimir (28 MB la 1.ª edición): se recomprimen a 150 ppp
    try:
        import pymupdf
        dd = pymupdf.open(pdf); dd.rewrite_images(dpi_threshold=160, dpi_target=150, quality=78)
        tmp = pdf.with_suffix(".tmp.pdf"); dd.save(tmp, garbage=3, deflate=True); dd.close(); tmp.replace(pdf)
    except Exception as e:
        print("AVISO: no se pudo comprimir el PDF:", e)

    json.dump({"fecha": fecha, "edicion": numero_ed, "noticias": noticias}, open(ed / "noticias.json", "w"),
              ensure_ascii=False, indent=1)
    tl = [f"{TITULO} · Nº {numero_ed} · {fecha_larga} · {total} noticias", ""]
    for s, _ in indice:
        if norm(s).startswith(OTRAS):
            continue
        ts = [x for x in noticias if x["seccion"] == s]
        if ts:
            tl.append(s.upper())
            tl += [f"{x['numero']}. {'Sigue: ' if x.get('sigue') else ''}{x['titular']}" for x in ts]
            tl.append("")
    (ed / "titulares.txt").write_text("\n".join(tl).strip() + "\n")
    print(f"OK: {pdf} ({pdf.stat().st_size//1024} KB), {total} noticias, edición Nº {numero_ed}"
          + (" — BORRADOR con fallos" if fallos else ""))


if __name__ == "__main__":
    main()
