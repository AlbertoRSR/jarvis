"""La oficina a tu gusto: lo que la persona le pide a Jarvis que cambie en ella (personajes, salas, muebles, colores, carteles y la mosca).

Se guarda en ~/.config/jarvis/oficina.json, que solo tiene datos: aquí se comprueba entero cada vez que se lee o se escribe, y la app lo dibuja
como texto y colores. Sin ese archivo, la oficina sale como viene de fábrica. Todo se puede deshacer.

Quién trabaja de verdad NO sale de aquí: los agentes aparecen solos (oficina.py, tablero de Hermes). Aquí solo se les cambia el aspecto y el sitio.
Los personajes añadidos aquí son decorativos: no hacen tareas ni gastan.

  python3 oficina_mia.py '{"accion": "ver"}'
"""
import fcntl
import json
import os
import re
import sys
import unicodedata
from contextlib import contextmanager
from pathlib import Path

CASA = Path.home()
ARCHIVO = CASA / ".config" / "jarvis" / "oficina.json"
HISTORIAL = ARCHIVO.with_name("oficina-historial.json")
HH = CASA / (".jarvis" if (CASA / ".jarvis" / "modo-claude").exists() else ".hermes")

# Salas que ya existen: id → (nombre, quién tiene ahí su mesa; None = no hay mesas que dar)
FABRICA = {"recepcion": ("Recepción", None), "ceo": ("CEO", "ceo"), "programacion": ("Programación", "programador"), "diseno": ("Diseño", "disenador"),
           "reuniones": ("Sala de reuniones", None), "marketing": ("Marketing", "marketing"), "investigacion": ("Investigación", "investigador"),
           "legal": ("Asesoría legal", "abogado"), "estar": ("Sala de estar", None), "trabajo": ("Zona de trabajo", ""), "mercados": ("Sala de mercados", None)}
DE_MERCADOS = ("periodista", "economista", "revisor", "mauricio", "becario_mauricio")   # tienen su mesa en la sala de mercados
MUEBLES = ["mesa", "silla", "sofa", "sillon", "planta", "lampara", "estanteria", "pizarra", "alfombra", "cartel"]
COMPLEMENTOS = ["gafas", "barba", "boina", "capucha", "bufanda", "corbata", "chaleco", "tirantes", "pelo largo"]
SITIOS = {"fondo izquierda": (15, 12), "fondo": (50, 12), "fondo derecha": (85, 12), "izquierda": (12, 50), "centro": (50, 50), "derecha": (88, 50),
          "entrada izquierda": (15, 85), "entrada": (50, 80), "entrada derecha": (85, 85)}
COLORES = {"rojo": "#b3242c", "granate": "#7a2e3a", "naranja": "#d9772b", "amarillo": "#e8c46b", "verde": "#2f8f5b", "verde oscuro": "#1f5a3c", "azul": "#2f6fb5",
           "azul oscuro": "#1f3a63", "celeste": "#5fb8e3", "turquesa": "#2c9c9c", "morado": "#6b3fa0", "rosa": "#e07ab0", "marron": "#6b4a32", "beige": "#d9c9a5",
           "negro": "#16181f", "gris": "#6b7a88", "gris oscuro": "#30353f", "blanco": "#f3f3f3", "rubio": "#e6c35c", "castano": "#5b3b26", "pelirrojo": "#c26a2c", "canoso": "#bdbdbd"}
MAX = {"personajes": 24, "salas": 6, "muebles": 60, "por_sala": 4}


class Mal(ValueError):
    """Algo que no vale, contado en una frase para la persona."""


def clave(s): return re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", str(s or "").lower()).encode("ascii", "ignore").decode()).strip("-")[:40]


def texto(s, n, que="el texto"):
    """Una línea de texto normal: sin saltos, sin caracteres invisibles ni de control."""
    s = " ".join("".join(c if unicodedata.category(c)[0] != "C" else " " for c in str(s if s is not None else "")).split())
    if len(s) > n: raise Mal(f"{que} es demasiado largo: caben {n} letras")
    return s


def color(c):
    c = str(c or "").strip().lower(); c = COLORES.get(clave(c).replace("-", " "), c)
    if not re.fullmatch(r"#[0-9a-f]{6}", c): raise Mal(f"no conozco el color «{texto(c[:20], 20)}»: dímelo como #rrggbb o uno de estos: {', '.join(COLORES)}")
    return c


def aspecto(a):
    if not isinstance(a, dict): raise Mal("el aspecto no es válido")
    out = {k: color(a[k]) for k in ("ropa", "camisa", "pantalon", "pelo", "piel", "detalle") if a.get(k)}
    if a.get("complementos") is not None:
        x = [str(c).strip().lower() for c in a["complementos"]] if isinstance(a["complementos"], list) else [None]
        if any(c not in COMPLEMENTOS for c in x): raise Mal("los complementos que hay son: " + ", ".join(COMPLEMENTOS))
        out["complementos"] = list(dict.fromkeys(x))
    return out


def _num(v, d):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v: return d
    return round(max(0, min(100, v)))


def validar(d):
    """Devuelve una copia con solo lo que conocemos y en sus límites. Lanza Mal si algo no vale."""
    if not isinstance(d, dict): raise Mal("el archivo de la oficina no es válido")
    lista = lambda k: d.get(k) if isinstance(d.get(k), list) else [] if d.get(k) is None else _mal(k)
    dic = lambda k: d.get(k) if isinstance(d.get(k), dict) else {} if d.get(k) is None else _mal(k)
    out = {"version": 1, "mosca": d.get("mosca") is not False, "salas": [], "cambios": {}, "personajes": [], "agentes": {}, "muebles": []}
    for s in lista("salas"):
        i, n = clave(s.get("id")), texto(s.get("nombre"), 28, "el nombre de la sala")
        if not n or not i.startswith("sala-") or any(x["id"] == i for x in out["salas"]): raise Mal("hay una sala mal apuntada")
        out["salas"].append({"id": i, "nombre": n, **({"color": color(s["color"])} if s.get("color") else {}), **({"suelo": color(s["suelo"])} if s.get("suelo") else {})})
    if len(out["salas"]) > MAX["salas"]: raise Mal(f"caben {MAX['salas']} salas nuevas")
    for i, s in dic("cambios").items():
        if i not in FABRICA or not isinstance(s, dict): raise Mal("hay un cambio en una sala que no existe")
        x = {**({"nombre": texto(s["nombre"], 28, "el nombre de la sala")} if s.get("nombre") else {}), **{k: color(s[k]) for k in ("color", "suelo") if s.get(k)}}
        if x: out["cambios"][i] = x
    salas = {*FABRICA, *(s["id"] for s in out["salas"])}
    for p in lista("personajes"):
        i, n = clave(p.get("id")), texto(p.get("nombre"), 28, "el nombre")
        if not n or not i.startswith("deco-") or any(x["id"] == i for x in out["personajes"]): raise Mal("hay un personaje mal apuntado")
        out["personajes"].append({"id": i, "nombre": n, "papel": texto(p.get("papel"), 60, "el papel"), "aspecto": aspecto(p.get("aspecto") or {}), "sala": p.get("sala") if p.get("sala") in salas else None})
    if len(out["personajes"]) > MAX["personajes"]: raise Mal(f"caben {MAX['personajes']} personajes decorativos")
    for i, a in dic("agentes").items():
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,40}", str(i)) or not isinstance(a, dict): raise Mal("hay un agente mal apuntado")
        x = {**({"nombre": texto(a["nombre"], 28, "el nombre")} if a.get("nombre") else {}), **({"aspecto": aspecto(a["aspecto"])} if a.get("aspecto") else {}), **({"sala": a["sala"]} if a.get("sala") in salas else {})}
        if x: out["agentes"][i] = x
    for m in lista("muebles"):
        if m.get("tipo") not in MUEBLES or m.get("sala") not in salas: raise Mal("hay un mueble mal apuntado")
        i = m.get("id")
        if not isinstance(i, int) or isinstance(i, bool) or not 0 < i < 10**6 or any(x["id"] == i for x in out["muebles"]): raise Mal("hay un mueble mal apuntado")
        t = texto(m.get("texto"), 40, "el cartel") if m["tipo"] == "cartel" else ""
        if m["tipo"] == "cartel" and not t: raise Mal("un cartel necesita texto")
        out["muebles"].append({"id": i, "tipo": m["tipo"], "sala": m["sala"], "x": _num(m.get("x"), 50), "y": _num(m.get("y"), 50), "giro": m.get("giro") if m.get("giro") in (0, 90, 180, 270) else 0,
                               **({"color": color(m["color"])} if m.get("color") else {}), **({"texto": t} if t else {})})
    if len(out["muebles"]) > MAX["muebles"]: raise Mal(f"caben {MAX['muebles']} muebles y carteles")
    return out


def _mal(k): raise Mal(f"«{k}» está mal en el archivo de la oficina")


VACIA = validar({})


def leer():
    """(datos, aviso). datos es None si no se ha personalizado nada, o si el archivo está estropeado: la oficina sale entonces como la de fábrica."""
    try:
        if ARCHIVO.stat().st_size > 200_000: raise Mal("el archivo de la oficina es demasiado grande")
        d = validar(json.loads(ARCHIVO.read_text()))
    except FileNotFoundError: return None, ""
    except (OSError, ValueError, TypeError, AttributeError, KeyError) as e: return None, f"no puedo usar lo que hay guardado de tu oficina ({e if isinstance(e, Mal) else 'el archivo está estropeado'}); sale la de fábrica"
    return (None if d == VACIA else d), ""


def reales():
    """Los agentes de verdad que hay ahora: id → nombre."""
    out = {}
    if (HH / "profiles").is_dir():
        for p in sorted((HH / "profiles").glob("*/SOUL.md")): out[p.parent.name] = {"ceo": "CEO", "disenador": "Diseñador"}.get(p.parent.name) or p.parent.name.replace("-", " ").replace("_", " ").capitalize()
        out.setdefault("becario", "Becario de Jarvis")
        if "mauricio" in out: out["becario_mauricio"] = "Becario de Mauricio"
    for f in sorted((CASA / "proyectos" / "agentes").glob("*/.agente/ficha.json")): out[f.parent.parent.name] = f.parent.parent.name.replace("-", " ").capitalize()
    out.pop("jarvis", None)
    return out


def _escribe(f, x):
    f.parent.mkdir(parents=True, exist_ok=True); t = f.with_name(f.name + ".tmp")
    with open(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as fh: json.dump(x, fh, ensure_ascii=False, indent=1); fh.flush(); os.fsync(fh.fileno())
    os.replace(t, f)


@contextmanager
def _solo_uno():
    ARCHIVO.parent.mkdir(parents=True, exist_ok=True)
    with open(ARCHIVO.with_name(".oficina.lock"), "w") as c: fcntl.flock(c, fcntl.LOCK_EX); yield


def _historial():
    try: h = json.loads(HISTORIAL.read_text()); return h if isinstance(h, list) else []
    except (OSError, ValueError): return []


def _sala(d, s, vacio=False):
    """El id de una sala por su id o por el nombre que tenga ahora."""
    if not s and vacio: return None
    k = clave(s); n = {**{i: (d["cambios"].get(i, {}).get("nombre") or f[0]) for i, f in FABRICA.items()}, **{x["id"]: x["nombre"] for x in d["salas"]}}
    r = next((i for i in n if i == k), None) or next((i for i, x in n.items() if clave(x) == k), None) or next((i for i in FABRICA if clave(FABRICA[i][0]) == k), None)
    if not r: raise Mal(f"no hay ninguna sala «{texto(str(s)[:30], 30)}». Las que hay: {', '.join(n.values())}")
    return r


def _quien(d, n, hay):
    """('agente'|'personaje', id) por su nombre o su id; (None, None) si no existe."""
    k = clave(n)
    for i, x in hay.items():
        if k in (clave(i), clave(x), clave(d["agentes"].get(i, {}).get("nombre"))): return "agente", i
    p = next((p for p in d["personajes"] if k in (p["id"], clave(p["nombre"]))), None)
    return ("personaje", p["id"]) if p else (None, None)


def donde_esta(d, i):
    s = d["agentes"].get(i, {}).get("sala") or next((p["sala"] for p in d["personajes"] if p["id"] == i), None)
    return s or next((k for k, f in FABRICA.items() if f[1] and f[1] == i), None) or ("mercados" if i in DE_MERCADOS else None)


def _sentar(d, i, tipo, sala, hay, cambiar):
    """Le da mesa en esa sala. En un despacho cabe una persona; en una sala nueva, cuatro."""
    pone = lambda q, s: d["agentes"].setdefault(q, {}).update(sala=s) if q in hay else next(p for p in d["personajes"] if p["id"] == q).update(sala=s)
    antes = donde_esta(d, i); suyo = FABRICA.get(sala, ("", ""))[1]
    if sala == "mercados" and i in DE_MERCADOS: d["agentes"].get(i, {}).pop("sala", None); return   # vuelve a su mesa de siempre
    if suyo is None: raise Mal(f"en {FABRICA[sala][0].lower()} no hay mesas propias: elige un despacho, la zona de trabajo o una sala nueva")
    otros = [q for q in [*hay, *(p["id"] for p in d["personajes"])] if q != i and donde_esta(d, q) == sala]
    if sala in FABRICA and suyo and otros:
        if not cambiar: raise Mal(f"en ese despacho está {hay.get(otros[0]) or otros[0]}. Si quiere que se cambien el sitio, repite con intercambiar=true")
        pone(otros[0], antes if antes and antes != "mercados" else "trabajo")
    if sala not in FABRICA and len(otros) >= MAX["por_sala"]: raise Mal(f"en esa sala ya hay {MAX['por_sala']} personas")
    if sala == "trabajo" and len(otros) >= 7: raise Mal("la zona de trabajo está llena")
    pone(i, sala)


def resumen(d, hay):
    n = {**{i: d["cambios"].get(i, {}).get("nombre") or f[0] for i, f in FABRICA.items()}, **{s["id"]: s["nombre"] for s in d["salas"]}}
    return {"agentes_de_verdad": [{"id": i, "nombre": d["agentes"].get(i, {}).get("nombre") or x, "sala": n.get(donde_esta(d, i), "zona de trabajo")} for i, x in hay.items()],
            "personajes_decorativos": [{"nombre": p["nombre"], "papel": p["papel"], "sala": n.get(p["sala"], "va por la oficina"), "aspecto": p["aspecto"]} for p in d["personajes"]],
            "salas": [{"id": i, "nombre": x, "nueva": i not in FABRICA} for i, x in n.items()],
            "muebles_y_carteles": [{**m, "sala": n[m["sala"]]} for m in d["muebles"]], "mosca": d["mosca"]}


def usar(a):
    """Una acción de Jarvis. Devuelve un texto JSON, o «ERROR: …» con lo que hay que decir o corregir."""
    try: return json.dumps(_usar(a if isinstance(a, dict) else {}), ensure_ascii=False)
    except Mal as e: return f"ERROR: {e}"
    except (TypeError, AttributeError, KeyError): return "ERROR: a esa petición le falta algo o tiene un dato que no vale; mira el formato"


def _usar(a):
    ac = a.get("accion")
    with _solo_uno():
        d, aviso = leer(); d = d or validar({}); hay = reales()
        if ac == "ver":
            r = resumen(d, hay)
            return {**r, "se_puede_deshacer": len(_historial()), **({"aviso": aviso} if aviso else {})}
        antes = json.loads(json.dumps(d)); dicho = ""
        if ac == "deshacer":
            h = _historial()
            if not h: raise Mal("no hay nada que deshacer")
            d = validar(h.pop()); _escribe(HISTORIAL, h); _escribe(ARCHIVO, d); return {"hecho": "Deshecho el último cambio.", "quedan": len(h)}
        if ac == "fabrica": d = validar({}); dicho = "La oficina vuelve a ser la de fábrica. Se puede deshacer."
        elif ac == "mosca":
            if not isinstance(a.get("si"), bool): raise Mal("dime si=true o si=false")
            d["mosca"] = a["si"]; dicho = "La mosca está en la oficina." if a["si"] else "La mosca se ha ido."
        elif ac == "persona":
            n = texto(a.get("nombre"), 28, "el nombre")
            if not n: raise Mal("falta el nombre")
            tipo, i = _quien(d, n, hay); nuevo = tipo is None
            if nuevo:
                if a.get("decorativo") is not True:
                    raise Mal(f"no hay nadie que se llame «{n}». Pregúntale qué quiere: un agente DE VERDAD que haga ese trabajo (gasta; créalo con la herramienta agentes, con su sí, y luego ponle sitio aquí) "
                              "o un personaje DECORATIVO, que solo adorna (repite con decorativo=true)")
                i = "deco-" + (clave(n) or "alguien"); base = i; k = 2
                while any(p["id"] == i for p in d["personajes"]): i = f"{base[:36]}-{k}"; k += 1
                d["personajes"].append({"id": i, "nombre": n, "papel": "", "aspecto": {}, "sala": None}); tipo = "personaje"
            elif tipo == "agente" and a.get("decorativo") is True: raise Mal(f"«{n}» es un agente de verdad. Ponle otro nombre al personaje decorativo")
            q = d["agentes"].setdefault(i, {}) if tipo == "agente" else next(p for p in d["personajes"] if p["id"] == i)
            if a.get("nombre_nuevo"): q["nombre"] = texto(a["nombre_nuevo"], 28, "el nombre")
            if a.get("papel") is not None:
                if tipo == "agente": raise Mal("el trabajo de un agente de verdad se cambia con la herramienta agentes, no aquí")
                q["papel"] = texto(a["papel"], 60, "el papel")
            if a.get("aspecto"): q["aspecto"] = {**q.get("aspecto", {}), **aspecto(a["aspecto"])}
            if a.get("sala"): _sentar(d, i, tipo, _sala(d, a["sala"]), hay, a.get("intercambiar") is True)
            dicho = (f"{n} ya está en la oficina, de decoración: no trabaja ni gasta." if nuevo else f"Cambiado: {q.get('nombre') or n}.")
        elif ac == "quitar_persona":
            tipo, i = _quien(d, a.get("nombre"), hay)
            if tipo == "agente": raise Mal("es un agente de verdad: aparece mientras exista. Para quitarlo hay que pararlo con la herramienta agentes, con su sí")
            if not tipo: raise Mal("no hay ningún personaje con ese nombre")
            d["personajes"] = [p for p in d["personajes"] if p["id"] != i]; dicho = "Quitado."
        elif ac == "sala":
            n = texto(a.get("nombre"), 28, "el nombre de la sala")
            if not n: raise Mal("falta el nombre de la sala")
            try: i = _sala(d, n)
            except Mal: i = None
            if i is None:
                i = "sala-" + (clave(n) or "nueva"); base = i; k = 2
                while any(s["id"] == i for s in d["salas"]): i = f"{base[:36]}-{k}"; k += 1
                d["salas"].append({"id": i, "nombre": n}); dicho = f"Sala nueva: {n}."
            else: dicho = f"Cambiada la sala {n}."
            q = d["cambios"].setdefault(i, {}) if i in FABRICA else next(s for s in d["salas"] if s["id"] == i)
            if a.get("nombre_nuevo"): q["nombre"] = texto(a["nombre_nuevo"], 28, "el nombre de la sala")
            for k in ("color", "suelo"):
                if a.get(k): q[k] = color(a[k])
        elif ac == "quitar_sala":
            i = _sala(d, a.get("nombre"))
            if i in FABRICA: raise Mal("las salas de fábrica no se quitan, pero sí puedes cambiarles el nombre, el color y los muebles")
            d["salas"] = [s for s in d["salas"] if s["id"] != i]; d["muebles"] = [m for m in d["muebles"] if m["sala"] != i]
            for q in [*d["personajes"], *d["agentes"].values()]:
                if q.get("sala") == i: q["sala"] = None
            dicho = "Quitada la sala, con sus muebles. Quien estaba dentro vuelve a su sitio de antes."
        elif ac == "mueble":
            m = next((m for m in d["muebles"] if m["id"] == a.get("id")), None) if a.get("id") is not None else None
            if a.get("id") is not None and not m: raise Mal("no hay ningún mueble con ese número; mira «ver»")
            if not m:
                t = clave(a.get("tipo"))
                if t not in MUEBLES: raise Mal("los muebles que hay son: " + ", ".join(MUEBLES))
                m = {"id": max([x["id"] for x in d["muebles"]], default=0) + 1, "tipo": t, "sala": _sala(d, a.get("sala")), "x": 50, "y": 50, "giro": 0}; d["muebles"].append(m)
            elif a.get("sala"): m["sala"] = _sala(d, a["sala"])
            if a.get("sitio"):
                s = SITIOS.get(clave(a["sitio"]).replace("-", " "))
                if not s: raise Mal("los sitios son: " + ", ".join(SITIOS))
                m["x"], m["y"] = s
            for k in ("x", "y"):
                if a.get(k) is not None: m[k] = _num(a[k], m[k])
            if a.get("giro") is not None:
                if a["giro"] not in (0, 90, 180, 270): raise Mal("el giro puede ser 0, 90, 180 o 270")
                m["giro"] = a["giro"]
            if a.get("color"): m["color"] = color(a["color"])
            if a.get("texto") is not None: m["texto"] = texto(a["texto"], 40, "el cartel")
            dicho = f"Puesto: {m['tipo']} (número {m['id']})."
        elif ac == "quitar_mueble":
            if not any(m["id"] == a.get("id") for m in d["muebles"]): raise Mal("no hay ningún mueble con ese número; mira «ver». Los que venían de fábrica no se quitan")
            d["muebles"] = [m for m in d["muebles"] if m["id"] != a["id"]]; dicho = "Quitado."
        else: raise Mal("acciones: ver, persona, quitar_persona, sala, quitar_sala, mueble, quitar_mueble, mosca, deshacer, fabrica")
        d = validar(d)
        if d == antes: return {"hecho": "Ya estaba así."}
        _escribe(HISTORIAL, [*_historial(), antes][-30:]); _escribe(ARCHIVO, d)
        return {"hecho": dicho, "se_ve": "En la pestaña Oficina de la app, en unos segundos."}


def para_la_app(personas=None):
    """Lo que dibuja la app. personas: las de oficina.py, a las que se suman aspecto, sitio y personajes decorativos."""
    d, aviso = leer()
    if personas is None: return {"ok": True, "oficina": d, "aviso": aviso}
    if d:
        for p in personas:
            x = d["agentes"].get(p["id"], {}); p.update({k: x[k] for k in ("nombre", "aspecto") if x.get(k)}); p["sala"] = donde_esta(d, p["id"]) if x.get("sala") else None
        personas += [{"id": p["id"], "nombre": p["nombre"], "rol": p["papel"], "aspecto": p["aspecto"], "sala": p["sala"], "estado": "libre", "tarea": "", "decorativo": True} for p in d["personajes"]]
    return {"oficina": d, "aviso": aviso, "nombres_salas": {i: f[0] for i, f in FABRICA.items()}}


if __name__ == "__main__":
    try: pedido = json.loads(sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != "-" else sys.stdin.read())
    except ValueError: print("ERROR: el JSON no es válido"); sys.exit(1)
    r = usar(pedido); print(r); sys.exit(1 if r.startswith("ERROR") else 0)
