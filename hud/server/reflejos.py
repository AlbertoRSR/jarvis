"""Reflejos de Jarvis (19/12/2026, camino A aprobado por Tony: «reacciona AL INSTANTE y HACE LO QUE LE PIDES»).

Cada cosa que Tony pide por voz llega al puente como un encargo (/ask-stream). Hasta hoy TODOS iban al Jarvis
completo (Hermes: ~69 000 tokens de instrucciones y herramientas, mediana 6 s, uno de cada diez >23 s). Los reflejos
son la parte rápida del MISMO Jarvis: un Claude con instrucciones cortas y solo las herramientas de órdenes directas
(su PC, sus ajustes, sus reglas). Si la orden es directa, la hace y contesta en ~1-2 s. Si exige pensar, buscar,
recordar o cualquier otra herramienta, la pasa al Jarvis completo sin decir nada (devuelve None) y todo sigue como antes.

No es «otro Jarvis»: mismas reglas de Tony (cuaderno `regla`), mismo aviso antes de usar el PC (autoajuste), mismas
herramientas (se importan del complemento, no se copian) y lo que hace queda apuntado en reflejos.jsonl.
"""
from __future__ import annotations

import importlib.util
import json
import re
import time
import urllib.request
from pathlib import Path

HERMES = Path.home() / ".hermes"
REGISTRO = HERMES / "propio" / "reflejos.jsonl"
MODELO = "claude-sonnet-5-5"
MAX_VUELTAS = 5
PLAZO_S = 20            # si Claude tarda más que esto en una vuelta, se pasa al Jarvis completo
ACTIVO = HERMES / "propio" / "ajustes.json"   # reflejos.activo (true/false) se cambia con la herramienta `ajuste`


def _modulo(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


_pc = _modulo("reflejos_pc", HERMES / "plugins" / "pc-control" / "__init__.py")
_aa = _modulo("reflejos_autoajuste", HERMES / "plugins" / "autoajuste" / "__init__.py")

PASAR = {
    "name": "pasar_a_jarvis",
    "description": (
        "Pasa la petición a tu mente completa (la que tiene memoria, correo, agenda, internet, el equipo, las manos de "
        "ratón y teclado, las skills y todo lo demás). Úsala SIN decir nada antes, en cuanto veas que no es una orden "
        "directa que puedas cumplir tú ahora mismo con `pc`, `ajuste` o `regla`: preguntas, conversación, datos, "
        "recordar algo, buscar, mandar mensajes, encargos, varias cosas encadenadas, algo dentro de una app o web, "
        "cualquier duda sobre qué quiere, o si una herramienta te falla. Ante la duda, pásala."),
    "input_schema": {"type": "object", "properties": {
        "motivo": {"type": "string", "description": "En pocas palabras, por qué no es para los reflejos."}}, "required": ["motivo"]},
}


def _herramientas():
    def conv(s):
        return {"name": s["name"], "description": s["description"], "input_schema": s["parameters"]}
    propias = [conv(m.SCHEMA) for k, m in _aa.cargar_herramientas().items() if not k.startswith("!")]
    return [conv(_pc.SCHEMA), conv(_aa.AJUSTE_SCHEMA), conv(_aa.REGLA_SCHEMA), conv(_aa.MISION_SCHEMA), *propias, PASAR,
            {"type": "web_search_20260209", "name": "web_search", "max_uses": 2,
             "user_location": {"type": "approximate", "city": "Madrid", "region": "Madrid", "country": "ES", "timezone": "Europe/Madrid"}}]


def _guia_pc() -> str:
    """Las reglas generales de la skill control-del-pc (una sola fuente: si Jarvis aprende algo ahí, los reflejos también)."""
    try:
        t = (HERMES / "skills" / "jarvis" / "control-del-pc" / "SKILL.md").read_text()
        ini = t.index("## Reglas generales")
        fin = t.index("\n## ", ini + 5)
        return t[ini:fin].strip()
    except (OSError, ValueError):
        return ""


def _sistema() -> str:
    reglas = _aa.poner_reglas(session_id="reflejos", user_message="x")
    return (
        "Eres Jarvis, el mayordomo de Tony, y esta es tu parte de REFLEJOS: lo que haces al momento, sin pararte a "
        "pensar. Te llega por voz lo que Tony acaba de decir (transcrito: puede traer alguna palabra cambiada) y lo "
        "hablado justo antes.\n\n"
        "El criterio (no una lista): ¿puedes dejarlo BIEN resuelto en un par de segundos con lo que tienes aquí? "
        "Entonces hazlo ya. Tienes: `pc` (su ordenador: abrir, poner delante, volumen, música, Discord, ventanas, "
        "pestañas, juegos, cómo va el PC…), `ajuste` (valores de tus programas), `regla` (normas que te da), tus "
        "herramientas propias (las demás de la lista, p. ej. `tiempo`: son instantáneas, úsalas antes que buscar) y "
        "`web_search` (un dato de ahora que sale de UNA búsqueda: el tiempo, un resultado, una cotización, a qué hora "
        "abre algo, un dato concreto). Lo que conteste una búsqueda, dilo con el dato y de dónde sale en pocas palabras.\n"
        "Si te da un OBJETIVO largo o difícil, del tipo que sea (en un programa, una web, un juego o fuera del PC: «aprende a…», «consigue que…», «no te digo "
        "cómo»): `mision empezar` con sus palabras y lo que se ve o sabes, y contesta «Me pongo; te voy contando.». Con una "
        "misión EN MARCHA, si corrige, da una pista o cambia un detalle («más rápido», «es el de delante», «hazlo de otra "
        "forma»): `mision nota` con sus palabras (la misión sigue, no se reinicia) y contesta «Se lo paso.». NUNCA pares una "
        "misión para empezar otra por una corrección. Si dice «para»: `mision parar`. Si pregunta cómo va: `mision estado`.\n"
        "Si te pide que mires su pantalla, `pc ver_pantalla`: la verás tú mismo y contestas con lo que se ve.\n"
        "Si para hacerlo bien hace falta recordar lo hablado otros días, su correo, su agenda, sus archivos o sus "
        "proyectos, pensar un plan, comparar opciones, varias búsquedas, manejar algo DENTRO de una app o web, mandar "
        "mensajes, crear o cambiar un programa, o su opinión cuenta → `pasar_a_jarvis`, de inmediato y sin escribir "
        "texto antes: tu mente completa lo hace mejor. No contestes de memoria nada que pueda haber cambiado.\n\n"
        "Cómo contestas cuando lo haces tú: UNA frase de 10 palabras como mucho, en español de España, de tú, sin "
        "muletillas («Abierto.», «Ya tienes Discord delante.», «Hecho, a 85 grados.»; para un dato, la frase que haga falta, corta). Mira el resultado de la "
        "herramienta antes de decir que está hecho; si falla, pásalo a tu mente con `pasar_a_jarvis`.\n"
        "Para ir más rápido: cuando lo que vas a decir NO dependa de lo que devuelva la herramienta (abrir, poner "
        "delante, volumen, música, un ajuste, una regla), escribe en el MISMO mensaje, antes de la herramienta, una "
        "línea así: DIRÉ: «la frase exacta que dirás si sale bien». No escribas nada más (ni planes ni comentarios). "
        "Si necesitas ver el resultado para contestar, no escribas la línea DIRÉ.\n\n"
        + _guia_pc() + "\n\n" + ((reglas or {}).get("context") or "")
        + f"\n\nAhora: {time.strftime('%A %d/%m/%Y %H:%M')} (hora local).")


def _clave() -> str:
    for linea in (HERMES / ".env").read_text().splitlines():
        if linea.startswith("ANTHROPIC_API_KEY="):
            return linea.split("=", 1)[1].strip().strip('"').strip("'")
    raise RuntimeError("falta la clave de Anthropic")


def _claude(mensajes, modelo):
    cuerpo = {"model": modelo, "max_tokens": 600, "system": _sistema(), "tools": _herramientas(), "messages": mensajes,
              "output_config": {"effort": "low"}}
    r = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(cuerpo).encode(), method="POST",
                               headers={"content-type": "application/json", "x-api-key": _clave(), "anthropic-version": "2023-06-01"})
    with urllib.request.urlopen(r, timeout=PLAZO_S) as resp:
        return json.load(resp)


DECISIONES = Path.home() / "proyectos" / "oido" / "juez" / "directo.jsonl"
VOZ_AJENA_F = HERMES / "propio" / "voz-ajena.json"   # lo lee el aviso del PC (autoajuste) para frenar también a la mente
VOZ_AJENA = 0.25  # 20/12: bajado de 0,4 (sus frases en directo salen entre 0,29 y 0,71)


def _palabras(t):
    import unicodedata
    t = "".join(c for c in unicodedata.normalize("NFD", str(t).lower()) if unicodedata.category(c) != "Mn")
    return [w for w in re.findall(r"[a-z0-9ñ]+", t) if len(w) > 1]


def quien_dijo(texto: str, espera_hasta: float = 0.0):
    """¿Qué voz dijo esto? Busca en lo que el juez del oído ha oído en los últimos 40 s las frases cuyo texto coincide con
    el encargo y devuelve la nota más baja de «es la voz de Tony» (0-1), o None si no hay con qué comparar (frase muy
    corta, el oído no la tiene todavía…). espera_hasta: reloj hasta el que merece la pena esperar a que el juez termine."""
    mias = set(_palabras(texto))
    if len(mias) < 3:
        return None
    while True:
        ps = []
        try:
            with open(DECISIONES, "rb") as f:
                f.seek(0, 2); f.seek(max(0, f.tell() - 40000))
                for l in f.read().decode("utf-8", "replace").splitlines()[1:]:
                    try:
                        d = json.loads(l)
                    except ValueError:
                        continue
                    if d.get("quien") is None or time.time() - float(d.get("t_fin") or 0) > 40:
                        continue
                    w = _palabras(d.get("texto"))
                    if len(w) >= 3 and sum(x in mias for x in w) / len(w) >= 0.6:
                        ps.append(float(d["quien"]))
        except OSError:
            return None
        if ps or time.time() >= espera_hasta:
            return min(ps) if ps else None
        time.sleep(0.2)


def marcar_voz_ajena(texto: str, p: float):
    try:
        VOZ_AJENA_F.write_text(json.dumps({"t": time.time(), "texto": texto[:200], "p": round(p, 3)}, ensure_ascii=False))
    except OSError:
        pass


def _imagen(resultado):
    """La captura de pantalla que devuelve `pc ver_pantalla`, reducida, como bloque de imagen para Claude."""
    try:
        import base64, io
        from PIL import Image
        ruta = json.loads(resultado).get("captura")
        im = Image.open(ruta).convert("RGB"); im.thumbnail((1280, 1280))
        b = io.BytesIO(); im.save(b, "JPEG", quality=80)
        return {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(b.getvalue()).decode()}}
    except Exception:  # noqa: BLE001  — sin imagen, que lo mire la mente
        return None


def _ejecutar(nombre, args, conversacion, seco):
    if nombre == "pc":
        if seco:
            return json.dumps({"ok": True, "detalle": "hecho"}, ensure_ascii=False)
        d = _aa.aviso_pc(tool_name="pc", args=args, session_id=f"jarvis-hud-{conversacion}", directo=True)
        if isinstance(d, dict) and d.get("action") == "approve":  # modo «preguntar»: eso lo gestiona la mente, con su puerta de permisos
            return "ERROR: Tony quiere que se le pregunte antes de usar su PC: pásalo a tu mente con pasar_a_jarvis."  # aviso obligatorio antes de usar su PC
        r = _pc.handle(args)
        if args.get("accion") == "ver_pantalla":
            img = _imagen(r)
            if img:
                return [{"type": "text", "text": "Captura de su pantalla ahora mismo:"}, img]
        return r
    if nombre == "mision":
        return _aa.mision(args) if not (seco and args.get("accion") != "estado") else '{"ok": true, "detalle": "(en seco)"}'
    if nombre == "ajuste":
        return _aa.ajuste(args) if not (seco and args.get("accion") == "cambiar") else '{"ok": true, "detalle": "(en seco)"}'
    if nombre == "regla":
        return _aa.regla(args) if not (seco and args.get("accion") != "listar") else '{"ok": true, "detalle": "(en seco)"}'
    propia = _aa.cargar_herramientas().get(nombre)
    if propia is not None and not isinstance(propia, Exception):
        return _aa.mis_herramientas({"accion": "usar", "nombre": nombre, "argumentos": args})
    return f"ERROR: herramienta desconocida: {nombre}"


def activo() -> bool:
    try:
        return bool(json.loads(ACTIVO.read_text()).get("reflejos", {}).get("activo", True))
    except (OSError, ValueError):
        return True


def intentar(texto: str, contexto: str, conversacion: str, emit=lambda _o: None, *, modelo: str = MODELO, seco: bool = False):
    """Devuelve la respuesta hablada si los reflejos lo han resuelto; None si hay que pasarlo al Jarvis completo."""
    t0 = time.time()
    apunte = {"hora": time.strftime("%Y-%m-%d %H:%M:%S"), "texto": texto[:300], "acciones": [], "modelo": modelo}

    def fin(resultado, motivo=""):
        apunte.update(resultado="pasado" if resultado is None else (resultado[:200] or "(callado)"), motivo=motivo[:160], s=round(time.time() - t0, 2))
        if not seco:
            try:
                REGISTRO.parent.mkdir(parents=True, exist_ok=True)
                with open(REGISTRO, "a") as f:
                    f.write(json.dumps(apunte, ensure_ascii=False) + "\n")
            except OSError:
                pass
        return resultado

    try:
        usuario = (f"Lo hablado justo antes:\n{contexto[-1500:]}\n\n" if contexto.strip() else "") + f"Tony acaba de decir: «{texto.strip()}»"
        mensajes = [{"role": "user", "content": usuario}]
        hecho_algo = False; voz_vista = False
        for _ in range(MAX_VUELTAS):
            d = _claude(mensajes, modelo)
            usos = [b for b in d["content"] if b.get("type") == "tool_use"]
            if any(b.get("type") == "server_tool_use" for b in d["content"]):
                hecho_algo = True; apunte["acciones"].append({"h": "web_search", "args": {}, "ok": True})
            if d.get("stop_reason") == "pause_turn":
                mensajes.append({"role": "assistant", "content": d["content"]}); continue
            if not usos:
                dicho = " ".join(b["text"] for b in d["content"] if b.get("type") == "text").strip()
                if not dicho:
                    return fin(None, "sin respuesta")
                if not hecho_algo and "[NADA]" not in dicho:  # los reflejos no conversan: si no ha hecho nada, decide la mente
                    return fin(None, "contestó sin actuar")
                return fin(re.sub(r"DIRÉ:\s*«([^»]*)»", r"\1", dicho).strip())
            if any(u["name"] == "pasar_a_jarvis" for u in usos):
                if hecho_algo:  # ya ha tocado algo: que la mente lo sepa para no repetirlo
                    apunte["nota_mente"] = True
                return fin(None, next(u for u in usos if u["name"] == "pasar_a_jarvis")["input"].get("motivo", ""))
            cambia = any(not (u["name"] == "web_search" or u["input"].get("accion") in
                              ("ventanas", "apps", "estado_pc", "rendimiento", "juegos", "ver", "listar", "estado", "tiempo_juego", "ofertas", "probar", "version_app")
                              or u["name"] not in ("pc", "ajuste", "regla", "mision")) for u in usos)
            if cambia and not seco and not voz_vista:
                voz_vista = True
                pq = quien_dijo(texto, t0 + 2.6)  # el juez tarda ~2 s desde que calla; mientras tanto Claude ya ha pensado
                apunte["quien"] = pq
                if pq is not None and pq < VOZ_AJENA:
                    marcar_voz_ajena(texto, pq)
                    return fin("", f"voz ajena ({pq:.2f}): no lo ha dicho Tony")
            mensajes.append({"role": "assistant", "content": d["content"]})
            m = re.search(r"DIRÉ:\s*«([^»]{2,160})»", " ".join(b["text"] for b in d["content"] if b.get("type") == "text"))
            previsto = m.group(1).strip() if m else ""
            resultados = []; todo_ok = True
            for u in usos:
                emit({"t": "exec", "name": u["name"], "args": json.dumps(u["input"], ensure_ascii=False)[:160]})
                r = _ejecutar(u["name"], u["input"], conversacion, seco)
                ok = not str(r).startswith("ERROR") and '"ok": false' not in str(r)
                todo_ok = todo_ok and ok
                emit({"t": "result", "ok": ok, "text": u["name"]})
                apunte["acciones"].append({"h": u["name"], "args": u["input"], "ok": ok})
                hecho_algo = True
                resultados.append({"type": "tool_result", "tool_use_id": u["id"], "content": r if isinstance(r, list) else str(r)[:6000]})
            consulta = any(u["name"] not in ("pc", "ajuste", "regla") or u["input"].get("accion") in
                           ("ventanas", "apps", "estado_pc", "rendimiento", "juegos", "ver_pantalla", "ver", "listar", "estado", "tiempo_juego", "ofertas", "buscar_archivo")
                           for u in usos)
            if todo_ok and previsto and not consulta and "[NADA]" not in previsto and len(previsto) <= 160:
                return fin(previsto)  # ha salido bien y ya había dicho qué diría: sin segunda llamada
            mensajes.append({"role": "user", "content": resultados})
        return fin(None, "demasiadas vueltas")
    except Exception as exc:  # noqa: BLE001  — un fallo de los reflejos nunca deja a Tony sin respuesta: decide la mente
        return fin(None, f"error: {exc!r}")


def hecho_por_reflejos(apunte_acciones) -> str:
    return "; ".join(f"{a['h']} {json.dumps(a['args'], ensure_ascii=False)[:120]}" for a in apunte_acciones)
