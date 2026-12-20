"""Complemento 'vigilantes-correo': Jarvis crea y gestiona vigilantes de correo. El trabajo fijo (mirar buzones cada
X minutos, saber qué es nuevo, avisar por Telegram) lo hace ~/.hermes/scripts/vigilar_correo.py (tarea programada
sin IA, cada minuto); la IA solo entra para decidir la importancia en modo "importantes".
Datos: ~/.hermes/vigilantes/v-*.json
"""
import datetime as dt
import fcntl
import importlib.util
import os
import re
import time
from pathlib import Path

HOME = Path(os.environ.get("HERMES_HOME") or Path(__file__).resolve().parents[2])
SCRIPT = HOME / "scripts/vigilar_correo.py"


def _vc():
    s = importlib.util.spec_from_file_location("vigilar_correo", str(SCRIPT))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


SCHEMA = {
    "name": "vigilante_correo",
    "description": (
        "Vigilantes de correo: un programa mira los buzones cada X minutos y avisa a Tony por Telegram (en todas "
        "tus vías queda constancia). Úsalo cuando Tony quiera enterarse de correos sin preguntar: «avísame de lo "
        "importante de MiProyecto», «avísame cuando conteste Ana», «durante 2 días dime cada correo de la universidad», "
        "«mira cada hora si llega la factura y, cuando llegue, guárdala…». Buzones: 'gmail', "
        "'proyecto' (proyecto@ejemplo.com), 'negocio' (negocio@ejemplo.com, solo lectura). Modos: 'todos' (cada "
        "correo nuevo que cumpla el filtro; sin IA, gratis) o 'importantes' (una IA barata filtra con el criterio; "
        "si no das criterio usa el de siempre: personas concretas que piden algo a Tony, nada automático). "
        "'una_vez' = se termina tras el primer aviso (un correo concreto). 'accion' = además te despierta con ese "
        "encargo cuando llegue (con los datos del correo). Lo que ya está en el buzón al crearlo no se avisa. "
        "Antes de crear uno con filtro, usa 'probar' para ver qué correos de los últimos días lo cumplen y ajustar. "
        "Acciones: 'crear', 'probar', 'lista', 'pausar', 'reanudar', 'cambiar' (id + campos nuevos), 'borrar' (id)."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion_herramienta": {"type": "string",
                                   "enum": ["crear", "probar", "lista", "pausar", "reanudar", "cambiar", "borrar"]},
            "id": {"type": "string", "description": "Para pausar, reanudar, cambiar o borrar (v-…)."},
            "nombre": {"type": "string", "description": "Nombre corto que verá Tony, p. ej. «Respuesta de ACVIU»."},
            "cuentas": {"type": "array", "items": {"type": "string", "enum": ["gmail", "proyecto", "negocio"]}},
            "de": {"type": "array", "items": {"type": "string"},
                   "description": "Remitente contiene (nombre, dirección o dominio). Varios = cualquiera de ellos."},
            "asunto": {"type": "array", "items": {"type": "string"}, "description": "Asunto contiene (varios = O)."},
            "texto": {"type": "array", "items": {"type": "string"}, "description": "El correo contiene (varios = O)."},
            "etiqueta_gmail": {"type": "string", "description": "Solo Gmail: limitar a una etiqueta (p. ej. 'universidad')."},
            "carpeta": {"type": "string", "description": "Solo MiProyecto/MiNegocio: carpeta (por defecto 'inbox')."},
            "modo": {"type": "string", "enum": ["todos", "importantes"]},
            "criterio": {"type": "string",
                         "description": "Modo importantes: qué le importa a Tony aquí, con sus palabras."},
            "cada_min": {"type": "integer", "minimum": 1, "maximum": 1440,
                         "description": "Cada cuántos minutos mirar (por defecto 15)."},
            "una_vez": {"type": "boolean"},
            "accion": {"type": "string", "description": "Opcional: qué harás tú cuando llegue, con TODOS los datos "
                       "necesarios (al despertar no recordarás esta conversación)."},
            "contexto": {"type": "string", "description": "Quién lo pidió, cuándo, por qué vía y qué aprobó Tony."},
            "caduca_horas": {"type": "integer", "minimum": 1, "maximum": 8760,
                             "description": "Opcional: dejar de vigilar pasado este tiempo (si no, hasta que se borre)."},
            "avisar_acumulado": {"type": "boolean", "description": "Para 'reanudar': true = avisar también de lo "
                                 "que llegó mientras estaba en pausa (p. ej. por la mañana); por defecto no."},
            "probar_dias": {"type": "integer", "minimum": 1, "maximum": 30,
                            "description": "Para 'probar': cuántos días hacia atrás mirar (por defecto 7)."},
        },
        "required": ["accion_herramienta"],
        "additionalProperties": False,
    },
}

_FILTRO = ("de", "asunto", "texto", "etiqueta_gmail")


def _err(m):
    return f"ERROR: {m}"


def _describe(v):
    f = v.get("filtro") or {}
    partes = []
    for k, n in (("de", "de"), ("asunto", "asunto"), ("texto", "texto"), ("etiqueta_gmail", "etiqueta")):
        if f.get(k):
            partes.append(f"{n}: {', '.join(f[k]) if isinstance(f[k], list) else f[k]}")
    filtro = "; ".join(partes) or "cualquier correo"
    extra = [f"cada {v['cada_min']} min", v["modo"]]
    if v.get("una_vez"):
        extra.append("una vez")
    if v.get("accion"):
        extra.append("con encargo")
    if v.get("caduca"):
        extra.append(f"hasta {v['caduca'][5:16].replace('T', ' ')}")
    estado = v["estado"] + (f", último error: {v['ultimo_error'][:120]}" if v.get("ultimo_error") else "") \
        + (f", la IA falla desde {v['ia_error_desde'][5:16].replace('T', ' ')}: {v.get('ia_ultimo_error', '')[:100]}"
           if v.get("ia_error_desde") else "")
    return (f"- {v['id']} «{v['nombre']}» [{estado}] {', '.join(v['cuentas'])} · {filtro} · {', '.join(extra)} · "
            f"{v.get('avisos', 0)} aviso(s)" + (f", último {v['ultimo_aviso'][5:16].replace('T', ' ')}"
                                                if v.get("ultimo_aviso") else ""))


def _validar(vc, v):
    if not v.get("cuentas") or any(c not in vc.CUENTAS for c in v["cuentas"]):
        return "indica 'cuentas' (gmail, proyecto, negocio)"
    if v["modo"] not in ("todos", "importantes"):
        return "modo 'todos' o 'importantes'"
    if not (1 <= int(v["cada_min"]) <= 1440):
        return "cada_min entre 1 y 1440"
    if v.get("filtro", {}).get("etiqueta_gmail") and v["cuentas"] != ["gmail"]:
        return "etiqueta_gmail solo vale para un vigilante de solo Gmail"
    if v["modo"] == "todos" and not any(v["filtro"].get(k) for k in _FILTRO) and not v.get("una_vez") \
            and int(v["cada_min"]) < 5:
        return "avisar de TODO correo cada menos de 5 minutos sería muy pesado: sube cada_min o pon filtro"
    return None


def _aplicar_campos(vc, v, args):
    for k in ("nombre", "modo", "criterio", "accion", "contexto", "carpeta"):
        if args.get(k) is not None:
            v[k] = str(args[k]).strip()[:3000]
    if args.get("cuentas") is not None:
        v["cuentas"] = list(dict.fromkeys(args["cuentas"]))
    if args.get("cada_min") is not None:
        v["cada_min"] = int(args["cada_min"])
    if args.get("una_vez") is not None:
        v["una_vez"] = bool(args["una_vez"])
    f = dict(v.get("filtro") or {})
    for k in _FILTRO:
        if args.get(k) is not None:
            f[k] = args[k] if k == "etiqueta_gmail" else [s for s in args[k] if s.strip()]
    v["filtro"] = {k: x for k, x in f.items() if x}
    v["filtro_gmail"], v["filtro_himalaya"] = vc.construir_filtros(v["filtro"])
    if args.get("caduca_horas"):
        v["caduca"] = (vc.ahora() + dt.timedelta(hours=int(args["caduca_horas"]))).isoformat(timespec="minutes")


def handle(args, **kw):
    """Con el mismo cerrojo que el programa: crear/cambiar no se pisa con una comprobación en curso."""
    vc = _vc()
    vc.DIR.mkdir(parents=True, exist_ok=True)
    with open(vc.DIR / ".cerrojo", "w") as c:
        for _ in range(300):  # hasta ~60 s (una vuelta con IA puede tardar)
            try:
                fcntl.flock(c, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                time.sleep(0.2)
        else:
            return _err("el vigilante está ocupado; inténtalo en un minuto")
        try:
            return _handle(vc, args or {}, **kw)
        except Exception as e:
            return _err(f"{e!r}"[:500])


def _cargar(vc, i):
    if not re.fullmatch(r"v-\d{8}-\d{4}-[0-9a-f]{4}", i or ""):
        return None
    p = vc.DIR / f"{i}.json"
    if not p.exists():
        return None
    import json
    return json.loads(p.read_text())


def _handle(vc, args, **kw):
    a = args.get("accion_herramienta")
    if a == "lista":
        vs = [v for v in vc.leer_todos() if v.get("estado") != "borrado"]
        act = [v for v in vs if v["estado"] in ("activo", "pausado")]
        fin = [v for v in vs if v["estado"] not in ("activo", "pausado")][-5:]
        if not vs:
            return "No hay vigilantes de correo."
        out = (["ACTIVOS O PAUSADOS:"] + [_describe(v) for v in act]) if act else ["No hay vigilantes activos."]
        if fin:
            out += ["TERMINADOS RECIENTES:"] + [_describe(v) for v in fin]
        return "\n".join(out)

    if a in ("pausar", "reanudar", "borrar", "cambiar"):
        v = _cargar(vc, args.get("id"))
        if not v or v.get("estado") == "borrado":
            return _err("id no válido (míralo con 'lista')")
        if a == "pausar":
            v["estado"] = "pausado"
            v["pausado_desde"] = time.time()
        elif a == "reanudar":
            v["estado"] = "activo"
            v.pop("ultima_comprobacion", None)
            if not args.get("avisar_acumulado"):  # lo llegado en la pausa no se avisa de golpe
                v["vistos"] = None
                v["creado_ts"] = time.time()
            # con avisar_acumulado se conservan los vistos: la próxima vuelta avisa de lo llegado en la pausa
            v.pop("pausado_desde", None)
        elif a == "borrar":
            v["estado"] = "borrado"
        else:
            antes = (dict(v.get("filtro") or {}), list(v["cuentas"]), v.get("carpeta"))
            _aplicar_campos(vc, v, args)
            e = _validar(vc, v)
            if e:
                return _err(e)
            if (v["filtro"], v["cuentas"], v.get("carpeta")) != antes:
                v["vistos"] = None  # buzones/filtro nuevos: punto de partida nuevo
                v["creado_ts"] = time.time()
                v.pop("ultima_comprobacion", None)
        vc.guardar(v)
        return f"Hecho ({a}).\n" + _describe(v)

    if a not in ("crear", "probar"):
        return _err("acción desconocida")

    v = {"id": vc.nuevo_id(), "nombre": "", "cuentas": [], "modo": "importantes", "cada_min": 15, "una_vez": False,
         "estado": "activo", "creado": vc.ahora().isoformat(timespec="minutes"), "creado_ts": time.time(),
         "via": str(kw.get("platform") or ""), "vistos": None, "avisos": 0}
    _aplicar_campos(vc, v, args)
    if not v["nombre"]:
        v["nombre"] = "Correo " + "/".join(v["cuentas"])
    e = _validar(vc, v)
    if e:
        return _err(e)

    if a == "probar":
        dias = int(args.get("probar_dias") or 7)
        prueba = dict(v, vistos=[], creado_ts=time.time() - dias * 86400 + 86400)
        nuevos, errores = vc.comprobar(prueba)
        out = [f"PRUEBA (no se ha creado nada). Correos de los últimos {dias} días que cumplen el filtro: {len(nuevos)}"]
        out += [f"- [{c['cuenta_corta']}] {c['fecha']} · {c['de_corto']} · «{c['asunto'][:90]}»" for c in nuevos[:15]]
        if len(nuevos) > 15:
            out.append(f"…y {len(nuevos) - 15} más.")
        if errores:
            out.append("ERRORES: " + "; ".join(errores)[:400])
        out.append(f"(Gmail busca: {v['filtro_gmail']} · MiProyecto/MiNegocio buscan: {v['filtro_himalaya'] or 'todo'})")
        return "\n".join(out)

    # crear: lo que ya hay en el buzón se da por visto ahora mismo, para no avisar de lo antiguo
    nuevos, errores = vc.comprobar(v)
    if errores:
        return _err("no he podido mirar los buzones para empezar: " + "; ".join(errores)[:400])
    v["vistos"] = [c["clave"] for c in nuevos]
    v["ultima_comprobacion"] = vc.ahora().isoformat(timespec="seconds")
    vc.guardar(v)
    vc.log(f"{v['id']} creado ({v['via']}): {v['nombre']}; punto de partida {len(nuevos)} correos")
    return ("Vigilante creado y en marcha. Lo que ya estaba en el buzón no se avisará.\n" + _describe(v)
            + "\nAvisaré a Tony por Telegram en cuanto llegue algo que lo cumpla.")


def register(ctx):
    ctx.register_tool(name="vigilante_correo", toolset="vigilantes-correo", schema=SCHEMA, handler=handle, emoji="📬")
