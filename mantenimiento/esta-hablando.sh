#!/bin/sh
# ¿Está Tony usando a Jarvis ahora mismo? Mirarlo ANTES de reiniciar Jarvis (hermes-gateway) o el puente de la app.
# Durante una llamada, la app guarda lo hablado cada 20 s (POST /voz-transcripcion) y pide encargos (/ask-stream).
# Salida 0 = libre (se puede reiniciar); 1 = en uso (esperar).
ultimo=$(journalctl --user -u jarvis-hud-bridge --since "-90 sec" --no-pager 2>/dev/null | grep -c -E "POST /(voz-transcripcion|ask-stream|live/session|verify)")
turnos=$(tail -n 400 ~/.hermes/logs/agent.log 2>/dev/null | awk -v d="$(date -d '-60 sec' '+%Y-%m-%d %H:%M:%S')" '$1" "$2 >= d' | grep -c -E "agent\.(conversation_loop|tool_executor)")
if [ "$ultimo" -gt 0 ] || [ "$turnos" -gt 0 ]; then echo "EN USO: llamada de voz o Jarvis trabajando (voz: $ultimo, actividad: $turnos). Espera."; exit 1; fi
echo "LIBRE: se puede reiniciar"; exit 0
