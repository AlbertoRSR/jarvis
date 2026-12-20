"""Datos estables de Tony (4/12/2026), fase B de la memoria automática.

Cada noche (cron, 4:40) Sonnet lee las conversaciones del día (voz y Telegram) y apunta los datos de la vida de Tony
que seguirán valiendo en el futuro: sus cosas, su gente, sus proyectos, sus decisiones y preferencias. Ejemplo: «Tiene
un bonsái de olmo chino (llegó en noviembre); está en la ventana y necesita riego cada 3 días».
Jarvis no tiene que acordarse de apuntar nada: lo hace este programa. Los datos van a datos.jsonl y el índice de
recuerdos los trata como recuerdos prioritarios.

Uso: datos.py [AAAA-MM-DD ...]   (sin fecha: ayer y hoy hasta ahora; 'todo': desde el principio, día a día)
Coste: ~0,02-0,06 $ por día de conversación (Sonnet 5.5, esfuerzo bajo).
"""
import json, os, re, sqlite3, sys, time
from datetime import date, datetime, timedelta
from pathlib import Path

H = Path.home()
DB = H / ".hermes/state.db"
VOZ = H / ".hermes/cache/voz_hablado"
BASE = H / ".local/share/recuerdos"
DATOS = BASE / "datos.jsonl"
HECHOS = BASE / "datos-dias.json"   # días ya procesados (y hasta qué hora)
LOG = BASE / "datos.log"
MODELO = "claude-sonnet-5-5"
NOTA = re.compile(r"^\[Note: this message is a delegation.*?\]\n(\[Recent spoken conversation.*?\]\n)?\n?", re.S)

SISTEMA = """Eres el archivero de Jarvis, el asistente personal de Tony. Lees sus conversaciones de un día con Jarvis (por voz
y por Telegram) y mantienes la lista de DATOS ESTABLES de su vida: lo que dentro de semanas seguirá siendo útil que
Jarvis sepa sin que Tony lo repita.

Sí son datos: sus cosas y mascotas (y su estado), su gente, sus proyectos y en qué punto están, decisiones que ha tomado,
preferencias y manías («no quiere avisos por Telegram»), compromisos y fechas que le afectan, rutinas, sitios, cuentas
o servicios que usa (sin contraseñas ni claves), y lo que Jarvis le dijo que él va a seguir (p. ej. «su bonsái necesita riego cada 3 días»).
No son datos: la charla del momento, preguntas sueltas de cultura general, el tiempo de un día, órdenes ya cumplidas
sin consecuencia, secretos, claves, datos de salud de terceros, ni nada íntimo de su familia más allá de lo imprescindible.

Reglas:
- Cada dato es UNA frase en español, autocontenida (se entiende sola, con nombres propios y sin «eso»), con fecha
  cuando importa («desde el 4/12/2026…»).
- Usa la lista actual (con ids): no repitas lo que ya está; si algo cambió, «cambia» con su id y la frase nueva;
  si quedó obsoleto o era falso, «borra».
- Si lo dijo Jarvis y Tony le corrigió, vale lo de Tony.
- Pocos y buenos: normalmente 0-8 por día."""

ESQUEMA = {"type": "object", "additionalProperties": False, "required": ["cambios"], "properties": {
    "cambios": {"type": "array", "items": {"type": "object", "additionalProperties": False,
                                           "required": ["accion", "id", "dato", "tema"], "properties": {
        "accion": {"type": "string", "enum": ["nuevo", "cambia", "borra"]},
        "id": {"type": "integer", "description": "id del dato existente (cambia/borra); 0 si es nuevo"},
        "dato": {"type": "string"}, "tema": {"type": "string", "description": "una o dos palabras: plantas, estudios, trabajo…"}}}}}}


def log(*a):
    with open(LOG, "a") as f:
        print(datetime.now().strftime("%Y-%m-%d %H:%M:%S"), *a, file=f, flush=True)
    print(*a, flush=True)


def clave():
    with open(H / ".hermes/.env") as f:
        for linea in f:
            if linea.startswith("ANTHROPIC_API_KEY="):
                return linea.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("no hay ANTHROPIC_API_KEY")


def leer_datos():
    if not DATOS.exists():
        return []
    return [json.loads(l) for l in DATOS.read_text().splitlines() if l.strip()]


def transcripcion(dia, desde_ts=0):
    """Lo hablado ese día, en orden: [hh:mm vía] Quién: texto."""
    ini = time.mktime(dia.timetuple()); fin = ini + 86400
    ini = max(ini, desde_ts)
    filas = []
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con_voz = set()
    for ses, via, rol, txt, ts in con.execute(
            """SELECT m.session_id, s.source, m.role, m.content, m.timestamp FROM messages m JOIN sessions s ON s.id = m.session_id
               WHERE s.source IN ('telegram', 'api_server') AND m.role IN ('user', 'assistant') AND m.timestamp >= ? AND m.timestamp < ?
               AND m.content IS NOT NULL""", (ini, fin)):
        t = re.sub(r"\s+", " ", NOTA.sub("", txt)).strip()
        if not t:
            continue
        v = "voz" if via == "api_server" else "Telegram"
        filas.append((ts, f"[{time.strftime('%H:%M', time.localtime(ts))} {v}] {'Tony' if rol == 'user' else 'Jarvis'}: "
                          f"{t[:700] if rol == 'assistant' else t[:1500]}"))
    con.close()
    for f in VOZ.glob("*.json") if VOZ.exists() else []:
        try:
            d = json.loads(f.read_text())
        except ValueError:
            continue
        for x in d.get("turnos", []):
            ts = float(x.get("ts") or 0)
            if ini <= ts < fin and x.get("texto"):
                q = "Tony" if x.get("quien") == "Tony" else "Voz de Jarvis"
                filas.append((ts, f"[{time.strftime('%H:%M', time.localtime(ts))} voz hablada] {q}: {x['texto'][:600]}"))
    filas.sort()
    ultimo = filas[-1][0] if filas else 0
    # quitar duplicados exactos (lo que se dijo por voz y se pasó a Jarvis)
    vistos, out = set(), []
    for _, l in filas:
        k = re.sub(r"\W+", "", l.split(":", 1)[-1].lower())[:80]
        if k not in vistos:
            vistos.add(k); out.append(l)
    return "\n".join(out), ultimo


def procesar_dia(cliente, dia, desde_ts=0):
    texto, ultimo = transcripcion(dia, desde_ts)
    if len(texto) < 200:
        return 0, 0.0
    datos = leer_datos()
    lista = "\n".join(f"[{d['id']}] ({d['tema']}) {d['dato']}" for d in datos) or "(vacía)"
    msg = cliente.messages.create(
        model=MODELO, max_tokens=8000, system=SISTEMA,
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": ESQUEMA}},
        messages=[{"role": "user", "content": f"LISTA ACTUAL DE DATOS:\n{lista}\n\nCONVERSACIONES DEL {dia.strftime('%d/%m/%Y')}:\n{texto[-150000:]}"}])
    u = msg.usage
    coste = (u.input_tokens * 3 + u.output_tokens * 15) / 1e6
    cambios = json.loads(next(b.text for b in msg.content if b.type == "text"))["cambios"]
    por_id = {d["id"]: d for d in datos}
    nid = max(por_id, default=0)
    for c in cambios:
        if c["accion"] == "nuevo" and c["dato"].strip():
            nid += 1
            por_id[nid] = {"id": nid, "dato": c["dato"].strip(), "tema": c["tema"], "ts": ultimo, "dia": dia.isoformat()}
        elif c["accion"] == "cambia" and c["id"] in por_id:
            por_id[c["id"]].update(dato=c["dato"].strip(), tema=c["tema"], ts=ultimo, dia=dia.isoformat())
        elif c["accion"] == "borra":
            por_id.pop(c["id"], None)
    tmp = DATOS.with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(d, ensure_ascii=False) + "\n" for d in sorted(por_id.values(), key=lambda d: d["id"])))
    tmp.replace(DATOS)
    log(f"{dia}: {len(cambios)} cambios ({', '.join(c['accion'] for c in cambios)}), {len(por_id)} datos, {coste:.3f} $")
    return len(cambios), coste


def main(a):
    import anthropic
    cliente = anthropic.Anthropic(api_key=clave())
    hechos = json.loads(HECHOS.read_text()) if HECHOS.exists() else {}
    if a[:1] == ["todo"]:
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
        primero = con.execute("SELECT MIN(started_at) FROM sessions WHERE source IN ('telegram','api_server')").fetchone()[0]
        con.close()
        d, dias = date.fromtimestamp(primero), []
        while d <= date.today():
            dias.append(d); d += timedelta(days=1)
    elif a:
        dias = [date.fromisoformat(x) for x in a]
    else:
        dias = [date.today() - timedelta(days=1), date.today()]
    total = 0.0
    for d in dias:
        desde = float(hechos.get(d.isoformat(), 0))
        if desde >= time.mktime(d.timetuple()) + 86400:
            continue  # día ya cerrado
        _, c = procesar_dia(cliente, d, desde)
        total += c
        hechos[d.isoformat()] = time.time()
        HECHOS.write_text(json.dumps(hechos))
    log(f"total {total:.3f} $")


if __name__ == "__main__":
    main(sys.argv[1:])
