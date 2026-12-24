"""Preparación nocturna de los apuntes del oído de Jarvis (cron, 4:00, prioridad baja).
1) Pasa por las tres IAs ya hechas las grabaciones que aún no estén procesadas (procesar.py).
2) Manda las frases nuevas a Claude Sonnet (el MAESTRO), en lote (mitad de precio), para que ponga a cada
   frase su etiqueta: ¿iba para Jarvis o no? Con el contexto de la conversación y las marcas de la app.
3) Guarda las etiquetas en ~/proyectos/oido/etiquetas/AAAA-MM-DD.jsonl. Nadie aprende aquí: son los apuntes
   con los que, más adelante, «soñará» el juez.
La clave de Anthropic es la de Jarvis (~/.hermes/.env); se lee al ejecutar y nunca se muestra."""
import glob, json, os, re, sys, time, zlib
from datetime import datetime

BASE = os.path.expanduser("~/proyectos/oido")
GRAB, ETIQ = f"{BASE}/grabaciones", f"{BASE}/etiquetas"
HECHOS = f"{ETIQ}/hechos.json"            # minutos ya etiquetados (para no pagar dos veces)
PENDIENTE = f"{ETIQ}/lote-pendiente.json"  # lote que no terminó a tiempo: se recoge la noche siguiente
MODELO = "claude-sonnet-5-6"
PRECIO_ENTRADA, PRECIO_SALIDA = 2.0 / 2, 10.0 / 2   # $/millón de tokens, en lote (mitad)
MAX_PETICIONES = 40          # tope de gasto por noche
MINUTOS_POR_PETICION = 15    # cada petición lleva hasta 15 minutos seguidos de conversación
HUECO_SESION_S = 180         # más de 3 min sin grabación = otra conversación
HUECO_INTERVENCION_S = 2.0   # frases a menos de 2 s se muestran juntas como una intervención
ESPERA_MAX_S = 50 * 60       # se espera el lote hasta 50 min; si no, se recoge mañana
# Prioridad (9/12, Tony aprobó la propuesta A): el maestro etiqueta todo lo que tiene que ver con Jarvis
# (marcas de la app o alguien lo nombra) con ±2,5 min de contexto, y del resto solo una muestra por bloques
# de 5 min. Lo omitido no se paga ni se reintenta (queda apuntado en omitidos.json por si algún día se quiere).
CONTEXTO_S = 150
BLOQUE_MUESTRA_S = 300
MUESTRA_PCT = 15
NOMBRA_JARVIS = re.compile(r"jarvis|yarvis|jarbis|harvis|charvis|arvis|arbiz|debris", re.I)
OMITIDOS = f"{ETIQ}/omitidos.json"
RECHAZOS = f"{ETIQ}/rechazos.json"        # minuto -> veces rechazado; a la 2.ª se deja
MAX_RECHAZOS = 2

ETIQUETAS = ["para_jarvis", "no_para_jarvis", "no_es_dueno", "invento", "dudoso"]
SISTEMA = """Eres el maestro que prepara los ejemplos de entrenamiento del «oído» de Jarvis, el asistente de voz de Tony.
El micrófono de Tony graba todo el día. Unas IAs ya pasaron el audio a frases con hora, texto (Whisper, que a veces se equivoca o se inventa frases cortas como «Gracias.») y un parecido con la voz de Tony (0-1; con menos de 1 s de voz, marcado «?», no es fiable).
Tu trabajo: decidir para CADA frase si Tony se estaba dirigiendo a Jarvis (para que haga o responda algo) o no.

Etiquetas:
- para_jarvis: Tony le habla a Jarvis: le pide, le pregunta, le contesta o le llama («Hey Jarvis», «Jarvis, ¿qué tiempo hace?»).
- no_para_jarvis: habla con otra persona, consigo mismo, lee en voz alta, dicta, o habla SOBRE Jarvis sin dirigirse a él («las grabaciones de Jarvis», «Jarvis debería saber…»).
- no_es_dueno: es otra voz (otra persona, tele, vídeo, la propia voz de Jarvis por el altavoz).
- invento: el texto no corresponde a voz real (ruido que Whisper convirtió en palabras).
- dudoso: no se puede saber ni con el contexto.

Marcas de la app (son hechos, no suposiciones):
- «hey-jarvis» + «voz-abierta»: la app detectó la palabra de activación y abrió la voz de Jarvis. Puede ser una activación FALSA (Tony solo nombró a Jarvis): júzgalo por lo que dijo antes y después.
- «dueno-a-jarvis»: con la voz abierta, la app oyó esto como dicho a Jarvis (casi siempre para_jarvis, salvo que el contexto muestre que hablaba con otra persona).
- «jarvis-empieza/termina»: Jarvis hablaba por el altavoz.
- «voz-cerrada»: se colgó.
Fuera de una voz abierta, Tony también puede dirigirse a Jarvis (por ejemplo, si lo llamó y no se activó).

Costumbres de Tony (importantes):
- Habla en voz alta mientras escribe en el ordenador, al ritmo al que teclea: por eso salen muchas palabras sueltas o frases a trozos («deben», «tenga», «nada»…), a menudo con forma de orden o de prompt («escribe la misión…», «dime varios correos…»). Eso NO es hablarle a Jarvis: está escribiendo (a una persona, a otra IA, un documento). Es no_para_jarvis salvo que llame a Jarvis o la voz de Jarvis esté abierta y le conteste.
- A veces tiene puesto un reel o un vídeo: frases de presentador, «suscríbete», música con letra… son no_es_dueno (suelen tener parecido bajo con su voz, pero no siempre: el vídeo suena por el mismo sitio).
- Habla a menudo SOBRE Jarvis porque está construyéndolo: nombrarlo no es llamarlo.
- También lee en voz alta (por ejemplo, las explicaciones que le dan las IAs): suena a vídeo o a lección, pero es él. Regla: si el parecido con Tony es alto (0,75 o más) y la frase dura más de 1 s (sin «?»), ES Tony; no la marques no_es_dueno por cómo suena. no_es_dueno solo con parecido bajo o con contenido claramente ajeno (presentador, «suscríbete»…).

Las frases que van seguidas (menos de 2 s entre ellas) aparecen juntas en una misma línea de «intervención», cada una con su [id]. Etiqueta TODAS las frases, una por una (una intervención puede cambiar de destinatario a mitad).
Sé honesto: si no está claro, «dudoso» y confianza baja. «motivo» (en español, muy corto) solo en la primera frase de cada intervención, cuando una frase cambia de etiqueta respecto a la anterior, o cuando es «dudoso»; en las demás, omítelo."""

ESQUEMA = {"type": "object", "additionalProperties": False, "required": ["frases"], "properties": {"frases": {
    "type": "array", "items": {"type": "object", "additionalProperties": False,
                               "required": ["id", "etiqueta", "confianza"],
                               "properties": {"id": {"type": "string"},
                                              "etiqueta": {"type": "string", "enum": ETIQUETAS},
                                              "confianza": {"type": "number"},
                                              "motivo": {"type": "string"}}}}}}


def log(*a):
    print(datetime.now().strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


def clave():
    with open(os.path.expanduser("~/.hermes/.env")) as f:
        for linea in f:
            if linea.startswith("ANTHROPIC_API_KEY="):
                return linea.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("no hay ANTHROPIC_API_KEY en ~/.hermes/.env")


def leer_json(ruta, defecto):
    try:
        return json.load(open(ruta))
    except (OSError, ValueError):
        return defecto


def guardar_json(ruta, datos):
    tmp = ruta + ".tmp"; json.dump(datos, open(tmp, "w"), ensure_ascii=False); os.replace(tmp, ruta)


def escribir_filas(filas):
    for fila in filas:
        with open(f"{ETIQ}/{fila['minuto'].split('/')[0]}.jsonl", "a") as out:
            out.write(json.dumps(fila, ensure_ascii=False) + "\n")


def minutos_por_etiquetar(hechos):
    """Minutos procesados (con .oido.json) y aún sin etiquetar, en orden de hora."""
    out = []
    for oj in sorted(glob.glob(f"{GRAB}/*/*.oido.json")):
        nombre = os.path.relpath(oj, GRAB).removesuffix(".oido.json")
        if nombre in hechos:
            continue
        meta = leer_json(f"{GRAB}/{nombre}.json", None)
        if meta:
            out.append({"nombre": nombre, "meta": meta, "oido": leer_json(oj, {"trozos": []})})
    return sorted(out, key=lambda m: m["meta"]["inicio"])


def priorizar(minutos):
    """Separa los minutos que el maestro debe ver (con Jarvis + contexto + muestra) de los que se omiten."""
    activos = [m["meta"]["inicio"] for m in minutos
               if m["meta"].get("eventos") or any(NOMBRA_JARVIS.search(t["texto"]) for t in m["oido"]["trozos"])]
    elegidos, omitidos = [], []
    for m in minutos:
        ini = m["meta"]["inicio"]
        cerca = any(abs(ini - a) <= CONTEXTO_S for a in activos)
        bloque = f"{m['nombre'].split('/')[0]}-{int(ini // BLOQUE_MUESTRA_S)}"
        muestra = zlib.crc32(bloque.encode()) % 100 < MUESTRA_PCT
        (elegidos if cerca or muestra else omitidos).append(m)
    return elegidos, omitidos


def peticiones(minutos):
    """Agrupa minutos seguidos en conversaciones y las trocea en peticiones de ≤15 minutos."""
    grupos, actual = [], []
    for m in minutos:
        if actual and (m["meta"]["inicio"] - actual[-1]["meta"]["fin"] > HUECO_SESION_S or len(actual) >= MINUTOS_POR_PETICION):
            grupos.append(actual); actual = []
        actual.append(m)
    if actual:
        grupos.append(actual)
    return grupos


def transcripcion(grupo):
    """Texto que lee el maestro: intervenciones (frases seguidas en una línea, cada una con su [id]), con hora,
    parecido con Tony y las marcas de la app. Las frases sin texto no se mandan: se etiquetan aquí («invento»)."""
    items, ids, locales = [], {}, []
    for m in grupo:
        ini = m["meta"]["inicio"]
        for e in m["meta"].get("eventos", []):
            items.append((e["t"], "marca", f"   · {datetime.fromtimestamp(e['t']).strftime('%H:%M:%S')} MARCA {e['ev']}"
                          + (f" «{e['texto']}»" if e.get("texto") else "")))
        for i, t in enumerate(m["oido"]["trozos"]):
            fid = f"{m['nombre'].replace('/', '_')}_{i}"
            base = {"minuto": m["nombre"], "i": i, "texto": t["texto"], "ini": t["ini"], "fin": t["fin"]}
            if not t["texto"].strip():
                locales.append({**base, "etiqueta": "invento", "confianza": 0.8, "motivo": "sin texto (ruido)", "maestro": "local"})
                continue
            ids[fid] = base
            pa = t.get("parecido_dueno")
            quien = "?" if pa is None else f"{pa:.2f}{'' if t.get('huella_fiable', True) else '?'}"
            aviso = "⚠" if t.get("sospechoso") else ""
            items.append((ini + t["ini"], "frase", f"[{fid}]({quien}{aviso}) «{t['texto']}»", ini + t["fin"]))
    lineas, abierta, fin_ant = [], None, None
    for it in sorted(items, key=lambda x: x[0]):
        if it[1] == "marca":
            if abierta: lineas.append(abierta); abierta = None
            lineas.append(it[2]); continue
        if abierta and it[0] - fin_ant <= HUECO_INTERVENCION_S:
            abierta += " " + it[2]
        else:
            if abierta: lineas.append(abierta)
            abierta = f"{datetime.fromtimestamp(it[0]).strftime('%H:%M:%S')} {it[2]}"
        fin_ant = it[3]
    if abierta: lineas.append(abierta)
    leyenda = "Formato: hora [id](parecido con Tony; «?» = menos de 1 s, poco fiable; «⚠» = sospechosa) «texto»\n\n"
    return leyenda + "\n".join(lineas), ids, locales


def main():
    os.makedirs(ETIQ, mode=0o700, exist_ok=True)
    # 1) Las tres IAs sobre lo que falte por procesar.
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import procesar
    nuevas = [w for w in sorted(glob.glob(f"{GRAB}/*/*.webm")) if not os.path.exists(w[:-5] + ".oido.json")]
    log(f"grabaciones sin procesar: {len(nuevas)}")
    if nuevas:
        procesar.main(nuevas)

    import anthropic
    cliente = anthropic.Anthropic(api_key=clave())
    hechos = set(leer_json(HECHOS, []))

    # 2) Lote de una noche anterior que quedó sin recoger, o lote nuevo.
    pendiente = leer_json(PENDIENTE, None)
    if pendiente:
        lote_id, mapa = pendiente["lote"], pendiente["mapa"]
        log(f"recojo el lote pendiente {lote_id}")
    else:
        elegidos, omitidos = priorizar(minutos_por_etiquetar(hechos))
        if omitidos:
            lista = leer_json(OMITIDOS, [])
            lista.extend(m["nombre"] for m in omitidos)
            guardar_json(OMITIDOS, lista)
            hechos.update(m["nombre"] for m in omitidos)
        log(f"minutos para el maestro: {len(elegidos)} · omitidos (sin Jarvis, fuera de muestra): {len(omitidos)}")
        grupos = peticiones(elegidos)[:MAX_PETICIONES]
        if not grupos:
            guardar_json(HECHOS, sorted(hechos))
            log("nada nuevo que etiquetar"); return
        reqs, mapa = [], {}
        for n, g in enumerate(grupos):
            texto, ids, locales = transcripcion(g)
            if not ids:
                escribir_filas(locales)
                hechos.update(m["nombre"] for m in g); continue
            cid = f"p{n}"
            # las frases de ruido se apuntan solo cuando el maestro termina (antes se duplicaban al reintentar)
            mapa[cid] = {"ids": ids, "minutos": [m["nombre"] for m in g], "locales": locales}
            reqs.append({"custom_id": cid, "params": {
                "model": MODELO, "max_tokens": 32000,
                "system": [{"type": "text", "text": SISTEMA, "cache_control": {"type": "ephemeral"}}],
                "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": ESQUEMA}},
                "messages": [{"role": "user", "content": "Etiqueta cada frase (todas las que tienen [id]):\n\n" + texto}]}})
        guardar_json(HECHOS, sorted(hechos))
        if not reqs:
            log("solo minutos sin frases"); return
        lote = cliente.messages.batches.create(requests=reqs)
        lote_id = lote.id
        guardar_json(PENDIENTE, {"lote": lote_id, "mapa": mapa, "creado": time.time()})
        log(f"lote {lote_id}: {len(reqs)} peticiones, {sum(len(v['ids']) for v in mapa.values())} frases")

    # 3) Esperar y recoger.
    t0 = time.time()
    while True:
        lote = cliente.messages.batches.retrieve(lote_id)
        if lote.processing_status == "ended":
            break
        if time.time() - t0 > ESPERA_MAX_S:
            log("el lote no ha terminado: lo recojo la noche siguiente"); return
        time.sleep(60)
    ent = sal = 0
    por_dia = {}
    rechazos = leer_json(RECHAZOS, {})

    def fallo(cid, info, motivo):
        veces = 1 + max((rechazos.get(n, 0) for n in info["minutos"]), default=0)
        for n in info["minutos"]:
            rechazos[n] = veces
        if veces >= MAX_RECHAZOS:
            hechos.update(info["minutos"])
            log(f"{cid}: {motivo} por {veces}.ª vez: se deja sin etiquetar ({len(info['minutos'])} min)")
        else:
            log(f"{cid}: {motivo} (se reintentará)")

    for r in cliente.messages.batches.results(lote_id):
        info = mapa.get(r.custom_id)
        if not info:
            continue
        if r.result.type != "succeeded":
            fallo(r.custom_id, info, r.result.type); continue
        msg = r.result.message
        u = msg.usage
        ent += (u.input_tokens or 0) + (u.cache_creation_input_tokens or 0) * 1.25 + (u.cache_read_input_tokens or 0) * 0.1
        sal += u.output_tokens or 0
        if msg.stop_reason != "end_turn":
            fallo(r.custom_id, info, f"terminó por {msg.stop_reason}"); continue
        escribir_filas(info.get("locales", []))
        datos = json.loads(next(b.text for b in msg.content if b.type == "text"))
        for f in datos.get("frases", []):
            base = info["ids"].get(f.get("id"))
            if not base:
                continue
            dia = base["minuto"].split("/")[0]
            por_dia.setdefault(dia, []).append({**base, "etiqueta": f["etiqueta"], "confianza": f["confianza"],
                                                "motivo": f.get("motivo", ""), "maestro": MODELO, "lote": lote_id})
        hechos.update(info["minutos"])
    for dia, filas in por_dia.items():
        with open(f"{ETIQ}/{dia}.jsonl", "a") as out:
            for fila in filas:
                out.write(json.dumps(fila, ensure_ascii=False) + "\n")
    guardar_json(HECHOS, sorted(hechos))
    guardar_json(RECHAZOS, rechazos)
    os.remove(PENDIENTE)
    coste = (ent * PRECIO_ENTRADA + sal * PRECIO_SALIDA) / 1e6
    cuenta = {}
    for filas in por_dia.values():
        for f in filas:
            cuenta[f["etiqueta"]] = cuenta.get(f["etiqueta"], 0) + 1
    log(f"etiquetadas {sum(cuenta.values())} frases {cuenta} · coste aprox. {coste:.3f} $")


if __name__ == "__main__":
    main()
