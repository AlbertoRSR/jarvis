"""Complemento 'rutinas' (5/12/2026, HUD 0.9.18): Tony crea programas sencillos hablando.

- «Cuando te diga "modo estudio", abre Spotify, pon la lista de lofi y abre el temario» → rutina con frases y pasos.
- «A las 8 de lunes a viernes ábreme el correo» → rutina con horario.
La herramienta `rutinas` las crea, lista, borra, pausa y ejecuta. Los pasos los hace motor.py SIN IA.
Gancho pre_llm_call: si lo que dice Tony es la frase de una rutina, se lanza al momento (sin esperar al modelo)
y a Jarvis solo se le avisa de que ya está en marcha.
"""
import importlib.util, json, logging, re, threading, time
from pathlib import Path

log = logging.getLogger("rutinas")
_s = importlib.util.spec_from_file_location("rutinas_motor", Path(__file__).with_name("motor.py"))
motor = importlib.util.module_from_spec(_s); _s.loader.exec_module(motor)

NOTA = re.compile(r"^\[Note: this message is a delegation.*?\]\n(\[Recent spoken conversation.*?\]\n)?\n?", re.S)
_lanzadas = {}  # (sesión, texto) → hora, para no lanzar dos veces la misma frase


# Frases de ejemplo para la pestaña «Qué sé hacer» de la app (0.9.18).
EJEMPLOS = {"rutinas": ["Cuando te diga «modo estudio», abre Spotify y el temario", "De lunes a viernes a las 8, ábreme el correo", "¿Qué rutinas tengo?", "Borra la rutina buenas noches"]}

SCHEMA = {
    "name": "rutinas",
    "description": (
        "Rutinas = PROGRAMAS pequeños que Tony te enseña y que ejecuta un motor sin IA (rápido y fiable), en orden, "
        "por la app de su PC. Se lanzan por FRASE (en cuanto la dice; te llega un aviso: no repitas los pasos), por "
        "HORARIO (aunque nadie te hable) o por EVENTO del PC (al encenderlo, al abrir un programa o un juego). Si la "
        "frase lleva «hasta las X» o «durante X horas», el modo de la rutina dura eso.\n"
        "Acciones: crear (nombre, frases y/o horario y/o evento, pasos), listar, borrar, pausar, reanudar, ejecutar (si la frase traía duración, pásala en minutos u hasta).\n"
        "PASOS (lista JSON en orden): acciones de la herramienta pc con sus campos ({accion: abrir_app|abrir_web|"
        "ir_a_pestana|enfocar|maximizar|atajo|volumen|musica|escribir|abrir_carpeta|bloquear|cerrar_pestana|cerrar_app, …}); "
        "{accion: esperar, segundos}; {accion: decir, texto} (se lo dices por voz); {accion: notificar, texto, interrumpir: true|false} (aviso en "
        "pantalla); {accion: telegram, texto}; {accion: jarvis, encargo} (te lo pide a TI, con tu memoria y "
        "herramientas, y tu respuesta se le dice por voz: para saludos o resúmenes que cambian cada vez); {accion: modo, "
        "nombre, activar: true|false, hasta: \"HH:MM\" | minutos} (modo «estudio» = la app vigila si abre un juego y le "
        "regaña); {accion: discord, que: silenciar|activar|alternar|ensordecer|entrar|colgar|volumen, servidor, canal, "
        "usuario, volumen 0-200}; {accion: spotify, que: playlist|volumen|pausa|seguir|siguiente|estado|dispositivo, nombre, volumen 0-100, dispositivo: "
        "movil|pc (en playlist: dónde ponerla si está disponible; si no, en el otro)}; en {accion: decir, texto} puedes "
        "usar {spotify} (dónde y qué suena, del último paso de Spotify) y {fin} (hasta cuándo dura el modo); "
        "{accion: si, cond, entonces: [pasos], si_no: [pasos]}.\n"
        "CONDICIONES (cond, una clave): {pestana: texto} (busca esa pestaña en sus navegadores y, si existe, la pone "
        "delante) · {ventana: texto} · {app_abierta: nombre} · {modo: nombre} · {hora_entre: [\"08:00\",\"14:00\"]} · "
        "{dias: [lun…dom]} · {primera_vez_hoy: true} · {dispositivo: texto} (p. ej. «Arctis») · {no: cond} · "
        "{todas: [conds]} · {alguna: [conds]}.\n"
        "HORARIO: {tipo: diario|semanal|una_vez, hora: \"HH:MM\", dias: [lun…] (semanal), fecha: \"AAAA-MM-DD\"}. "
        "EVENTO: {tipo: arranque (al encender el PC / abrir la app) | juego (abre un juego) | programa (nombre), cond}.\n"
        "PARA CAMBIAR UNA RUTINA usa crear con el MISMO nombre y los pasos completos (la sustituye). NUNCA edites "
        "~/.hermes/rutinas/rutinas.json con herramientas de archivos. Antes de cambiarla, mira cómo está con listar y "
        "aplica EXACTAMENTE lo que Tony pide (el orden importa: si dice «al empezar», el paso va al principio).\n"
        "Pasos que cierran cosas: solo con confirmado=true tras preguntarle. Para un aviso con IA en el futuro sigue "
        "existiendo «pendiente»; esto es para secuencias de acciones. Al crear, repítele en una frase qué hará y cuándo."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": ["crear", "listar", "borrar", "pausar", "reanudar", "ejecutar"]},
            "nombre": {"type": "string"},
            "frases": {"type": "array", "items": {"type": "string"}, "description": "crear: frases que la lanzan."},
            "pasos": {"type": "array", "items": {"type": "object"}, "description": "crear: los pasos, en orden."},
            "horario": {"type": "object", "description": "crear: opcional."},
            "evento": {"type": "object", "description": "crear: opcional, {tipo: arranque|juego|programa, nombre, cond}."},
            "confirmado": {"type": "boolean", "description": "crear: true si Tony ha aprobado pasos que cierran cosas."},
            "minutos": {"type": "integer", "description": "ejecutar: duración del modo de la rutina («modo estudio durante 10 minutos»)."},
            "hasta": {"type": "string", "description": "ejecutar: hora HH:MM hasta la que dura el modo («hasta las 20:00»)."},
        },
        "required": ["accion"],
        "additionalProperties": False,
    },
}


def _resumen_pasos(pasos):
    out = []
    for p in pasos:
        if p["accion"] == "si":
            c = json.dumps(p["cond"], ensure_ascii=False)
            out.append(f"si {c}: [{_resumen_pasos(p['entonces'])}]" + (f" si no: [{_resumen_pasos(p['si_no'])}]" if p.get("si_no") else ""))
        else:
            extra = p.get("nombre") or p.get("url") or p.get("ventana") or p.get("teclas") or p.get("subaccion") or p.get("que") or p.get("texto") or p.get("encargo") or p.get("segundos") or ""
            out.append(f"{p['accion']} {str(extra)[:40]}".strip())
    return "; ".join(out)


def _texto_rutina(r):
    partes = []
    if r.get("frases"):
        partes.append("frases: " + " / ".join(f"«{f}»" for f in r["frases"]))
    h = r.get("horario")
    if h:
        partes.append({"diario": f"cada día a las {h['hora']}", "semanal": f"{', '.join(h.get('dias', []))} a las {h['hora']}",
                       "una_vez": f"el {h.get('fecha')} a las {h['hora']}"}[h["tipo"]])
    ev = r.get("evento")
    if ev:
        partes.append({"arranque": "al encender el PC", "juego": "al abrir un juego", "programa": f"al abrir {ev.get('nombre')}"}[ev["tipo"]]
                      + (f" si {json.dumps(ev['cond'], ensure_ascii=False)}" if ev.get("cond") else ""))
    pasos = _resumen_pasos(r["pasos"])
    return f"{r['nombre']}{' (en pausa)' if not r.get('activa', True) else ''} — {' · '.join(partes) or 'solo a mano'} — pasos: {pasos}"


def handle(args, **_kw):
    a = args or {}
    acc = a.get("accion")
    d = motor.leer()
    if acc == "listar":
        return json.dumps({"rutinas": [_texto_rutina(r) for r in d.values()]} if d else {"rutinas": [], "detalle": "No hay rutinas todavía."}, ensure_ascii=False)
    if acc == "crear":
        nombre = str(a.get("nombre") or "").strip()
        if not nombre:
            return "ERROR: falta el nombre"
        frases = [str(f).strip() for f in (a.get("frases") or []) if str(f).strip()][:10]
        pasos, err = motor.validar_pasos(a.get("pasos"), a.get("confirmado") is True)
        if err:
            return "ERROR: " + err
        horario, err = motor.validar_horario(a.get("horario"))
        if err:
            return "ERROR: " + err
        evento, err = motor.validar_evento(a.get("evento"))
        if err:
            return "ERROR: " + err
        if not frases and not horario and not evento:
            return "ERROR: una rutina necesita al menos una frase, un horario o un evento que la lance"
        for rid, r in d.items():  # frase repetida en otra rutina
            if norm_set(frases) & norm_set(r.get("frases")) and motor.norm(r["nombre"]) != motor.norm(nombre):
                return f"ERROR: la frase ya la usa la rutina «{r['nombre']}»"
        viejo, _ = motor.buscar(d, nombre)
        rid = viejo or f"r{int(time.time())}{__import__('secrets').token_hex(2)}"
        d[rid] = {"nombre": nombre, "frases": frases, "pasos": pasos, "horario": horario, "evento": evento, "activa": True,
                  "creada": time.strftime("%Y-%m-%d %H:%M"), "ultima": d.get(rid, {}).get("ultima", 0)}
        motor.guardar(d); motor.log(f"{'actualizada' if viejo else 'creada'}: {_texto_rutina(d[rid])}")
        return json.dumps({"ok": True, "detalle": ("Actualizada: " if viejo else "Creada: ") + _texto_rutina(d[rid])}, ensure_ascii=False)
    rid, r = motor.buscar(d, a.get("nombre") or "")
    if not r:
        return f"ERROR: no encuentro la rutina «{a.get('nombre')}». Hay: " + (", ".join(x["nombre"] for x in d.values()) or "ninguna")
    if acc == "borrar":
        d.pop(rid); motor.guardar(d); motor.log(f"borrada: {r['nombre']}")
        return json.dumps({"ok": True, "detalle": f"Borrada la rutina «{r['nombre']}»"}, ensure_ascii=False)
    if acc in ("pausar", "reanudar"):
        d[rid]["activa"] = acc == "reanudar"; motor.guardar(d)
        return json.dumps({"ok": True, "detalle": f"Rutina «{r['nombre']}» {'reanudada' if acc == 'reanudar' else 'en pausa'}"}, ensure_ascii=False)
    if acc == "ejecutar":
        ctx = {k: a[k] for k in ("minutos", "hasta") if a.get(k)}
        return json.dumps({"ok": True, "detalle": motor.ejecutar(rid, "pedida a Jarvis", ctx)}, ensure_ascii=False)
    return f"ERROR: acción desconocida {acc!r}"


def norm_set(frases):
    return {motor.norm(f) for f in (frases or []) if motor.norm(f)}


def al_hablar(session_id=None, user_message=None, **_kw):
    """Si lo que acaba de decir Tony es la frase de una rutina, se lanza YA en segundo plano."""
    try:
        if not user_message or user_message.startswith("Eres el juez"):
            return None
        texto = NOTA.sub("", user_message).strip()
        rid, r = motor.frase_lanza(texto)
        if not rid:
            return None
        clave = (session_id, motor.norm(texto))
        if time.time() - _lanzadas.get(clave, 0) < 60:
            return None
        _lanzadas[clave] = time.time()
        threading.Thread(target=motor.ejecutar, args=(rid, f"frase «{texto[:60]}»", motor.duracion_de(texto)), daemon=True).start()
        return {"context": (f"[Rutinas: lo que acaba de decir Tony es la frase de su rutina «{r['nombre']}» y YA se está "
                            f"ejecutando sola ({_resumen_pasos(r['pasos'])[:500]}). No repitas "
                            "los pasos ni llames a herramientas para ello: dile en una frase corta que está en marcha.]")}
    except Exception as exc:  # nunca romper un turno
        log.warning("rutinas: %s", exc)
        return None


def register(ctx):
    ctx.register_tool(name="rutinas", toolset="rutinas", schema=SCHEMA, handler=handle, emoji="🔁")
    ctx.register_hook("pre_llm_call", al_hablar)
