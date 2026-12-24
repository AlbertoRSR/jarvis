#!/usr/bin/env bash
# Construye la app de Windows (Jarvis HUD) en el servidor, dentro de tu carpeta. Tarda unos minutos y ocupa cerca de 1 GB.
# Después, en el PC: hud/instalar-windows.ps1 (guía, «La app de Windows»). · Builds the Windows app on the server.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/app"
export PATH="$HOME/.local/bin:$PATH"
vale() { command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; }
if ! vale; then for d in "$HOME"/.hermes/tools/node-*/bin "$HOME"/.hermes/tools/node-*/*/bin; do [ -x "$d/node" ] && PATH="$d:$PATH"; done; fi
if ! vale; then   # no lo tiene: la versión oficial, en tu carpeta y comprobada con su suma; sin permisos de administrador
  N="$HOME/.local/share/jarvis-node"
  if [ ! -x "$N/bin/node" ]; then
    case "$(uname -m)" in x86_64) ARQ=x64;; aarch64|arm64) ARQ=arm64;; *) ARQ=;; esac
    if [ -n "$ARQ" ]; then
      echo "==> Descargo Node.js 22 (oficial, solo para tu usuario) / Downloading Node.js 22 (official, for your user only)"
      B=https://nodejs.org/dist/latest-v22.x; D="$(mktemp -d)"
      F="$(curl -fsSL "$B/SHASUMS256.txt" | tee "$D/sumas" | grep -oE "node-v[0-9.]+-linux-$ARQ\.tar\.gz" | head -1)"
      curl -fL --progress-bar -o "$D/$F" "$B/$F"
      (cd "$D" && grep " $F\$" sumas | sha256sum -c --quiet -) || { rm -rf "$D"; echo "La descarga de Node.js no es correcta; repite / bad Node.js download, try again"; exit 1; }
      rm -rf "$N"; mkdir -p "$N"; tar -xzf "$D/$F" -C "$N" --strip-components=1; rm -rf "$D"
    fi
  fi
  PATH="$N/bin:$PATH"
fi
vale || { echo "Hace falta Node.js 20 o más nuevo / Node.js 20 or newer is needed: https://nodejs.org/en/download"; exit 1; }
# La app lleva la versión de Jarvis instalada: así el PC sabe que hay una nueva. Se deja todo como estaba al terminar.
V="$(python3 -c 'import json,os,sys; b=os.path.expanduser("~/.jarvis" if os.path.exists(os.path.expanduser("~/.jarvis/modo-claude")) else "~/.hermes"); print(json.load(open(b+"/propio/instalacion/version.json"))["version"])' 2>/dev/null || true)"
G="$(mktemp -d)"; cp package.json package-lock.json "$G/"; trap 'cp "$G/package.json" "$G/package-lock.json" . ; rm -rf "$G" "${T:-$G}"' EXIT
[ -z "$V" ] || python3 -c 'import json,sys; d=json.load(open("package.json")); d["version"]=sys.argv[1]; json.dump(d,open("package.json","w"),ensure_ascii=False,indent=2)' "$V"
echo "==> 1/3 Piezas de la app"; npm install --no-audit --no-fund --loglevel=error
M=assets/vosk-model-small-es-0.42.tar.gz
if [ ! -f "$M" ]; then
  echo "==> 2/3 Modelo de «Hey Jarvis» (unos 40 MB)"
  T="$(mktemp -d)"
  curl -fL --progress-bar -o "$T/m.zip" https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip
  python3 -c "import sys,tarfile,zipfile; t=sys.argv[1]; zipfile.ZipFile(t+'/m.zip').extractall(t); a=tarfile.open(sys.argv[2],'w:gz'); a.add(t+'/vosk-model-small-es-0.42',arcname='vosk-model-small-es-0.42'); a.close()" "$T" "$M"
fi
echo "==> 3/3 App de Windows"
export TMPDIR="$HOME/.cache/jarvis-app"; mkdir -p "$TMPDIR"   # carpeta temporal propia: /tmp es de todos los usuarios
# el empaquetador de Electron se queda a medias con las versiones más nuevas de Node: se usa la 22 solo para este paso
npm exec --yes --package=node@22 -- npm run --silent pack:win
[ -f "dist/Jarvis HUD-win32-x64/Jarvis HUD.exe" ] || { echo "No se ha podido construir la app / the app could not be built"; exit 1; }
# El empaquetador cambia el nombre y la versión dentro del programa, y así, para Windows, cada versión es un programa desconocido: el Control
# inteligente de aplicaciones de Windows 11 lo bloquea. Se pone el de Electron tal cual, el oficial (la descarga se comprueba con sus sumas).
Z="$(npm exec --yes --package=node@22 -- node -e "require('@electron/get').downloadArtifact({version:require('electron/package.json').version,platform:'win32',arch:'x64',artifactName:'electron'}).then(p=>console.log(p))" | tail -1)"
python3 -c "import shutil,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); s=z.open('electron.exe'); d=open(sys.argv[2],'wb'); shutil.copyfileobj(s,d); d.close()" "$Z" "dist/Jarvis HUD-win32-x64/Jarvis HUD.exe"
python3 -c "import shutil; shutil.make_archive('../jarvis-app','zip','dist/Jarvis HUD-win32-x64')"
# El mismo paquete, como lo espera el actualizador de la app: lo baja por el túnel, comprueba su suma y sabe volver a la anterior. Se guardan las dos últimas.
if [ -n "$V" ]; then
  mkdir -p ../dist; python3 -c "import shutil,sys,os; shutil.make_archive('../dist/.a-medias','zip','dist','Jarvis HUD-win32-x64'); os.replace('../dist/.a-medias.zip','../dist/JarvisHUD-v'+sys.argv[1]+'.zip')" "$V"
  ls -t ../dist/JarvisHUD-v*.zip | tail -n +3 | while IFS= read -r z; do rm -f "$z"; done
fi
echo; echo "Lista / ready: $(cd .. && pwd)/jarvis-app.zip"
