"""Spotify de Tony por su API oficial (HUD 0.9.18.2, 5/12/2026). Lo usan el motor de rutinas y la herramienta pc.

- Datos de su «app» de Spotify (Client ID/Secret): ~/.config/jarvis-apps/spotify.json (los guarda poner-claves-apps.sh).
- Permiso: la primera vez se le abre en el PC la página de Spotify; al aceptar, el navegador va a
  http://127.0.0.1:8899/spotify?code=… → la app Jarvis HUD lo recoge y lo manda al puente → `canjear(code)`.
- Fichas (tokens) en ~/.config/jarvis-apps/spotify-token.json (solo usuario de Jarvis); se renuevan solas.
"""
import base64, json, os, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

DIR = Path.home() / ".config" / "jarvis-apps"
CONF, TOKEN = DIR / "spotify.json", DIR / "spotify-token.json"
REDIRECT = "http://127.0.0.1:8899/spotify"
PERMISOS = "user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative"
API = "https://api.spotify.com/v1"


def _conf():
    return json.loads(CONF.read_text())


def configurada():
    return CONF.exists()


def url_permiso():
    c = _conf()
    return "https://accounts.spotify.com/authorize?" + urllib.parse.urlencode(
        {"client_id": c["client_id"], "response_type": "code", "redirect_uri": REDIRECT, "scope": PERMISOS})


def _fichas(datos):
    c = _conf()
    auth = base64.b64encode(f"{c['client_id']}:{c['client_secret']}".encode()).decode()
    req = urllib.request.Request("https://accounts.spotify.com/api/token", data=urllib.parse.urlencode(datos).encode(),
                                 headers={"Authorization": f"Basic {auth}", "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=20) as r:
        t = json.loads(r.read())
    viejo = json.loads(TOKEN.read_text()) if TOKEN.exists() else {}
    nuevo = {"access_token": t["access_token"], "refresh_token": t.get("refresh_token") or viejo.get("refresh_token"),
             "expira": time.time() + int(t.get("expires_in", 3600)) - 60}
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = TOKEN.with_suffix(".tmp"); tmp.write_text(json.dumps(nuevo)); os.chmod(tmp, 0o600); tmp.replace(TOKEN)
    return nuevo["access_token"]


def canjear(code):
    """El código que devuelve Spotify al aceptar → fichas guardadas."""
    _fichas({"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT})
    return True


def _acceso():
    if not TOKEN.exists():
        return None
    t = json.loads(TOKEN.read_text())
    if time.time() < t.get("expira", 0):
        return t["access_token"]
    return _fichas({"grant_type": "refresh_token", "refresh_token": t["refresh_token"]})


def _api(metodo, ruta, cuerpo=None, consulta=None):
    url = API + ruta + ("?" + urllib.parse.urlencode(consulta) if consulta else "")
    data = json.dumps(cuerpo).encode() if cuerpo is not None else (b"" if metodo in ("PUT", "POST") else None)
    req = urllib.request.Request(url, data=data, method=metodo,
                                 headers={"Authorization": f"Bearer {_acceso()}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            txt = r.read()
            try:  # a «pausa» y otras órdenes Spotify a veces contesta con texto que no es JSON (falló el 6/12)
                return r.status, (json.loads(txt) if txt.strip() else {})
            except ValueError:
                return r.status, {}
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}


def _norm(s):
    import unicodedata, re
    s = unicodedata.normalize("NFD", str(s or "").lower()).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _dispositivo():
    """El Spotify del PC (o el que esté activo)."""
    st, d = _api("GET", "/me/player/devices")
    devs = d.get("devices") or []
    if not devs:
        return None
    return next((x for x in devs if x.get("is_active")), None) or next((x for x in devs if x.get("type") == "Computer"), devs[0])


def hacer(paso):
    """paso = {que: playlist|volumen|pausa|seguir|siguiente|dispositivo, nombre, volumen} → (ok, detalle)."""
    if not configurada():
        return False, "Spotify aún no está configurado (falta la app de Spotify de Tony: poner-claves-apps.sh spotify)"
    if not _acceso():
        return False, "PERMISO: falta que Tony acepte el permiso de Spotify. URL: " + url_permiso()
    que = paso.get("que")
    if que == "estado":  # dónde suena y qué
        st, d = _api("GET", "/me/player")
        if st == 204 or not d:
            return True, "No suena nada en Spotify ahora mismo"
        dev = (d.get("device") or {}).get("name") or "?"
        cancion = ((d.get("item") or {}).get("name")) or "?"
        artistas = ", ".join(a.get("name", "") for a in ((d.get("item") or {}).get("artists") or []))
        return True, (f"{'Suena' if d.get('is_playing') else 'En pausa'} en {dev} (volumen {(d.get('device') or {}).get('volume_percent')} %): "
                      f"«{cancion}» de {artistas}")
    if que == "dispositivo":  # pasar la música a otro aparato (el móvil, otro PC…): «Spotify Connect»
        st, d = _api("GET", "/me/player/devices"); devs = d.get("devices") or []
        q = _norm(paso.get("nombre"))
        movil = q in ("movil", "telefono", "mi movil", "el movil", "smartphone")
        dest = next((x for x in devs if q and q in _norm(x.get("name"))), None) or \
            (next((x for x in devs if x.get("type") == "Smartphone"), None) if movil else None) or \
            (next((x for x in devs if x.get("type") == "Computer"), None) if q in ("pc", "ordenador", "este ordenador") else None)
        if not dest:
            return False, "No encuentro ese dispositivo en Spotify. Tiene que tener Spotify abierto. Veo: " + ", ".join(f"{x.get('name')} ({x.get('type')})" for x in devs)
        st, d = _api("PUT", "/me/player", {"device_ids": [dest["id"]], "play": True})
        return st in (200, 202, 204), f"Sonando en {dest.get('name')}" if st in (200, 202, 204) else f"Spotify no quiso pasarla ({st})"
    dev = _dispositivo()
    pref = _norm(paso.get("dispositivo"))  # 0.9.18.6: «móvil si está disponible, si no el PC»
    if pref:
        st, d = _api("GET", "/me/player/devices"); devs = d.get("devices") or []
        movil = next((x for x in devs if x.get("type") == "Smartphone"), None)
        pc = next((x for x in devs if x.get("type") == "Computer"), None)
        dev = (movil if pref in ("movil", "telefono") and movil else None) or (pc if pref in ("pc", "ordenador") and pc else None) or dev or pc or movil
    if not dev:
        return False, "Spotify no está abierto en ningún dispositivo (ábrelo en el PC primero)"
    q = {"device_id": dev["id"]}
    if que == "playlist":
        buscada, encontrada, desde = _norm(paso.get("nombre")), None, 0
        while not encontrada and desde < 500:
            st, d = _api("GET", "/me/playlists", consulta={"limit": 50, "offset": desde})
            items = d.get("items") or []
            encontrada = next((p for p in items if p and _norm(p.get("name")) == buscada), None) or \
                next((p for p in items if p and buscada in _norm(p.get("name"))), None)
            if len(items) < 50:
                break
            desde += 50
        if not encontrada:
            return False, f"No encuentro la playlist «{paso.get('nombre')}» en tu Spotify"
        # 0.9.18.6: aleatorio y empezando en una canción al azar (antes empezaba siempre por la primera)
        import random
        total = int(((encontrada.get("tracks") or encontrada.get("items") or {}).get("total")) or 0)
        cuerpo = {"context_uri": encontrada["uri"], **({"offset": {"position": random.randrange(total)}} if total > 1 else {})}
        st, d = _api("PUT", "/me/player/play", cuerpo, q)
        if st not in (200, 202, 204):
            st, d = _api("PUT", "/me/player/play", {"context_uri": encontrada["uri"]}, q)
        _api("PUT", "/me/player/shuffle", consulta={**q, "state": "true"})
        tipo = "en tu móvil" if dev.get("type") == "Smartphone" else ("en el ordenador" if dev.get("type") == "Computer" else f"en {dev.get('name')}")
        return st in (200, 202, 204), f"Sonando «{encontrada['name']}» {tipo} ({dev.get('name')}), en aleatorio" if st in (200, 202, 204) else f"Spotify no quiso ponerla ({st})"
    if que == "volumen":
        v = max(0, min(100, int(paso.get("volumen") or 0)))
        st, d = _api("PUT", "/me/player/volume", consulta={**q, "volume_percent": v})
        return st in (200, 202, 204), f"Volumen de Spotify al {v} %"
    if que in ("pausa", "seguir", "siguiente"):
        metodo, ruta = {"pausa": ("PUT", "/me/player/pause"), "seguir": ("PUT", "/me/player/play"), "siguiente": ("POST", "/me/player/next")}[que]
        st, d = _api(metodo, ruta, consulta=q)
        ok = st in (200, 202, 204) or (st == 403 and que in ("pausa", "seguir"))  # 403 = ya estaba así
        return ok, {"pausa": "Spotify en pausa", "seguir": "Spotify sonando", "siguiente": "Siguiente canción"}[que] if ok else f"Spotify no quiso ({st})"
    return False, f"Acción de Spotify desconocida: {que}"
