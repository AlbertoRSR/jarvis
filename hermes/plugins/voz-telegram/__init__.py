"""voz-telegram: coordina a Jarvis cuando Tony habla a la vez por voz y por Telegram.

Por voz (widget del PC/móvil) y por Telegram Jarvis son dos conversaciones distintas de Hermes
que no se ven entre sí. Este complemento añade contexto automático a cada turno (gancho
``pre_llm_call``, se inyecta en el mensaje del usuario, no en las instrucciones):

* Telegram: si hubo actividad de voz en los últimos 3 minutos (lo apunta el puente del widget en
  ~/.hermes/cache/voz_activa.json), avisa a Jarvis de que Tony está hablando por voz, que haga
  solo el paso necesario y responda NO_REPLY (permitido en su chat por
  telegram.channel_overrides.<chat>.allow_silence en config.yaml).
* Voz (sesiones "jarvis-hud-*" del API server): le pasa los mensajes que Tony ha escrito por
  Telegram en los últimos 5 minutos, para que no tenga que buscarlos.

Solo lee archivos locales; nunca bloquea un turno (cualquier error → sin contexto).
Creado 2026-11-07 (mantenimiento). Ver ~/mantenimiento-jarvis/CAMBIOS.md.
"""
from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path

HERMES = Path.home() / ".hermes"
MARK = HERMES / "cache" / "voz_activa.json"
STATE_DB = HERMES / "state.db"
VOZ_VENTANA = 180       # s: la voz cuenta como activa
TELEGRAM_VENTANA = 300  # s: mensajes de Telegram que se pasan a la voz

TELEGRAM_NOTE = (
    "[AVISO AUTOMÁTICO DEL SISTEMA, no lo ha escrito Tony] Tony está hablando contigo AHORA "
    "MISMO por voz (widget; última actividad hace {age} s). Este mensaje de Telegram forma parte de "
    "esa conversación de voz, y la voz es la que le dará la respuesta. Haz solo el paso que el "
    "mensaje requiera, si requiere alguno (por ejemplo, completar una autorización con "
    "setup.py --auth-code y comprobarla), sin seguir con el resto de la tarea, y después responde "
    "exactamente NO_REPLY, sin nada más. No le mandes audios ni textos por Telegram. Excepciones: "
    "si el mensaje es una petición nueva que claramente no tiene nada que ver con lo que habla por "
    "voz, o si el paso falla, contéstale por Telegram con normalidad."
)

VOICE_NOTE = (
    "[AVISO AUTOMÁTICO DEL SISTEMA, no lo ha dicho Tony] Mensajes que Tony te ha escrito por "
    "Telegram en los últimos minutos (los recibe otra conversación tuya, que no le contesta por "
    "Telegram mientras habla por voz y, si hacía falta un paso como una autorización, ya lo ha "
    "hecho: compruébalo antes de repetirlo). Úsalos para responderle aquí, por voz:\n"
)


def _voice_age() -> float | None:
    try:
        d = json.loads(MARK.read_text())
        return time.time() - float(d.get("epoch", 0))
    except (OSError, ValueError, TypeError):
        return None


def _recent_telegram_messages(seconds: int = TELEGRAM_VENTANA, limit: int = 5) -> list:
    try:
        con = sqlite3.connect(f"file:{STATE_DB}?mode=ro", uri=True, timeout=2)
        try:
            rows = con.execute(
                "SELECT m.timestamp, m.content FROM messages m JOIN sessions s ON s.id = m.session_id "
                "WHERE s.source = 'telegram' AND m.role = 'user' AND m.timestamp > ? "
                "ORDER BY m.timestamp DESC LIMIT ?", (time.time() - seconds, limit)).fetchall()
        finally:
            con.close()
    except sqlite3.Error:
        return []
    return list(reversed(rows))


def on_pre_llm_call(session_id: str = "", user_message=None, platform: str = "", **_kwargs):
    try:
        if platform == "telegram":
            age = _voice_age()
            if age is not None and 0 <= age <= VOZ_VENTANA:
                return {"context": TELEGRAM_NOTE.format(age=int(age))}
            return None
        if platform == "api_server" and str(session_id).startswith("jarvis-hud-"):
            msgs = _recent_telegram_messages()
            if not msgs:
                return None
            lines = "\n".join(
                f"- {time.strftime('%H:%M:%S', time.localtime(ts))}: {str(text or '').strip()[:1500]}"
                for ts, text in msgs)
            return {"context": VOICE_NOTE + lines}
    except Exception:  # noqa: BLE001 — un fallo aquí nunca debe parar a Jarvis
        return None
    return None


def register(ctx):
    ctx.register_hook("pre_llm_call", on_pre_llm_call)
