#!/usr/bin/env python3
"""Vigilante del CEO (pre_tool_call de write_file/patch).
Deja escribir solo dentro de ~/proyectos/<proyecto>/ceo/. Fuera de ahí, bloquea y explica qué hacer.
Mantenimiento: ~/mantenimiento-jarvis/CAMBIOS.md (17/11/2026)."""
import json, os, re, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
args = data.get("tool_input") or {}
ruta = args.get("path") or args.get("file_path") or ""
cwd = data.get("cwd") or os.path.expanduser("~")
real = os.path.realpath(os.path.join(cwd, os.path.expanduser(ruta))) if ruta else ""
base = os.path.realpath(os.path.expanduser("~/proyectos"))
if real and re.fullmatch(re.escape(base) + r"/[^/]+/ceo/.+", real):
    sys.exit(0)
print(json.dumps({"decision": "block", "reason":
    "Eres el director: no redactas entregables (textos, emails, listas, informes) ni escribes en las carpetas "
    "de los especialistas. Solo puedes escribir en ~/proyectos/<proyecto>/ceo/ (planes, briefs, notas de revisión). "
    "Si hace falta este trabajo, encárgaselo al especialista con kanban_create; si un entregable está flojo, "
    "devuélveselo a quien lo hizo diciéndole qué falla."}, ensure_ascii=False))
