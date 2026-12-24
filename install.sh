#!/usr/bin/env bash
# Instalador de Jarvis (sobre Hermes Agent). Ver docs/es/INSTALACION.md / docs/en/INSTALL.md
#
# Copia las piezas de Jarvis a su sitio. Lo normal es no usarlo a mano: ./instalar.sh (el instalador guiado) lo llama por ti.
#
#   ./install.sh            instala (pregunta tu nombre y tu zona horaria; o JARVIS_NOMBRE y JARVIS_ZONA)
#   ./install.sh --prueba   enseña lo que haría, sin tocar nada   (alias: --dry-run)
#
# Qué hace:
#   1. Comprueba que Hermes Agent está instalado.
#   2. Personaliza una copia del repositorio: el dueño de ejemplo «Tony» pasa a ser tu nombre,
#      /home/usuario pasa a ser tu carpeta ($HOME) y la zona horaria pasa a ser la tuya.
#   3. Copia cada pieza a su sitio. Al repetirlo, lo que hayas cambiado tú se queda como está. La primera vez, si un archivo ya existe, guarda una copia
#      <archivo>.bak-AAAAMMDD-HHMM. Tus SOUL.md, config.yaml y .env NUNCA se sobrescriben
#      (solo se cambia el SOUL.md de fábrica de Hermes, con copia). Deja la lista en ~/.hermes/propio/instalacion/manifiesto.txt.
#   4. Activa los complementos de Jarvis en Hermes.
#   5. Copia los servicios de systemd, pero NO los arranca: te dice qué orden usar para cada uno.
set -euo pipefail

PRUEBA=0
case "${1:-}" in --prueba|--dry-run) PRUEBA=1 ;; "") ;; *) echo "Uso: $0 [--prueba]"; exit 1 ;; esac

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"
HERMES_BIN="$(command -v hermes || echo "$HERMES_HOME/hermes-agent/.hermes/bin/hermes")"
FECHA="$(date +%Y%m%d-%H%M)"

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m %s\n' "$*"; }
run()  { if [ "$PRUEBA" = 1 ]; then echo "    (prueba) $*"; else "$@"; fi; }

# ---------------------------------------------------------------- 1. Hermes
if [ ! -x "$HERMES_BIN" ] && ! command -v hermes >/dev/null 2>&1; then
  warn "No encuentro Hermes Agent. Instálalo primero (es el motor de Jarvis, de Nous Research):"
  echo "    curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash"
  echo "    hermes setup        # elige tu empresa de IA y conecta Telegram"
  exit 1
fi
say "Hermes encontrado: $HERMES_BIN"

# Python que usa Hermes (el puente de voz carga las librerías de Hermes)
HERMES_PYTHON="$(grep -m1 -oE '/[^ ]*python3?[0-9.]*' "$HERMES_BIN" 2>/dev/null || true)"
[ -x "${HERMES_PYTHON:-}" ] || HERMES_PYTHON="$(command -v python3)"
say "Python de Hermes: $HERMES_PYTHON"

# ---------------------------------------------------------------- 2. Personalizar
NOMBRE="${JARVIS_NOMBRE:-}"
[ -n "$NOMBRE" ] || read -r -p "¿Cómo te llamas? (Jarvis te llamará así) [Tony]: " NOMBRE
NOMBRE="${NOMBRE:-Tony}"
# el nombre se escribe dentro de programas e instrucciones: solo letras, números, espacios y guiones
NOMBRE="$(printf '%s' "$NOMBRE" | python3 -c 'import re,sys; print(re.sub(r"[^\w \-]", "", sys.stdin.read()).strip()[:40])')"
[ -n "$NOMBRE" ] || { warn "Ese nombre no vale: usa letras."; exit 1; }
TZ_SISTEMA="$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || echo Europe/Madrid)"
ZONA="${JARVIS_ZONA:-}"
[ -n "$ZONA" ] || read -r -p "Zona horaria [$TZ_SISTEMA]: " ZONA
ZONA="${ZONA:-$TZ_SISTEMA}"

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cp -a "$REPO/." "$TMP/"
rm -rf "$TMP/.git"
NOMBRE="$NOMBRE" ZONA="$ZONA" CASA="$HOME" HPY="$HERMES_PYTHON" python3 - "$TMP" <<'EOF'
import os, re, sys, pathlib
raiz = pathlib.Path(sys.argv[1])
nombre, zona, casa, hpy = (os.environ[k] for k in ("NOMBRE", "ZONA", "CASA", "HPY"))
texto = {".py", ".js", ".json", ".md", ".html", ".css", ".sh", ".yaml", ".yml", ".txt", ".service", ".timer", ".conf", ".webmanifest", ".example", ""}
for f in raiz.rglob("*"):
    if not f.is_file() or f.suffix not in texto or "docs" in f.relative_to(raiz).parts[:1]:
        continue
    try:
        t = f.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        continue
    n = re.sub(r"\bTony\b", lambda _: nombre, t).replace("TONY", nombre.upper())
    n = n.replace("/home/usuario", casa).replace("Europe/Madrid", zona).replace("@HERMES_PYTHON@", hpy)
    if n != t:
        f.write_text(n, encoding="utf-8")
EOF
say "Copia personalizada para $NOMBRE ($ZONA)"

# ---------------------------------------------------------------- 3. Copiar
INST="$HERMES_HOME/propio/instalacion"; LISTA="$TMP/.copiados"; : > "$LISTA"
# Lo que ya puso este instalador, con su huella. Si un archivo ya no la tiene es que lo has cambiado tú: se queda como está.
declare -A HUELLA=(); HABIA=0
if [ -s "$INST/manifiesto.txt" ]; then HABIA=1; while IFS= read -r l; do HUELLA["${l:66}"]="${l:0:64}"; done < "$INST/manifiesto.txt"; fi
[ "$PRUEBA" = 1 ] || { mkdir -p "$INST"; : > "$INST/creados.txt"; : > "$INST/conservados.txt"; }
NUEVA=0; [ -e "$HERMES_HOME/plugins/hilo-comun" ] || NUEVA=1   # ¿es la primera vez que se instala Jarvis aquí?
copiar() {  # copiar ORIGEN DESTINO  (carpeta o archivo; copia de seguridad si cambia)
  local o="$1" d="$2"
  [ -e "$o" ] || return 0
  if [ -d "$o" ]; then
    while IFS= read -r f; do copiar "$f" "$d/${f#"$o"/}"; done < <(find "$o" -type f)
    return 0
  fi
  if [ -e "$d" ] && ! cmp -s "$o" "$d"; then
    if [ "$HABIA" = 1 ] && [ "$(sha256sum < "$d" | cut -c1-64)" != "${HUELLA[$d]:-}" ]; then
      [ "$PRUEBA" = 1 ] && echo "    (prueba) lo has cambiado tú, se queda: $d" || printf '%s\n' "$d" >> "$INST/conservados.txt"
      return 0
    fi
    [ "$HABIA" = 1 ] || run cp -a "$d" "$d.bak-$FECHA"
  fi
  if [ ! -e "$d" ] && [ "$PRUEBA" = 0 ]; then printf '%s\n' "$d" >> "$INST/creados.txt"; fi
  if [ ! -e "$d" ] || ! cmp -s "$o" "$d"; then
    run mkdir -p "$(dirname "$d")"; run cp -a "$o" "$d"
  fi
  printf '%s\n' "$d" >> "$LISTA"
}
solo_si_falta() { if [ -e "$2" ]; then say "Ya tienes $2: no lo toco (mira $1 por si quieres copiar algo)"; else run mkdir -p "$(dirname "$2")"; run cp "$1" "$2"; say "Creado $2"; fi; }

if [ ! -e "$HOME/.config/jarvis/puertos.env" ] && [ "$NUEVA" = 1 ]; then
  say "Eligiendo puertos libres para este Jarvis → ~/.config/jarvis/puertos.env"
  [ "$PRUEBA" = 1 ] || python3 "$REPO/programas/agentes/puertos.py" elegir >/dev/null
fi
say "Cerebro de Jarvis → $HERMES_HOME"
copiar "$TMP/hermes/plugins"      "$HERMES_HOME/plugins"
copiar "$TMP/hermes/skills"       "$HERMES_HOME/skills"
copiar "$TMP/hermes/scripts"      "$HERMES_HOME/scripts"
copiar "$TMP/hermes/agent-hooks"  "$HERMES_HOME/agent-hooks"
copiar "$TMP/hermes/propio"       "$HERMES_HOME/propio"
# El SOUL.md que pone Hermes de fábrica no es de nadie: se cambia por el de Jarvis. Si lo has escrito tú, no se toca.
if [ "$NUEVA" = 1 ] && head -n 1 "$HERMES_HOME/SOUL.md" 2>/dev/null | grep -qE '^(You are Hermes Agent, |# Hermes Agent Persona)'; then
  run mv "$HERMES_HOME/SOUL.md" "$HERMES_HOME/SOUL.md.bak-$FECHA"
fi
solo_si_falta "$TMP/plantillas/SOUL.example.md" "$HERMES_HOME/SOUL.md"

say "Equipo de especialistas → $HERMES_HOME/profiles (solo instrucciones y complementos)"
for p in "$TMP"/hermes/profiles/*/; do
  p="${p%/}"; n="$(basename "$p")"
  if [ ! -d "$HERMES_HOME/profiles/$n" ]; then
    echo "    perfil «$n» no existe todavía: créalo con  hermes profile create $n  y vuelve a ejecutar el instalador"
    continue
  fi
  copiar "$p" "$HERMES_HOME/profiles/$n"
done

say "Puente de voz, móvil y app → ~/jarvis-hud"
copiar "$TMP/hud/server"         "$HOME/jarvis-hud/server"
copiar "$TMP/hud/mobile"         "$HOME/jarvis-hud/mobile"
copiar "$TMP/hud/claude-siempre" "$HOME/jarvis-hud/claude-siempre"
copiar "$TMP/hud/vigia"          "$HOME/jarvis-hud/vigia"
copiar "$TMP/hud/app"            "$HOME/jarvis-hud/app"
copiar "$TMP/hud/construir-app.sh" "$HOME/jarvis-hud/construir-app.sh"

say "Oído (juez de voz) y recuerdos → ~/.local/share"
copiar "$TMP/oido"       "$HOME/.local/share/oido/programa"
copiar "$TMP/recuerdos"  "$HOME/.local/share/recuerdos"

say "Programas → ~/.local/share y ~/.local/bin"
copiar "$TMP/programas/youtuber"        "$HOME/.local/share/youtuber"
copiar "$TMP/programas/sesiones-claude" "$HOME/.local/share/sesiones-claude"
copiar "$TMP/programas/agentes"         "$HOME/.local/share/jarvis-agentes"
copiar "$TMP/plantillas/programador/AGENTS.md" "$HOME/.local/share/jarvis-agentes/programador.md"
copiar "$TMP/programas/bin"             "$HOME/.local/bin"
run chmod +x "$HOME"/.local/bin/{ia-agente,jarvis-herramienta,jarvis-telegram,jarvis-programador,youtuber,mercado,mauricio,explorador,escaner,pdftexto,pdfimagen,voz-activa,vigilante-salud.py,revision-trading,guardar-limites,abogado,ceo,disenador,economista,investigador,marketing,periodista,programador,revisor} 2>/dev/null || true

say "Actualizador → ~/.local/share/jarvis-actualizar"
copiar "$TMP/instalador/actualizar.py" "$HOME/.local/share/jarvis-actualizar/actualizar.py"
copiar "$TMP/instalador/firmantes"     "$HOME/.local/share/jarvis-actualizar/firmantes"

say "Periódico → ~/proyectos/periodico"
for f in SECCIONES.md TITULO.txt; do solo_si_falta "$TMP/periodico/$f" "$HOME/proyectos/periodico/$f"; rm -f "$TMP/periodico/$f"; done
solo_si_falta "$TMP/periodico/GUSTOS.example.md" "$HOME/proyectos/periodico/GUSTOS.md"
copiar "$TMP/periodico" "$HOME/proyectos/periodico"

say "Taller, misiones y utilidades → ~/mantenimiento-jarvis"
copiar "$TMP/mantenimiento" "$HOME/mantenimiento-jarvis"
run chmod +x "$HOME/mantenimiento-jarvis/esta-hablando.sh" "$HOME/mantenimiento-jarvis/taller/"*.sh 2>/dev/null || true
[ -e "$HOME/mantenimiento-jarvis/CAMBIOS.md" ] || { run mkdir -p "$HOME/mantenimiento-jarvis"; [ "$PRUEBA" = 1 ] || printf '# Registro de cambios de Jarvis\n\nFecha, qué, por qué y cómo deshacerlo.\n' > "$HOME/mantenimiento-jarvis/CAMBIOS.md"; }
run cp "$TMP/plantillas/crontab.example" "$HOME/mantenimiento-jarvis/crontab.example"
run chmod +x "$HOME/proyectos/periodico/herramientas/"{editar,imagen,hemeroteca} 2>/dev/null || true

# Contraseña de las «manos» (Windows-MCP del PC): se crea aquí, nunca sale del túnel
WMCP="$HOME/.config/jarvis-apps/windows-mcp.json"
if [ ! -e "$WMCP" ]; then
  say "Creando la contraseña de las manos del PC en $WMCP"
  if [ "$PRUEBA" = 0 ]; then
    mkdir -p "$(dirname "$WMCP")"; chmod 700 "$(dirname "$WMCP")"; umask 077
    python3 -c 'import json,secrets,sys; json.dump({"token": secrets.token_urlsafe(32), "puerto": int(sys.argv[2])}, open(sys.argv[1], "w"))' "$WMCP" "$(python3 "$REPO/programas/agentes/puertos.py" | python3 -c 'import json,sys; print(json.load(sys.stdin)["JARVIS_MANOS_PORT"])')"
  fi
fi

# ---------------------------------------------------------------- 4. Complementos
say "Activando complementos de Jarvis en Hermes"
for p in hilo-comun recuerdos rutinas pendientes vigilantes-correo youtuber sesiones-claude mapa-documentos oficina actualizar-jarvis pc-control autoajuste agentes bienvenida freno-manos; do
  run "$HERMES_BIN" plugins enable "$p" || warn "no se pudo activar $p"
done

# ---------------------------------------------------------------- 5. Servicios
UNIT="$HOME/.config/systemd/user"
say "Servicios de systemd → $UNIT (no se arranca ninguno)"
copiar "$TMP/systemd" "$UNIT"
run systemctl --user daemon-reload 2>/dev/null || warn "no pude recargar systemd: ejecuta  systemctl --user daemon-reload"

# ---------------------------------------------------------------- 6. Primera conversación y lista de lo instalado
if [ "$NUEVA" = 1 ]; then
  say "Primera vez: Jarvis se presentará y te preguntará por ti en vuestra primera conversación"
  if [ "$PRUEBA" = 0 ]; then
    mkdir -p "$HERMES_HOME/propio"; touch "$HERMES_HOME/propio/bienvenida-pendiente"
    NOMBRE="$NOMBRE" IDIOMA="${JARVIS_IDIOMA:-}" python3 - "$HERMES_HOME/propio/perfil.json" <<'EOF'
import json, os, sys
d = {k: v for k, v in (("nombre", os.environ["NOMBRE"]), ("idioma", os.environ["IDIOMA"])) if v and v != "Tony"}
if not os.path.exists(sys.argv[1]): json.dump(d, open(sys.argv[1], "w"), ensure_ascii=False)
EOF
  fi
fi
if [ "$PRUEBA" = 0 ]; then   # con la huella de cada archivo: al desinstalar no se borra nada que hayas cambiado tú
  mkdir -p "$INST"
  # lo copiado ahora, con su huella nueva; lo demás (también lo que has cambiado tú) sigue con la que tenía
  sort -u "$LISTA" -o "$LISTA"
  { while IFS= read -r f; do [ -f "$f" ] && sha256sum "$f"; done < "$LISTA"
    if [ "$HABIA" = 1 ]; then for f in "${!HUELLA[@]}"; do [ -f "$f" ] && ! grep -qxF -- "$f" "$LISTA" && printf '%s  %s\n' "${HUELLA[$f]}" "$f"; done; fi; true; } | sort -k2 > "$INST/manifiesto.tmp"
  mv "$INST/manifiesto.tmp" "$INST/manifiesto.txt"
fi
[ -z "${JARVIS_ASISTENTE:-}" ] || exit 0

cat <<EOF

$(say "Hecho.")
Siguientes pasos (explicados en docs/es/INSTALACION.md):

  1. Claves:   edita $HERMES_HOME/.env (plantilla: plantillas/.env.example)
  2. Ajustes:  mira plantillas/config.example.yaml y aplica lo que quieras con  hermes config set ...
  3. Tu Jarvis: personaliza $HERMES_HOME/SOUL.md (quién eres, qué te importa)
  4. Arranca:  hermes gateway install && hermes gateway start
               systemctl --user enable --now jarvis-cada-minuto.timer jarvis-hud-bridge.service
  5. Voz en el PC: construye la app (hud/app) y crea el túnel SSH (guía, apartado «El túnel»)
  6. Tareas programadas: ejemplo en ~/mantenimiento-jarvis/crontab.example (crontab -e) y en la guía
  7. Opcional: oído/juez de voz, recuerdos, periódico, vigía → ver la guía

En Telegram, manda /new para que Jarvis coja sus instrucciones nuevas.
EOF
