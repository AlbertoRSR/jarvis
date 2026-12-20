"""La misión de Jarvis en directo, para la página del móvil (/mision.html). 19/12/2026 (Tony: «prefiero verlo en un chat
en directo, en el móvil, porque el ordenador lo estará usando Jarvis»).

Junta: el objetivo, el diario y lo aprendido (carpeta de la misión), lo que va diciendo y haciendo (registro de Claude Code
de esa misión) y la última captura de la pantalla del PC. Solo lectura, salvo dejarle una nota a la misión y pararla."""
from __future__ import annotations

import glob
import json
import os
import re
import time
from pathlib import Path

MIS = Path.home() / ".hermes" / "propio" / "misiones"
CAPTURAS = Path.home() / ".cache" / "jarvis-docs" / "capturas"
TECLAS = {"space": "espacio", "shift": "mayús", "ctrl": "control", "esc": "escape", "tab": "tabulador"}


def _ultima():
    ds = sorted(d for d in MIS.glob("*/") if (d / "objetivo.txt").exists())
    return ds[-1] if ds else None


def _hora(ts: str) -> str:
    try:  # el registro va en UTC
        t = time.strptime(ts[:19], "%Y-%m-%dT%H:%M:%S")
        return time.strftime("%H:%M:%S", time.localtime(time.mktime(t) - time.timezone + (3600 if time.localtime().tm_isdst else 0)))
    except (ValueError, TypeError):
        return ""


def _gestos(gs) -> str:
    out = []
    for g in gs[:12]:
        if not isinstance(g, dict):
            continue
        if g.get("tecla") or g.get("teclas"):
            ks = [g["tecla"]] if g.get("tecla") else list(g["teclas"])
            out.append(" + ".join(TECLAS.get(str(k).lower(), str(k).upper()) for k in ks) + (f" {g['ms'] / 1000:g} s" if g.get("ms", 0) >= 300 else ""))
        elif g.get("boton"):
            r = g.get("raton") or [0, 0]
            out.append(f"clic {'derecho' if str(g['boton']).startswith('d') else 'izquierdo'} mantenido {g.get('ms', 80) / 1000:g} s"
                       + (f" moviendo el ratón ({r[0]}, {r[1]})" if any(r) else ""))
        elif g.get("raton"):
            out.append(f"ratón ({g['raton'][0]}, {g['raton'][1]})")
        elif g.get("espera"):
            out.append(f"espera {g['espera'] / 1000:g} s")
    return " → ".join(out) + (" …" if len(gs) > 12 else "")


def _accion(nombre: str, inp: dict):
    """Una acción de la misión contada en claro. None = no merece línea propia."""
    if nombre == "Bash":
        c = str(inp.get("command") or "")
        partes = []
        for m in re.finditer(r"pc '(\{.*?\})'(?=\s|;|$|\))", c, re.S):
            try:
                a = json.loads(m.group(1))
            except ValueError:
                continue
            acc = a.get("accion")
            if acc == "gestos_juego":
                partes.append("🎮 " + _gestos(a.get("gestos") or []))
            elif acc == "ver_pantalla":
                partes.append("👁 Miro la pantalla")
            elif acc == "enfocar":
                partes.append(f"Pongo delante «{a.get('ventana') or a.get('nombre')}»")
            else:
                partes.append(f"PC: {acc} {a.get('nombre') or a.get('url') or a.get('ventana') or ''}".strip())
        if "jarvis-h decir" in c or "$J decir" in c:
            m = re.search(r"decir\s+\"([^\"]{3,300})", c)
            partes.append("🗣 Te digo: " + (m.group(1) if m else "…"))
        if not partes:
            if "gestos_juego" in c:
                partes.append("🎮 Tanda de teclas y ratón en el juego")
            elif "ver_pantalla" in c:
                partes.append("👁 Miro la pantalla")
            else:
                d = str(inp.get("description") or "").strip()
                partes.append("⚙ " + (d or c[:120]))
        return " · ".join(dict.fromkeys(partes))[:500]
    if nombre == "Read":
        f = str(inp.get("file_path") or "")
        return None if "/capturas/" in f else f"📄 Leo {os.path.basename(f)}"
    if nombre in ("Edit", "Write"):
        f = os.path.basename(str(inp.get("file_path") or ""))
        return {"diario.md": "📝 Apunto en el diario", "aprendido.md": "🧠 Apunto algo aprendido", "FIN": "🏁 Doy la misión por terminada"}.get(f, f"📝 Escribo {f}")
    if nombre in ("WebSearch", "WebFetch"):
        return "🌐 Busco en internet: " + str(inp.get("query") or inp.get("url") or "")[:160]
    if nombre.startswith("mcp__windows__"):
        n = nombre.split("__")[-1]
        return {"Screenshot": "👁 Miro la pantalla", "Snapshot": "👁 Leo los controles de la ventana"}.get(n, f"🖱 {n} {json.dumps(inp, ensure_ascii=False)[:120]}")
    return f"⚙ {nombre}"


def _pasos(mid: str) -> list:
    out = []
    for f in sorted(glob.glob(os.path.expanduser(f"~/.claude/projects/*misiones-{mid}/*.jsonl")), key=os.path.getmtime):
        try:
            lineas = open(f, errors="replace").read().splitlines()
        except OSError:
            continue
        for l in lineas:
            try:
                d = json.loads(l)
            except ValueError:
                continue
            if d.get("type") != "assistant":
                continue
            h = _hora(d.get("timestamp") or "")
            for b in (d.get("message") or {}).get("content") or []:
                t = b.get("type")
                if t == "text" and (b.get("text") or "").strip():
                    out.append({"h": h, "tipo": "dice", "texto": b["text"].strip()[:1500]})
                elif t == "thinking" and (b.get("thinking") or "").strip():
                    out.append({"h": h, "tipo": "piensa", "texto": b["thinking"].strip()[:1500]})
                elif t == "tool_use":
                    a = _accion(b.get("name") or "", b.get("input") or {})
                    if a and not (out and out[-1]["tipo"] == "hace" and out[-1]["texto"] == a):
                        out.append({"h": h, "tipo": "hace", "texto": a})
    return out


def estado(desde: int = 0) -> dict:
    d = _ultima()
    if not d:
        return {"hay": False}
    lee = lambda n, k=6000: (d / n).read_text(errors="replace")[-k:] if (d / n).exists() else ""  # noqa: E731
    pasos = _pasos(d.name)
    caps = sorted(CAPTURAS.glob("*.jpg"))
    try:
        ini = (d / "objetivo.txt").stat().st_mtime
        mins = int(lee("minutos") or 30)
    except (OSError, ValueError):
        ini, mins = time.time(), 30
    return {"hay": True, "id": d.name, "en_marcha": not (d / "terminada").exists(), "objetivo": lee("objetivo.txt", 1500),
            "empezo": time.strftime("%H:%M", time.localtime(ini)), "minutos": mins, "lleva_min": int((time.time() - ini) / 60),
            "diario": lee("diario.md"), "aprendido": lee("aprendido.md"), "resultado": lee("resultado.txt", 800),
            "notas": lee("notas-dueno.md", 1500), "total": len(pasos), "pasos": pasos[max(0, min(desde, len(pasos))):][-200:],
            "captura": caps[-1].name if caps else None, "captura_hace_s": int(time.time() - caps[-1].stat().st_mtime) if caps else None}


def captura(nombre: str = ""):
    """Bytes de una captura (la última si no se da nombre). Solo archivos de la carpeta de capturas."""
    caps = sorted(CAPTURAS.glob("*.jpg"))
    if not caps:
        return None
    f = CAPTURAS / os.path.basename(nombre) if nombre else caps[-1]
    return f.read_bytes() if f.is_file() and f.suffix == ".jpg" else None


def nota(texto: str) -> dict:
    d = _ultima()
    texto = " ".join(str(texto or "").split())[:600]
    if not d or (d / "terminada").exists():
        return {"ok": False, "error": "no hay ninguna misión en marcha"}
    if len(texto) < 2:
        return {"ok": False, "error": "nota vacía"}
    with open(d / "notas-dueno.md", "a") as f:
        f.write(f"- [{time.strftime('%H:%M:%S')}] {texto}\n")
    return {"ok": True}
