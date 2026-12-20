"""Complemento 'mercado': expone la herramienta de datos de mercado de solo lectura como tool de Hermes.

No ejecuta comandos libres: solo /home/usuario/.local/bin/mercado con un subcomando de una lista
cerrada y argumentos validados (símbolos, fecha, números). Así funciona en tareas desatendidas del
Kanban sin abrir execute_code/terminal.
"""
import json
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
        "'tecnico' (1-3 símbolos: análisis técnico COMPLETO en varios marcos a la vez —1h, 4h, diario, semanal; 1h/4h solo "
        "cripto y EE. UU.—: EMA 9/21/50/200, MACD, RSI y RSI estocástico, Bollinger, Fibonacci del último tramo, divergencias, "
        "VWAP y perfil de volumen, patrones de velas, figuras y CONFLUENCIAS de niveles entre marcos; con velas cerradas); "
        "'velas' (1 símbolo: últimas N velas del marco con medias, RSI, ATR y niveles; 1h y 4h solo cripto y EE. UU.); "
        "'macro' (VIX, crédito, tipos, curva, dólar, petróleo, IPC, paro, bitcoin: para risk-on/off); "
        "'resultados' (presentaciones de resultados de EE. UU. próximos N días); "
        "'parecidas' (empresas parecidas de EE. UU. y su evolución); 'buscar' (símbolo de una empresa de EE. UU.); "
        "'precio-en' (cierre de un símbolo en una fecha); 'uso' (consultas de Europa gastadas hoy); "
        "'seguimiento' (estado de las ideas registradas: abiertas, condicionadas en espera y cerradas en 7 días); 'marcador' (aciertos históricos). "
        "Símbolos: AAPL, SPY (EE. UU.); IBE.MC, SAP.DE, MC.PA, ASML.AS, ENI.MI, SHEL.L (Europa, máx. ~15 al día); "
        "^GSPC ^NDX ^IBEX ^GDAXI ^STOXX50E (índices); BTC-USD, ETH-USD (cripto); EURUSD=X, XAUUSD; "
        "ES=F NQ=F GC=F CL=F (futuros aproximados con el índice o el contado). Si devuelve ERROR para un símbolo, "
        "NO inventes sus precios ni niveles."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "comando": {"type": "string", "enum": ["ficha", "tecnico", "velas", "macro", "resultados", "parecidas", "buscar", "precio-en", "uso",
                                                   "seguimiento", "marcador"]},
            "simbolos": {"type": "array", "items": {"type": "string"}, "maxItems": 8,
                         "description": "Para ficha (1-8), parecidas (1) y precio-en (1)."},
            "fecha": {"type": "string", "description": "AAAA-MM-DD, solo para precio-en."},
            "marco": {"type": "string", "enum": list(MARCO), "description": "Para ficha y velas: 1h, 4h, 1d (diario, por defecto) o 1w (semanal)."},
            "marcos": {"type": "array", "items": {"type": "string", "enum": list(MARCO)}, "maxItems": 4,
                       "description": "Solo para tecnico: qué marcos (por defecto todos los que tenga ese mercado)."},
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
    elif cmd == "tecnico":
        if not 1 <= len(sims) <= 3:
            return _err("tecnico necesita entre 1 y 3 símbolos")
        argv += sims
        mk = [m for m in (args.get("marcos") or []) if m in MARCO]
        if mk:
            argv += ["--marcos", ",".join(dict.fromkeys(mk))]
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
        cond, conds = idea.get("condicion"), idea.get("condiciones")
        if cond and conds:
            return _err("usa condicion (cierre diario sobre/bajo un nivel) o condiciones (indicadores y marcos), no las dos")
        if conds:
            if not isinstance(conds, list) or not 1 <= len(conds) <= 3 or not FECHA.match(str(idea.get("activa_hasta") or "")):
                return _err("condiciones necesita una lista de 1 a 3 partes y idea.activa_hasta (AAAA-MM-DD)")
            limpias = []
            for p in conds:
                if not isinstance(p, dict):
                    return _err("cada parte de condiciones es un objeto")
                q = {k: p[k] for k in ("dato", "periodo", "marco", "cond", "nivel", "ref") if p.get(k) not in (None, "")}
                for k in ("periodo", "nivel"):
                    if k in q and (isinstance(q[k], bool) or not isinstance(q[k], (int, float))):
                        return _err(f"{k} tiene que ser un número")
                for k in ("dato", "marco", "cond", "ref"):
                    if k in q and not re.match(r"^[a-z0-9\-]{1,20}$", str(q[k]).lower()):
                        return _err(f"{k} no válido")
                limpias.append(q)
            argv += ["--condiciones", json.dumps(limpias), "--activa-hasta", idea["activa_hasta"]]
            if isinstance(idea.get("entrada_prevista"), (int, float)) and not isinstance(idea.get("entrada_prevista"), bool):
                argv += ["--nivel", str(float(idea["entrada_prevista"]))]
        if cond:
            if not isinstance(cond, dict) or cond.get("si") not in ("cierre-sobre", "cierre-bajo") \
                    or not isinstance(cond.get("nivel"), (int, float)) or not FECHA.match(str(cond.get("activa_hasta") or "")):
                return _err("condicion necesita si (cierre-sobre o cierre-bajo), nivel (número) y activa_hasta (AAAA-MM-DD)")
            argv += ["--si", cond["si"], "--nivel", str(float(cond["nivel"])), "--activa-hasta", cond["activa_hasta"]]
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
        "cumplen el listón (probabilidad < 55% o riesgo/beneficio < 1:1,5), con invalidación a menos de 0,75 ATR del precio (0,5 en YA) "
        "o que repiten una idea viva: si la rechaza, NO la "
        "incluyas en el informe. Con 'condicion' registra una idea CONDICIONADA («si cierra por encima/debajo de N, "
        "entonces…»): solo cuenta si un cierre diario cumple la condición antes de activa_hasta, y el listón (R/B, "
        "distancia de la invalidación) se mide desde N. Con 'condiciones' (en vez de 'condicion') la condición puede ser sobre "
        "INDICADORES y en CUALQUIER MARCO, y combinar hasta 3 partes que deben cumplirse a la vez con velas cerradas "
        "(p. ej. RSI 4h cruza 30 hacia arriba; EMA9 cruza la EMA21; MACD cruza su señal; cierre de 4h bajo X y RSI diario < 40); "
        "el listón se mide desde idea.entrada_prevista (por defecto el nivel de un cierre si lo hay, si no el precio actual) y "
        "se rechaza si ya se cumple ahora. Se permiten dos condicionadas opuestas del mismo activo.")
    SCHEMA["parameters"]["properties"]["idea"] = {
        "type": "object", "description": "Solo para registrar.",
        "properties": {
            "simbolo": {"type": "string"}, "seccion": {"type": "string", "enum": ["YA", "SEMANA", "MES"]},
            "direccion": {"type": "string", "enum": ["alcista", "bajista"]},
            "objetivo": {"type": "number"}, "invalidacion": {"type": "number"},
            "prob": {"type": "number", "description": "probabilidad del escenario principal, 60-95"},
            "hasta": {"type": "string", "description": "AAAA-MM-DD, fin del plazo"},
            "catalizador": {"type": "string", "description": "evento y fecha, una línea"},
            "resumen": {"type": "string", "description": "la idea en una o dos frases"},
            "condicion": {"type": "object", "description": "Solo para ideas condicionadas.",
                          "properties": {
                              "si": {"type": "string", "enum": ["cierre-sobre", "cierre-bajo"],
                                     "description": "cierre diario por encima o por debajo del nivel"},
                              "nivel": {"type": "number", "description": "precio de la condición (un soporte o resistencia real)"},
                              "activa_hasta": {"type": "string", "description": "AAAA-MM-DD: último día en que puede cumplirse; anterior a 'hasta'"}},
                          "required": ["si", "nivel", "activa_hasta"]},
            "condiciones": {"type": "array", "maxItems": 3, "description": (
                "Condicionada sobre indicadores/marcos (alternativa a 'condicion'): todas las partes a la vez. Cada parte: dato "
                "(cierre, rsi, estocastico —la línea K—, macd, ema, sma), periodo (rsi/estocastico 14 por defecto; ema/sma obligatorio), "
                "marco (1h, 4h, 1d, 1w), cond (sobre, bajo, cruza-arriba, cruza-abajo) y O BIEN nivel (número) O BIEN ref "
                "(emaN o smaN —con cierre, ema o sma—, senal —con macd—, d —con estocastico—)."),
                "items": {"type": "object", "properties": {
                    "dato": {"type": "string", "enum": ["cierre", "rsi", "estocastico", "macd", "ema", "sma"]},
                    "periodo": {"type": "integer", "minimum": 2, "maximum": 200},
                    "marco": {"type": "string", "enum": list(MARCO)},
                    "cond": {"type": "string", "enum": ["sobre", "bajo", "cruza-arriba", "cruza-abajo"]},
                    "nivel": {"type": "number"}, "ref": {"type": "string"}},
                    "required": ["dato", "marco", "cond"]}},
            "activa_hasta": {"type": "string", "description": "Solo con 'condiciones': AAAA-MM-DD, último día en que puede cumplirse; anterior a 'hasta'."},
            "entrada_prevista": {"type": "number", "description": "Solo con 'condiciones' (opcional): precio desde el que se mide el listón."}},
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
