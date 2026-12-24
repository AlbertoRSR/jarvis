"""La oficina: quién trabaja para la persona, qué hace cada uno y el tablero de tareas. Solo datos reales, solo lectura.

Sirve igual con Hermes (perfiles del equipo, tablero kanban, becario) y con la suscripción de Claude (los agentes que haya creado Jarvis y los
avisos programados). La usan la oficina en 3D y la de 2D. Lo que no hay, no se inventa.
"""
import json
import re
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

CASA = Path.home()
MODO_CLAUDE = (CASA / ".jarvis" / "modo-claude").exists()
HH = CASA / (".jarvis" if MODO_CLAUDE else ".hermes")
AGENTES = CASA / "proyectos" / "agentes"
PROG = CASA / ".local" / "share" / "jarvis-agentes" / "agentes.py"
UNIDADES = CASA / ".config" / "systemd" / "user"
EQUIPO = {"ceo": ("CEO", "Dirige el equipo"), "programador": ("Programador", "Código y webs"), "disenador": ("Diseñador", "Identidad visual"),
          "marketing": ("Marketing", "Estrategia y ventas"), "investigador": ("Investigador", "Datos y mercado"), "abogado": ("Abogado", "Normativa y contratos"),
          "periodista": ("Periodista", "Noticias de los mercados"), "economista": ("Economista", "Ideas de inversión"), "revisor": ("Revisor", "Repasa el trabajo de los demás"),
          "mauricio": ("Mauricio", "Asistente de mercados"), "becario": ("Becario de Jarvis", "Encargos de varios pasos"), "becario_mauricio": ("Becario de Mauricio", "Ayuda a Mauricio")}
ACTIVAS = {"running", "review", "ready"}


def _json(p, d=None):
    try: return json.loads(p.read_text())
    except (OSError, ValueError): return d if d is not None else {}


def _t(s):
    try: return datetime.strptime(s, "%Y-%m-%d %H:%M:%S").timestamp()
    except (TypeError, ValueError): return 0.0


def agentes_propios():
    """(personas, tareas) de los agentes que ha creado Jarvis."""
    if not PROG.exists() or not AGENTES.is_dir(): return [], []
    try: lista = json.loads(subprocess.run([sys.executable, str(PROG), "listar"], capture_output=True, text=True, timeout=20).stdout).get("agentes", [])
    except (ValueError, OSError, subprocess.TimeoutExpired): return [], []
    personas, tareas = [], []
    for a in lista:
        n, d = a["nombre"], AGENTES / a["nombre"] / ".agente"
        encargos = sorted((d / "encargos").glob("*.json"))[-6:]; en_chat = _json(d / "en-chat.json")
        pend = None
        for f in encargos:
            e, r = _json(f), _json(d / "respuestas" / f.name)
            t = {"id": f"{n}-{f.stem}", "who": n, "title": " ".join(str(e.get("mensaje", "")).split())[:140], "since": _t(e.get("pedido"))}
            if r: tareas.append({**t, "status": "blocked" if r.get("error") else "done", "until": _t(r.get("fin")), "nota": str(r.get("error") or r.get("respuesta") or "")[:240]})
            elif f is encargos[-1] and a.get("estado") == "trabajando": pend = {**t, "status": "running"}; tareas.append(pend)
        if en_chat: pend = {"id": f"{n}-chat", "who": n, "title": str(en_chat.get("mensaje", ""))[:140], "status": "running", "since": _t(en_chat.get("pedido"))}; tareas.append(pend)
        estado = "bloqueado" if a.get("espera_respuesta") else "trabajando" if a.get("estado") == "trabajando" else "pausa" if a.get("estado") == "en pausa" else "libre"
        personas.append({"id": n, "nombre": n.replace("-", " ").capitalize(), "rol": a.get("para", ""), "estado": estado, "propio": True, "motor": a.get("motor", ""),
                         "tarea": "Espera que contestes en su chat" if estado == "bloqueado" else (pend or {}).get("title") or ("Trabajando en su chat contigo" if estado == "trabajando" else ""),
                         "ultima": a.get("ultima_respuesta", ""), "cuando": a.get("cuando", ""), "horario": a.get("horario", ""), "en_la_app": bool(a.get("en_la_app"))})
    return personas, tareas


def avisos():
    """Los recordatorios programados (modo suscripción): van en la columna de lo que está por venir."""
    out = []
    for f in sorted(UNIDADES.glob("jarvis-aviso-*.timer")):
        i = f.stem[13:]; m = re.search(r"OnCalendar=(.*)", f.read_text())
        try: texto = (HH / "propio" / "avisos" / i).read_text()
        except OSError: continue
        out.append({"id": "aviso-" + i, "who": "jarvis", "status": "scheduled", "title": " ".join(texto.split())[:140], "nota": m.group(1).strip() if m else ""})
    return out


def _equipo_hermes(tareas):
    out = []
    perfiles = sorted(p.name for p in (HH / "profiles").glob("*") if (p / "SOUL.md").exists()) if (HH / "profiles").is_dir() else []
    for k in dict.fromkeys(["ceo" if "ceo" in perfiles else None, *perfiles, "becario", *(t["who"] for t in tareas)]):
        if not k or k in ("jarvis", "?") or any(p["id"] == k for p in out): continue
        suyas = [t for t in tareas if t["who"] == k]
        t = next((t for e in (("blocked",), ("running", "review"), ("ready",)) for t in suyas if t["status"] in e), None)
        reunion = None if t or k != "ceo" else next((x for x in suyas if x["status"] == "todo"), None)
        nombre, rol = EQUIPO.get(k, (k.replace("-", " ").replace("_", " ").capitalize(), ""))
        out.append({"id": k, "nombre": nombre, "rol": rol, "estado": "bloqueado" if t and t["status"] == "blocked" else "trabajando" if t else "reunion" if reunion else "libre",
                    "tarea": (t or reunion or {}).get("title", "")})
    return out


def datos(equipo_items, equipo_error="", kanban=None):
    """equipo_items: lo que ya sabe el puente (tablero de Hermes, becario…). kanban: todas las tareas de Hermes, para las hechas hace poco."""
    personas, tareas = agentes_propios()
    if MODO_CLAUDE:
        gente, tareas = [], tareas + avisos()
    else:
        gente = _equipo_hermes(equipo_items); ids = {t["id"] for t in equipo_items}
        hace = time.time() - 7 * 86400
        for t in kanban or []:
            fin = t.get("completed_at") or 0
            if t.get("status") == "done" and isinstance(fin, (int, float)) and fin > hace and t.get("id") not in ids:
                tareas.append({"id": t["id"], "who": t.get("assignee") or "?", "status": "done", "title": (t.get("title") or "")[:140], "until": fin})
        tareas = [*equipo_items, *tareas]
    propios = {p["id"] for p in personas}
    gente = [g for g in gente if g["id"] not in propios]
    orden = {"done": 1}
    tareas.sort(key=lambda t: (orden.get(t["status"], 0), -(t.get("until") or t.get("since") or 0)))
    import oficina_mia   # lo que la persona ha cambiado hablando con Jarvis: aspecto, sitio, salas y personajes decorativos
    todos = gente + personas; mia = oficina_mia.para_la_app(todos)
    return {"ok": not equipo_error, "error": equipo_error, "modo": "claude" if MODO_CLAUDE else "hermes", **mia, "personas": todos, "tablero": tareas[:80], "at": time.time()}


if __name__ == "__main__":
    print(json.dumps(datos([]), ensure_ascii=False, indent=1))
