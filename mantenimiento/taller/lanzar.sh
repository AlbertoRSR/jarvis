#!/bin/sh
# Taller de Jarvis: ejecuta UN encargo de programación con el motor elegido (Claude Code, Codex o Gemini) sin pantalla y avisa al terminar.
# Uso: lanzar.sh <id>   (el encargo está en encargos/<id>.txt). Lo lanza la herramienta `programar` con systemd-run.
ID="$1"; D="$HOME/mantenimiento-jarvis/taller"; E="$D/encargos/$ID"
cd "$D" || exit 1
date '+%Y-%m-%d %H:%M:%S' > "$E.inicio"
# 20/12: el taller gasta suscripción de Claude. Si el límite está alto, espera (mirando cada 10 min, hasta 6 h) en vez de
# dejar sin límite a Tony o al periódico; un vigía corta el trabajo si el límite se llena a mitad.
LIM="$HOME/.hermes/propio/bin/limite-claude"; N=0
while ! USO=$("$LIM" puedo taller); do
  [ "$N" -eq 0 ] && "$HOME/.local/bin/hermes" send -t telegram "🛠️ Taller de Jarvis: encargo en espera porque $USO. Lo empiezo solo cuando haya sitio." >/dev/null 2>&1
  N=$((N+1)); [ "$N" -gt 36 ] && { echo "El taller no ha empezado el encargo: $USO (6 h esperando)." > "$E.resultado"; echo 98 > "$E.codigo"; date '+%Y-%m-%d %H:%M:%S' > "$E.fin"; exit 0; }
  sleep 600
done
( while sleep 180; do V=$("$LIM" puedo taller-vigia) || { echo "CORTADO POR LÍMITE: $V" >> "$E.error"; pkill -TERM -P $$ -x timeout; break; }; done ) & VIG=$!
timeout 3600 "$HOME/.local/bin/ia-agente" --carpeta "$D" --permiso programas --red --plazo-min 60 \
  --add-dir "$HOME/.hermes" --add-dir "$HOME/jarvis-hud" --add-dir "$HOME/mantenimiento-jarvis" < "$E.txt" > "$E.resultado" 2> "$E.error"
COD=$?; kill "$VIG" 2>/dev/null
date '+%Y-%m-%d %H:%M:%S' > "$E.fin"; echo "$COD" > "$E.codigo"
if [ "$COD" -ne 0 ] || [ ! -s "$E.resultado" ]; then
  printf 'El taller no ha podido terminar el encargo (código %s). %s\n' "$COD" "$(tail -c 400 "$E.error")" >> "$E.resultado"
fi
# Aviso seguro a Tony por Telegram (programa, sin IA); Jarvis lo lee con `programar estado` cuando le pregunte.
"$HOME/.local/bin/hermes" send -t telegram "🛠️ Taller de Jarvis, encargo terminado: $(head -c 150 "$E.txt" | tr '\n' ' ')…

$(head -c 1500 "$E.resultado")" >/dev/null 2>&1
