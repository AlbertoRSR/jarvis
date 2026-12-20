"""Discord de Tony por su conexión local oficial (RPC) — parte del servidor (HUD 0.9.18.2, 5/12/2026).

La app Jarvis HUD habla con el Discord del PC (tubería local discord-ipc). Para autenticarse necesita una ficha
(access token) de la «app» de Discord de Tony. El SECRETO de esa app nunca sale del servidor: la app del PC manda
el código que da Discord al aceptar el permiso y aquí se canjea y se renueva.
Datos: ~/.config/jarvis-apps/discord.json (Client ID/Secret) y discord-token.json (fichas).
"""
import json, os, time, urllib.parse, urllib.request
from pathlib import Path

DIR = Path.home() / ".config" / "jarvis-apps"
CONF, TOKEN = DIR / "discord.json", DIR / "discord-token.json"
REDIRECT = "http://127.0.0.1:8899/discord"


def configurada():
    return CONF.exists()


def client_id():
    return json.loads(CONF.read_text())["client_id"] if CONF.exists() else None


def _fichas(datos):
    c = json.loads(CONF.read_text())
    cuerpo = urllib.parse.urlencode({"client_id": c["client_id"], "client_secret": c["client_secret"], **datos}).encode()
    req = urllib.request.Request("https://discord.com/api/v10/oauth2/token", data=cuerpo,
                                 headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "JarvisHUD (servidor, 1.0)"})
    with urllib.request.urlopen(req, timeout=20) as r:
        t = json.loads(r.read())
    viejo = json.loads(TOKEN.read_text()) if TOKEN.exists() else {}
    nuevo = {"access_token": t["access_token"], "refresh_token": t.get("refresh_token") or viejo.get("refresh_token"),
             "expira": time.time() + int(t.get("expires_in", 604800)) - 300}
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = TOKEN.with_suffix(".tmp"); tmp.write_text(json.dumps(nuevo)); os.chmod(tmp, 0o600); tmp.replace(TOKEN)
    return nuevo["access_token"]


def canjear(code):
    return _fichas({"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT})


def ficha():
    """Ficha válida para la app del PC (renovándola si caducó), o None si aún no hay permiso."""
    if not TOKEN.exists():
        return None
    t = json.loads(TOKEN.read_text())
    if time.time() < t.get("expira", 0):
        return t["access_token"]
    try:
        return _fichas({"grant_type": "refresh_token", "refresh_token": t["refresh_token"]})
    except Exception:  # noqa: BLE001  (permiso retirado: se vuelve a pedir)
        TOKEN.unlink(missing_ok=True)
        return None
