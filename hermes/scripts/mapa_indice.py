#!/usr/bin/env python3
"""Genera /home/usuario/.hermes/MAPA-INDICE.md: índice de todo lo útil del usuario para que Jarvis sepa dónde buscar
sin recorrer carpetas enteras. Sin IA. Excluye el programa, cachés, librerías, copias .bak y archivos de claves.
Jarvis lo consulta con: grep -i "<palabra>" /home/usuario/.hermes/MAPA-INDICE.md"""
import datetime as dt
import os
import re

H = "/home/usuario"
SALIDA = f"{H}/.hermes/MAPA-INDICE.md"
RAICES = [  # (carpeta, descripción)
    (f"{H}/proyectos", "Proyectos y entregables del equipo"),
    (f"{H}/.hermes", "Jarvis (Hermes): instrucciones, memorias, skills, perfiles del equipo, scripts"),
    (f"{H}/jarvis-hud", "Widget de voz (HUD), app del móvil y oficina virtual 3D (lo construye Claude)"),
    (f"{H}/mantenimiento-jarvis", "Mantenimiento de Jarvis (lo lleva Claude; no tocar)"),
    (f"{H}/equipo-jarvis", "Borradores antiguos de las personalidades del equipo (no usar)"),
    (f"{H}/.local/share/youtuber", "Programa youtuber: resúmenes en PDF de vídeos y listas de YouTube (lo lleva Claude)"),
]
# carpetas que no se recorren (programa, cachés, librerías, datos internos)
NO_ENTRAR = {"hermes-agent", "tools", "cache", "node_modules", ".git", "__pycache__", "venv", ".venv", "sessions",
             "audio_cache", "image_cache", "browser", "worker-outboxes", "workspaces", "plugin-update-checks", "source-checks",
             "terminal-sessions", "runtime", "pairing", "backups", "home", "platforms", "skins", "plans", "hooks", "cron",
             "workspace", "pending", "pending_messages", "telemetry", "installs", "state", "shared", "desktop", "desktop-ssh",
             "bot_relay", "wakewords", "update_receipts", "process-results", "curator", "dist", "partials", "fly", "pw",
             "pruebas-voz", "kanban", "pdf", "tramos", "capturas", ".skills_prompt_snapshot.json"}
# archivos que nunca se listan (claves) o que no aportan
SECRETO = re.compile(r"(^\.env|token|client_secret|\.pass$|claves|secret|credential|auth\.json$|\.pem$|\.key$)", re.I)
RUIDO = re.compile(r"(\.bak(-|$)|\.lock$|\.pyc$|\.db(-wal|-shm)?$|\.sock$|\.pid$|\.etag$|_cache\.json$|cache\.ya?ml$|"
                   r"\.jsonl?$(?<!ideas\.jsonl)|\.log$|\.wav$|\.mp3$|\.ogg$|\.png$|\.jpg$|\.zip$|\.gz$|\.bin$|\.b64\.txt$)", re.I)
JSONL_UTILES = {"ideas.jsonl", "descartes.jsonl", "explicaciones.jsonl", "notas.jsonl"}
TEXTO = (".md", ".txt", ".yaml", ".yml", ".py", ".js", ".html", ".css", ".sh", ".toml")


def tam(n):
    return f"{n / 1024:.0f} KB" if n >= 1024 else f"{n} B"


def resumen(ruta):
    """Título y apartados de documentos (para que el índice tenga los temas, no solo el nombre).
    En las skills: nombre y descripción del encabezado."""
    if ruta.endswith("/SKILL.md"):
        try:
            cab = open(ruta, errors="replace").read(4000)
        except OSError:
            return ""
        nom = re.search(r"^name:\s*(.+)$", cab, re.M)
        des = re.search(r"^description:\s*(.+)$", cab, re.M)
        return (f' · skill "{nom.group(1).strip()[:60]}"' if nom else "") + (f" · {des.group(1).strip().strip(chr(34))[:220]}" if des else "")
    if not ruta.endswith((".md", ".txt")):
        return ""
    try:
        with open(ruta, errors="replace") as f:
            lineas = f.read(60000).splitlines()
    except OSError:
        return ""
    titulo = next((l.lstrip("# ").strip() for l in lineas if l.startswith("# ")), "")
    if not titulo:
        titulo = next((l.strip() for l in lineas if l.strip() and not l.startswith("---")), "")[:100]
    aps = [l.lstrip("# ").strip() for l in lineas if re.match(r"^#{2,3} ", l)][:12]
    out = f' · "{titulo[:100]}"' if titulo else ""
    if aps:
        out += " · apartados: " + "; ".join(a[:60] for a in aps)
    return out


def main():
    L = [f"# Mapa índice de Tony (generado {dt.datetime.now():%Y-%m-%d %H:%M}, se regenera solo cada hora)", "",
         'Uso: grep -i "<palabra>" /home/usuario/.hermes/MAPA-INDICE.md → abre el archivo indicado o busca solo en esa carpeta.',
         "No incluye el programa de Hermes, cachés, librerías, copias .bak ni archivos de claves.", ""]
    total = 0
    for raiz, desc in RAICES:
        if not os.path.isdir(raiz):
            continue
        L += [f"## {raiz} — {desc}", ""]
        for d, subs, archivos in os.walk(raiz):
            subs[:] = sorted(s for s in subs if s not in NO_ENTRAR and not s.startswith(".") and not SECRETO.search(s))
            if d == f"{H}/.hermes":
                subs[:] = [s for s in subs if s in ("memories", "skills", "profiles", "scripts", "plugins", "logs")]
            if "/profiles/" in d and d.count("/") == f"{H}/.hermes/profiles/x".count("/"):
                subs[:] = [s for s in subs if s in ("skills", "plugins", "memories")]
            utiles = []
            en_skills = "/skills/" in d + "/"
            for a in sorted(archivos):
                if en_skills and a != "SKILL.md":
                    continue  # de cada skill basta su SKILL.md (no plantillas ni anexos)
                if en_skills and "/profiles/" in d:
                    rel = d.split("/skills/", 1)[1]
                    if os.path.exists(f"{H}/.hermes/skills/{rel}/SKILL.md"):
                        continue  # copia de una skill de Jarvis: no se repite
                if SECRETO.search(a) or (RUIDO.search(a) and a not in JSONL_UTILES) or a in NO_ENTRAR:
                    continue
                if d.endswith("/logs") and a != "agent.log":
                    continue
                if not a.endswith(TEXTO) and a not in JSONL_UTILES and a != "agent.log":
                    continue
                p = os.path.join(d, a)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                utiles.append(f"- {p} · {tam(st.st_size)} · {dt.datetime.fromtimestamp(st.st_mtime):%d/%m/%Y}{resumen(p)}")
            if utiles:
                L.append(f"### {d}/")
                L += utiles
                L.append("")
                total += len(utiles)
    L.insert(4, f"Archivos indexados: {total}.")
    tmp = SALIDA + ".tmp"
    with open(tmp, "w") as f:
        f.write("\n".join(L) + "\n")
    os.replace(tmp, SALIDA)


if __name__ == "__main__":
    main()
