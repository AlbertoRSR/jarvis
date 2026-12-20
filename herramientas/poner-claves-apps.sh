#!/usr/bin/env bash
# Guarda los datos de las «apps» de Discord y Spotify de Tony SIN mostrarlos (5/12/2026, HUD 0.9.18.2).
# Uso (en el servidor, por SSH):  ./herramientas/poner-claves-apps.sh discord|spotify
# El «Client ID» no es secreto y se ve; el «Client Secret» se pega sin que se vea. Se guardan en
# ~/.config/jarvis-apps/<app>.json (solo lo puede leer el usuario de Jarvis). Nunca se mandan al PC.
set -euo pipefail
APP="${1:-}"
case "$APP" in discord|spotify) ;; *) echo "Uso: $0 discord|spotify"; exit 1 ;; esac
DIR="$HOME/.config/jarvis-apps"; mkdir -p "$DIR"; chmod 700 "$DIR"

printf 'Client ID de %s (se ve, no es secreto): ' "$APP"; IFS= read -r ID
ID="$(printf '%s' "$ID" | tr -d '[:space:]')"
[[ "$ID" =~ ^[A-Za-z0-9]{10,40}$ ]] || { echo "Ese Client ID no parece válido. No guardo nada."; exit 1; }
printf 'Client Secret de %s (no se verá) y pulsa Intro: ' "$APP"; IFS= read -rs SECRETO; echo
SECRETO="$(printf '%s' "$SECRETO" | tr -d '[:space:]')"
[[ "$SECRETO" =~ ^[A-Za-z0-9_-]{16,80}$ ]] || { echo "Ese Client Secret no parece válido. No guardo nada."; exit 1; }

umask 077
ID="$ID" SECRETO="$SECRETO" python3 - "$DIR/$APP.json" <<'EOF'
import json, os, sys
json.dump({"client_id": os.environ["ID"], "client_secret": os.environ["SECRETO"]}, open(sys.argv[1], "w"))
EOF
chmod 600 "$DIR/$APP.json"
unset SECRETO
echo "Guardado. Jarvis ya puede usar tu app de $APP (falta que la autorices la primera vez: te lo pedirá él)."
