#!/bin/bash
# Segundo Claude, siempre vivo: chat «jarvis-general» para mejorar Jarvis, separado del de la mosca («jarvis-servidor»).
# Lo lanza claude-general.service dentro de la sesión tmux «general». Arranca en ~/mantenimiento-jarvis (carga su CLAUDE.md).
# Usa SIEMPRE la misma conversación (id fijo en general-id.txt): la primera vez la crea, después la retoma. Así nunca se cruza con la de la mosca.
# Registro de arranques: ~/jarvis-hud/claude-siempre/arranques-general.log
export PATH="$HOME/.local/bin:$HOME/.local/opt/node/bin:/usr/local/bin:/usr/bin:/bin"
cd "$HOME/mantenimiento-jarvis"
ID=$(cat "$HOME/jarvis-hud/claude-siempre/general-id.txt")
CHAT="$HOME/.claude/projects/${HOME//\//-}-mantenimiento-jarvis/$ID.jsonl"
while true; do
  echo "$(date '+%F %T') arranca Claude general" >> "$HOME/jarvis-hud/claude-siempre/arranques-general.log"
  if [ -f "$CHAT" ]; then claude --resume "$ID" --remote-control "Jarvis-General"
  else claude --session-id "$ID" --remote-control "Jarvis-General"; fi
  echo "$(date '+%F %T') Claude general se ha cerrado (código $?); vuelve en 10 s" >> "$HOME/jarvis-hud/claude-siempre/arranques-general.log"
  sleep 10
done
