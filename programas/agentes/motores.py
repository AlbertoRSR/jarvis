"""Un turno de un agente de programación sin pantalla, con el motor que tenga la persona: Claude Code, Codex o Gemini CLI.

Lo usan los agentes (agentes.py), el taller y el periódico. Cada motor usa SU sesión iniciada (suscripción o clave):
    claude  →  claude   (y entrar con tu cuenta)
    codex   →  codex login
    gemini  →  con GEMINI_API_KEY (ver entorno())

Permisos, de menos a más (nunca se usan los modos que se saltan las aprobaciones; lo que habría que preguntar se deniega):
    leer       solo leer su carpeta
    editar     leer y escribir archivos en su carpeta
    programas  además, ejecutar programas con las protecciones propias de cada motor:
               claude = modo «auto» (revisa cada acción) · codex = encerrado en su carpeta, sin internet salvo red=True ·
               gemini = solo las órdenes concretas de la lista `ordenes`
"""
import json
import os
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path

CASA = Path.home()
HERMES = Path(os.environ.get("HERMES_HOME") or (Path.home() / ".jarvis" if (Path.home() / ".jarvis/modo-claude").exists() else Path.home() / ".hermes"))
CONFIG = HERMES / "propio" / "ia.json"   # {"agentes": "claude", "modelos_agentes": {"claude": "opus"}, "api": …, "modelos_api": …}
MOTORES = ("claude", "codex", "gemini")
NOMBRES = {"claude": "Claude Code", "codex": "Codex (OpenAI)", "gemini": "Gemini CLI (Google)"}
# Con una clave de API en el entorno, estos programas la usan y la cobran en vez de la suscripción: se les quita siempre.
# (Quien quiera pagar por API entra así con el propio programa: «claude auth login --console», «codex login --with-api-key».)
FUERA_DEL_ENTORNO = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY")
PERMISOS = ("leer", "editar", "programas")
RUTA = os.pathsep.join([str(CASA / ".local/bin"), str(CASA / ".local/opt/node/bin"), "/usr/local/bin", "/usr/bin", "/bin",
                        os.environ.get("PATH", "")])


def config():
    try:
        return json.loads(CONFIG.read_text())
    except (OSError, ValueError):
        return {}


def guardar_config(cambios):
    c = config(); c.update(cambios)
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    tmp = CONFIG.with_suffix(".tmp"); tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1)); tmp.replace(CONFIG)


def programa(motor):
    return shutil.which(motor, path=RUTA)


def instalados():
    return [m for m in MOTORES if programa(m)]


def entorno(motor):
    e = {k: v for k, v in os.environ.items() if k not in FUERA_DEL_ENTORNO}
    e["PATH"] = RUTA
    if motor == "gemini" and not e.get("GEMINI_API_KEY"):   # Gemini CLI, con clave de API: Google no deja que otros programas usen su sesión
        import ia_api
        k = ia_api._clave("gemini")
        if k: e["GEMINI_API_KEY"] = k
    return e


def motor_por_defecto():
    m = config().get("agentes")
    if m in MOTORES:
        return m
    return (instalados() or ["claude"])[0]


def _orden(motor, carpeta, texto, sesion, nueva, permiso, modelo, esfuerzo, carpetas, ordenes, red, tmp):
    """La lista de argumentos del motor. Comprobado con Claude Code 2.1.358, codex-cli 0.167.0 y gemini-cli 0.74.1."""
    if motor == "claude":
        a = ["claude", "-p", "--output-format", "json", "--permission-prompts", "none",
             "--permission-mode", {"leer": "dontAsk", "editar": "acceptEdits", "programas": "auto"}[permiso]]
        a += ["--session-id", nueva] if not sesion else ["--resume", sesion]
        if modelo: a += ["--model", modelo]
        if esfuerzo: a += ["--effort", esfuerzo]
        if carpetas: a += ["--add-dir", *carpetas]
        permitidas = [f"Bash({o}:*)" for o in ordenes] if permiso == "programas" else []
        if red: permitidas += ["WebSearch", "WebFetch"]
        if permitidas: a += ["--allowedTools", *permitidas]
        return a + ["--disallowedTools", f"Read(/{HERMES}/.env)"], texto
    if motor == "codex":
        cfg = ["-c", f'sandbox_mode="{"read-only" if permiso == "leer" else "workspace-write"}"', "-c", 'approval_policy="never"']
        if permiso == "programas" and red: cfg += ["-c", "sandbox_workspace_write.network_access=true"]
        if carpetas: cfg += ["-c", "sandbox_workspace_write.writable_roots=" + json.dumps(list(carpetas))]
        if esfuerzo: cfg += ["-c", f'model_reasoning_effort="{esfuerzo}"']
        if modelo: cfg += ["-m", modelo]
        cfg += ["--skip-git-repo-check", "--json", "-o", str(tmp / "ultimo.txt")]
        return (["codex", "exec", "resume", *cfg, sesion, "-"] if sesion else ["codex", "exec", *cfg, "-"]), texto
    a = ["gemini", "--output-format", "json", "--skip-trust",   # la carpeta la ha creado Jarvis: se confía solo en este turno
         "--approval-mode", "plan" if permiso == "leer" else "auto_edit"]
    a += ["--resume", sesion] if sesion else ["--session-id", nueva]
    if modelo: a += ["--model", modelo]
    if carpetas: a += ["--include-directories", ",".join(carpetas)]
    if permiso == "programas" and ordenes:
        reglas = tmp / "ordenes.toml"
        reglas.write_text("".join(f'[[rule]]\ntoolName = "run_shell_command"\ncommandPrefix = {json.dumps(o)}\n'
                                  'decision = "allow"\npriority = 100\n\n' for o in ordenes))
        a += ["--policy", str(reglas)]
    return a + ["-p", "Haz lo que se pide en el texto recibido."], texto   # el texto largo va por la entrada estándar


def _leer(motor, salida, tmp):
    """(texto, sesion, error) de lo que ha escrito el motor."""
    if motor == "codex":
        texto, sesion, error = "", None, ""
        for l in salida.splitlines():
            try:
                ev = json.loads(l)
            except ValueError:
                continue
            t = ev.get("type")
            if t == "thread.started": sesion = ev.get("thread_id")
            elif t == "item.completed" and (ev.get("item") or {}).get("type") == "agent_message": texto = ev["item"].get("text", "")
            elif t == "turn.failed": error = str((ev.get("error") or {}).get("message") or ev)[:500]
            elif t == "error" and not error: error = str(ev.get("message") or ev)[:500]
        f = tmp / "ultimo.txt"
        if f.exists() and f.read_text().strip(): texto, error = f.read_text(), ""
        return texto, sesion, error
    ini = salida.find("{")
    try:
        d = json.loads(salida[ini:]) if ini >= 0 else {}
    except ValueError:
        d = {}
    if motor == "claude":
        texto = str(d.get("result") or "")
        return texto, d.get("session_id"), (texto[:500] or "error de Claude Code") if d.get("is_error") else ""
    e = d.get("error")
    return str(d.get("response") or ""), d.get("session_id"), str((e.get("message") if isinstance(e, dict) else e) or "")[:500] if e else ""


def turno(texto, carpeta, motor=None, sesion=None, permiso="editar", modelo=None, esfuerzo=None, carpetas=(), ordenes=(),
          red=False, plazo_s=3600):
    """Manda un mensaje y espera la respuesta. Devuelve {ok, texto, sesion, error, motor}."""
    motor = motor or motor_por_defecto(); carpetas = [c for c in carpetas if Path(c).is_dir()]
    if motor not in MOTORES: raise ValueError(f"motor desconocido: {motor}")
    if permiso not in PERMISOS: raise ValueError(f"permiso desconocido: {permiso}")
    exe = programa(motor)
    if not exe:
        return {"ok": False, "texto": "", "sesion": sesion, "motor": motor,
                "error": f"{NOMBRES[motor]} no está instalado en el servidor (mira la guía, «Motores de los agentes»)"}
    modelo = modelo or (config().get("modelos_agentes") or {}).get(motor)
    with tempfile.TemporaryDirectory(prefix="jarvis-motor-") as t:
        tmp, nueva = Path(t), str(uuid.uuid4())
        orden, entrada = _orden(motor, carpeta, texto, sesion, nueva, permiso, modelo, esfuerzo, [str(c) for c in carpetas],
                                list(ordenes), red, tmp)
        orden[0] = exe
        try:
            p = subprocess.run(orden, input=entrada, cwd=str(carpeta), capture_output=True, text=True, timeout=plazo_s,
                               env=entorno(motor))
        except subprocess.TimeoutExpired:
            return {"ok": False, "texto": "", "sesion": sesion or (nueva if motor != "codex" else None), "motor": motor,
                    "error": f"se ha pasado del plazo ({plazo_s // 60} min)"}
        resp, ses, err = _leer(motor, p.stdout, tmp)
    ses = ses or sesion or (nueva if motor != "codex" else None)
    if p.returncode and not err:
        err = (p.stderr.strip() or p.stdout.strip() or f"código {p.returncode}")[-500:]
    if not err and not resp.strip(): err = "ha terminado sin contestar nada"
    return {"ok": not err, "texto": resp, "sesion": ses, "error": err, "motor": motor}


def permiso_de_limite(motor, quien="agentes"):
    """Con la suscripción de Claude, el medidor de Jarvis dice si queda límite. Los otros motores no tienen medidor aquí."""
    medidor = HERMES / "propio" / "bin" / "limite-claude"
    if motor != "claude" or not medidor.exists():
        return True, ""
    try:
        p = subprocess.run([str(medidor), "puedo", quien], capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired):
        return True, ""
    msg = p.stdout.strip()
    # sin datos (por ejemplo, Claude Code con clave de API en vez de suscripción) no se bloquea
    return (p.returncode == 0 or "sin datos" in msg), msg
