"""El chat escrito de la app (cuando no hay voz) y el modo suscripción.

- Con Hermes: el chat usa la misma vía que la voz (la API local de Hermes), con conversaciones «chat-…»; el hilo común las une
  con Telegram. Aquí están la nota que se le pone al mensaje y el historial.
- Con suscripción de Claude no hay Hermes: el mensaje se escribe en la conversación de Claude Code que ya está abierta (la misma de
  Telegram, en tmux) y la respuesta se lee de su registro.
"""
from __future__ import annotations

import json
import re
import sqlite3
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

CASA = Path.home()
MODO_CLAUDE = (CASA / ".jarvis" / "modo-claude").exists()
CARPETA = CASA / "jarvis-casa"
TMUX = ["tmux", "-L", "jarvis"]
MARCA = "[Chat de la app] "
NOTA = ("[Note: the user typed this in the written chat of the Jarvis app on their computer (there is no voice). Answer in writing: "
        "short paragraphs, links allowed, no spoken-style filler.]\n\n")

# Lo mínimo de tools.voice_live para que el puente funcione sin Hermes: dice que no hay voz.
SIN_VOZ = SimpleNamespace(LIVE_PERSONA="", DEFAULT_LIVE_MODEL="", DEFAULT_LIVE_VOICE="", resolve_gpt_live_status=lambda: {"available": False},
                          _voice_section=dict, _live_section=dict, voice_live_turn_note=lambda _c="": "")

SIN_REFLEJOS = SimpleNamespace(activo=lambda: False, quien_dijo=lambda *_: None, VOZ_AJENA=0.0, marcar_voz_ajena=lambda *_: None)


def es_chat(conversacion: str) -> bool:
    return str(conversacion).startswith("chat-")


# ------------------------------------------------------------------ historial (al abrir la app)
def historial(hermes: Path, n: int = 60) -> dict:
    n = max(1, min(n, 200))
    try:
        ms = _historial_claude() if MODO_CLAUDE else _historial_hermes(hermes, n)
    except (OSError, ValueError, sqlite3.Error):
        ms = []
    return {"mensajes": ms[-n:]}


def _historial_hermes(hermes: Path, n: int) -> list:
    con = sqlite3.connect(f"file:{hermes / 'state.db'}?mode=ro", uri=True, timeout=3)
    try:
        filas = con.execute("""SELECT s.source, s.id, m.role, m.content, m.timestamp FROM messages m JOIN sessions s ON s.id = m.session_id
            WHERE m.role IN ('user', 'assistant') AND m.content IS NOT NULL AND m.content != '' AND m.timestamp > ?
              AND ((s.source = 'telegram' AND s.session_key LIKE 'agent:main:telegram:dm:%') OR (s.source = 'api_server' AND s.id LIKE 'jarvis-hud-%'))
            ORDER BY m.timestamp DESC LIMIT ?""", (time.time() - 7 * 86400, n * 3)).fetchall()
    finally:
        con.close()
    out = []
    for fuente, sid, rol, texto, ts in reversed(filas):
        t = str(texto).strip()
        if rol == "user" and t.startswith("[Note:"): t = t.split("]\n\n", 1)[-1].strip()
        if t.startswith("[Recent spoken conversation"): t = t.split("]\n\n", 1)[-1].strip()
        if not t or t in ("NO_REPLY", "[NADA]") or t.startswith("[System"): continue
        out.append({"de": "yo" if rol == "user" else "jarvis", "texto": t[:12000], "ts": ts,
                    "via": "Telegram" if fuente == "telegram" else "chat" if "jarvis-hud-chat-" in sid else "voz"})
    return out


# ------------------------------------------------------------------ modo suscripción: la conversación abierta de Claude Code
def _registro() -> Path | None:
    d = CASA / ".claude" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(CARPETA))
    fs = sorted(d.glob("*.jsonl"), key=lambda f: f.stat().st_mtime)
    return fs[-1] if fs else None


def _entradas(f: Path, desde: int = 0):
    """(entradas completas a partir del byte `desde`, byte por el que va)."""
    with open(f, "rb") as h:
        h.seek(desde); datos = h.read()
    fin = datos.rfind(b"\n") + 1; out = []
    for l in datos[:fin].splitlines():
        try:
            out.append(json.loads(l))
        except ValueError:
            pass
    return out, desde + fin


def _bloques(e) -> list:
    c = (e.get("message") or {}).get("content")
    return [{"type": "text", "text": c}] if isinstance(c, str) else [b for b in c or [] if isinstance(b, dict)]


def _ts(e) -> float:
    try:
        return datetime.fromisoformat(e["timestamp"].replace("Z", "+00:00")).timestamp()
    except (KeyError, ValueError, AttributeError):
        return time.time()


CANAL = re.compile(r"<channel source=\"[^\"]*telegram[^>]*>(.*?)</channel>", re.S)


def _historial_claude() -> list:
    f = _registro(); out = []
    for e in _entradas(f)[0] if f else []:
        if e.get("isSidechain"): continue
        for b in _bloques(e):
            if e.get("type") == "user" and b.get("type") == "text":
                t = b["text"].strip(); m = CANAL.search(t)
                if m: out.append({"de": "yo", "texto": m.group(1).strip(), "ts": _ts(e), "via": "Telegram"})
                elif t.startswith(MARCA): out.append({"de": "yo", "texto": t[len(MARCA):].replace(" ⏎ ", "\n"), "ts": _ts(e), "via": "chat"})
            elif e.get("type") == "assistant" and b.get("type") == "tool_use" and str(b.get("name")).endswith("telegram__reply"):
                out.append({"de": "jarvis", "texto": str((b.get("input") or {}).get("text") or ""), "ts": _ts(e), "via": "Telegram"})
            elif e.get("type") == "assistant" and b.get("type") == "text" and out and out[-1]["via"] == "chat" and b["text"].strip():
                out.append({"de": "jarvis", "texto": b["text"].strip(), "ts": _ts(e), "via": "chat"})
    return [m for m in out if m["texto"]]


_turno = threading.Lock()
_parar = threading.Event()


def _tmux(*a) -> str:
    return subprocess.run([*TMUX, *a], capture_output=True, text=True, timeout=10).stdout


def cancelar_claude() -> dict:
    _parar.set()
    if _turno.locked(): _tmux("send-keys", "-t", "jarvis", "Escape")
    return {"ok": True}


def preguntar_claude(texto: str, emit, plazo: int = 320) -> str:
    """Escribe en la conversación abierta y va contando lo que hace hasta que termina."""
    if subprocess.run([*TMUX, "has-session", "-t", "jarvis"], capture_output=True).returncode:
        raise RuntimeError("Jarvis está apagado en el servidor (systemctl --user start jarvis-claude.service)")
    if not _turno.acquire(timeout=5): raise RuntimeError("Todavía estoy con lo anterior")
    try:
        _parar.clear(); f = _registro(); pos = f.stat().st_size if f else 0
        plano = MARCA + re.sub(r"\s*\n\s*", " ⏎ ", texto.strip())   # en la terminal, un salto de línea lo enviaría a medias
        _tmux("send-keys", "-t", "jarvis", "-l", plano); time.sleep(0.4); _tmux("send-keys", "-t", "jarvis", "Enter")
        fin, visto, partes, avisado, t0 = time.time() + plazo, False, [], False, time.time()
        while time.time() < fin and not _parar.is_set():
            time.sleep(0.3); g = _registro()
            if g is None: continue
            if f is None or g != f: f, pos = g, 0
            es, pos = _entradas(f, pos)
            for e in es:
                if e.get("isSidechain"): continue
                if e.get("type") == "user" and any(str(b.get("text") or "").startswith(MARCA) for b in _bloques(e)): visto = True; continue
                if not visto or e.get("type") != "assistant": continue
                for b in _bloques(e):
                    if b.get("type") == "text" and b["text"].strip():
                        emit({"t": "delta", "text": ("\n\n" if partes else "") + b["text"]}); partes.append(b["text"])
                    elif b.get("type") == "tool_use":
                        partes = []; emit({"t": "exec", "name": str(b.get("name") or "?"), "args": ""})
                if (e.get("message") or {}).get("stop_reason") == "end_turn" and partes: return "\n\n".join(partes).strip()
            if not avisado and time.time() - t0 > 6 and re.search(r"Do you want to|❯ 1\. Yes", _tmux("capture-pane", "-p", "-t", "jarvis")):
                avisado = True; emit({"t": "espera", "text": "Necesito tu permiso: te lo he preguntado por Telegram"})
        if _parar.is_set(): return "\n\n".join(partes).strip()
        raise RuntimeError("Estoy tardando mucho. Sigo con ello; mira la respuesta dentro de un rato")
    finally:
        _turno.release()
