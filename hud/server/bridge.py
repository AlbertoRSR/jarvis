"""Jarvis HUD — puente en el servidor.

Escucha SOLO en 127.0.0.1 (el PC llega por un túnel SSH). Hace dos cosas:
  1. POST /live/session  → abre la sesión de voz en tiempo real de OpenAI (gpt-live-1) con la clave
     que está en ~/.hermes/.env. La clave nunca sale del servidor: el PC solo recibe la respuesta SDP.
  2. POST /ask           → pasa un encargo de voz a Jarvis por el API server local de Hermes.
Además GET /health para comprobar que todo está listo (sin revelar claves).

Autenticación: cabecera "Authorization: Bearer <token>", con el token de ~/jarvis-hud/server/hud_token
(permisos 600). El HUD lo lee por SSH; nunca se escribe en ningún chat.

Se ejecuta con el Python de Hermes para reutilizar tools/voice_live.py (misma voz, mismo precio).
"""
from __future__ import annotations

import hmac
import json
import logging
import os
ETIQUETA_UNI = os.environ.get("JARVIS_ETIQUETA_GMAIL", "UNI")  # etiqueta de Gmail que se enseña aparte
import secrets
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERMES_HOME = Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")
sys.path.insert(0, str(HERMES_HOME / "hermes-agent"))
os.environ.setdefault("HERMES_HOME", str(HERMES_HOME))
sys.path.insert(0, str(Path(__file__).resolve().parent)); import chat_escrito  # noqa: E402
import hermes_compat; voice_live = hermes_compat.elige(chat_escrito.SIN_VOZ)  # noqa: E402  (sin Hermes o sin voz: chat escrito)

import sys as _sys; _sys.path.insert(0, str(Path.home() / ".local/share/jarvis-agentes")); import puertos
HOST, PORT = "127.0.0.1", puertos.puerto("JARVIS_HUD_PORT")
HERE = Path(__file__).resolve().parent
TOKEN_FILE = HERE / "hud_token"
API_SERVER = f"http://127.0.0.1:{puertos.puerto('API_SERVER_PORT')}"
ASK_TIMEOUT = 330  # segundos sin datos: un encargo puede esperar hasta 300 s una aprobación

log = logging.getLogger("jarvis-hud")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

# Persona de la capa de voz: la de Hermes, pero llamándose Jarvis. Las instrucciones extra
# (español, mayordomo, cómo colgar) vienen de voice.gpt_live.instructions en config.yaml.
# La voz ES Jarvis: el «backend» es su propia mente, no otra persona. Si se le llama «Jarvis backend», la voz
# habla de Jarvis en tercera persona («Jarvis no puede responderte»), que confunde a Tony (4/12).
PERSONA = (voice_live.LIVE_PERSONA
           .replace("You are Hermes, a calm", "You are Jarvis, a calm")
           # 5/12: con «focus on the next helpful step» la voz improvisaba consejos cuando Tony se enfadaba
           # («déjalas en un garaje o un sótano», ya descartado). Ahora reconoce y delega la corrección.
           .replace("If the user is frustrated, acknowledge it briefly and focus on the next helpful step.",
                    "If the user is frustrated or corrects you, acknowledge it in one short phrase and delegate the "
                    "correction to your own mind with the user's words; never improvise advice, facts or alternatives yourself.")
           .replace("- A correction changes work already requested.",
                    "- The user corrects you, rejects an option or is unhappy with an answer.\n- A correction changes work already requested.")
           .replace("- Hermes agent:", "- Your own mind (the backend). It is you, Jarvis: never mention it, never call it by any name and "
                                        "never talk about it in third person (say «no he podido», not «Jarvis no puede»):")
           # 6/12: nada de coletillas ni de rellenar la espera (Tony: «que deje las muletillas de siempre, "estoy en ello", "sigo trabajando"»)
           .replace("Backchannel policy: Use moderate backchannels. Acknowledge naturally without competing with the main response.",
                    "Backchannel policy: do NOT use backchannels or filler phrases («ajá», «mm», «sigo con ello», «estoy en ello», «déjame mirarlo»).")
           .replace("say briefly that you are checking, then wait for the result.",
                    "stay silent (at most ONE word like «vale» the first time) and wait for the result.")
           # 15/12: dijo «Hecho» cuando Tony decía «no», y metía «ajá» mientras él hablaba
           + "\n\nHard rules (Tony, 15/12):\n"
             "- NEVER say «hecho», «enviado», «listo», «ya está» or any result, price, fact or status unless your own mind "
             "(the backend) has just returned it in this conversation. If the user says «no» or «para», do not claim anything: "
             "stop, say «vale, no lo hago» and pass the «no» to your mind as a correction.\n"
             "- While the user is talking, say NOTHING at all: no «ajá», «claro», «mm», «vale». Wait until he has finished.\n"
             "- Never answer from your own knowledge about current things (prices, traffic, tickets, weather, schedules): delegate.")


def _load_token() -> str:
    if not TOKEN_FILE.exists():
        TOKEN_FILE.write_text(secrets.token_urlsafe(32))
        TOKEN_FILE.chmod(0o600)
    return TOKEN_FILE.read_text().strip()


def _env_value(name: str) -> str:
    """Lee una variable de ~/.hermes/.env sin cargar el resto en el entorno."""
    for line in (HERMES_HOME / ".env").read_text().splitlines():
        if line.startswith(name + "="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


TOKEN = _load_token()


def _hud_pequeno_si_mision():
    """20/12 (Tony): con una misión usando la pantalla, la ventana de Jarvis no debe agrandarse al abrirse la voz: le tapa
    la vista. La app 1.6.7 lo hace sola; hasta entonces, se le manda «ponte en pequeño» justo después de abrir la voz."""
    try:
        mis = HERMES_HOME / "propio" / "misiones"
        if not any((d / "objetivo.txt").exists() and not (d / "terminada").exists() and time.time() - (d / "objetivo.txt").stat().st_mtime < 4 * 3600 for d in mis.glob("*/")):
            return
        def _mandar():
            for espera in (1.2, 3.0):
                time.sleep(espera)
                with open(Path.home() / ".cache" / "jarvis-docs" / "comandos-app.jsonl", "a") as f:
                    f.write(json.dumps({"tipo": "pc", "id": secrets.token_hex(6), "accion": "hud", "args": {"modo": "pequeno"}, "t": time.time()}) + "\n")
        _thd.Thread(target=_mandar, daemon=True).start()
    except Exception:  # noqa: BLE001
        pass


def create_live_session(sdp_offer: str, history: list | None) -> dict:
    live = voice_live._live_section()
    api_key, base_url = voice_live._resolve_credentials(live)
    if not api_key:
        raise ValueError("No hay clave de OpenAI para la voz en vivo")
    extra = str(live.get("instructions") or "").strip()
    session = {
        "model": str(live.get("model") or voice_live.DEFAULT_LIVE_MODEL),
        "instructions": f"{PERSONA}\n\n{extra}" if extra else PERSONA,
        "audio": {"output": {"voice": str(live.get("voice") or voice_live.DEFAULT_LIVE_VOICE)}},
        # 19/12: 800 ms antes del «acuse» automático de la voz («vale, lo compruebo», «sigo con ello»): los reflejos suelen
        # contestar antes y a Tony le molestan las muletillas. Si OpenAI no lo acepta, se reintenta sin ello (abajo).
        "delegation": {"type": "client", "acknowledgement_delay_ms": 800},
    }
    # Fase 0 del ahorro de voz (7/12): tras idle_timeout_s sin que nadie hable, la sesión pasa a «en espera»
    # (0,02 $/min en vez de 0,05) y se despierta sola al oír a Tony. Mayor que parkAfterSeconds (8 s) de la app,
    # para que la «voz en pausa» siga colgando antes cuando Jarvis trabaja (la espera solo despierta con voz).
    idle = live.get("idle_timeout_s")
    if idle:
        session["wake_policy"] = {"type": "speech"}
        session["idle_timeout_s"] = max(5, min(60, int(idle)))
    if history:
        session["input"] = history
    def _crear(ses):
        body = json.dumps({"session": ses, "transport": {"type": "webrtc", "sdp": sdp_offer}}).encode()
        req = urllib.request.Request(f"{base_url}/live/sessions", data=body, method="POST", headers={
            "Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
        # 20/12: OpenAI devuelve a ratos 503 («server is overloaded»). Es pasajero: se reintenta hasta 3 veces antes de rendirse,
        # para que a Tony no le salga el error por un fallo de un segundo.
        for intento in range(4):
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    return json.loads(resp.read().decode())
            except urllib.error.HTTPError as exc:
                if exc.code not in (500, 502, 503, 504) or intento == 3:
                    raise
                log.warning("voz: OpenAI contestó %s; reintento %d de 3", exc.code, intento + 1)
                time.sleep(0.5 + intento * 0.8)
    try:
        return _crear(session)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:600]
        if exc.code == 400 and len(session["delegation"]) > 1 and "invalid_offer" not in detail:
            # primero se quita solo lo nuevo del 19/12 (la espera del acuse) y se conserva lo demás (modelo y línea en espera)
            print(f"[voz] OpenAI no aceptó acknowledgement_delay_ms ({detail[:160]}); reintento sin ello", flush=True)
            session["delegation"] = {"type": "client"}
            try:
                return _crear(session)
            except urllib.error.HTTPError as exc_b:
                exc = exc_b; detail = exc.read().decode("utf-8", "replace")[:600]
        nuevo = "wake_policy" in session or session["model"] != voice_live.DEFAULT_LIVE_MODEL or len(session["delegation"]) > 1
        if exc.code == 400 and nuevo and "invalid_offer" not in detail:
            # Red de seguridad (fase 0, 7/12): si OpenAI no acepta la espera o el modelo nuevo, la voz sale igual con lo de antes
            print(f"[voz] OpenAI rechazó la configuración nueva ({detail[:200]}); reintento con {voice_live.DEFAULT_LIVE_MODEL} sin espera", flush=True)
            viejo = {k: v for k, v in session.items() if k not in ("wake_policy", "idle_timeout_s")}
            viejo["model"] = voice_live.DEFAULT_LIVE_MODEL
            viejo["delegation"] = {"type": "client"}
            try:
                return _crear(viejo)
            except urllib.error.HTTPError as exc2:
                detail = exc2.read().decode("utf-8", "replace")[:600]
                raise RuntimeError(f"OpenAI rechazó la sesión ({exc2.code}): {detail}") from exc2
        raise RuntimeError(f"OpenAI rechazó la sesión ({exc.code}): {detail}") from exc


def ask_jarvis(text: str, context: str, conversation: str) -> str:
    key = _env_value("API_SERVER_KEY")
    prompt = f"{voice_live.voice_live_turn_note(context)}\n\n{text}"
    # "conversation" mantiene la misma conversación de Jarvis durante toda la sesión de voz.
    body = json.dumps({"model": "hermes-agent", "input": prompt,
                       "conversation": f"jarvis-hud-{conversation}"}).encode()
    req = urllib.request.Request(f"{API_SERVER}/v1/responses", data=body, method="POST", headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=ASK_TIMEOUT) as resp:
        data = json.loads(resp.read().decode())
    if isinstance(data.get("output_text"), str):
        return data["output_text"]
    parts = []
    for item in data.get("output") or []:
        for c in item.get("content") or []:
            if c.get("type") in ("output_text", "text") and c.get("text"):
                parts.append(c["text"])
    return "\n".join(parts).strip()


# Whisper en español escribe «Jarvis» de muchas formas: Jarvís, Jarbis, Yarvis, Harvis, Llarvis, Járvis…
# (b y v suenan igual). Basta con esto porque Vosk ya ha oído «jarvis» con confianza alta antes de preguntar.
WAKE_RE = __import__("re").compile(r"\b(j|y|h|ll|ch|sh)a?r?[vb]is\b")


def _sin_tildes(t: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(c) != "Mn")


def _whisper_local(pcm: bytes, rate: int) -> str:
    """Transcribe con el Whisper del servidor (servicio jarvis-oido-whisper, un archivo local). Rellena a 2 s: con menos se atasca."""
    import io, uuid, wave
    falta = int(rate * 2.0) * 2 - len(pcm)
    if falta > 0:
        pcm = pcm + b"\0" * falta
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm)
    bd = uuid.uuid4().hex
    campos = {"language": "es", "response_format": "json", "temperature": "0.0"}
    body = b"".join(f'--{bd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in campos.items())
    body += (f'--{bd}\r\nContent-Disposition: form-data; name="file"; filename="f.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode()
             + buf.getvalue() + f"\r\n--{bd}--\r\n".encode())
    return str(puertos.whisper(body, f"multipart/form-data; boundary={bd}", 8).get("text") or "").strip()


def verify_wake(pcm16_b64: str, rate: int, meta: dict | None = None) -> dict:
    """2ª comprobación de "Hey Jarvis": transcribe el trozo (~2 s) con Groq Whisper.
    El PC solo manda este trozo cuando Vosk (local) ya cree haber oído "Jarvis"."""
    import base64, tempfile, wave
    from tools import transcription_tools
    pcm = base64.b64decode(pcm16_b64)
    if not 3200 <= len(pcm) <= 16000 * 2 * 6:  # entre 0,1 y 6 s de audio
        raise ValueError("trozo de audio fuera de rango")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm)
        try:
            res = transcription_tools._transcribe_groq(tmp.name, "whisper-large-v3-turbo", language="es")
        except Exception as exc:  # noqa: BLE001
            res = {"error": str(exc)}
    text = str((res or {}).get("transcript") or "").strip()
    por = "groq"
    if not text:
        # 19/12: Groq corta por exceso de uso (429) y devolvía vacío → «no era Jarvis» (157 «no» frente a 5 «sí» en un día).
        # Si Groq no da texto, lo transcribe el Whisper propio del servidor (gráfica, ~1 s, sin límite de uso).
        try:
            text, por = _whisper_local(pcm, rate), "local"
        except Exception as exc:  # noqa: BLE001
            log.warning("verificación: tampoco el Whisper local (%s)", exc)
    wake = bool(WAKE_RE.search(_sin_tildes(text)))
    m = meta if isinstance(meta, dict) else {}
    log.info("verificación: %s «%s» (retraso de Vosk %s s, confianza %s, %s)", "SÍ" if wake else "no", text[:80],
             m.get("lag", "?"), m.get("conf", "?"), por)
    return {"wake": wake, "text": text[:200]}


# ------------------------------------------------------------------ mapa de documentos y chats de Claude Code (app 0.9.9)
sys.path.insert(0, str(HERE))  # el puente arranca con «python3 -I» (sin su carpeta en la ruta de módulos)
import documentos  # noqa: E402
try:
    import reflejos  # noqa: E402  (la parte rápida de la voz)
except (ImportError, OSError):   # modo suscripción: sin voz no hace falta
    reflejos = chat_escrito.SIN_REFLEJOS
import mision_web  # noqa: E402  (19/12: la misión en directo para el móvil)
SESIONES_PY = str(Path.home() / ".local/share/sesiones-claude/sesiones.py")


def _sesiones(*args, timeout=30):
    import subprocess
    r = subprocess.run([sys.executable, SESIONES_PY, *args], capture_output=True, text=True, timeout=timeout)
    try:
        return json.loads(r.stdout)
    except ValueError:
        return {"error": (r.stdout or r.stderr or "sin respuesta").strip()[-300:]}


# IA de despedidas (~/.local/share/oido/programa/despedida.py): un proceso que se queda abierto (cargar el modelo
# tarda ~1 s; luego cada frase son milisegundos). Usa el Python del oído, que tiene onnxruntime.
import threading as _thd  # noqa: E402
_desp = {"proc": None, "lock": _thd.Lock()}


def es_despedida(texto: str) -> dict:
    import subprocess
    with _desp["lock"]:
        p = _desp["proc"]
        if p is None or p.poll() is not None:
            p = subprocess.Popen([str(Path.home() / ".local/share/oido/venv/bin/python"), str(Path.home() / ".local/share/oido/programa/despedida.py"), "servidor"],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1,
                                 # sin las variables PYTHON* de Hermes (si no, mezcla su numpy con el del oído y falla)
                                 env={k: v for k, v in os.environ.items() if not k.startswith("PYTHON")})
            _desp["proc"] = p
        p.stdin.write(json.dumps({"texto": texto[:300]}, ensure_ascii=False) + "\n"); p.stdin.flush()
        linea = p.stdout.readline()
    return json.loads(linea) if linea else {"error": "la IA de despedidas no contestó"}


def peticion_docs(handler, metodo: str) -> bool:
    """Rutas /docs/*, /chats* y /app/* (solo PC). Devuelve True si la atendió."""
    from urllib.parse import urlparse, parse_qs, quote
    u = urlparse(handler.path)
    ruta, q = u.path, {k: v[0] for k, v in parse_qs(u.query).items()}
    if metodo == "POST" and ruta == "/despedida":
        try:
            return handler._send(200, es_despedida(str(handler._body().get("texto", "")))) or True
        except Exception as exc:  # noqa: BLE001
            return handler._send(200, {"error": str(exc)[:200]}) or True
    if not (ruta.startswith("/docs/") or ruta.startswith("/chats") or ruta.startswith("/app/")):
        return False
    if getattr(handler, "ES_MOVIL", False):
        handler._send(403, {"error": "solo desde el PC"}); return True
    try:
        if metodo == "GET" and ruta == "/docs/lista":
            return handler._send(200, documentos.lista(q.get("id", "raiz"), int(q.get("p", 0)))) or True
        if metodo == "GET" and ruta == "/docs/buscar":
            return handler._send(200, documentos.buscar(q.get("q", ""))) or True
        if metodo == "GET" and ruta == "/docs/leer":
            return handler._send(200, documentos.leer(q.get("id", ""))) or True
        if metodo == "POST" and ruta == "/docs/guardar":
            b = handler._body()
            return handler._send(200, documentos.guardar(str(b.get("id", "")), str(b.get("texto", "")), b.get("m"))) or True
        if metodo == "GET" and ruta == "/docs/descargar":
            nombre, tam, trozos = documentos.descargar(q.get("id", ""))
            handler.send_response(200)
            handler.send_header("Content-Type", "application/octet-stream")
            handler.send_header("Content-Length", str(tam))
            handler.send_header("Content-Disposition", "attachment; filename*=UTF-8''" + quote(nombre))
            handler.end_headers()
            for t in trozos:
                handler.wfile.write(t)
            log.info("descarga: %s (%d bytes)", nombre, tam)
            return True
        if metodo == "POST" and ruta == "/app/resultado":
            return handler._send(200, documentos.guardar_resultado(handler._body())) or True
        if metodo == "GET" and ruta == "/app/version":
            return handler._send(200, documentos.ultima_version()) or True
        if metodo == "GET" and ruta == "/app/descargar-version":
            nombre, tam, trozos = documentos.descargar_version(q.get("v", ""))
            handler.send_response(200)
            handler.send_header("Content-Type", "application/zip")
            handler.send_header("Content-Length", str(tam))
            handler.end_headers()
            for t in trozos:
                handler.wfile.write(t)
            log.info("actualización descargada por la app: %s", nombre)
            return True
        # --- 0.9.18.2: eventos del PC (rutinas), vigilancia de juegos, permisos de Spotify/Discord
        if metodo == "POST" and ruta == "/app/evento":
            b = handler._body()
            tipo = str(b.get("tipo", ""))
            if tipo not in ("arranque", "programa", "juego"):
                raise ValueError("evento desconocido")
            import subprocess
            subprocess.Popen(["/usr/bin/python3", str(Path.home() / ".hermes/plugins/rutinas/motor.py"), "evento", tipo,
                              json.dumps(b.get("datos") or {}, ensure_ascii=False)[:4000]],
                             start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return handler._send(200, {"ok": True}) or True
        if metodo == "POST" and ruta == "/app/juego":  # 1.1: partidas (tiempo de juego) y configuración del modo juego
            import juegos
            return handler._send(200, juegos.registrar(handler._body())) or True
        if metodo == "POST" and ruta == "/app/rendimiento":  # 1.3: resumen por minuto de la partida y avisos dados
            import juegos
            return handler._send(200, juegos.rendimiento(handler._body())) or True
        if metodo == "POST" and ruta == "/app/biblioteca":  # 1.3: juegos instalados + cuenta de Steam (avisos de actualizaciones)
            import juegos, threading as _thj
            b = handler._body()
            _thj.Thread(target=juegos.biblioteca, args=(b,), daemon=True).start()  # el aviso por Telegram no hace esperar a la app
            return handler._send(200, {"ok": True}) or True
        if metodo == "GET" and ruta == "/app/vigilancia":  # ¿está activo el modo estudio? (la app lo pregunta al arrancar)
            try:
                modos = json.loads((Path.home() / ".hermes/rutinas/estado.json").read_text()).get("modos", {})
            except (OSError, ValueError):
                modos = {}
            m = modos.get("estudio")
            activo = bool(m) and (not m.get("hasta") or time.time() < m["hasta"])
            return handler._send(200, {"activo": activo}) or True
        if metodo == "POST" and ruta == "/app/oauth":
            b = handler._body(); servicio, code = b.get("servicio"), str(b.get("code") or "")[:600]
            if servicio == "spotify":
                import spotify; spotify.canjear(code)
            elif servicio == "discord":
                import discord_app; discord_app.canjear(code)
            else:
                raise ValueError("servicio desconocido")
            log.info("permiso de %s guardado", servicio)
            return handler._send(200, {"ok": True}) or True
        if metodo == "GET" and ruta == "/app/windows-mcp":  # 0.9.19: contraseña del Windows-MCP del PC (solo la app, por el túnel)
            try:
                conf = json.loads((Path.home() / ".config/jarvis-apps/windows-mcp.json").read_text())
            except (OSError, ValueError):
                conf = {}
            return handler._send(200, {"token": conf.get("token"), "puerto": conf.get("puerto", 8770)}) or True
        if metodo == "GET" and ruta == "/app/discord":  # la app del PC: client_id y ficha (el secreto se queda aquí)
            import discord_app
            return handler._send(200, {"client_id": discord_app.client_id(), "ficha": discord_app.ficha()}) or True
        if metodo == "POST" and ruta == "/app/registro":  # líneas importantes del registro de la app (actualizaciones), 0.9.19
            linea = str(handler._body().get("linea", ""))[:1000].replace("\n", " ")
            with open(documentos.HOME / ".cache" / "jarvis-docs" / "app-registro.log", "a") as f:
                f.write(linea + "\n")
            return handler._send(200, {"ok": True}) or True
        if metodo == "GET" and ruta == "/app/capacidades":  # «Qué sé hacer» (0.9.18), generado de las herramientas de Jarvis
            import capacidades
            return handler._send(200, capacidades.generar()) or True
        if metodo == "GET" and ruta == "/app/comandos":
            try:
                espera = float(q.get("espera", 0) or 0)
            except ValueError:
                espera = 0.0
            return handler._send(200, {"comandos": documentos.comandos_pendientes(espera)}) or True
        if metodo == "GET" and ruta == "/chats":
            return handler._send(200, _sesiones("listar")) or True
        if metodo == "GET" and ruta == "/chats/artefactos":
            return handler._send(200, _sesiones("artefactos", q.get("chat", ""))) or True
        if metodo == "GET" and ruta == "/chats/conversacion":
            return handler._send(200, _sesiones("conversacion", q.get("chat", ""), "--n", str(min(80, int(q.get("n", 40)))))) or True
        if metodo == "POST" and ruta == "/chats/enviar":
            b = handler._body()
            texto = str(b.get("texto", "")).strip()
            if not texto or len(texto) > 8000:
                return handler._send(400, {"error": "mensaje vacío o demasiado largo"}) or True
            # Lo escrito en la ventana de chats no lleva aviso: Tony ya está leyendo ese chat (lo pidió así el 4/12).
            return handler._send(200, _sesiones("enviar", str(b.get("chat", "")), texto, "--via", "la app (escrito)")) or True
        handler._send(404, {"error": "no existe"}); return True
    except PermissionError as exc:
        handler._send(403, {"error": str(exc)}); return True
    except (ValueError, KeyError) as exc:
        handler._send(400, {"error": str(exc)[:300]}); return True
    except Exception as exc:  # noqa: BLE001
        log.warning("docs %s: %s", ruta, exc)
        handler._send(500, {"error": str(exc)[:300]}); return True


# ------------------------------------------------------------------ grabaciones para entrenar el oído (paso 2)
GRABACIONES = Path.home() / "proyectos" / "oido" / "grabaciones"


def guardar_grabacion(body: dict) -> dict:
    """Guarda un trozo (~1 min) grabado por el PC: el audio (.webm) y sus marcas (.json), por días.
    Solo llega del PC (nunca del móvil); la carpeta es privada del usuario de Jarvis (700)."""
    import base64
    from datetime import datetime
    if str(body.get("formato")) != "webm-opus":
        raise ValueError("formato no admitido")
    inicio, fin = float(body["inicio"]), float(body["fin"])
    if not (0 < fin - inicio <= 120):
        raise ValueError("duración fuera de rango")
    audio = base64.b64decode(str(body.get("audio_b64") or ""), validate=True)
    if not 100 <= len(audio) <= 1_500_000:
        raise ValueError("audio fuera de rango")
    eventos = body.get("eventos") if isinstance(body.get("eventos"), list) else []
    t = datetime.fromtimestamp(inicio)
    carpeta = GRABACIONES / t.strftime("%Y-%m-%d")
    carpeta.mkdir(parents=True, exist_ok=True, mode=0o700)
    nombre = t.strftime("%H%M%S") + f"-{int(inicio * 1000) % 1000:03d}"
    (carpeta / f"{nombre}.webm").write_bytes(audio)
    meta = {"inicio": inicio, "fin": fin, "voz_s": float(body.get("voz_s") or 0),
            "estado": body.get("estado") if isinstance(body.get("estado"), dict) else {},
            "eventos": eventos[:500], "bytes": len(audio)}
    (carpeta / f"{nombre}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    return {"ok": True, "archivo": f"{carpeta.name}/{nombre}"}


# ------------------------------------------------------------------ juez del oído EN DIRECTO (10/12)
DIRECTO = Path.home() / "proyectos" / "oido" / "directo" / "entrada"


def guardar_frase(body: dict) -> dict:
    """Una frase recién dicha (PCM 16 kHz con ~2 s de audio previo) + lo que pasaba en la app. La recoge al momento
    el servicio jarvis-oido-directo (Whisper en la gráfica + juez). Solo del PC; se borra en cuanto se procesa."""
    import base64
    pcm = base64.b64decode(str(body.get("pcm_b64") or ""), validate=True)
    if not 3_200 <= len(pcm) <= 1_200_000:  # 0,1 s … ~37 s de audio
        raise ValueError("audio fuera de rango")
    meta = {k: float(body[k]) for k in ("audio_ini", "frase_ini", "frase_fin", "enviado")}
    if not (0 <= meta["frase_fin"] - meta["frase_ini"] <= 40):
        raise ValueError("duración fuera de rango")
    meta["llegada"] = time.time()
    meta["estado"] = body.get("estado") if isinstance(body.get("estado"), dict) else {}
    meta["eventos"] = (body.get("eventos") if isinstance(body.get("eventos"), list) else [])[:300]
    if isinstance(body.get("pc"), dict):  # 1.6.2: parecido entre lo que oyó el micro y lo que sonaba por el PC
        meta["pc"] = {k: body["pc"][k] for k in ("estado", "corr", "lag_ms", "activo", "nivel_pc", "n") if k in body["pc"]}
    DIRECTO.mkdir(parents=True, exist_ok=True, mode=0o700)
    nombre = f"{meta['frase_fin']:.3f}"
    (DIRECTO / f"{nombre}.pcm").write_bytes(pcm)
    tmp = DIRECTO / f"{nombre}.tmp"
    tmp.write_text(json.dumps(meta, ensure_ascii=False))
    tmp.rename(DIRECTO / f"{nombre}.json")  # el .json aparece el último: la frase ya está completa
    return {"ok": True}


DECISIONES = Path.home() / "proyectos" / "oido" / "juez" / "directo.jsonl"


def _ajuste_propio(grupo: str, clave: str, defecto):
    try:
        return json.loads((HERMES_HOME / "propio" / "ajustes.json").read_text()).get(grupo, {}).get(clave, defecto)
    except (OSError, ValueError):
        return defecto


def _voz_modo() -> str:
    """1.6.0: qué atiende primero en el PC: 'directo' (la voz en directo de OpenAI, por defecto) o 'rapida'. Ajuste voz.modo."""
    try:
        m = json.loads((HERMES_HOME / "propio" / "ajustes.json").read_text()).get("voz", {}).get("modo")
    except (OSError, ValueError):
        m = None
    return m if m in ("directo", "rapida") else "directo"


def decisiones_juez(desde: float, espera: float) -> dict:
    """Decisiones del juez del oído sobre frases que acabaron después de «desde» (reloj del PC). Espera hasta «espera» s
    a que llegue alguna (así la app se entera al momento sin preguntar sin parar). Solo lo necesario para decidir."""
    fin = time.time() + max(0.0, min(espera, 25.0))
    while True:
        out = []
        try:
            with open(DECISIONES, "rb") as f:
                f.seek(0, 2); f.seek(max(0, f.tell() - 60000))
                for l in f.read().decode("utf-8", "replace").splitlines()[1:]:
                    try:
                        d = json.loads(l)
                    except ValueError:
                        continue
                    if d.get("t_fin", 0) > desde and d.get("decision"):
                        out.append({k: d.get(k) for k in ("t_ini", "t_fin", "t_decision", "texto", "prob", "decision", "por")})
        except OSError:
            pass
        if out or time.time() >= fin:
            return {"decisiones": out, "voz_modo": _voz_modo(), "sonido_pc": _ajuste_propio("oido", "sonido_pc", True)}
        time.sleep(0.25)


# ------------------------------------------------------------------ paneles (/status)
import glob as _glob
import re as _re
import subprocess as _sp
import threading as _th
from datetime import datetime as _dt, timedelta as _td

LOCAL_BIN = str(Path.home() / ".local" / "bin")
GAPI = HERMES_HOME / "skills" / "productivity" / "google-workspace" / "scripts" / "google_api.py"
_cache: dict = {}
_cache_lock = _th.Lock()
_gpy = None


def _google_python() -> str:
    """El Python con las librerías de Google que usa Jarvis (el mismo que su alerta de correo)."""
    global _gpy
    if _gpy:
        return _gpy
    cands = []
    try:
        m = _re.search(r'^PYBIN="([^"]+)"', (HERMES_HOME / "scripts" / "check_important_mail.sh").read_text(), _re.M)
        if m:
            cands.append(m.group(1))
    except OSError:
        pass
    cands += sorted(_glob.glob(str(HERMES_HOME / "installs/*/environments/*/venv/bin/python")), key=os.path.getmtime, reverse=True)
    for c in cands:
        if os.path.exists(c) and _sp.run([c, "-c", "import googleapiclient"], capture_output=True, timeout=20).returncode == 0:
            _gpy = c
            return c
    raise RuntimeError("no encuentro el Python de Google")


def _run_json(cmd: list, timeout: int = 40):
    env = {**os.environ, "PATH": LOCAL_BIN + ":" + os.environ.get("PATH", "/usr/bin:/bin"), "HERMES_HOME": str(HERMES_HOME)}
    p = _sp.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
    if p.returncode != 0:
        raise RuntimeError((p.stderr or p.stdout).strip()[:200])
    return json.loads(p.stdout or "null")


def _cached(key: str, ttl: int, fn):
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1]
    try:
        val = {"ok": True, "items": fn(), "at": now}
    except Exception as exc:  # noqa: BLE001
        log.warning("panel %s: %s", key, exc)
        val = {"ok": False, "error": str(exc)[:160], "items": (hit[1].get("items") if hit else []), "at": now}
    with _cache_lock:
        _cache[key] = (now, val)
    return val


def _agenda():
    now = _dt.now().astimezone()
    evs = _run_json([_google_python(), str(GAPI), "calendar", "list", "--start", now.isoformat(timespec="seconds"),
                     "--end", (now + _td(days=7)).isoformat(timespec="seconds"), "--max", "6"])
    out = []
    for e in evs or []:
        st = e.get("start")
        st = st.get("dateTime") or st.get("date") if isinstance(st, dict) else st
        out.append({"start": st, "title": (e.get("summary") or "(sin título)")[:80], "where": (e.get("location") or "")[:60]})
    return out


AUTOMATED = _re.compile(r"(?i)no-?reply|do-?not-?reply|notifica|newsletter|mailer|bounce|info@|news@|marketing|@(accounts\.)?google\.com|linkedin|facebookmail")


def _mail():
    items = []
    q = "in:inbox is:unread is:important newer_than:7d -category:promotions -category:social -category:updates -category:forums"
    for m in _run_json([_google_python(), str(GAPI), "gmail", "search", q, "--max", "10"]) or []:
        labels = m.get("labels") or []
        if AUTOMATED.search(str(m.get("from") or "")) and not any(ETIQUETA_UNI in str(l) for l in labels):
            continue
        items.append({"box": ETIQUETA_UNI if any(ETIQUETA_UNI in str(l) for l in labels) else "GMAIL",
                      "from": _re.sub(r"\s*<.*?>", "", str(m.get("from") or ""))[:40],
                      "subject": (m.get("subject") or "")[:90], "date": m.get("date")})
    for acc, tag in (("proyecto", "PRY"), ("negocio", "NEG")):  # solo LISTAR: no cambia ningún indicador
        d = _run_json(["himalaya", "--account", acc, "--json", "envelope", "list", "--page-size", "8"])
        envs = d.get("envelopes", []) if isinstance(d, dict) else d or []
        for e in envs:
            flags = [str((f or {}).get("iana") or f).lower() if isinstance(f, dict) else str(f).lower() for f in e.get("flags") or []]
            if any("seen" in f for f in flags):
                continue
            fr = e.get("from") or {}
            fr = fr[0] if isinstance(fr, list) and fr else fr
            items.append({"box": tag, "from": str((fr or {}).get("name") or (fr or {}).get("email") or "")[:40],
                          "subject": (e.get("subject") or "")[:90], "date": e.get("date")})
    return items[:12]


def _team():
    tasks = _run_json(["hermes", "kanban", "list", "--json"], timeout=30) or []
    tasks = tasks if isinstance(tasks, list) else tasks.get("tasks", [])
    live = [t for t in tasks if t.get("status") in ("running", "ready", "todo", "blocked", "review", "triage")]
    live.sort(key=lambda t: t.get("created_at") or 0, reverse=True)
    # TODAS las tareas activas (la oficina necesita saber de cada agente; el panel del HUD muestra solo 8)
    return [{"id": t.get("id"), "who": t.get("assignee") or "?", "status": t.get("status"), "title": (t.get("title") or "")[:90]} for t in live]


def _becario(perfil_dir: Path = HERMES_HOME, quien: str = "becario") -> list:
    """Encargos EN MARCHA del becario (subagente) de un asistente, vengan de la vía que vengan (voz, Telegram,
    tareas programadas): conversaciones 'subagent' sin terminar y con actividad reciente, más las delegaciones en
    segundo plano sin terminar. Solo lectura de state.db. Sirve igual para el becario de Mauricio (fase D)."""
    import sqlite3
    db = perfil_dir / "state.db"
    if not db.exists():
        return []
    ahora = time.time()
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=3)
    try:
        filas = con.execute("""SELECT id, title, started_at FROM sessions WHERE source = 'subagent' AND ended_at IS NULL
                               AND COALESCE(last_activity_at, started_at) > ? ORDER BY started_at""", (ahora - 900,)).fetchall()
        out = [{"id": f"sub-{i}", "who": quien, "status": "running",
                "title": _re.sub(r"^Subagent:\s*", "", t or "Encargo de varios pasos")[:90], "since": s} for i, t, s in filas]
        for did, task, disp in con.execute("""SELECT delegation_id, task_json, dispatched_at FROM async_delegations
                                              WHERE state NOT IN ('completed', 'failed', 'cancelled', 'unknown', 'error')
                                              AND dispatched_at > ?""", (ahora - 3 * 3600,)):
            try:
                meta = (json.loads(task or "{}").get("goal") or "Encargo en segundo plano")
            except ValueError:
                meta = "Encargo en segundo plano"
            out.append({"id": did, "who": quien, "status": "running", "title": str(meta)[:90], "since": disp})
        return out
    finally:
        con.close()


MAURICIO_DIR = HERMES_HOME / "profiles" / "mauricio"


def _mauricio() -> list:
    """Mauricio (perfil propio, su bot de Telegram) y su becario, para la sala de mercados de la oficina.
    Mauricio «trabaja» si ha habido mensajes en su Telegram en los últimos 4 min o tiene una tarea programada
    en marcha; si no, está libre. Solo lectura de su state.db."""
    import sqlite3
    out = []
    db = MAURICIO_DIR / "state.db"
    if db.exists():
        ahora = time.time()
        con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=3)
        try:
            ult = con.execute("""SELECT MAX(m.timestamp) FROM messages m JOIN sessions s ON s.id = m.session_id
                                 WHERE s.source = 'telegram'""").fetchone()[0]
            if ult and ahora - float(ult) < 240:
                out.append({"id": "mauricio-tg", "who": "mauricio", "status": "running", "title": "Atendiendo a Tony por Telegram"})
            for sid, title in con.execute("""SELECT id, title FROM sessions WHERE source = 'cron' AND ended_at IS NULL
                                             AND COALESCE(last_activity_at, started_at) > ?""", (ahora - 600,)):
                out.append({"id": f"mauricio-{sid}", "who": "mauricio", "status": "running", "title": ("Tarea programada: " + (title or ""))[:90]})
        finally:
            con.close()
    return out + _becario(MAURICIO_DIR, "becario_mauricio")


LAB_ESTADO = Path("/home/usuario/jarvis-hud/fly/fusion/ln/equipo/.sync/estado.json")


def responder_duda(body: dict) -> dict:
    """Respuesta de Tony, desde la app, a una duda del Equipo Full (la escribe dudas/responder.py)."""
    r = _sp.run(["python3", str(LAB_ESTADO.parent.parent / "dudas" / "responder.py"), str(body.get("id", ""))[:60],
                        str(body.get("texto", ""))[:6000], "app"], capture_output=True, text=True, timeout=20)
    out = (r.stdout or r.stderr).strip()
    return {"ok": out == "OK", "detalle": out[:200]}


def _pc():
    """Módulo de las simulaciones del Equipo Full en el PC de Tony (cola de trabajos y espejo de archivos)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("puente_pc", str(LAB_ESTADO.parent.parent / "remoto" / "puente_pc.py"))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


def laboratorio() -> dict:
    """Estado del Equipo Full (laboratorio 3D): fichas, pizarra, diario y puntuación. Solo lectura."""
    try:
        return {"ok": True, **json.loads(LAB_ESTADO.read_text(encoding="utf-8"))}
    except Exception as e:  # sin datos todavía o archivo a medio escribir
        return {"ok": False, "error": str(e)[:160]}


def hud_status() -> dict:
    team = _cached("team", 30, _team)
    bec = _cached("becario", 4, _becario)  # cambia rápido (un encargo puede durar 30 s): se mira a menudo
    mau = _cached("mauricio", 5, _mauricio)
    return {"agenda": _cached("agenda", 300, _agenda), "mail": _cached("mail", 180, _mail),
            "team": {**team, "items": list(bec.get("items") or []) + list(mau.get("items") or []) + list(team.get("items") or [])}}


# ------------------------------------------------------------------ actividad en directo (/ask-stream)
def _short(v, n=160) -> str:
    s = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
    s = _re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


VOICE_MARK = Path.home() / ".hermes" / "cache" / "voz_activa.json"


def mark_voice_activity(what: str, conversation: str = "") -> None:
    """Apunta cuándo hubo actividad de voz, para que el Jarvis de Telegram sepa que Tony está
    hablando por voz en este momento (y no le conteste por Telegram lo que pertenece a la voz)."""
    try:
        VOICE_MARK.write_text(json.dumps({
            "ultima_actividad": time.strftime("%Y-%m-%d %H:%M:%S"), "epoch": int(time.time()),
            "que": what, "sesion_hermes": _hud_session_id(conversation) if conversation else ""},
            ensure_ascii=False))
    except OSError as exc:
        log.warning("no se pudo apuntar la actividad de voz: %s", exc)


VOZ_HABLADO = Path.home() / ".hermes" / "cache" / "voz_hablado"  # lo leen el hilo común y Jarvis


def guardar_transcripcion(body: dict) -> dict:
    """Guarda TODO lo hablado en una llamada (aunque la voz no se lo haya pasado a Jarvis), para el hilo común.
    Una llamada = un archivo, que se sobrescribe con la versión más completa."""
    conv = _re.sub(r"[^A-Za-z0-9_-]", "", str(body.get("conversation") or ""))[:80]
    if not conv:
        return {"ok": False, "error": "falta conversation"}
    turnos = []
    for x in (body.get("turnos") or [])[:2000]:
        quien = "Tony" if x.get("quien") == "user" else "Voz de Jarvis"
        texto = " ".join(str(x.get("texto") or "").split())[:4000]
        if texto:
            turnos.append({"quien": quien, "texto": texto, "ts": float(x.get("ts") or time.time())})
    VOZ_HABLADO.mkdir(parents=True, exist_ok=True)
    f = VOZ_HABLADO / f"{conv}.json"
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps({"conversation": conv, "sesion_hermes": _hud_session_id(conv), "turnos": turnos},
                              ensure_ascii=False))
    tmp.replace(f)
    for viejo in VOZ_HABLADO.glob("*.json"):  # limpieza: más de 8 días
        if time.time() - viejo.stat().st_mtime > 8 * 86400:
            viejo.unlink(missing_ok=True)
    return {"ok": True, "turnos": len(turnos)}


EPOCA_COMUN = Path.home() / ".hermes" / "cache" / "conversacion_comun.json"  # la escribe el complemento hilo-comun


def epoca_comun() -> float:
    """Hora (epoch) de la última «conversación nueva» de todo Jarvis. La app la vigila: si cambia con una
    llamada abierta, olvida lo hablado y reinicia la voz."""
    try:
        return float(json.loads(EPOCA_COMUN.read_text()).get("desde") or 0)
    except (OSError, ValueError):
        return 0.0


_avisos_permiso: dict = {}


def aviso_permiso(body: dict) -> dict:
    """Un encargo de una llamada de voz YA CERRADA pide permiso: se avisa a Tony por Telegram (sin IA).
    El permiso se responde con los botones de la app; si nadie contesta, Hermes lo deniega solo."""
    texto = " ".join(str(body.get("text") or "").split())[:240] or "una acción marcada como delicada"
    clave = texto[:120]
    ahora = time.time()
    for k in [k for k, t in _avisos_permiso.items() if ahora - t > 600]:
        _avisos_permiso.pop(k, None)
    if clave in _avisos_permiso:  # el PC y el móvil pueden avisar del mismo permiso: un solo mensaje
        return {"ok": True, "repetido": True}
    _avisos_permiso[clave] = ahora
    msg = ("⚠️ Un encargo que me hiciste por voz (la llamada ya está cerrada) necesita tu permiso para seguir: "
           f"{texto}.\nPuedes aprobarlo o denegarlo con los botones de la app de Jarvis (PC o móvil). "
           "Si no contestas en unos minutos, se deniega solo y no se hace.")
    p = _sp.run([str(Path.home() / ".local" / "bin" / "hermes"), "send", "-t", "telegram", msg],
                capture_output=True, text=True, timeout=60)
    if p.returncode != 0:
        log.warning("aviso de permiso por Telegram falló: %s", (p.stderr or p.stdout).strip()[:200])
        return {"ok": False, "error": "no se pudo enviar el aviso"}
    log.info("aviso de permiso tardío enviado por Telegram")
    return {"ok": True}


def _hud_session_id(conversation: str) -> str:
    """Conversación de Jarvis para esta llamada de voz. Si después de abrirla se reinició la conversación común
    («empecemos de cero» o /new en Telegram), se pasa a una conversación NUEVA (un /new de verdad en la voz)."""
    base = "jarvis-hud-" + (_re.sub(r"[^A-Za-z0-9_-]", "", conversation)[:80] or "default")
    try:
        desde = float(json.loads(EPOCA_COMUN.read_text()).get("desde") or 0)
        m = _re.search(r"(\d{14})", conversation)  # hud-AAAAMMDDHHMMSS (hora UTC de la app)
        inicio = time.mktime(time.strptime(m.group(1), "%Y%m%d%H%M%S")) - time.timezone if m else 0
        if desde and inicio and desde > inicio:
            return f"{base}-g{int(desde)}"
    except (OSError, ValueError):
        pass
    return base


# 1.5.1 (Tony 12/12: «se pone a usar mi ordenador después de decirle adiós»): «para / adiós / deja de usar mi ordenador»
# corta de verdad lo que Jarvis esté haciendo. Se cierra la conexión con Hermes y Hermes interrumpe la tarea (comprobado en
# api_server_openai_routes: «SSE client disconnected; interrupted agent task»). Los encargos que aún esperan turno se cortan
# en cuanto empiezan (marca de cancelación posterior a su inicio).
_EN_CURSO: dict = {}      # sesión de Hermes → sockets abiertos con Hermes
_CANCELADO: dict = {}     # sesión de Hermes → hora de la última cancelación
_EN_CURSO_IDS: dict = {}  # sesión de Hermes → ids de las tareas (chatcmpl-…) en marcha
_EN_CURSO_LOCK = _thd.Lock()


def cancelar_encargos(conversation: str) -> dict:
    if chat_escrito.MODO_CLAUDE: return chat_escrito.cancelar_claude()
    import socket as _socket
    sid = _hud_session_id(conversation)
    with _EN_CURSO_LOCK:
        _CANCELADO[sid] = time.time()
        socks = list(_EN_CURSO.get(sid, []))
        ids = list(_EN_CURSO_IDS.get(sid, []))
    parados = _parar_en_hermes(ids)
    # 2) y cerrar la conexión
    for sk in socks:
        try:
            sk.shutdown(_socket.SHUT_RDWR)
        except OSError:
            pass
    log.info("encargos cancelados (%s): %d en marcha, Hermes: %s", sid, len(socks), parados)
    return {"ok": True, "cortados": len(socks), "hermes": parados}


def _parar_en_hermes(ids) -> list:
    """Hermes: parar la tarea de verdad (POST /v1/runs/{id}/stop; cerrar la conexión sola NO la para: probado 12/12)."""
    parados = []
    key = _env_value("API_SERVER_KEY")
    for cid in ids:
        try:
            req = urllib.request.Request(f"{API_SERVER}/v1/runs/{cid}/stop", data=b"{}", method="POST", headers={
                "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                parados.append(json.loads(resp.read().decode() or "{}").get("status"))
        except Exception as exc:  # noqa: BLE001
            log.warning("parar %s: %s", cid, exc)
    return parados


def ask_jarvis_stream(text: str, context: str, conversation: str, emit) -> str:
    """Como ask_jarvis, pero va emitiendo lo que hace Jarvis: piensa / ejecuta / resultado / respuesta.

    Usa /v1/chat/completions en directo porque es la vía de Hermes que avisa de las aprobaciones
    pendientes (evento ``approval.request``) y deja responderlas con POST /v1/runs/{id}/approval
    (ver approve_jarvis). Así Tony puede aprobar por voz en lugar de que el encargo se quede
    bloqueado esperando a nadie. La conversación sigue con la cabecera X-Hermes-Session-Id."""
    if chat_escrito.MODO_CLAUDE: return chat_escrito.preguntar_claude(text, emit)
    escrito = chat_escrito.es_chat(conversation)
    key = _env_value("API_SERVER_KEY")
    prompt = chat_escrito.NOTA + text if escrito else f"{voice_live.voice_live_turn_note(context)}\n\n{text}"
    body = json.dumps({"model": "hermes-agent", "stream": True,
                       "messages": [{"role": "user", "content": prompt}]}).encode()
    req = urllib.request.Request(f"{API_SERVER}/v1/chat/completions", data=body, method="POST", headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Accept": "text/event-stream",
        "X-Hermes-Session-Id": _hud_session_id(conversation)})
    sid, inicio = _hud_session_id(conversation), time.time()
    # Si Jarvis se está reiniciando (conexión rechazada), se reintenta hasta 45 s en vez de rendirse a la primera.
    for intento in range(16):
        try:
            resp = urllib.request.urlopen(req, timeout=ASK_TIMEOUT)
            break
        except urllib.error.URLError as exc:
            if isinstance(exc, urllib.error.HTTPError) or "refused" not in str(exc.reason).lower() or intento == 15:
                raise
            if intento == 0:
                emit({"t": "think", "text": "Jarvis se está reiniciando: espero un momento y reintento"})
            time.sleep(3)
    sk = getattr(getattr(resp.fp, "raw", None), "_sock", None)
    with _EN_CURSO_LOCK:
        if sk is not None:
            _EN_CURSO.setdefault(sid, []).append(sk)
    try:
        return _leer_encargo(resp, emit, sid, inicio)
    finally:
        with _EN_CURSO_LOCK:
            if sk is not None and sk in _EN_CURSO.get(sid, []):
                _EN_CURSO[sid].remove(sk)


def _leer_encargo(resp, emit, sid: str, inicio: float) -> str:
    """Lee la respuesta de Hermes apuntando el id de la tarea (para poder pararla) y lo borra al terminar."""
    try:
        return _leer_encargo2(resp, emit, sid, inicio, lambda c: _apuntar_id(sid, c))
    finally:
        with _EN_CURSO_LOCK:
            for c in list(_EN_CURSO_IDS.get(sid, [])):
                if c in getattr(resp, "_ids_jarvis", ()):
                    _EN_CURSO_IDS[sid].remove(c)


def _apuntar_id(sid: str, cid: str) -> None:
    with _EN_CURSO_LOCK:
        if cid not in _EN_CURSO_IDS.setdefault(sid, []):
            _EN_CURSO_IDS[sid].append(cid)


def _leer_encargo2(resp, emit, sid, inicio, apuntar) -> str:
    answer, think, event, error = "", "", "", ""
    resp._ids_jarvis = set()
    with resp:
        for raw in resp:
            if _CANCELADO.get(sid, 0) > inicio:  # Tony lo ha parado (o pidió parar antes de que empezara: esperaba turno)
                if not resp._ids_jarvis and line.startswith("data:"):
                    try:
                        c = json.loads(line[5:].strip()).get("id")
                        if c:
                            resp._ids_jarvis.add(c)
                    except (ValueError, AttributeError):
                        pass
                log.info("encargo cortado por Tony (%s): Hermes %s", sid, _parar_en_hermes(list(resp._ids_jarvis)))
                break
            line = raw.decode("utf-8", "replace").strip()
            if not line:
                event = ""
                continue
            if line.startswith("event:"):
                event = line[6:].strip()
                continue
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                ev = json.loads(data)
            except ValueError:
                continue
            if not event and isinstance(ev, dict) and str(ev.get("id") or "").startswith("chatcmpl-") and ev["id"] not in resp._ids_jarvis:
                resp._ids_jarvis.add(ev["id"]); apuntar(ev["id"])
            if event == "approval.request":
                emit({"t": "approval", "run_id": ev.get("run_id") or "", "request_id": ev.get("request_id") or "",
                      "text": _short(ev.get("description") or "", 300),
                      "command": _short(ev.get("command") or "", 200)})
                log.info("aprobación pendiente (%s): %s", ev.get("run_id"), _short(ev.get("description") or "", 120))
                continue
            if event == "hermes.tool.progress":
                if think.strip():
                    emit({"t": "think", "text": _short(think, 400)}); think = ""
                if ev.get("status") == "running":
                    answer = ""  # lo escrito antes de una herramienta es comentario, no la respuesta final
                    emit({"t": "exec", "name": ev.get("tool") or "?", "args": _short(ev.get("label") or "")})
                else:
                    emit({"t": "result", "ok": ev.get("status") == "completed", "text": ev.get("tool") or ""})
                continue
            if event:
                continue  # otros eventos propios de Hermes (estado, etc.)
            choice = (ev.get("choices") or [{}])[0]
            delta = choice.get("delta") or {}
            if delta.get("reasoning_content"):
                think += delta["reasoning_content"]
            if delta.get("content"):
                answer += delta["content"]
                if "-chat-" in sid: emit({"t": "delta", "text": delta["content"]})   # el chat la va enseñando
            if ev.get("error"):
                error = str((ev.get("error") or {}).get("message") or ev["error"])
    if not answer.strip() and error:
        raise RuntimeError(error[:300])
    return answer.strip()


def approve_jarvis(run_id: str, choice: str, request_id: str = "") -> dict:
    """Responde a UNA aprobación concreta (``request_id``) de un encargo en curso: ``once`` o ``deny``.
    Si esa petición ya no está pendiente (caducó o hay otra distinta), no aprueba nada."""
    if choice not in ("once", "deny"):
        raise ValueError("choice debe ser once o deny")
    if not _re.fullmatch(r"[A-Za-z0-9_-]{1,80}", run_id or ""):
        raise ValueError("run_id no válido")
    if request_id and not _re.fullmatch(r"[A-Za-z0-9_-]{1,80}", request_id):
        raise ValueError("request_id no válido")
    key = _env_value("API_SERVER_KEY")
    hdrs = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    payload = {"choice": choice, **({"request_id": request_id} if request_id else {})}
    # Con la "autoridad de sesión" de Hermes activa, la respuesta debe nombrar la petición exacta
    # (request_id) y la generación del encargo; se leen del estado del encargo.
    try:
        with urllib.request.urlopen(urllib.request.Request(
                f"{API_SERVER}/v1/runs/{run_id}", headers=hdrs), timeout=15) as resp:
            st = json.loads(resp.read().decode() or "{}")
        prompts = [p for p in st.get("pending_controls") or [] if p.get("kind") == "approval"]
        if prompts and isinstance(st.get("execution_generation"), int):
            ids = [p.get("prompt_id") or p.get("request_id") or p.get("id") for p in prompts]
            if request_id:
                if request_id not in ids:  # la petición que oyó Tony ya no está: no se aprueba otra
                    return {"ok": False, "error": "ese permiso ya no está pendiente (caducó o es otra petición)"}
                pid = request_id
            elif len(ids) == 1:  # app antigua sin request_id: solo si no hay ambigüedad
                pid = ids[0]
            else:
                return {"ok": False, "error": "hay varias peticiones de permiso; no sé a cuál responde"}
            payload = {"request_id": pid, "execution_generation": st["execution_generation"], "choice": choice}
    except urllib.error.HTTPError as exc:
        log.warning("estado del encargo %s: %s", run_id, exc.code)
    req = urllib.request.Request(f"{API_SERVER}/v1/runs/{run_id}/approval", method="POST",
                                 data=json.dumps(payload).encode(), headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return {"ok": True, **json.loads(resp.read().decode() or "{}")}
    except urllib.error.HTTPError as exc:
        return {"ok": False, "status": exc.code, "error": exc.read().decode("utf-8", "replace")[:300]}


def _ask_jarvis_stream_responses(text: str, context: str, conversation: str, emit) -> str:
    """Versión anterior (por /v1/responses), sin aprobaciones. Se deja por si hay que volver atrás."""
    key = _env_value("API_SERVER_KEY")
    prompt = f"{voice_live.voice_live_turn_note(context)}\n\n{text}"
    body = json.dumps({"model": "hermes-agent", "input": prompt, "stream": True,
                       "conversation": f"jarvis-hud-{conversation}"}).encode()
    req = urllib.request.Request(f"{API_SERVER}/v1/responses", data=body, method="POST", headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Accept": "text/event-stream"})
    answer, think = "", ""
    with urllib.request.urlopen(req, timeout=ASK_TIMEOUT) as resp:
        for raw in resp:
            line = raw.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            try:
                ev = json.loads(line[5:].strip())
            except ValueError:
                continue
            t, item = ev.get("type"), ev.get("item") or {}
            if t == "response.reasoning_summary_text.done":
                emit({"t": "think", "text": _short(ev.get("text") or think, 400)}); think = ""
            elif t == "response.reasoning_summary_text.delta":
                think += ev.get("delta") or ""
            elif t == "response.output_item.added" and item.get("type") == "function_call":
                args = item.get("arguments") or ""
                try:
                    a = json.loads(args)
                    args = a.get("command") or a.get("query") or a.get("path") or a.get("code") or a
                except ValueError:
                    pass
                emit({"t": "exec", "name": item.get("name") or "?", "args": _short(args)})
            elif t == "response.output_item.done" and item.get("type") == "function_call_output":
                out = item.get("output")
                if isinstance(out, list):
                    out = " ".join(str(x.get("text", "")) for x in out if isinstance(x, dict))
                ok = not _re.search(r'"(success|ok)"\s*:\s*false|"error"\s*:\s*"[^"]', str(out))
                emit({"t": "result", "ok": ok, "text": _short(out, 140)})
            elif t == "response.output_text.done":
                answer = (ev.get("text") or "").strip()
            elif t == "response.completed" and not answer:
                for it in (ev.get("response") or {}).get("output") or []:
                    for c in it.get("content") or []:
                        if c.get("type") == "output_text":
                            answer = (c.get("text") or "").strip()
    return answer


GREETING_TEXT = "¿Sí? ¿Qué deseas?"
GREETING_STYLE = "Español de España. Mayordomo tranquilo, cercano y atento, tono amable y natural, ritmo pausado."


def _mp3_voz(texto: str, voice: str, live: dict) -> bytes:
    """12/12: saludo y frases fijas con la voz nueva (gpt-audio-1.5, lee exacto); si falla, la de antes."""
    import base64
    api_key, base_url = voice_live._resolve_credentials(live)
    try:
        body = json.dumps({"model": HABLA_MODELO, "modalities": ["text", "audio"], "audio": {"voice": voice, "format": "mp3"},
                           "messages": [{"role": "system", "content": HABLA_ESTILO}, {"role": "user", "content": texto}]}).encode()
        req = urllib.request.Request(f"{base_url}/chat/completions", data=body, method="POST", headers={
            "Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=40) as resp:
            au = json.loads(resp.read())["choices"][0]["message"].get("audio") or {}
        limpio = lambda t: "".join(ch for ch in t.lower() if ch.isalnum())  # noqa: E731
        if au.get("data") and limpio(au.get("transcript") or "") == limpio(texto):
            return base64.b64decode(au["data"])
        raise RuntimeError(f"no leyó exacto: «{(au.get('transcript') or '')[:80]}»")
    except Exception as e:  # noqa: BLE001
        log.warning("voz: gpt-audio falló (%s); uso gpt-4o-mini-tts", e)
    body = json.dumps({"model": "gpt-4o-mini-tts", "voice": voice, "input": texto, "instructions": GREETING_STYLE,
                       "response_format": "mp3"}).encode()
    req = urllib.request.Request(f"{base_url}/audio/speech", data=body, method="POST", headers={
        "Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def hud_greeting() -> dict:
    """Saludo al activarse, con la misma voz que la conversación. Se genera una vez por voz y se guarda."""
    import base64, hashlib
    live = voice_live._live_section()
    voice = str(live.get("voice") or voice_live.DEFAULT_LIVE_VOICE)
    name = hashlib.sha1(f"{HABLA_MODELO}|{voice}|{GREETING_TEXT}|{HABLA_ESTILO}".encode()).hexdigest()[:12]
    path = HERE / "cache" / f"saludo-{voice}-{name}.mp3"
    if not path.exists():
        audio = _mp3_voz(GREETING_TEXT, voice, live)
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(audio)
        log.info("saludo generado para la voz %s (%d bytes)", voice, len(audio))
    return {"voice": voice, "text": GREETING_TEXT, "mp3_b64": base64.b64encode(path.read_bytes()).decode()}


def hud_frase(texto: str) -> dict:
    """1.4: una frase corta dicha con la voz de Jarvis (texto a voz, sin abrir la llamada): avisos de juego, «Abriendo
    RivaTuner»… Las frases repetidas se guardan; las nuevas cuestan fracciones de céntimo."""
    import base64, hashlib
    texto = " ".join(str(texto or "").split())[:300]
    if not texto:
        raise ValueError("sin texto")
    live = voice_live._live_section()
    voice = str(live.get("voice") or voice_live.DEFAULT_LIVE_VOICE)
    name = hashlib.sha1(f"{HABLA_MODELO}|{voice}|{texto}".encode()).hexdigest()[:16]
    path = HERE / "cache" / "frases" / f"{name}.mp3"
    if not path.exists():
        audio = _mp3_voz(texto, voice, live)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(audio)
        for viejo in sorted(path.parent.glob("*.mp3"), key=lambda f: f.stat().st_mtime)[:-300]:  # como mucho 300 guardadas
            viejo.unlink(missing_ok=True)
    return {"texto": texto, "mp3_b64": base64.b64encode(path.read_bytes()).decode()}


HABLA_DIR = HERE / "cache" / "habla"


HABLA_MODELO = "gpt-audio-1.5"
HABLA_ESTILO = ("Eres la voz de Jarvis, mayordomo cercano y con chispa, español de España. Lee EXACTAMENTE el texto del "
                "usuario, palabra por palabra, sin añadir ni quitar nada, con entonación natural y viva de conversación.")


def _habla_gpt_audio(texto, voice, api_key, base_url, partes, write) -> None:
    """Voz rápida con gpt-audio-1.5 por trozos (PCM 16 bits, 24 kHz): empieza a sonar en ~0,7-1,2 s."""
    import base64
    body = json.dumps({"model": HABLA_MODELO, "modalities": ["text", "audio"], "stream": True,
                       "audio": {"voice": voice, "format": "pcm16"},
                       "messages": [{"role": "system", "content": HABLA_ESTILO}, {"role": "user", "content": texto}]}).encode()
    req = urllib.request.Request(f"{base_url}/chat/completions", data=body, method="POST", headers={
        "Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
    dicho = []
    with urllib.request.urlopen(req, timeout=40) as resp:
        for linea in resp:
            linea = linea.strip()
            if not linea.startswith(b"data: ") or linea == b"data: [DONE]":
                continue
            for ch in json.loads(linea[6:]).get("choices", []):
                a = (ch.get("delta") or {}).get("audio") or {}
                if a.get("data"):
                    c = base64.b64decode(a["data"])
                    partes.append(c)
                    write(c)
                if a.get("transcript"):
                    dicho.append(a["transcript"])
    if not partes:
        raise RuntimeError("sin audio")
    limpio = lambda t: "".join(ch for ch in t.lower() if ch.isalnum())  # noqa: E731
    if limpio("".join(dicho)) != limpio(texto):
        log.warning("vía rápida: gpt-audio no leyó exacto: «%s» → «%s»", texto[:120], "".join(dicho)[:120])


def hud_habla(texto: str, write) -> None:
    """1.5 VÍA RÁPIDA (sistema doble de voz, Tony 11/12): dice un texto con la MISMA voz que la conversación (la de
    gpt-live, «cedar»), por trozos según llega (empieza a sonar en ~0,8 s en vez de ~1,7 s). Audio PCM 16 bits, 24 kHz,
    mono. Lo ya dicho antes se guarda y sale al momento y gratis (máx. 400 frases guardadas)."""
    import hashlib
    texto = " ".join(str(texto or "").split())[:600]
    if not texto:
        raise ValueError("sin texto")
    live = voice_live._live_section()
    voice = str(live.get("voice") or voice_live.DEFAULT_LIVE_VOICE)
    path = HABLA_DIR / (hashlib.sha1(f"{HABLA_MODELO}|{voice}|{HABLA_ESTILO}|{texto}".encode()).hexdigest()[:20] + ".pcm")
    if path.exists():
        data = path.read_bytes()
        for i in range(0, len(data), 48000):
            write(data[i:i + 48000])
        return
    api_key, base_url = voice_live._resolve_credentials(live)
    partes = []
    try:  # 12/12: gpt-audio-1.5 (elegido por Tony: la de gpt-4o-mini-tts sonaba plana); lee el texto EXACTO
        _habla_gpt_audio(texto, voice, api_key, base_url, partes, write)
    except Exception as e:  # noqa: BLE001 - si falla ANTES de sonar nada, la voz de siempre; nunca sin voz
        if partes:
            raise
        log.warning("vía rápida: gpt-audio falló (%s); uso gpt-4o-mini-tts", e)
        body = json.dumps({"model": "gpt-4o-mini-tts", "voice": voice, "input": texto, "instructions": GREETING_STYLE,
                           "response_format": "pcm"}).encode()
        req = urllib.request.Request(f"{base_url}/audio/speech", data=body, method="POST", headers={
            "Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=40) as resp:
            while True:
                c = resp.read1(8192)
                if not c:
                    break
                partes.append(c)
                write(c)
        return  # lo de respaldo no se guarda: la próxima vez se intenta con la buena
    HABLA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(b"".join(partes))
    tmp.replace(path)
    for viejo in sorted(HABLA_DIR.glob("*.pcm"), key=lambda f: f.stat().st_mtime)[:-400]:
        viejo.unlink(missing_ok=True)


def hud_config() -> dict:
    voice = voice_live._voice_section()
    phrases = voice.get("stop_phrases")
    return {"stop_phrases": [str(p) for p in phrases] if isinstance(phrases, list) else ["stop", "adiós"]}


class Handler(BaseHTTPRequestHandler):
    server_version = "JarvisHUD/0.1"

    def log_message(self, fmt, *args):  # registro propio, sin cabeceras
        log.info("%s %s", self.command, self.path)

    def _send(self, code: int, payload: dict):
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _authorized(self) -> bool:
        got = self.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        return bool(got) and hmac.compare_digest(got, TOKEN)

    def _body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n > (60_000_000 if self.path == "/lab/pc/resultado" else 3_000_000 if self.path == "/docs/guardar"
                else 6_000_000 if self.path == "/app/resultado" else 2_000_000):  # /app/resultado: capturas de pantalla (0.9.18)
            raise ValueError("petición demasiado grande")
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        if not self._authorized():
            return self._send(401, {"error": "no autorizado"})
        if peticion_docs(self, "GET"):
            return
        if self.path == "/health":
            st = voice_live.resolve_gpt_live_status()
            return self._send(200, {"ok": True, "voice_ready": bool(st.get("available")),
                                    "voice": st.get("voice"), "model": st.get("model"), "epoca": epoca_comun()})
        if self.path.split("?", 1)[0] == "/mision":  # 19/12: la misión en directo (página /mision.html del móvil; también el PC)
            from urllib.parse import urlsplit, parse_qs
            q = parse_qs(urlsplit(self.path).query)
            try:
                desde = int((q.get("desde") or ["0"])[0])
            except ValueError:
                desde = 0
            return self._send(200, mision_web.estado(desde))
        if self.path.split("?", 1)[0] == "/mision/captura":
            from urllib.parse import urlsplit, parse_qs
            raw = mision_web.captura((parse_qs(urlsplit(self.path).query).get("n") or [""])[0])
            if raw is None:
                return self._send(404, {"error": "sin captura"})
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)
            return
        if self.path.startswith("/chat/historial"):   # lo último hablado, para el chat escrito
            from urllib.parse import urlsplit, parse_qs
            n = (parse_qs(urlsplit(self.path).query).get("n") or ["60"])[0]
            return self._send(200, chat_escrito.historial(HERMES_HOME, int(n) if n.isdigit() else 60))
        if self.path == "/config":
            return self._send(200, hud_config())
        if self.path.startswith("/frase?"):  # 1.4: frase corta hablada (solo el PC)
            if getattr(self, "ES_MOVIL", False):
                return self._send(403, {"error": "solo desde el PC"})
            from urllib.parse import urlsplit, parse_qs
            return self._send(200, hud_frase((parse_qs(urlsplit(self.path).query).get("texto") or [""])[0]))
        if self.path.startswith("/habla?"):  # 1.5: vía rápida de voz, audio por trozos (solo el PC)
            if getattr(self, "ES_MOVIL", False):
                return self._send(403, {"error": "solo desde el PC"})
            from urllib.parse import urlsplit, parse_qs
            texto = (parse_qs(urlsplit(self.path).query).get("texto") or [""])[0]
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("X-Audio", "pcm16le; rate=24000; channels=1")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            t = time.time()

            def write(c):
                self.wfile.write(c); self.wfile.flush()
            try:
                hud_habla(texto, write)
                log.info("vía rápida: dicho en %.1fs (%d letras)", time.time() - t, len(texto))
            except Exception as exc:  # noqa: BLE001  (las cabeceras ya salieron: se corta y la app lo nota)
                log.warning("vía rápida (habla): %s", exc)
            self.close_connection = True
            return
        if self.path.startswith("/oido/decisiones"):  # juez del oído (solo el PC; el móvil recibe 403)
            if getattr(self, "ES_MOVIL", False):
                return self._send(403, {"error": "solo desde el PC"})
            from urllib.parse import urlsplit, parse_qs
            q = parse_qs(urlsplit(self.path).query)
            return self._send(200, decisiones_juez(float((q.get("desde") or ["0"])[0]), float((q.get("espera") or ["0"])[0])))
        if self.path == "/status":
            return self._send(200, hud_status())
        if self.path == "/greeting":
            return self._send(200, hud_greeting())
        if self.path == "/lab":
            return self._send(200, laboratorio())
        if self.path.startswith("/lab/pc/"):
            from urllib.parse import urlsplit, parse_qs
            u = urlsplit(self.path); q = parse_qs(u.query)
            if u.path == "/lab/pc/manifiesto":
                return self._send(200, _pc().manifiesto())
            if u.path == "/lab/pc/archivo":
                return self._send(200, _pc().archivo((q.get("ruta") or [""])[0]))
            if u.path == "/lab/pc/trabajo":
                return self._send(200, _pc().trabajo({"nucleos": (q.get("nucleos") or [""])[0], "libres": (q.get("libres") or [""])[0], "activos": (q.get("activos") or [""])[0]}, (q.get("solo_latido") or [""])[0] == "1"))
        self._send(404, {"error": "no existe"})

    def do_POST(self):
        if not self._authorized():
            return self._send(401, {"error": "no autorizado"})
        if peticion_docs(self, "POST"):
            return
        try:
            body = self._body()
            if self.path == "/mision/nota":  # una nota de Tony para la misión en marcha (la lee cada pocos pasos)
                return self._send(200, mision_web.nota(str(body.get("texto") or "")))
            if self.path == "/mision/parar":
                return self._send(200, json.loads(reflejos._aa.mision({"accion": "parar"})))
            if self.path == "/voz-transcripcion":
                return self._send(200, guardar_transcripcion(body))
            if self.path == "/oido/frase":
                if getattr(self, "ES_MOVIL", False):
                    return self._send(403, {"error": "solo desde el PC"})
                return self._send(200, guardar_frase(body))
            if self.path == "/grabacion":
                if getattr(self, "ES_MOVIL", False):
                    return self._send(403, {"error": "solo desde el PC"})
                return self._send(200, guardar_grabacion(body))
            if self.path == "/lab/pc/resultado":
                return self._send(200, _pc().resultado(body))
            if self.path == "/lab/reintentar":
                r = _sp.run([str(LAB_ESTADO.parent / "reintentar.sh")], capture_output=True, text=True, timeout=60)
                return self._send(200, {"ok": "OK" in (r.stdout or ""), "detalle": ((r.stdout or "") + (r.stderr or "")).strip()[-200:]})
            if self.path == "/lab/chat":
                r = _sp.run(["python3", str(LAB_ESTADO.parent.parent / "chat" / "decir.py"), "dueno", str(body.get("texto", ""))[:4000]],
                            capture_output=True, text=True, timeout=20)
                out = (r.stdout or r.stderr).strip()
                return self._send(200, {"ok": out == "OK", "detalle": out[:200]})
            if self.path == "/lab/respuesta":
                return self._send(200, responder_duda(body))
            if self.path == "/live/session":
                t = time.time()
                mark_voice_activity("voz abierta")
                res = create_live_session(str(body["sdp"]), body.get("history"))
                log.info("sesión de voz abierta en %.1fs", time.time() - t)
                _hud_pequeno_si_mision()
                return self._send(200, {"sdp": (res.get("transport") or {}).get("sdp"),
                                        "session_id": (res.get("session") or {}).get("id")})
            if self.path == "/verify":
                t = time.time()
                res = verify_wake(str(body["pcm16_b64"]), int(body.get("rate") or 16000), body.get("meta"))
                log.info("verificación de activación: %s en %.1fs", res["wake"], time.time() - t)
                return self._send(200, res)
            if self.path == "/ask-stream":
                # Respuesta en NDJSON por trozos: una línea por cada cosa que hace Jarvis.
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()

                def emit(obj):
                    self.wfile.write((json.dumps(obj, ensure_ascii=False) + "\n").encode())
                    self.wfile.flush()
                t = time.time()
                conv = str(body.get("conversation") or "default")
                escrito = chat_escrito.es_chat(conv)   # lo escrito no cuenta como «está hablando por voz»
                if not escrito: mark_voice_activity("encargo a Jarvis", conv)
                try:
                    # 19/12: primero los REFLEJOS (órdenes directas y datos al instante, 1-2 s); si no es para ellos,
                    # devuelven None y sigue al Jarvis completo como siempre. Ver server/reflejos.py.
                    answer = None
                    if not escrito and reflejos.activo():
                        answer = reflejos.intentar(str(body["text"]), str(body.get("context") or ""), conv, emit)
                        if answer is not None:
                            log.info("reflejos: resuelto en %.1fs", time.time() - t)
                    if answer is None and not escrito:
                        # 19/12: antes de despertar a la mente, ¿lo ha dicho Tony? Si la voz no es suya (un vídeo, otra
                        # persona), no se hace nada y Jarvis calla. Sin dato de voz (frase corta, oído parado) sigue normal.
                        pq = reflejos.quien_dijo(str(body["text"]), t + 2.6)
                        if pq is not None and pq < reflejos.VOZ_AJENA:
                            reflejos.marcar_voz_ajena(str(body["text"]), pq)
                            log.info("voz ajena (%.2f): «%s» · no se pasa a Jarvis", pq, str(body["text"])[:80])
                            answer = ""
                    if answer is None:
                        answer = ask_jarvis_stream(str(body["text"]), str(body.get("context") or ""),
                                                   str(body.get("conversation") or "default"), emit)
                    if not escrito: mark_voice_activity("respuesta de Jarvis", conv)
                    emit({"t": "done", "answer": answer, "epoca": epoca_comun()})
                    log.info("encargo (directo) respondido en %.1fs", time.time() - t)
                except Exception as exc:  # noqa: BLE001
                    log.warning("ask-stream: %s", exc)
                    emit({"t": "error", "text": str(exc)[:300]})
                self.close_connection = True
                return
            if self.path == "/cancelar":  # 1.5.1: parar de verdad lo que esté haciendo Jarvis
                return self._send(200, cancelar_encargos(str(body.get("conversation") or "default")))
            if self.path == "/aviso-permiso":
                return self._send(200, aviso_permiso(body))
            if self.path == "/approve":
                res = approve_jarvis(str(body.get("run_id") or ""), str(body.get("choice") or ""), str(body.get("request_id") or ""))
                log.info("aprobación %s → %s: %s", body.get("run_id"), body.get("choice"), "ok" if res.get("ok") else res)
                return self._send(200, res)
            if self.path == "/ask":
                t = time.time()
                answer = ask_jarvis(str(body["text"]), str(body.get("context") or ""),
                                    str(body.get("conversation") or "default"))
                log.info("encargo respondido en %.1fs (%d caracteres)", time.time() - t, len(answer))
                return self._send(200, {"answer": answer})
            self._send(404, {"error": "no existe"})
        except Exception as exc:  # noqa: BLE001
            log.warning("error en %s: %s", self.path, exc)
            self._send(500, {"error": str(exc)[:500]})


# ------------------------------------------------------------------ versión móvil (por Tailscale)
# Escucha en 127.0.0.1:8771 y solo se publica dentro de la red privada con `tailscale serve`.
# Identidad: Tailscale añade la cabecera Tailscale-User-Login; solo se aceptan las cuentas de
# ~/jarvis-hud/server/mobile_allowed (una por línea). Sin ese archivo, no responde a nadie.
MOBILE_PORT = puertos.puerto("JARVIS_HUD_MOBILE_PORT")
ROOT = HERE.parent
MOBILE_DIRS = [ROOT / "mobile", ROOT / "app" / "renderer"]
MOBILE_FILES = {"/vosk.js": ROOT / "app/node_modules/vosk-browser/dist/vosk.js",
                "/model.tar.gz": ROOT / "app/assets/vosk-model-small-es-0.42.tar.gz",
                # HUD 1.0 en el móvil: el núcleo de partículas (nucleo.js) usa Three.js, como en el PC.
                "/three/build/three.min.js": ROOT / "app/node_modules/three/build/three.min.js"}
ALLOWED_FILE = HERE / "mobile_allowed"
MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".png": "image/png", ".woff2": "font/woff2", ".gz": "application/gzip",
        ".webmanifest": "application/manifest+json", ".json": "application/json"}


def mismo_usuario(cliente, tambien=()):
    """24/12/2026: ¿el programa que abre esta conexión local es de este usuario de Linux (o de los uid de `tambien`)?
    127.0.0.1 es común a todos los usuarios del servidor; esto lo dice el núcleo (/proc/net/tcp)."""
    import socket
    try:
        ip, p = cliente[:2]
        quien = "".join(f"{b:02X}" for b in reversed(socket.inet_aton(ip))) + f":{p:04X}"
        for l in Path("/proc/net/tcp").read_text().splitlines()[1:]:
            c = l.split()
            if c[1] == quien:
                return int(c[7]) in {os.getuid(), *tambien}
    except (OSError, ValueError, IndexError):
        pass
    return False


class MobileHandler(Handler):
    ES_MOVIL = True  # el móvil no puede mandar grabaciones
    server_version = "JarvisMobile/0.1"

    def _authorized(self) -> bool:
        # La cabecera de Tailscale la podría escribir cualquier usuario del servidor: solo vale si la conexión la abre
        # Tailscale (root) o este mismo usuario.
        if not mismo_usuario(self.client_address, (0,)):
            log.warning("móvil: conexión de otro usuario del servidor, rechazada"); return False
        login = self.headers.get("Tailscale-User-Login", "").strip().lower()
        try:
            allowed = {l.strip().lower() for l in ALLOWED_FILE.read_text().splitlines() if l.strip()}
        except OSError:
            allowed = set()
        ok = bool(login) and login in allowed
        if not ok:
            log.warning("móvil: acceso rechazado (%s)", login or "sin identidad de Tailscale")
        return ok

    def _misma_app(self, post: bool) -> bool:
        """Protección contra webs ajenas (CSRF): Tailscale dice QUIÉN es, pero no que la orden salga de la app
        de Jarvis. Una página maliciosa abierta en el móvil podría intentar mandar órdenes por el navegador.
        Se exige: la marca X-Jarvis (una web ajena no puede ponerla sin permiso del servidor, que no lo da),
        que el navegador no diga que viene de otro sitio y, en los POST, origen propio y contenido JSON."""
        if self.headers.get("X-Jarvis") != "1":
            return False
        sitio = self.headers.get("Sec-Fetch-Site")
        if sitio and sitio not in ("same-origin", "none"):
            return False
        if post:
            origen = self.headers.get("Origin")
            host = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or ""
            if origen and origen not in (f"https://{host}", f"http://{host}"):
                return False
            if not (self.headers.get("Content-Type") or "").lower().startswith("application/json"):
                return False
        return True

    def _route(self):
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/"):
            self.path = path[4:]
            return "api"
        return path

    def _static(self, path):
        if path == "/":
            path = "/index.html"
        f = MOBILE_FILES.get(path)
        if f is None and ".." not in path:
            for d in MOBILE_DIRS:
                if (d / path.lstrip("/")).is_file():
                    f = d / path.lstrip("/"); break
        if f is None or not f.is_file():
            return self._send(404, {"error": "no existe"})
        data = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", MIME.get(f.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=86400" if f.suffix == ".gz" or path.startswith("/three/") else "no-cache")
        self.end_headers()
        if len(data) < 1048576:
            self.wfile.write(data)
            return
        # Archivos grandes (el modelo del oído, ~40 MB): se envían por trozos y se apunta cuánto llegó a salir,
        # para saber a la primera si una descarga terminó o se cortó (12/2026: el móvil se quedaba «cargando oído»).
        t, enviado, total = time.time(), 0, len(data)
        try:
            for i in range(0, total, 262144):
                self.wfile.write(data[i:i + 262144])
                enviado = min(total, i + 262144)
            log.info("descarga %s completa: %.1f MB en %.0f s", path, total / 1048576, time.time() - t)
        except (ConnectionResetError, BrokenPipeError, TimeoutError) as exc:
            self.close_connection = True
            log.warning("descarga %s cortada: %.1f de %.1f MB en %.0f s (%s)", path, enviado / 1048576,
                        total / 1048576, time.time() - t, type(exc).__name__)

    def do_GET(self):
        r = self._route()
        if r == "api":
            if not self._misma_app(post=False):
                log.warning("móvil: petición rechazada (no viene de la app): GET %s origen=%s sitio=%s", self.path,
                            self.headers.get("Origin"), self.headers.get("Sec-Fetch-Site"))
                return self._send(403, {"error": "petición no permitida"})
            return super().do_GET()
        if not self._authorized():
            return self._send(403, {"error": "Este dispositivo no está autorizado"})
        return self._static(r)

    def do_POST(self):
        if self._route() != "api":
            return self._send(404, {"error": "no existe"})
        if not self._misma_app(post=True):
            log.warning("móvil: petición rechazada (no viene de la app): POST %s origen=%s sitio=%s tipo=%s", self.path,
                        self.headers.get("Origin"), self.headers.get("Sec-Fetch-Site"), self.headers.get("Content-Type"))
            return self._send(403, {"error": "petición no permitida"})
        return super().do_POST()


if __name__ == "__main__":
    documentos.arrancar()
    log.info("Jarvis HUD puente escuchando en http://%s:%d (PC) y :%d (móvil)", HOST, PORT, MOBILE_PORT)
    mobile = ThreadingHTTPServer((HOST, MOBILE_PORT), MobileHandler)
    _th.Thread(target=mobile.serve_forever, name="movil", daemon=True).start()
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
