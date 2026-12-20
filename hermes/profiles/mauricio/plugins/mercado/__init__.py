"""Complemento 'mercado': expone la herramienta de datos de mercado de solo lectura como tool de Hermes.

No ejecuta comandos libres: solo /home/usuario/.local/bin/mercado con un subcomando de una lista
cerrada y argumentos validados (símbolos, fecha, números). Así funciona en tareas desatendidas del
Kanban sin abrir execute_code/terminal.
"""
import os
import re
import subprocess

# Solo el economista puede registrar ideas (el complemento sabe en qué perfil está instalado).
ES_ECONOMISTA = "/profiles/economista/" in os.path.abspath(__file__)
ES_MAURICIO = "/profiles/mauricio/" in os.path.abspath(__file__)
MARCO = ("1h", "4h", "1d", "1w")

SCRIPT = "/home/usuario/.local/bin/mercado"
SIMBOLO = re.compile(r"^[A-Za-z0-9.^=\-]{1,20}$")
FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TEXTO = re.compile(r"^[\w .,&'\-]{1,60}$", re.UNICODE)

SCHEMA = {
    "name": "mercado",
    "description": (
        "Datos de mercado REALES de solo lectura. comando: "
        "'ficha' (con marco 1d, por defecto: precio, variaciones, medias, RSI, ATR, volumen, soportes/resistencias; en EE. UU. además sector, "
        "fundamentales, próximos resultados, analistas y empresas parecidas) para 1-8 símbolos; con marco 1h/4h/1w: medias, RSI, ATR, niveles y últimas velas en ese marco; "
        "'velas' (1 símbolo: últimas N velas del marco con medias, RSI, ATR y niveles; 1h y 4h solo cripto y EE. UU.); "
        "'macro' (VIX, crédito, tipos, curva, dólar, petróleo, IPC, paro, bitcoin: para risk-on/off); "
        "'resultados' (presentaciones de resultados de EE. UU. próximos N días); "
        "'parecidas' (empresas parecidas de EE. UU. y su evolución); 'buscar' (símbolo de una empresa de EE. UU.); "
        "'precio-en' (cierre de un símbolo en una fecha); 'uso' (consultas de Europa gastadas hoy); "
        "'seguimiento' (estado de las ideas registradas: abiertas y cerradas en 7 días); 'marcador' (aciertos históricos). "
        "Símbolos: AAPL, SPY (EE. UU.); IBE.MC, SAP.DE, MC.PA, ASML.AS, ENI.MI, SHEL.L (Europa, máx. ~15 al día); "
        "^GSPC ^NDX ^IBEX ^GDAXI ^STOXX50E (índices); BTC-USD, ETH-USD (cripto); EURUSD=X, XAUUSD; "
        "ES=F NQ=F GC=F CL=F (futuros aproximados con el índice o el contado). Si devuelve ERROR para un símbolo, "
        "NO inventes sus precios ni niveles."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "comando": {"type": "string", "enum": ["ficha", "velas", "macro", "resultados", "parecidas", "buscar", "precio-en", "uso",
                                                   "seguimiento", "marcador"]},
            "simbolos": {"type": "array", "items": {"type": "string"}, "maxItems": 8,
                         "description": "Para ficha (1-8), parecidas (1) y precio-en (1)."},
            "fecha": {"type": "string", "description": "AAAA-MM-DD, solo para precio-en."},
            "marco": {"type": "string", "enum": list(MARCO), "description": "Para ficha y velas: 1h, 4h, 1d (diario, por defecto) o 1w (semanal)."},
            "n_velas": {"type": "integer", "minimum": 1, "maximum": 60, "description": "Solo para velas (por defecto 20)."},
            "dias": {"type": "integer", "minimum": 1, "maximum": 30, "description": "Solo para resultados (por defecto 7)."},
            "min_ingresos_musd": {"type": "number", "minimum": 0, "description": "Solo para resultados: ingresos trimestrales estimados mínimos en millones de $ (por defecto 2000)."},
            "texto": {"type": "string", "description": "Solo para buscar: nombre de la empresa."},
        },
        "required": ["comando"],
        "additionalProperties": False,
    },
}


def _err(msg):
    return f"ERROR: {msg}"


def handle_mercado(args, **_kw):
    cmd = (args or {}).get("comando")
    sims = [s.strip() for s in (args.get("simbolos") or []) if isinstance(s, str) and s.strip()]
    for s in sims:
        if not SIMBOLO.match(s):
            return _err(f"símbolo no válido: {s!r}")
    argv = [SCRIPT, cmd]
    if cmd == "ficha":
        if not 1 <= len(sims) <= 8:
            return _err("ficha necesita entre 1 y 8 símbolos")
        argv += sims
        if args.get("marco") in MARCO:
            argv += ["--marco", args["marco"]]
    elif cmd == "velas":
        if len(sims) != 1:
            return _err("velas necesita 1 símbolo")
        argv += [sims[0], "--marco", args.get("marco") if args.get("marco") in MARCO else "1d",
                 "--n", str(int(args.get("n_velas") or 20))]
    elif cmd == "alerta":
        if not ES_MAURICIO:
            return _err("las alertas las gestiona Mauricio")
        al = args.get("alerta") or {}
        acc = al.get("accion")
        if acc == "lista":
            argv += ["lista"]
        elif acc == "cancelar":
            if not re.match(r"^a[0-9a-f]{6}$", str(al.get("id") or "")):
                return _err("id de alerta no válido")
            argv += ["cancelar", al["id"]]
        elif acc == "crear":
            if not SIMBOLO.match(str(al.get("simbolo") or "")):
                return _err("símbolo no válido")
            if al.get("dato") not in ("precio", "cierre", "sma", "rsi") or al.get("cond") not in ("sobre", "bajo") \
                    or not isinstance(al.get("nivel"), (int, float)):
                return _err("crear necesita dato (precio/cierre/sma/rsi), cond (sobre/bajo) y nivel (número)")
            argv += ["crear", "--simbolo", al["simbolo"], "--dato", al["dato"], "--cond", al["cond"], "--nivel", str(float(al["nivel"])),
                     "--marco", al.get("marco") if al.get("marco") in MARCO else "1d", "--perfil", "mauricio",
                     "--urgente", "si" if al.get("urgente") else "no"]
            if al.get("periodo"):
                argv += ["--periodo", str(int(al["periodo"]))]
            if al.get("nota"):
                argv += ["--nota", str(al["nota"]).replace("\n", " ")[:300]]
            if al.get("posicion"):
                if not re.match(r"^(?!.*\.\.)[A-Za-z0-9/.=\-]{1,24}-\d{8}T\d{4}(-\d{2,4})?$", str(al["posicion"])):
                    return _err("posicion no válida (usa el id de `diario posiciones`)")
                argv += ["--posicion", str(al["posicion"])]
        else:
            return _err("alerta.accion debe ser crear, lista o cancelar")
    elif cmd == "parecidas":
        if len(sims) != 1:
            return _err("parecidas necesita 1 símbolo")
        argv += sims
    elif cmd == "precio-en":
        f = args.get("fecha") or ""
        if len(sims) != 1 or not FECHA.match(f):
            return _err("precio-en necesita 1 símbolo y fecha AAAA-MM-DD")
        argv += [sims[0], f]
    elif cmd == "resultados":
        argv.append(str(int(args.get("dias") or 7)))
        if args.get("min_ingresos_musd") is not None:
            argv += ["--min", str(float(args["min_ingresos_musd"]))]
    elif cmd == "buscar":
        t = (args.get("texto") or "").strip()
        if not TEXTO.match(t):
            return _err("texto de búsqueda no válido")
        argv.append(t)
    elif cmd == "registrar":
        if not ES_ECONOMISTA:
            return _err("solo el economista puede registrar ideas")
        idea = args.get("idea") or {}
        claves = ["simbolo", "seccion", "direccion", "objetivo", "invalidacion", "prob", "hasta", "catalizador", "resumen"]
        for k in claves:
            v = idea.get(k)
            if v in (None, ""):
                return _err(f"falta idea.{k}")
            argv += [f"--{k}", str(v).replace("\n", " ")[:500]]
        if not SIMBOLO.match(str(idea["simbolo"])) or not FECHA.match(str(idea["hasta"])):
            return _err("símbolo o fecha 'hasta' no válidos")
    elif cmd == "descartar":
        if not ES_ECONOMISTA:
            return _err("solo el economista puede apuntar descartes")
        d = args.get("descarte") or {}
        if not d.get("simbolo") or not d.get("motivo"):
            return _err("falta descarte.simbolo o descarte.motivo")
        if not SIMBOLO.match(str(d["simbolo"])):
            return _err("símbolo no válido")
        for k in ("simbolo", "motivo", "direccion", "seccion", "objetivo", "invalidacion", "prob"):
            if d.get(k) not in (None, ""):
                argv += [f"--{k}", str(d[k]).replace("\n", " ")[:400]]
    elif cmd not in ("macro", "uso", "seguimiento", "marcador"):
        return _err(f"comando desconocido: {cmd!r}")
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        return _err("la consulta tardó demasiado; inténtalo con menos símbolos")
    out = (r.stdout or "").strip()
    if r.returncode not in (0, 1) and not out:
        return _err("la herramienta de datos falló")
    return out[:20000] or _err("sin respuesta de la herramienta de datos")


if ES_ECONOMISTA:
    SCHEMA["parameters"]["properties"]["comando"]["enum"] += ["registrar", "descartar"]
    SCHEMA["description"] += (
        " 'registrar' guarda una idea en el registro oficial (precio de referencia = el real actual). RECHAZA las que no "
        "cumplen el listón (probabilidad < 60% o riesgo/beneficio < 1:2), con invalidación a menos de 1 ATR del precio (0,5 en YA) "
        "o que repiten una idea abierta: si la rechaza, NO la "
        "incluyas en el informe.")
    SCHEMA["parameters"]["properties"]["idea"] = {
        "type": "object", "description": "Solo para registrar.",
        "properties": {
            "simbolo": {"type": "string"}, "seccion": {"type": "string", "enum": ["YA", "SEMANA", "MES"]},
            "direccion": {"type": "string", "enum": ["alcista", "bajista"]},
            "objetivo": {"type": "number"}, "invalidacion": {"type": "number"},
            "prob": {"type": "number", "description": "probabilidad del escenario principal, 60-95"},
            "hasta": {"type": "string", "description": "AAAA-MM-DD, fin del plazo"},
            "catalizador": {"type": "string", "description": "evento y fecha, una línea"},
            "resumen": {"type": "string", "description": "la idea en una o dos frases"}},
        "required": ["simbolo", "seccion", "direccion", "objetivo", "invalidacion", "prob", "hasta", "catalizador", "resumen"]}
    SCHEMA["description"] += (" 'descartar' apunta una candidata que has estudiado y no propones (con el motivo y, si los tenías, "
                              "dirección, niveles y prob) para que después se revise si el descarte fue acertado.")
    SCHEMA["parameters"]["properties"]["descarte"] = {
        "type": "object", "description": "Solo para descartar.",
        "properties": {
            "simbolo": {"type": "string"}, "motivo": {"type": "string", "description": "por qué no la propones, una o dos frases"},
            "direccion": {"type": "string", "enum": ["alcista", "bajista", "ninguna"]},
            "seccion": {"type": "string", "enum": ["YA", "SEMANA", "MES"]},
            "objetivo": {"type": "number"}, "invalidacion": {"type": "number"}, "prob": {"type": "number"}},
        "required": ["simbolo", "motivo"]}


def register(ctx):
    ctx.register_tool(name="mercado", toolset="mercado", schema=SCHEMA, handler=handle_mercado, emoji="📈")


if ES_MAURICIO:
    SCHEMA["parameters"]["properties"]["comando"]["enum"] += ["alerta"]
    SCHEMA["description"] += (
        " 'alerta' (solo Mauricio): crear, listar o cancelar avisos que un programa vigila cada 5 minutos y que te llegan a Tony "
        "por Telegram con tu bot: dato 'precio', 'cierre' (de una vela YA cerrada del marco), 'sma' o 'rsi' (con periodo, "
        "calculados como TradingView, con la vela en curso), 'sobre'/'bajo' un nivel. Si salta entre las 0 y las 8 h, el aviso "
        "espera a las 8:00 salvo que sea urgente (solo cuando Tony lo diga). Rechaza la alerta si ya se cumple ahora. "
        "Salta una sola vez. Las ideas del economista ya se vigilan solas (objetivo, invalidación y activación de las condicionadas): no las dupliques.")
    SCHEMA["parameters"]["properties"]["alerta"] = {
        "type": "object", "description": "Solo para alerta.",
        "properties": {
            "accion": {"type": "string", "enum": ["crear", "lista", "cancelar"]},
            "id": {"type": "string", "description": "para cancelar (ej. a1b2c3d)"},
            "simbolo": {"type": "string"}, "dato": {"type": "string", "enum": ["precio", "cierre", "sma", "rsi"]},
            "periodo": {"type": "integer", "description": "para sma (200 = 200 DMA en diario) o rsi (14)"},
            "marco": {"type": "string", "enum": list(MARCO), "description": "1d por defecto; 1w para medias semanales (50 WMA)"},
            "cond": {"type": "string", "enum": ["sobre", "bajo"]}, "nivel": {"type": "number"},
            "urgente": {"type": "boolean", "description": "true solo si Tony dice que es urgente: avisa también de 0 a 8 h"},
            "nota": {"type": "string", "description": "qué quería hacer Tony cuando salte (con sus palabras)"},
            "posicion": {"type": "string", "description": "id de una posición abierta (de `diario posiciones`) si la alerta es su stop u objetivo: se borra sola cuando se cierra"}},
        "required": ["accion"]}
