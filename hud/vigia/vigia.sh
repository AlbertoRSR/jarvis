#!/bin/bash
# Vigía: apunta cada 30 s el estado del servidor para saber qué pasó si se cae la sesión de Claude.
# Registro: ~/jarvis-hud/vigia/vigia.log (se rota a .1 al pasar de 5 MB). Eventos importantes también en eventos.log.
D=$HOME/jarvis-hud/vigia; L=$D/vigia.log; EV=$D/eventos.log
prev_claude=""; prev_oom=$(awk '/^oom_kill /{print $2}' /proc/vmstat)
ev(){ echo "$(date '+%F %T') $*" | tee -a "$EV" >> "$L"; }
ev "vigía arrancado"
while true; do
  [ -f "$L" ] && [ $(stat -c%s "$L") -gt 5000000 ] && mv -f "$L" "$L.1"
  t=$(date '+%F %T')
  mem=$(free -m | awk '/Mem:/{m="RAM usada="$3"M libre_real="$7"M"} /Swap:/{s="swap="$3"M"} END{print m, s}')
  carga=$(cut -d' ' -f1-3 /proc/loadavg)
  claude=$(pgrep -f '^claude' | sort | tr '\n' ' ')
  oom=$(awk '/^oom_kill /{print $2}' /proc/vmstat)
  echo "$t | $mem | carga $carga | claude pid: ${claude:-NINGUNO}" >> "$L"
  ps -eo rss=,pid=,etime=,args= --sort=-rss | head -5 | awk '{printf "    %5dM pid %s (%s) ", $1/1024, $2, $3; $1=$2=$3=""; print substr($0,4,110)}' >> "$L"
  [ "$oom" != "$prev_oom" ] && ev "¡EL KERNEL HA MATADO PROCESOS POR FALTA DE MEMORIA! (oom_kill $prev_oom -> $oom) | $mem"
  if [ "$claude" != "$prev_claude" ]; then
    [ -n "$prev_claude" ] && ev "cambio en procesos de Claude: [$prev_claude] -> [${claude:-ninguno}] | $mem | carga $carga"
    [ -z "$prev_claude" ] && [ -n "$claude" ] && ev "Claude en marcha: [$claude]"
  fi
  libre=$(free -m | awk '/Mem:/{print $7}')
  [ "$libre" -lt 150 ] && ev "MEMORIA MUY BAJA: $mem" && ps -eo rss=,pid=,args= --sort=-rss | head -8 | cut -c1-150 >> "$EV"
  prev_claude=$claude; prev_oom=$oom
  sleep 30
done
