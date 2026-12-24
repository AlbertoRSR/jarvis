#!/usr/bin/env bash
# Instalador guiado de Jarvis · Guided installer. Una sola orden / one command:
#   curl -fsSL https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/instalar.sh | bash
# o, con el repositorio ya descargado:  ./instalar.sh [--prueba] [--actualizar] [--comprobar] [--desinstalar] [--idioma es|en]
# Solo prepara lo mínimo (git y Python) y abre el asistente: instalador/asistente.py
set -euo pipefail
REPO_URL="${JARVIS_REPO:-https://github.com/AlbertoRSR/jarvis.git}"
DESTINO="${JARVIS_CARPETA:-$HOME/jarvis}"

if [ "$(uname -s)" != Linux ]; then
  echo "Jarvis se instala en Linux. En Windows, usa WSL2: docs/es/INSTALACION.md · Jarvis runs on Linux. On Windows, use WSL2: docs/en/INSTALL.md"; exit 1
fi
if [ "$(id -u)" = 0 ] && [ -z "${JARVIS_PERMITIR_ROOT:-}" ]; then
  echo "No lo ejecutes como root ni con sudo: entra con tu usuario normal. · Do not run this as root or with sudo: use your normal user."
  echo "Si solo tienes root (VPS): / If you only have root (VPS):   adduser jarvis && usermod -aG sudo jarvis && su - jarvis"; exit 1
fi
FALTAN=""; for p in git python3 curl; do command -v "$p" >/dev/null 2>&1 || FALTAN="$FALTAN $p"; done
if [ -n "$FALTAN" ]; then
  echo "Faltan programas básicos / missing basic programs:$FALTAN"
  if command -v apt-get >/dev/null 2>&1; then echo "Escribe esto y vuelve a empezar / type this and start again:"; echo "    sudo apt-get update && sudo apt-get install -y$FALTAN"; fi
  exit 1
fi
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
if [ ! -f "$AQUI/instalador/asistente.py" ]; then   # viene de «curl | bash»: hay que descargar el resto
  AQUI="$DESTINO"
  if [ -d "$AQUI/.git" ]; then echo "==> $AQUI"; else echo "==> Descargando Jarvis en $AQUI · downloading"; git clone --depth 1 "$REPO_URL" "$AQUI"; fi
fi
# las preguntas se leen del teclado aunque el guion haya llegado por una tubería
if [ ! -t 0 ] && [ -z "${JARVIS_RESPUESTAS:-}" ] && { : < /dev/tty; } 2>/dev/null; then exec python3 "$AQUI/instalador/asistente.py" "$@" < /dev/tty; fi
exec python3 "$AQUI/instalador/asistente.py" "$@"
