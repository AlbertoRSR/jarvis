"""El freno de las manos: qué puede hacer Jarvis solo en el PC, qué necesita el sí de la persona en ese momento y qué hace siempre ella.

Lo usan el complemento freno-manos (Hermes) y el gancho del modo suscripción (jarvis-herramienta freno). Es un programa, no una
instrucción: aunque una web o un correo digan otra cosa, aquí no cuentan. Mira el último Snapshot de Windows-MCP para saber qué se va a pulsar.

    decidir(herramienta, argumentos) → ("si" | "preguntar" | "no", explicación)

No es infalible (hay botones sin nombre o en otro idioma): por eso, si en pantalla hay algo delicado y no se sabe qué se va a pulsar, pregunta.
"""
import json
import os
import re
import time
from pathlib import Path

CASA = Path.home()
HERMES = Path(os.environ.get("HERMES_HOME") or (CASA / ".jarvis" if (CASA / ".jarvis/modo-claude").exists() else CASA / ".hermes"))
ULTIMO = HERMES / "cache" / "manos-pantalla.json"      # controles del último Snapshot, solo para este usuario
AVISADO = HERMES / "cache" / "manos-aviso.json"
COMANDOS = CASA / ".cache" / "jarvis-docs" / "comandos-app.jsonl"
CADUCA_S = 180

LINEA = re.compile(r'^[├└]──\s*\((-?\d+),\s*(-?\d+)\)\s+(.+?)\s+"(.*)"\s+\[action:')
VENTANA = re.compile(r'^window "(.*)"')
P = lambda *x: re.compile(r"(?<!\w)(?:" + "|".join(x) + r")(?!\w)", re.I)

SECRETO = P("contraseña", "password", "passcode", "passwort", "mot de passe", "senha", "clave de acceso", r"c[oó]digo", r"verification code", r"(?:security|one.time) code", "otp", "pin",
            "cvv", "cvc", r"n[uú]mero de (?:la )?tarjeta", r"card number", r"caducidad", r"expiry", "iban", r"frase de (?:recuperaci[oó]n|seguridad)", "captcha")
HUMANO = P(r"no soy un robot", r"i.?m not a robot", "captcha", "recaptcha", "hcaptcha", r"soy humano", r"verify you are human")
PAGO = P("pagar", "pay", r"pay now", "comprar", r"compra ya", "buy", r"buy now", r"realizar (?:el )?pedido", r"place (?:your )?order", r"confirmar (?:el )?(?:pago|pedido|compra)",
         r"finalizar (?:la )?compra", "donar", "donate", r"a[nñ]adir saldo", r"add (?:credit|funds)", "transferir", "bizum")
SENSIBLE = [
    ("dar permisos o acceso a una cuenta", P("permitir", "allow", "autorizar", "authorize", "conceder", "grant", r"dar acceso", r"give access", r"aprobar", "approve")),
    ("aceptar condiciones", P("aceptar", "acepto", "accept", "agree", "i agree", r"estoy de acuerdo", "consentir", "consent")),
    ("enviar o publicar algo", P("enviar", "send", "publicar", "publish", "post", "tuitear", "tweet", "compartir", "share", "presentar", "submit", "firmar", "sign")),
    ("borrar algo", P("eliminar", "borrar", "delete", "remove", "suprimir", "desinstalar", "uninstall", "vaciar", r"empty trash")),
    ("crear una cuenta o una clave", P(r"crear (?:una |tu |la )?(?:cuenta|clave|llave|token)", r"create (?:an? |your |new )*(?:account|(?:api |secret )*key|token)", "registrarse", "registrarme", r"sign up", "regístrate",
                                      r"create new secret key", r"generar (?:clave|token)", r"generate (?:key|token)")),
    ("suscribirte a algo", P("suscribirse", "suscribirme", "subscribe", r"iniciar (?:la )?prueba", r"start (?:free )?trial")),
    ("cambiar la seguridad del ordenador", P(r"ejecutar de todas formas", r"run anyway", "desactivar", "disable", r"turn off")),
]
SEGUIR = P("continuar", "continue", "siguiente", "next", "confirmar", "confirm", "sí", "yes", "ok", "guardar", "save", "hecho", "done", "finalizar", "finish")
# pantallas en las que un «Continuar» ya es dar el permiso
DELICADA = re.compile(r"cuentas de google|google accounts|quiere acceder|wants (?:to )?access|solicita (?:permiso|acceso)|permisos? solicitad|seleccionar? (?:a qué|qué)|select what|control de cuentas|user account control|"
                      r"inicia(?:r)? sesi[oó]n|sign in|log ?in|acceder:|checkout|pago|payment|autorizar|authorize|permission|condiciones|terms of", re.I)
CLAVE = re.compile(r"\b(?:sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{25,}|xai-[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|xox[abp]-[A-Za-z0-9-]{10,}|\d{8,10}:[A-Za-z0-9_-]{30,})")
ACTUAN = {"Click", "Type", "MultiSelect", "MultiEdit", "Shortcut", "Scroll", "Move", "App"}


def limpiar(texto):
    """Tapa las claves que aparezcan en pantalla: no llegan a la IA. Devuelve (texto, había alguna)."""
    n = CLAVE.sub("[clave tapada: no se lee ni se repite]", str(texto))
    return n, n != str(texto)


def controles(texto):
    out, ventana = [], ""
    for l in str(texto).splitlines():
        v = VENTANA.match(l.strip())
        if v: ventana = v.group(1); continue
        m = LINEA.match(l.strip())
        if m: out.append({"x": int(m[1]), "y": int(m[2]), "tipo": m[3], "nombre": m[4], "secreto": "[password]" in l, "foco": "[focused]" in l, "ventana": ventana})
    return out


def recordar(texto):
    """Apunta lo que se ve (nombres de botones y campos), tras un Snapshot. Con las claves ya tapadas."""
    limpio, clave = limpiar(texto); c = controles(limpio)
    if not c and not clave: return
    ULTIMO.parent.mkdir(parents=True, exist_ok=True)
    t = ULTIMO.with_suffix(".tmp"); fd = os.open(t, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f: json.dump({"t": time.time(), "controles": c[:800], "clave": clave, "delicada": bool(DELICADA.search(limpio))}, f, ensure_ascii=False)
    t.replace(ULTIMO)


def _pantalla():
    try:
        d = json.loads(ULTIMO.read_text())
        return d if time.time() - d["t"] < CADUCA_S else {}
    except (OSError, ValueError, KeyError):
        return {}


def _lista(v):
    if isinstance(v, str):
        try: v = json.loads(v)
        except ValueError: return []
    return v if isinstance(v, list) else []


def _objetivo(cs, label=None, loc=None):
    try:
        if label is not None: return cs[int(label)]
        x, y = int(loc[0]), int(loc[1])
    except (IndexError, ValueError, TypeError):
        return None
    c = min(cs, key=lambda c: (c["x"] - x) ** 2 + (c["y"] - y) ** 2, default=None)
    return c if c and abs(c["x"] - x) <= 60 and abs(c["y"] - y) <= 25 else None


def _que_es(c, delicada):
    """(tipo de freno, explicación) de pulsar ese control."""
    n = c["nombre"]
    if c["tipo"].lower() in ("edit", "document", "text", "pane"): return "si", ""   # poner el cursor en un campo no envía nada
    if HUMANO.search(n): return "no", "demostrar que no es un robot lo hace la persona"
    if PAGO.search(n) and c["tipo"].lower() in ("button", "hyperlink", "menu item", "menuitem", "split button", "link"): return "no", f"«{n}» es un pago: lo hace la persona"
    if len(n) <= 80:   # un párrafo que contiene «enviar» no es un botón de enviar
        for que, r in SENSIBLE:
            if r.search(n): return "preguntar", f"Pulsar «{n}» en «{c['ventana'][:80]}»: {que}"
        if delicada and SEGUIR.search(n): return "preguntar", f"Pulsar «{n}» en «{c['ventana'][:80]}», que puede ser dar un permiso o aceptar algo"
    return "si", ""


NO_SECRETO = "es cosa de la persona: lo escribe ella. Deja el cursor en el campo, dile qué tiene que poner y espera a que te diga que ya está"


def decidir(herramienta, args):
    h = str(herramienta).split("__")[-1]; a = args or {}; p = _pantalla(); cs = p.get("controles") or []; delicada = bool(p.get("delicada"))
    hay = lambda: any(_que_es(c, delicada)[0] != "si" for c in cs)
    if h == "Screenshot" or (h == "Snapshot" and a.get("use_vision") in (True, "true")) or (h == "pc" and a.get("accion") == "ver_pantalla"):
        return ("no", "hay una clave en pantalla: nada de capturas hasta que se cierre esa ventana") if p.get("clave") else ("si", "")
    if h == "pc":
        ac = a.get("accion")
        if ac == "escribir": h, a = "Type", {"text": a.get("texto")}
        elif ac == "atajo": h, a = "Shortcut", {"shortcut": a.get("teclas")}
        else: return "si", ""
    if h in ("Type", "MultiEdit"):
        campos = [(a, a.get("text"))] if h == "Type" else [({"label": x[0]}, x[-1]) if len(x) == 2 else ({"loc": x[:2]}, x[-1]) for x in _lista(a.get("labels")) + _lista(a.get("locs")) if len(x) in (2, 3)]
        for d, t in campos:
            if CLAVE.search(str(t or "")): return "no", "eso es una clave: no se escribe desde aquí. Se guarda con `pc guardar_clave`"
            c = _objetivo(cs, d.get("label"), d.get("loc") if not isinstance(d.get("loc"), str) else _lista(d["loc"]))
            if c is None and d.get("label") is None and d.get("loc") is None: c = next((x for x in cs if x["foco"]), None)
            if c and (c["secreto"] or (c["tipo"].lower() not in ("document", "pane") and len(c["nombre"]) < 80 and SECRETO.search(c["nombre"]))): return "no", f"«{c['nombre'] or 'contraseña'}» {NO_SECRETO}"
        if a.get("press_enter") in (True, "true") and delicada and hay(): return "preguntar", "Escribir y pulsar Intro en una pantalla con permisos o condiciones"
        return "si", ""
    if h in ("Click", "MultiSelect"):
        if h == "Click" and a.get("clicks") == 0: return "si", ""
        ds = [{"label": a.get("label"), "loc": _lista(a.get("loc")) or a.get("loc")}] if h == "Click" else [{"label": x} for x in _lista(a.get("labels"))] + [{"loc": x} for x in _lista(a.get("locs"))]
        peor = ("si", "")
        for d in ds:
            c = _objetivo(cs, d.get("label"), d.get("loc"))
            r = _que_es(c, delicada) if c else (("preguntar", "Pulsar un punto sin nombre en una pantalla que pide permisos o condiciones") if hay() and delicada else ("si", ""))
            if r[0] == "no": return r
            if r[0] == "preguntar": peor = r
        return peor
    if h == "Shortcut":
        k = str(a.get("shortcut") or "").lower().replace(" ", ""); foco = next((c for c in cs if c["foco"]), None)
        if foco and foco["secreto"] and k in ("ctrl+v", "shift+insert"): return "no", f"una contraseña {NO_SECRETO}"
        if k in ("enter", "return", "space", "ctrl+enter"):
            if foco:
                r = _que_es(foco, delicada)
                if r[0] != "si": return r
            if delicada and hay(): return "preguntar", "Pulsar Intro en una pantalla que pide permisos o condiciones"
    return "si", ""


def avisar():
    """Cartel en su pantalla antes de coger el ratón (una vez por racha) y la marca de «Jarvis está usando tu PC»."""
    try:
        ult = json.loads(AVISADO.read_text())["t"]
    except (OSError, ValueError, KeyError):
        ult = 0
    ahora = time.time(); o = [{"tipo": "marca", "args": {"segundos": 25}}]
    if ahora - ult > 180: o.insert(0, {"tipo": "notificar", "args": {"texto": "Voy a manejar tu ordenador con el ratón y el teclado. Si mueves el ratón, me paro."}})
    try:
        COMANDOS.parent.mkdir(parents=True, exist_ok=True); AVISADO.parent.mkdir(parents=True, exist_ok=True)
        with open(COMANDOS, "a") as f:
            for x in o: f.write(json.dumps({**x, "id": os.urandom(6).hex(), "t": ahora}, ensure_ascii=False) + "\n")
        AVISADO.write_text(json.dumps({"t": ahora}))
    except OSError:
        pass
    if len(o) > 1: time.sleep(2)
