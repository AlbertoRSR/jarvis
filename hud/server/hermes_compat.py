"""El puente se apoya en piezas internas de Hermes (la voz en directo). Aquí se mira si las de la versión instalada son las que conoce.

Probado con Hermes 0.22.7, que es la que pone el instalador. Con otra versión en la que hayan cambiado, no se rompe nada: la app
funciona por escrito y en el registro queda dicho por qué.
"""
import importlib
import logging


def voz():
    """(módulo de voz, motivo por el que no vale o «»)."""
    try:
        importlib.import_module("hermes_bootstrap")   # carga las dependencias de Hermes
        m = importlib.import_module("tools.voice_live")
        faltan = [n for n in ("LIVE_PERSONA", "resolve_gpt_live_status", "_resolve_credentials", "_live_section", "_voice_section", "voice_live_turn_note") if not hasattr(m, n)]
        if not faltan: return m, ""
        return None, "esta versión de Hermes ha cambiado la voz: " + ", ".join(faltan)
    except ImportError as e:
        return None, f"sin la voz de Hermes ({e})"


def elige(sin_voz):
    m, por = voz()
    if por: logging.getLogger("jarvis-hud").warning("%s; la app funcionará por escrito", por)
    return m or sin_voz
