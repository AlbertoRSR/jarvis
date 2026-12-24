#!/bin/sh
# Misión de Jarvis: un objetivo largo trabajado aparte, por rondas, hasta cumplirlo, pararlo o agotar el tiempo.
# 19/12 (Tony): lo difícil va con la SUSCRIPCIÓN de Claude y Opus 5.5 (Claude Code sin pantalla). Si no hay límite
# disponible o falla al arrancar, la ronda la hace el Jarvis normal (Hermes, API).
# Uso: mision.sh <id>   (carpeta ~/.hermes/propio/misiones/<id> con objetivo.txt y minutos). Lo lanza la herramienta `mision`.
ID="$1"; M="$HOME/.hermes/propio/misiones/$ID"; cd "$M" || exit 1
MIN=$(cat minutos 2>/dev/null || echo 30); FIN_T=$(( $(date +%s) + MIN * 60 ))
touch diario.md aprendido.md; RONDA=0
JH="$HOME/.hermes/propio/bin/jarvis-h"
LIM="$HOME/.hermes/propio/bin/limite-claude"
# manos de Windows para Claude Code: la dirección y la clave salen de la configuración de Jarvis (no se muestran)
python3 - <<'PY' > "$M/.mcp.json"
import json, os, yaml
c = yaml.safe_load(open(os.path.expanduser("~/.hermes/config.yaml")))["mcp_servers"]["windows"]
print(json.dumps({"mcpServers": {"windows": {"type": "http", "url": c["url"], "headers": c.get("headers", {})}}}))
PY
chmod 600 "$M/.mcp.json"
trap 'for p in $HOME/.hermes/propio/piloto/*/pid; do [ -f "$p" ] && echo misión > "${p%pid}PARAR"; done; "$JH" marca 0 >/dev/null 2>&1' EXIT; trap 'exit 143' TERM INT   # 20/12: apagar la marca también si la paran o muere
"$JH" marca $(( MIN * 60 )) >/dev/null 2>&1   # marca «Jarvis está usando tu PC» mientras dure
"$JH" decir "Empiezo la misión. Voy a usar tu ordenador: no toques el ratón mientras trabajo. Para pararme, dime «para la misión»." >/dev/null 2>&1
while [ ! -f FIN ] && [ ! -f PARAR ] && [ "$(date +%s)" -lt "$FIN_T" ] && [ "$RONDA" -lt 12 ]; do
  RONDA=$((RONDA + 1)); QUEDAN=$(( (FIN_T - $(date +%s)) / 60 )); T0=$(date +%s)
  echo "=== ronda $RONDA · $(date '+%H:%M:%S') · quedan $QUEDAN min" >> registro.log
  PROMPT="MISIÓN de Jarvis (trabajas solo, en segundo plano; eres Jarvis, el asistente de Tony, usando su PC con Windows).
Carpeta de la misión: $M (diario.md y aprendido.md: léelos primero; ronda $RONDA; te quedan unos $QUEDAN minutos).

OBJETIVO que te ha dado Tony, con sus palabras:
$(cat objetivo.txt)

TUS HERRAMIENTAS AQUÍ:
- Manos en su Windows: herramientas mcp__windows__* (Screenshot, Snapshot, Click, Move, Type, Shortcut, Scroll, Wait…).
- Órdenes directas al PC: $JH pc '{\"accion\": \"enfocar\", \"ventana\": \"…\"}' (acciones: ventanas, enfocar, ver_pantalla, gestos_juego, abrir_app, abrir_web, estado_pc…). ver_pantalla guarda una captura en este servidor: léela con Read. gestos_juego admite repetir/hasta/fotos (piloto: el PC repite la rutina y para solo cuando pasa algo en pantalla; devuelve una película que se lee con Read).
- PILOTO RÁPIDO para lo que pide reaccionar en segundos y repetir (turnos con reloj, vigilar y pulsar): $JH piloto '{\"accion\": \"empezar\", \"plan\": {…}}' — tú planeas y supervisas, él mira, decide en ~2 s, pulsa y comprueba que el clic entró. Ver la sección «Tareas en tiempo real» del método.
- Decirle algo por voz a Tony: $JH decir \"texto\" (solo hitos; como mucho cada pocos minutos).
- Internet (búsqueda y páginas), terminal y archivos de este servidor.

MÉTODO (síguelo):
$(sed -n '/^## Si TÚ eres la misión/,$p' "$HOME/.hermes/skills/jarvis/misiones-largas/SKILL.md")

NOTAS DE TONY: él te sigue en directo y puede corregirte o darte pistas sin parar la misión. Sus notas te salen solas al final de la salida de cualquier orden $JH pc …; si usas sobre todo las manos (mcp__windows__), ejecuta «$JH notas» cada pocas acciones. Lo que diga manda: ajusta el rumbo SIN empezar de cero y dilo en una línea de texto.

RITMO: $(cat ritmo 2>/dev/null || echo normal). $( [ "$(cat ritmo 2>/dev/null)" = rapido ] && echo 'Aquí importa REACCIONAR: decide en una frase y actúa; nada de análisis largos; lee la sección «Ir rápido» del método y cúmplela.' )

PIENSA EN VOZ ALTA: Tony quiere ver cómo razonas. Antes de cada tanda de acciones escribe (como texto normal, sin herramienta) dos o tres frases: qué has visto, qué concluyes y qué vas a probar ahora y por qué. Y apunta en diario.md cada avance o cambio de idea, con la hora y el marcador.

No termines esta ronda hasta cumplir el objetivo o quedarte sin ideas que probar. Cuando esté cumplido (o no haya forma), crea el archivo $M/FIN con una línea de resumen. Si existe $M/PARAR, deja todo como esté y termina. Límites: no leas ~/.hermes/.env ni tokens; nada de sudo, compras ni mensajes a otras personas."
  # 20/12: ritmo rapido (reaccionar y encadenar acciones cortas) = Opus pensando poco entre acción y acción; normal = esfuerzo por defecto
  ESF=""; [ "$(cat ritmo 2>/dev/null)" = "rapido" ] && ESF="--effort low"
  # 20/12 (Tony: «que tenga cuidado con el límite de 5 h»; una misión de madrugada ayudó a dejar sin límite al periódico):
  # antes de gastar suscripción se pregunta al medidor, y un vigía lo vuelve a mirar cada 3 min y corta la ronda si se pasa.
  rm -f .corte-limite; USO=$("$LIM" puedo mision); PUEDE=$?
  # Estas rondas usan las manos de Windows de Claude Code; con otro motor, las hace el Jarvis normal (la IA que tengas en Hermes)
  if [ "$("$HOME/.local/bin/ia-agente" --cual 2>/dev/null)" != claude ] || [ ! -x "$HOME/.local/bin/claude" ]; then PUEDE=1; USO="las misiones con Claude Code no están disponibles"; touch .avisado-limite; fi
  if [ "$PUEDE" -eq 0 ]; then
    ( while sleep 180; do
        V=$("$LIM" puedo mision-vigia) || { echo "--- CORTE POR LÍMITE: $V. Sigue el Jarvis normal." >> registro.log; touch .corte-limite; pkill -TERM -P $$ -x timeout; break; }
      done ) & VIG=$!
    timeout $(( QUEDAN * 60 + 60 )) "$HOME/.local/bin/claude" -p "$PROMPT" --model opus $ESF --permission-mode auto \
      --mcp-config "$M/.mcp.json" --allowedTools "mcp__windows" "Bash($JH:*)" --add-dir "$HOME/.hermes/propio" "$HOME/.cache/jarvis-docs" >> registro.log 2>&1
    COD=$?; kill "$VIG" 2>/dev/null
  else
    COD=99; echo "--- sin suscripción en esta ronda: $USO" >> registro.log
  fi
  if [ "$PUEDE" -ne 0 ] || [ -f .corte-limite ]; then
    [ -f .avisado-limite ] || "$JH" decir "Aviso: $( [ "$PUEDE" -ne 0 ] && echo "$USO" || echo 'el límite de Claude se ha llenado') . Sigo la misión con mi modelo normal, que es algo menos capaz." >/dev/null 2>&1
    touch .avisado-limite
  fi
  QUEDAN=$(( (FIN_T - $(date +%s)) / 60 )); [ "$QUEDAN" -lt 1 ] && QUEDAN=1
  if [ ! -f FIN ] && [ ! -f PARAR ] && { [ "$PUEDE" -ne 0 ] || [ -f .corte-limite ] || [ $(( $(date +%s) - T0 )) -lt 40 ]; }; then
    echo "--- (código $COD) esta ronda la hace el Jarvis normal" >> registro.log
    timeout $(( QUEDAN * 60 + 60 )) "$HOME/.local/bin/hermes" -z "MISIÓN (trabajas solo, en segundo plano; carga la skill misiones-largas y sigue su método).
Carpeta de la misión: $M (diario.md y aprendido.md: léelos primero; ronda $RONDA; te quedan unos $QUEDAN minutos).
Objetivo que te ha dado Tony, con sus palabras:
$(cat objetivo.txt)
Cuando esté cumplido (o no haya forma), crea el archivo $M/FIN con una línea de resumen. Si existe $M/PARAR, termina." >> registro.log 2>&1
  fi
  [ -f PARAR ] && break
  sleep 2
done
if [ -f PARAR ]; then R="La he parado como pediste."; elif [ -f FIN ]; then R="$(head -c 400 FIN)"; else R="Se ha acabado el tiempo sin cumplir el objetivo. $(tail -n 3 diario.md | head -c 300)"; fi
"$JH" marca 0 >/dev/null 2>&1
echo "$R" > resultado.txt; date '+%Y-%m-%d %H:%M:%S' > terminada; rm -f "$M/.mcp.json"
"$HOME/.local/bin/hermes" send -t telegram "🎯 Misión de Jarvis terminada: $(head -c 120 objetivo.txt | tr '\n' ' ')… → $R" >/dev/null 2>&1
[ -f PARAR ] || "$JH" decir "Misión terminada. $(printf '%s' "$R" | head -c 300)" >/dev/null 2>&1
