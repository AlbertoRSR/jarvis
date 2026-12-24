"""Complemento 'hilo-comun': omnipresencia del asistente.

Hermes no deja que dos vías (Telegram y la voz del HUD) compartan una conversación. Este complemento
consigue lo mismo de otra forma: antes de cada respuesta, en una conversación de una vía, le añade
al asistente lo que se ha dicho por las OTRAS vías desde la última vez (mensajes de Tony y del
asistente, sin herramientas). Así sabe lo hablado por voz cuando contesta por Telegram y al revés.

Solo lee ~/.hermes/state.db (o el del perfil). Las vías se configuran en CANALES; las conversaciones
que no son de ninguna vía (tareas del tablero, cron, terminal) no reciben nada.
Para otro perfil (p. ej. Mauricio): copiar la carpeta a <perfil>/plugins/ y ajustar CANALES.
"""
import json
import logging
import os
import re
import sqlite3
import time
from pathlib import Path

log = logging.getLogger("hilo-comun")

# Carpeta del perfil: la de HERMES_HOME o la que contiene plugins/hilo-comun.
HOME = Path(os.environ.get("HERMES_HOME") or Path(__file__).resolve().parents[2])
DB = HOME / "state.db"
ESTADO = HOME / "cache" / "hilo_comun.json"
EPOCA = HOME / "cache" / "conversacion_comun.json"
VOZ_MARCA = HOME / "cache" / "voz_activa.json"  # la escribe el puente del HUD
VOZ_HABLADO = HOME / "cache" / "voz_hablado"     # TODO lo hablado en cada llamada (lo guarda el puente)  # hora del último /new (de cualquier vía)

# Vías del asistente: nombre -> condición SQL sobre la tabla sessions (s.).
CANALES = {
    "Telegram": "s.source = 'telegram' AND s.session_key LIKE 'agent:main:telegram:dm:%'",
    "voz": "s.source = 'api_server' AND s.id NOT LIKE 'jarvis-hud-chat-%'",  # el servidor de API solo lo usa el puente (PC y móvil)
    "chat de la app": "s.source = 'api_server' AND s.id LIKE 'jarvis-hud-chat-%'",  # chat escrito, cuando no hay voz
}
# Vías que también ven sus PROPIAS conversaciones anteriores (cada "Hey Jarvis" abre una nueva).
# Telegram no: allí /new sirve para empezar limpio.
CONTINUA_PROPIA = {"voz", "chat de la app"}
VOZ_ACTIVA_S = 240      # la voz cuenta como "activa" si hubo mensaje de voz en los últimos 4 min
VENTANA_H = 24 * 7      # tope de seguridad: nunca más de 7 días atrás (lo normal: desde el último /new)
MAX_MENSAJES = 60       # como mucho, los 60 últimos (además del presupuesto de caracteres)
MAX_POR_MENSAJE = 4000  # caracteres por mensaje (antes 900: se perdían finales de mensajes largos)
PRESUPUESTO = 20000     # caracteres en total por turno; lo más reciente primero
NOTA_VOZ = re.compile(r"^\[Note: this message is a delegation.*?\]\n(\[Recent spoken conversation.*?\]\n)?\n", re.S)


def _leer_estado():
    try:
        return json.loads(ESTADO.read_text())
    except (OSError, ValueError):
        return {}


def _guardar_estado(d):
    try:
        ESTADO.parent.mkdir(parents=True, exist_ok=True)
        tmp = ESTADO.with_suffix(".tmp")
        tmp.write_text(json.dumps(d))
        tmp.replace(ESTADO)
    except OSError as exc:
        log.warning("hilo-comun: no se pudo guardar el estado: %s", exc)


def _limpiar(rol, texto):
    texto = (texto or "").strip()
    if rol == "user":
        texto = NOTA_VOZ.sub("", texto, count=1).strip()
        if texto.startswith("[Note:"):  # formato inesperado: quedarse con lo último
            texto = texto.rsplit("]\n\n", 1)[-1].strip()
    if len(texto) > MAX_POR_MENSAJE:
        texto = texto[:MAX_POR_MENSAJE] + " […recortado: el mensaje completo está en esa conversación; búscalo con session_search si lo necesitas]"
    return texto


_por_confirmar = {}


def al_terminar_turno(session_id=None, **_kw):
    """Turno completado con éxito: ahora sí se marca como visto lo que se le enseñó."""
    try:
        pend = _por_confirmar.pop(session_id, None)
        if pend:
            estado = _leer_estado()
            estado[pend[0]] = pend[1]
            _guardar_estado(estado)
    except Exception as exc:
        _traza(f"confirmar: {exc!r}")


def _hora(ts):
    return time.strftime("%H:%M", time.localtime(ts))


def _leer_epoca():
    try:
        return json.loads(EPOCA.read_text())
    except (OSError, ValueError):
        return {"desde": 0, "origen": ""}


def _nueva_epoca(origen, ts=None):
    d = {"desde": ts or time.time(), "origen": origen}
    try:
        EPOCA.parent.mkdir(parents=True, exist_ok=True)
        tmp = EPOCA.with_suffix(".tmp"); tmp.write_text(json.dumps(d)); tmp.replace(EPOCA)
    except OSError as exc:
        log.warning("hilo-comun: no se pudo guardar la época: %s", exc)
    _traza(f"nueva conversación común desde {origen}")
    return d


def _traza(msg):
    try:
        with open(HOME / "cache" / "hilo_comun.log", "a") as f:
            f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")
    except OSError:
        pass


def contexto(session_id=None, **_kw):
    _traza(f"turno sesion={session_id} plataforma={_kw.get('platform')}")
    if not session_id or not DB.exists():
        return None
    try:
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=3)
        try:
            actual = None
            for nombre, cond in CANALES.items():
                if con.execute(f"SELECT 1 FROM sessions s WHERE s.id = ? AND {cond}", (session_id,)).fetchone():
                    actual = nombre
                    break
            if actual is None:
                return None  # tablero, cron, terminal…: nada
            inicio_sesion = (con.execute("SELECT started_at FROM sessions WHERE id = ?", (session_id,)).fetchone()
                             or [0])[0] or 0
            epoca = _leer_epoca()
            if actual == "Telegram" and inicio_sesion > float(epoca.get("desde") or 0) + 5 \
                    and session_id != epoca.get("telegram_reiniciado"):
                epoca = _nueva_epoca("Telegram (/new)", inicio_sesion)  # /new en Telegram = nueva para todos
            desde_epoca = float(epoca.get("desde") or 0)
            estado = _leer_estado()
            visto = estado.get(actual, {})
            desde = max(time.time() - VENTANA_H * 3600, desde_epoca)
            if visto.get("sesion") == session_id:
                desde = max(desde, float(visto.get("ts") or 0))
            # ¿Tony está hablando por voz ahora mismo? (último mensaje de voz hace poco)
            voz_hace = None
            if actual == "Telegram" and "voz" in CANALES:
                ult = con.execute(f"""SELECT MAX(m.timestamp) FROM messages m JOIN sessions s ON s.id = m.session_id
                                     WHERE {CANALES['voz']} AND m.timestamp > ?""", (desde_epoca,)).fetchone()[0]
                try:  # el puente apunta cuándo se abre la voz y cada encargo, aunque Jarvis aún no haya recibido nada
                    marca = float(json.loads(VOZ_MARCA.read_text()).get("epoch") or 0)
                except (OSError, ValueError):
                    marca = 0
                ult = max(ult or 0, marca if marca > desde_epoca else 0)
                if ult and time.time() - ult < VOZ_ACTIVA_S:
                    voz_hace = int(time.time() - ult)
            otros = [(n, c) for n, c in CANALES.items() if n != actual or n in CONTINUA_PROPIA]
            filas = []
            for nombre, cond in otros:
                etiqueta = f"{nombre} (conversación anterior)" if nombre == actual else nombre
                filas += [(etiqueta, *r) for r in con.execute(
                    f"""SELECT m.role, m.content, m.timestamp, m.session_id FROM messages m JOIN sessions s ON s.id = m.session_id
                        WHERE {cond} AND m.session_id != ? AND m.role IN ('user', 'assistant')
                          AND m.timestamp > ? AND COALESCE(m.active, 1) = 1
                          AND m.content IS NOT NULL AND TRIM(m.content) != ''""",
                    (session_id, desde))]
            # Lo hablado por voz (aunque la voz no se lo pasara a Jarvis). De esas llamadas, los encargos que
            # SÍ llegaron a Jarvis ya están dentro de lo hablado: se quitan para no verlos dos veces.
            # Desde la v0.5 de la app cada intervención trae un número (id) y su texto crece mientras Tony habla:
            # se recuerda cuánto se ha visto de cada una (clave archivo#id → caracteres) y se vuelve a enseñar,
            # completa, si ha crecido. Así no se pierde el final de algo dicho mientras otra vía lo leía.
            vistos_voz = dict(visto.get("voz") or {}) if visto.get("sesion") == session_id else {}
            base_voz = max(time.time() - VENTANA_H * 3600, desde_epoca)
            if "voz" in [n for n, _ in otros]:
                con_hablado = set()
                for fh in sorted(VOZ_HABLADO.glob("*.json")) if VOZ_HABLADO.exists() else []:
                    try:
                        dh = json.loads(fh.read_text())
                    except (OSError, ValueError):
                        continue
                    ses = str(dh.get("sesion_hermes") or "")
                    if ses and session_id.startswith(ses.split("-g")[0]):
                        continue  # es esta misma llamada: ya lo tiene
                    con_hablado.add(ses.split("-g")[0])
                    for x in dh.get("turnos", []):
                        rol_h = "user" if x["quien"] == "Tony" else "hablado"
                        if "id" in x:
                            if float(x.get("ts") or 0) <= base_voz:
                                continue  # anterior a la conversación nueva (o demasiado antiguo)
                            clave, largo = f"{fh.stem}#{x['id']}", len(x["texto"])
                            ya = int(vistos_voz.get(clave) or 0)
                            if largo > ya:
                                filas.append(("voz (lo hablado" + (", completado)" if ya else ")"), rol_h,
                                              x["texto"], float(x["ts"]), ses, clave, largo))
                        elif float(x.get("ts") or 0) > desde:  # formato antiguo (app anterior a la v0.5)
                            filas.append(("voz (lo hablado)", rol_h, x["texto"], float(x["ts"]), ses))
                # encargos de voz de una llamada que ya tiene lo hablado guardado → fuera (están dentro de lo hablado)
                filas = [f for f in filas if not (not f[0].startswith("voz (lo hablado") and f[0].startswith("voz")
                                                  and f[1] == "user" and str(f[4]).split("-g")[0] in con_hablado)]
        finally:
            con.close()
        filas.sort(key=lambda f: f[3])
        # lo hablado con número se marca visto por su número (incluido lo que no cabe: se avisa abajo)
        for f in filas:
            if len(f) > 6:
                vistos_voz[f[5]] = f[6]
        existen = {fh.stem for fh in VOZ_HABLADO.glob("*.json")} if VOZ_HABLADO.exists() else set()
        vistos_voz = {k: v for k, v in vistos_voz.items() if k.split("#")[0] in existen}
        fuera_tope = max(0, len(filas) - MAX_MENSAJES)
        caidas = filas[:fuera_tope]          # lo que no cabe: no desaparece, deja un índice de temas (abajo)
        filas = filas[-MAX_MENSAJES:]
        por_hora = [f[3] for f in filas if len(f) <= 6]  # la hora de «visto» solo la marcan los mensajes sin número
        if por_hora:
            nuevo_ts = max(por_hora)
        elif visto.get("sesion") == session_id:
            nuevo_ts = float(visto.get("ts") or 0)
        else:
            nuevo_ts = time.time()
        # se confirma en post_llm_call (respuesta completada); si la llamada falla, el próximo turno lo vuelve a ver
        _por_confirmar[session_id] = (actual, {"sesion": session_id, "ts": nuevo_ts, "voz": vistos_voz})
        aviso = ""
        if voz_hace is not None:
            aviso += (f"AHORA MISMO Tony está hablando contigo por VOZ (último mensaje hace {voz_hace} s). Si este "
                      "mensaje de Telegram pertenece a lo que estáis hablando por voz (un enlace, un código, un dato o "
                      "archivo que le pediste, o un «ya te lo he mandado»), NO lo trates aquí ni contestes por Telegram: "
                      "responde exactamente NO_REPLY. Lo verás y lo seguirás por voz, donde él te está escuchando. "
                      "Si es algo nuevo sin relación con la voz, contéstale aquí con normalidad.\n")
        if inicio_sesion and inicio_sesion < desde_epoca - 5:
            aviso += (f"AVISO: Tony empezó una conversación NUEVA a las {_hora(desde_epoca)} "
                     f"(desde {epoca.get('origen') or 'otra vía'}). Lo que hay en esta conversación antes de esa hora "
                     "ya no cuenta: no lo saques ni lo continúes salvo que él lo mencione. Lo que SÍ sigue en pie: "
                     "pendientes, recordatorios, acciones apuntadas y tu memoria.\n")
        lineas, usado, omitidos = [], 0, fuera_tope
        for canal, rol, texto, ts, *_ in reversed(filas):  # lo más reciente primero, hasta el presupuesto
            t = _limpiar(rol, texto)
            if not t:
                continue
            quien = "Tony" if rol == "user" else ("Voz de Jarvis" if rol == "hablado" else "Tú")
            linea = f"· {canal}, {_hora(ts)} — {quien}: {t}"
            if usado + len(linea) > PRESUPUESTO:
                omitidos += 1
                caidas.append((canal, rol, texto, ts, *_))
                continue
            lineas.append(linea); usado += len(linea)
        lineas.reverse()
        if omitidos:
            lineas.insert(0, f"(hay {omitidos} mensajes anteriores que no caben aquí; búscalos con session_search si los necesitas)")
            # Índice de temas de lo que no cabe (4/12): por conversación, hora y de qué empezó hablando Tony.
            temas = {}
            for canal, rol, texto, ts, *resto in caidas:
                k = (canal.split(" (")[0], str(resto[0]).split("-g")[0] if resto else "")
                t = temas.setdefault(k, {"ini": ts, "fin": ts, "n": 0, "frases": []})
                t["ini"], t["fin"], t["n"] = min(t["ini"], ts), max(t["fin"], ts), t["n"] + 1
                if rol == "user" and len(t["frases"]) < 2:
                    f = _limpiar(rol, texto)
                    if f and len(f) > 8:
                        t["frases"].append(f[:110])
            indice = [f"· {_hora(t['ini'])}–{_hora(t['fin'])} {k[0]} ({t['n']} mensajes): " + " / ".join(f"«{f}»" for f in t["frases"])
                      for k, t in sorted(temas.items(), key=lambda x: x[1]["ini"]) if t["frases"]]
            if indice:
                lineas.insert(1, "Temas de esas conversaciones que no caben (búscalos si Tony vuelve a ellos):\n" + "\n".join(indice[-15:]))
        if not lineas and not aviso:
            return None
        if not lineas:
            return {"context": f"[Hilo común: {aviso.strip()}]"}
        return {"context": aviso + (
            f"[Hilo común: eres el MISMO asistente en todas tus vías. Esto es lo que se ha dicho en tus "
            f"otras conversaciones desde tu último mensaje aquí (ahora estás en {actual}). "
            "Tenlo en cuenta como si lo hubieras hablado en esta conversación; no lo repitas sin motivo:\n"
            + "\n".join(lineas) + "\n]")}
    except Exception as exc:  # nunca romper un turno por esto
        log.warning("hilo-comun: %s", exc)
        _traza(f"ERROR {exc!r}")
        return None


def al_comando(command=None, platform=None, **_kw):
    """/new o /reset en Telegram: conversación nueva para todo Jarvis (también la voz)."""
    if command in ("new", "reset") and str(platform or "").lower() in ("telegram", "cli_never"):
        _nueva_epoca("Telegram (/new)")


SCHEMA_NUEVA = {
    "name": "nueva_conversacion",
    "description": ("Empieza una conversación NUEVA en todo Jarvis (voz y Telegram a la vez), como /new. Úsala "
                    "cuando Tony pida empezar de cero, cambiar de tema del todo o «olvida lo de antes» "
                    "(por ejemplo por voz, donde no puede escribir /new). Después, confírmaselo en una frase."),
    "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
}


def nueva_conversacion(args=None, **kw):
    origen = "voz" if str(kw.get("platform") or "").lower() == "api_server" else "petición de Tony"
    d = _nueva_epoca(origen)
    return (f"Conversación nueva para todo Jarvis desde las {_hora(d['desde'])}: la charla anterior ya no cuenta "
            "(ni por voz ni por Telegram) salvo que Tony la saque. Los pendientes, recordatorios, acciones "
            "apuntadas y tu memoria siguen en pie. Si estás por voz, la app reiniciará la voz al acabar tu respuesta.")


# ------------------------------------------------------------------ una sola ejecución por acción (revisión Codex #12)
# Voz y Telegram son conversaciones distintas: las dos podrían hacer la MISMA acción con efectos (enviar un
# mensaje o un correo, encargar un resumen, crear un pendiente o una tarea). Antes de cada herramienta se
# mira un registro compartido; si OTRA conversación ya hizo exactamente esa acción en los últimos 10 min, se
# bloquea (lo impide el programa, no una instrucción). Si es la misma conversación, se permite (Tony pidió
# repetirla). Si la herramienta falla, la acción se libera.
import fcntl as _fcntl
import hashlib as _hashlib

CON_EFECTOS = re.compile(r"hermes send|gmail send|google_api\.py\s+(gmail\s+send|calendar\s+(create|insert|update|delete))|"
                         r"himalaya\b.*\b(send|write|reply|forward)\b|youtuber\s+(encargar|cancelar|reintentar|reenviar|cambiar-hora)|"
                         r"kanban\s+(create|add)|mauricio\s+(explicar|nota)|mercado\s+(registrar|descartar)", re.I)


def _norm(s):
    return " ".join(str(s or "").lower().split())


def _envio_telegram(cmd):
    """Texto de un `hermes send … -t telegram …` (para reconocer el mismo envío por cualquier camino)."""
    import shlex
    try:
        partes = shlex.split(cmd)
    except ValueError:
        return None
    if "send" not in partes or not any("telegram" in x for x in partes):
        return None
    libres, saltar = [], False
    for x in partes[partes.index("send") + 1:]:
        if saltar:
            saltar = False; continue
        if x in ("-t", "--target", "-f", "--file", "-s", "--mention"):
            saltar = x not in ("-f", "--file"); continue
        if not x.startswith("-"):
            libres.append(x)
    return _norm(" ".join(libres)) or None


def _huella(tool_name, args):
    """(huella, descripción legible) de una acción con efectos, o None si no tiene efectos."""
    a = args or {}
    if tool_name == "terminal":
        cmd = " ".join(str(a.get("command") or "").split())
        if not CON_EFECTOS.search(cmd):
            return None
        txt = _envio_telegram(cmd) if "hermes send" in cmd else None
        if txt:
            return "telegram-envio:" + txt, "mensaje por Telegram: " + txt[:200]
        return "terminal:" + cmd, cmd[:300]
    if tool_name == "send_message":
        txt = _norm(a.get("message") or a.get("text") or a.get("content"))
        destino = str(a.get("target") or a.get("platform") or "")
        if "telegram" in destino.lower() or not destino:
            return "telegram-envio:" + txt, "mensaje por Telegram: " + txt[:200]
        return "envio:" + destino + ":" + txt, f"mensaje a {destino}: {txt[:200]}"
    if tool_name == "youtuber" and a.get("accion") in ("encargar", "cancelar", "reintentar", "reenviar", "cambiar_hora"):
        h = json.dumps({k: a.get(k) for k in ("accion", "url", "id", "cuando", "modo")}, sort_keys=True)
        return "youtuber:" + h, f"youtuber {a.get('accion')} {a.get('url') or a.get('id') or ''}"
    if tool_name == "pendiente" and a.get("accion_herramienta") == "crear":
        h = json.dumps({k: str(a.get(k) or "")[:300] for k in ("condicion_tipo", "condicion_valor", "accion")}, sort_keys=True)
        return "pendiente:" + h, f"pendiente: cuando {a.get('condicion_tipo')}={a.get('condicion_valor')} → {str(a.get('accion'))[:150]}"
    if tool_name in ("kanban_create", "nueva_conversacion"):
        h = json.dumps(a, sort_keys=True, ensure_ascii=False)[:2000]
        return tool_name + ":" + h, f"{tool_name}: {str(a.get('title') or '')[:150]}"
    return None


_VIAS = {"telegram": "Telegram", "api_server": "voz", "subagent": "becario", "cron": "tarea programada",
         "oneshot": "pendiente o terminal", "kanban": "equipo"}


def _via(sesion):
    try:
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=3)
        try:
            r = con.execute("SELECT source FROM sessions WHERE id = ?", (sesion,)).fetchone()
        finally:
            con.close()
        return _VIAS.get((r or [""])[0], (r or ["?"])[0])
    except Exception:
        return "?"


def _registro():
    import importlib.util
    s = importlib.util.spec_from_file_location("registro_jarvis", Path(__file__).with_name("registro.py"))
    m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
    return m


def antes_de_herramienta(tool_name=None, args=None, session_id=None, task_id=None, **_kw):
    """Coordinador: toda acción con efectos se apunta en el registro común; si OTRA vía tiene la misma acción en
    marcha (por ejemplo esperando permiso) o la hizo hace poco, se bloquea con la explicación exacta."""
    try:
        hd = _huella(tool_name, args)
        if not hd:
            return None
        huella, desc = hd
        sesion = session_id or task_id or ""
        prev, _nid = _registro().reclamar(huella, tool_name, desc, sesion, _via(sesion))
        if prev:
            hace = int(time.time() - prev["creada"])
            if prev["estado"] == "en_marcha":
                msg = (f"Esta misma acción se está haciendo AHORA MISMO por otra vía ({prev['via']}, empezó hace {hace} s; "
                       "puede estar esperando el permiso de Tony). No la repitas: dile a Tony que ya está en marcha "
                       "por la otra vía y consulta `registro_acciones` en un momento para ver cómo terminó.")
            else:
                msg = (f"Esta misma acción ya se hizo por otra vía ({prev['via']}) hace {hace} s, con resultado: "
                       f"{(prev['resultado'] or 'correcto')[:200]}. Eres el mismo Jarvis: no la repitas y díselo a Tony. "
                       "Si él quiere repetirla expresamente, que te lo confirme en esta conversación y espera unos minutos.")
            _traza(f"BLOQUEADA ({prev['estado']} por {prev['via']}): {tool_name} {desc[:120]}")
            return {"action": "block", "message": msg}
    except Exception as exc:  # el coordinador nunca rompe una herramienta por un fallo propio
        _traza(f"coordinador: {exc!r}")
    return None


def despues_de_herramienta(tool_name=None, args=None, result=None, session_id=None, task_id=None, **_kw):
    """Cierra en el registro la acción de esta conversación: hecha (con resultado) o fallida."""
    try:
        hd = _huella(tool_name, args)
        if not hd:
            return
        reg = _registro()
        nid = reg.abierta(hd[0], session_id or task_id or "")
        if not nid:
            return
        r = str(result or "")
        fallo = ('"error"' in r[:400] and '"error": null' not in r[:400]) or '"exit_code": 1' in r or r.startswith("ERROR") \
            or "BLOCKED" in r[:200] or "denied" in r[:300].lower()
        reg.cerrar(nid, not fallo, r[:600])
    except Exception as exc:
        _traza(f"coordinador (después): {exc!r}")


SCHEMA_REGISTRO = {
    "name": "registro_acciones",
    "description": ("Registro común de TODO lo que has hecho con efectos (envíos, encargos, avisos, tareas), por "
                    "cualquier vía (voz, Telegram, pendientes, becario): cuándo, por dónde, qué, estado (en_marcha, "
                    "hecha, fallida, desconocida) y resultado. Úsalo cuando Tony pregunte si ya hiciste algo («¿lo "
                    "has enviado?») o antes de repetir algo importante: responde con lo que diga el registro."),
    "parameters": {"type": "object", "properties": {
        "texto": {"type": "string", "description": "Opcional: buscar por texto (p. ej. una dirección o un título)."},
        "cuantas": {"type": "integer", "minimum": 1, "maximum": 50}},
        "additionalProperties": False},
}


def registro_acciones(args=None, **_kw):
    args = args or {}
    filas = _registro().listar(int(args.get("cuantas") or 15), str(args.get("texto") or "")[:100])
    if not filas:
        return "El registro no tiene acciones" + (" con ese texto." if args.get("texto") else " todavía.")
    return "\n".join(f"- {time.strftime('%d/%m %H:%M', time.localtime(c))} · {via} · {estado} · {desc}"
                     + (f" → {res[:160]}" if res else "") for c, via, _h, desc, estado, res in filas)


async def antes_de_mensaje(event=None, gateway=None, session_store=None, **_kw):
    """/new de verdad en Telegram cuando la conversación común se reinició desde OTRA vía (p. ej. «empecemos de
    cero» por voz): antes de procesar el siguiente mensaje de Telegram se hace el mismo reinicio que /new y luego
    el mensaje entra ya en la conversación nueva. Si algo falla, el mensaje sigue normal (queda el aviso suave)."""
    try:
        src = getattr(event, "source", None)
        if not src or str(getattr(src.platform, "value", src.platform)).lower() != "telegram":
            return None
        texto = (getattr(event, "text", "") or "").strip()
        if texto.startswith("/"):
            return None  # una orden (/new, /stop…) se deja tal cual
        epoca = _leer_epoca()
        desde = float(epoca.get("desde") or 0)
        if not desde or str(epoca.get("origen", "")).startswith("Telegram"):
            return None
        clave = gateway._session_key_for_source(src)
        entrada = (session_store or gateway.session_store)._entries.get(clave)
        if not entrada or entrada.session_id == epoca.get("telegram_reiniciado"):
            return None
        con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True, timeout=3)
        try:
            ini = (con.execute("SELECT started_at FROM sessions WHERE id = ?", (entrada.session_id,)).fetchone() or [0])[0] or 0
        finally:
            con.close()
        if ini >= desde - 5:
            return None
        import dataclasses
        ev = dataclasses.replace(event, text="/new") if dataclasses.is_dataclass(event) else event
        await gateway._handle_reset_command(ev)
        nueva = (session_store or gateway.session_store)._entries.get(clave)
        epoca["telegram_reiniciado"] = getattr(nueva, "session_id", "")
        tmp = EPOCA.with_suffix(".tmp"); tmp.write_text(json.dumps(epoca)); tmp.replace(EPOCA)
        _traza(f"Telegram reiniciado de verdad (como /new) por la conversación nueva desde {epoca.get('origen')}")
    except Exception as exc:
        _traza(f"reinicio de Telegram no hecho (queda el aviso suave): {exc!r}")
    return None


def register(ctx):
    ctx.register_hook("pre_llm_call", contexto)
    ctx.register_hook("pre_command", al_comando)
    ctx.register_hook("post_llm_call", al_terminar_turno)
    ctx.register_hook("pre_gateway_dispatch", antes_de_mensaje)
    ctx.register_hook("pre_tool_call", antes_de_herramienta)
    ctx.register_hook("post_tool_call", despues_de_herramienta)
    ctx.register_tool(name="nueva_conversacion", toolset="hilo-comun", schema=SCHEMA_NUEVA,
                      handler=nueva_conversacion, emoji="🆕")
    ctx.register_tool(name="registro_acciones", toolset="hilo-comun", schema=SCHEMA_REGISTRO,
                      handler=registro_acciones, emoji="📒")
