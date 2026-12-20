#!/usr/bin/env python3
"""Recordatorios del proyecto de trading (aparcado el 8/11/2026). Imprime el mensaje del día; vacío = no envía nada."""
import datetime as dt

MENSAJES = {
    "2026-11-11": "🔔 Trading — Mauricio: toca montar el vigilante de precios (ideas del economista + tus posiciones, silencio 0-8 h), "
                  "el recordatorio del PDF de las 9:30 y su repaso semanal del sábado. Abre la sesión de mantenimiento con Claude.",
    "2026-11-12": "🔔 Trading — Revisor: el viernes 13 a las 22:30 sería su primera revisión. Si aún no está montado (piezas 2-5), "
                  "abre mantenimiento con Claude antes del viernes. Si no da tiempo, no se rompe nada.",
    "2026-11-16": "🔔 Trading — Mauricio por voz: si Telegram ha ido bien estos días, toca añadir \"pásame con Mauricio\" en el widget. "
                  "Y revisa en la consola de Anthropic el gasto real de la semana del informe diario.",
    "2026-12-09": "🔔 Trading — El revisor cumple su primer mes: toca pasarlo a \"mes 2\" (razona y propone correcciones) y preparar "
                  "la comparación a ciegas Opus vs Nemotron/Grok. Abre mantenimiento con Claude.",
}
msg = MENSAJES.get(dt.date.today().isoformat())
if msg:
    print(msg)
