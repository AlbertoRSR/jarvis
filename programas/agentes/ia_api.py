"""Llamadas cortas a la API de IA (correo, reflejos de voz, memoria…) con Anthropic, OpenAI o Gemini.

Los programas de Jarvis preparan la petición en el formato de Anthropic; aquí se manda tal cual, o traducida a
Chat Completions (OpenAI, y Gemini por su dirección compatible con OpenAI), y la respuesta vuelve en el mismo formato.

Qué empresa y qué modelo: ~/.hermes/propio/ia.json, por ejemplo
    {"api": "openai", "modelos_api": {"openai": {"fino": "…", "rapido": "…"}}}
y, si no dice nada, lo que use Jarvis (model.provider y model.default de ~/.hermes/config.yaml).
"""
import json
import os
import re
import urllib.request
from pathlib import Path
from types import SimpleNamespace

HERMES = Path(os.environ.get("HERMES_HOME") or (Path.home() / ".jarvis" if (Path.home() / ".jarvis/modo-claude").exists() else Path.home() / ".hermes"))
CLAVES = {"anthropic": ("ANTHROPIC_API_KEY",), "openai": ("OPENAI_API_KEY",), "gemini": ("GOOGLE_API_KEY", "GEMINI_API_KEY")}
PROVEEDOR = {"anthropic": "anthropic", "openai": "openai", "openai-api": "openai", "gemini": "gemini", "google": "gemini"}
URL = {"anthropic": "https://api.anthropic.com/v1/messages", "openai": "https://api.openai.com/v1/chat/completions",
       "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"}


def _clave(empresa):
    try:
        lineas = (HERMES / ".env").read_text().splitlines()
    except OSError:
        lineas = []
    for nombre in CLAVES[empresa]:
        for l in lineas:
            if l.startswith(nombre + "="):
                v = l.split("=", 1)[1].split(" #")[0].strip().strip('"').strip("'")
                if v: return v
    return ""


def _modelo_hermes():
    """(proveedor, modelo) de la sección model: de config.yaml (lectura sencilla, sin librerías)."""
    prov = mod = ""
    try:
        dentro = False
        for l in (HERMES / "config.yaml").read_text().splitlines():
            if re.match(r"^\S", l): dentro = l.split("#")[0].strip() == "model:"
            elif dentro:
                m = re.match(r"^\s{1,4}(provider|default):\s*([^#]+)", l)
                if m:
                    v = m.group(2).strip().strip("'\"")
                    if m.group(1) == "provider": prov = v
                    else: mod = v
    except OSError:
        pass
    return prov, mod


def eleccion(pedido=""):
    """(empresa, modelo) para una petición que pedía el modelo de Claude `pedido`."""
    try:
        conf = json.loads((HERMES / "propio" / "ia.json").read_text())
    except (OSError, ValueError):
        conf = {}
    prov, principal = _modelo_hermes()
    empresa = conf.get("api") or PROVEEDOR.get(prov) or ""
    if empresa not in URL:   # Jarvis entra con una suscripción u otra empresa: vale la primera clave que haya
        empresa = next((e for e in URL if _clave(e)), "anthropic")
    nivel = "rapido" if "haiku" in pedido else "fino"
    modelos = (conf.get("modelos_api") or {}).get(empresa) or {}
    m = modelos.get(nivel) or modelos.get("fino")
    if not m:
        m = pedido if empresa == "anthropic" else (principal if PROVEEDOR.get(prov) == empresa else "")
    if not m: raise RuntimeError(f"falta decir qué modelo de {empresa} usar en ~/.hermes/propio/ia.json (modelos_api)")
    return empresa, m


def _texto(c):
    return c if isinstance(c, str) else "\n".join(b.get("text", "") for b in c or [] if b.get("type") == "text")


def _a_chat(cuerpo, empresa, modelo):
    msgs = [{"role": "system", "content": _texto(cuerpo["system"])}] if cuerpo.get("system") else []
    for m in cuerpo["messages"]:
        c = m["content"]
        if isinstance(c, str):
            msgs.append({"role": m["role"], "content": c}); continue
        partes, usos = [], []
        for b in c:
            t = b.get("type")
            if t == "text": partes.append({"type": "text", "text": b["text"]})
            elif t == "image":
                s = b["source"]; u = s.get("url") or f"data:{s['media_type']};base64,{s['data']}"
                partes.append({"type": "image_url", "image_url": {"url": u}})
            elif t == "tool_use":
                uso = {"id": b["id"], "type": "function", "function": {"name": b["name"], "arguments": json.dumps(b["input"], ensure_ascii=False)}}
                if b.get("_extra"): uso["extra_content"] = b["_extra"]
                usos.append(uso)
            elif t == "tool_result":
                msgs.append({"role": "tool", "tool_call_id": b["tool_use_id"], "content": _texto(b.get("content"))})
        if m["role"] == "assistant":
            n = {"role": "assistant", "content": "\n".join(p["text"] for p in partes if p["type"] == "text") or None}
            if usos: n["tool_calls"] = usos
            msgs.append(n)
        elif partes: msgs.append({"role": "user", "content": partes})
    d = {"model": modelo, "messages": msgs}
    # lo que el modelo piensa también cuenta en el tope: sin este margen, las respuestas cortas saldrían vacías
    d["max_completion_tokens" if empresa == "openai" else "max_tokens"] = int(cuerpo.get("max_tokens") or 1000) + 4000
    oc = cuerpo.get("output_config") or {}
    if cuerpo.get("tools"):
        d["tools"] = [{"type": "function", "function": {"name": t["name"], "description": t.get("description", ""), "parameters": t["input_schema"]}}
                      for t in cuerpo["tools"] if t.get("input_schema")]   # el buscador interno de Claude no existe fuera de Anthropic
    if oc.get("effort") and not (empresa == "openai" and cuerpo.get("tools")): d["reasoning_effort"] = oc["effort"]
    elif empresa == "openai" and cuerpo.get("tools"): d["reasoning_effort"] = "none"   # así lo usa su ejemplo oficial con herramientas
    f = oc.get("format") or {}
    if f.get("type") == "json_schema":
        d["response_format"] = {"type": "json_schema", "json_schema": {"name": "respuesta", "schema": f["schema"], "strict": True}}
    return d


def _de_chat(r):
    ch = (r.get("choices") or [{}])[0]; m = ch.get("message") or {}; cont = []
    if m.get("content"): cont.append({"type": "text", "text": m["content"]})
    for u in m.get("tool_calls") or []:
        try:
            ent = json.loads(u["function"].get("arguments") or "{}")
        except ValueError:
            ent = {}
        b = {"type": "tool_use", "id": u["id"], "name": u["function"]["name"], "input": ent}
        if u.get("extra_content"): b["_extra"] = u["extra_content"]   # Gemini pide que vuelva igual en el turno siguiente
        cont.append(b)
    fin = "refusal" if m.get("refusal") or ch.get("finish_reason") == "content_filter" else (
        "tool_use" if m.get("tool_calls") else {"length": "max_tokens"}.get(ch.get("finish_reason"), "end_turn"))
    u = r.get("usage") or {}
    return {"role": "assistant", "content": cont, "stop_reason": fin, "model": r.get("model"),
            "usage": {"input_tokens": u.get("prompt_tokens", 0), "output_tokens": u.get("completion_tokens", 0)}}


def llamar(cuerpo, timeout=60):
    """Petición en formato Anthropic → respuesta en formato Anthropic. Los fallos de red salen como urllib.error.HTTPError/URLError."""
    empresa, modelo = eleccion(cuerpo.get("model", ""))
    clave = _clave(empresa)
    if not clave: raise RuntimeError(f"falta la clave de {empresa} en ~/.hermes/.env ({' o '.join(CLAVES[empresa])})")
    if empresa == "anthropic":
        d, cab = dict(cuerpo, model=modelo), {"x-api-key": clave, "anthropic-version": "2023-06-01"}
    else:
        d, cab = _a_chat(cuerpo, empresa, modelo), {"authorization": f"Bearer {clave}"}
    req = urllib.request.Request(URL[empresa], data=json.dumps(d).encode(), method="POST", headers={"content-type": "application/json", **cab})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        resp = json.load(r)
    return resp if empresa == "anthropic" else _de_chat(resp)


class Cliente:
    """Lo justo del cliente oficial de Anthropic para los programas que lo usaban: cliente.messages.create(...)."""
    def __init__(self, timeout=600):
        self.messages = SimpleNamespace(create=lambda **k: self._crear(timeout, k))

    @staticmethod
    def _crear(timeout, k):
        r = llamar(k, timeout)
        return SimpleNamespace(content=[SimpleNamespace(**b) for b in r["content"]], stop_reason=r.get("stop_reason"),
                               usage=SimpleNamespace(**{"cache_read_input_tokens": 0, "cache_creation_input_tokens": 0, **r.get("usage", {})}))
