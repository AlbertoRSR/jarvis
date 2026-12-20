#!/usr/bin/env python3
"""Vigilante de pendientes (tarea programada SIN IA, cada minuto).

Para cada pendiente activo de ~/.hermes/pendientes/ comprueba su condición. Cuando se cumple, despierta a
Jarvis (`hermes chat --oneshot`) con el encargo y le manda a Tony por Telegram la respuesta final de
Jarvis. Si caduca sin cumplirse, avisa a Tony. No imprime nada (no hay nada que entregar por cron).
Registro: ~/.hermes/pendientes/vigilante.log
"""
import datetime as dt
import fcntl
import glob
import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

HOME = Path.home() / ".hermes"
DIR = HOME / "pendientes"
LOG = DIR / "vigilante.log"
HERMES = str(Path.home() / ".local/bin/hermes")
YT = Path.home() / "proyectos/youtuber/trabajos"
GOOGLE = HOME / "skills/productivity/google-workspace/scripts/google_api.py"


def log(m):
    with open(LOG, "a") as f:
        f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {m}\n")


def guardar(d):
    p = DIR / f"{d['id']}.json"
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
    tmp.replace(p)


def python_google():
    for p in sorted(glob.glob(str(HOME / "installs/*/environments/*/venv/bin/python3"))):
        try:
            ok = subprocess.run([p, "-c", "import googleapiclient"], capture_output=True, timeout=30).returncode == 0
        except subprocess.TimeoutExpired:
            ok = False
        if ok:
            return p
    return None


# ------------------------------------------------------------------ sensores: (cumplido, detalle, estado_inicial)
def s_hora(d):
    obj = dt.datetime.strptime(d["valor"], "%Y-%m-%d %H:%M").astimezone()
    return dt.datetime.now().astimezone() >= obj, f"Son las {d['valor'][11:]} del {d['valor'][:10]}.", None


def s_youtuber(d):
    tid = d["valor"]
    if tid == "ultimo":  # el encargo más reciente creado antes del pendiente
        # con segundos exactos (creado_ts): nunca un encargo hecho DESPUÉS del pendiente, aunque sea el mismo minuto
        tope = creado_ts(d)
        cands = []
        for p in YT.glob("*/trabajo.json"):
            j = json.loads(p.read_text())
            ts = float(j.get("creado_ts") or dt.datetime.fromisoformat(j["creado"]).timestamp())
            if ts <= tope and j.get("estado") != "cancelado":
                cands.append((ts, p.parent.name))
        if not cands:
            return False, "", None
        tid = d["valor"] = max(cands)[1]
    f = YT / tid / "trabajo.json"
    if not f.exists():
        return False, "", None
    t = json.loads(f.read_text())
    if t["estado"] in ("terminado", "parcial"):
        return True, (f"El resumen «{t['titulo']}» (encargo {tid}) ha terminado. PDF: {t.get('pdf')} "
                      f"(coste {t.get('coste_usd', 0):.2f} $; Tony ya lo ha recibido por Telegram)."), None
    if t["estado"] in ("error", "cancelado"):
        return True, f"El resumen «{t['titulo']}» (encargo {tid}) NO ha terminado bien: estado {t['estado']} {t.get('error', '')[:300]}", None
    return False, "", None


def s_tarea(d):
    c = sqlite3.connect(f"file:{HOME / 'kanban.db'}?mode=ro", uri=True, timeout=5)
    r = c.execute("SELECT status, title, result FROM tasks WHERE id = ?", (d["valor"],)).fetchone()
    c.close()
    if not r:
        return False, "", None
    if r[0] in ("done", "blocked", "archived"):
        return True, f"La tarea {d['valor']} «{r[1]}» está {r[0]}. Resultado: {(r[2] or '')[:1500]}", None
    return False, "", None


def creado_ts(d):
    return float(d.get("creado_ts") or dt.datetime.fromisoformat(d["creado"]).timestamp())


def s_archivo(d):
    """Se cumple si el archivo se creó o modificó DESPUÉS de crear el pendiente."""
    p = Path(d["valor"])
    if p.exists() and p.stat().st_mtime > creado_ts(d):
        return True, f"El archivo {p} se ha creado o modificado a las {dt.datetime.fromtimestamp(p.stat().st_mtime):%H:%M}.", None
    return False, "", None


def s_correo(d):
    py = python_google()
    if not py:
        raise RuntimeError("no encuentro el Python con las librerías de Google")
    # solo correos recibidos DESPUÉS de crear el pendiente (Gmail admite after:<segundos epoch>)
    r = subprocess.run([py, str(GOOGLE), "gmail", "search", f"({d['valor']}) after:{int(creado_ts(d))}", "--max", "10"],
                       capture_output=True, text=True, timeout=90)
    if r.returncode != 0:
        raise RuntimeError(f"Gmail: {(r.stderr or r.stdout)[-200:]}")
    nuevos = json.loads(r.stdout or "[]")
    if nuevos:
        m = nuevos[0]
        return True, (f"Ha llegado un correo que cumple «{d['valor']}»: de {m.get('from')}, asunto «{m.get('subject')}», "
                      f"fecha {m.get('fecha_local') or m.get('date')}, id {m['id']}. Extracto: {m.get('snippet', '')[:300]}"), None
    return False, "", None


SENSORES = {"hora": s_hora, "youtuber": s_youtuber, "tarea": s_tarea, "archivo": s_archivo, "correo": s_correo}


def despertar(d, detalle):
    """Lanza a Jarvis con el encargo (en segundo plano) y, al acabar, le manda a Tony su respuesta."""
    prompt = (
        f"[Te despierta tu vigilante de pendientes: es un encargo que tú mismo dejaste apuntado. Pendiente {d['id']}]\n"
        f"Contexto: {d['contexto'] or '(sin contexto)'}\n"
        f"Lo creaste el {d['creado'][:16].replace('T', ' ')} y esperabas: {d['tipo']} = {d['valor']}.\n"
        f"YA SE HA CUMPLIDO: {detalle}\n\n"
        f"Lo que tienes que hacer ahora:\n{d['accion']}\n\n"
        "Hazlo ahora con tus herramientas. Nadie te está mirando: si algo necesita una aprobación que Tony no te "
        "dio o falla, no insistas y explícalo. Termina con un mensaje corto para Tony (1-3 frases: qué has hecho, "
        "o qué ha fallado y por qué); si no se lo has mandado ya tú por Telegram, se le enviará ese.")
    script = (
        "import json,subprocess,sys,time,sqlite3,datetime as dt\n"
        "t0=time.time()\n"
        f"marca={d['id']!r}\n"
        f"p={json.dumps(str(DIR / (d['id'] + '.json')))}\n"
        "try:\n"
        f"    r=subprocess.run([{HERMES!r},'chat','--oneshot','-Q','-q',{prompt!r}],capture_output=True,text=True,timeout=1800)\n"
        "    txt=(r.stdout or '').strip(); ok=r.returncode==0 and bool(txt)\n"
        "    msg=txt if ok else 'No he podido completar un pendiente: '+(r.stderr or r.stdout or 'sin respuesta').strip()[-500:]\n"
        "except subprocess.TimeoutExpired:\n"
        "    ok=False; msg='No he podido completar un pendiente: tardé más de 30 minutos y lo he cortado.'\n"
        "except Exception as e:\n"
        "    ok=False; msg='No he podido completar un pendiente: '+repr(e)[:300]\n"
        # ¿Jarvis ya le escribió por Telegram durante este encargo? (los envíos quedan en su conversación de Telegram)
        f"c=sqlite3.connect('file:{HOME / 'state.db'}?mode=ro',uri=True,timeout=10)\n"
        "ses=[r[0] for r in c.execute(\"SELECT DISTINCT session_id FROM messages WHERE role='user' AND timestamp>? AND content LIKE ?\",(t0-5,'%Pendiente '+marca+'%'))]\n"
        "ya=0\n"
        "for s in ses:\n"  # cuenta solo si el envío de Jarvis CONSTA como hecho (resultado de la herramienta)
        "    for (rc,) in c.execute(\"SELECT COALESCE(content,'') FROM messages WHERE session_id=? AND role='tool'\",(s,)):\n"
        "        if 'Sent to telegram' in rc or '\\\"success\\\": true' in rc and 'telegram' in rc: ya=1\n"
        "entregado=bool(ya and ok)\n"
        "if not entregado:\n"
        "    for intento in range(3):\n"
        f"        s=subprocess.run([{HERMES!r},'send','-t','telegram','⏳ '+msg],capture_output=True,text=True,timeout=120)\n"
        "        if s.returncode==0 and 'Sent' in (s.stdout+s.stderr): entregado=True; break\n"
        "        time.sleep(30)\n"
        "try:\n"  # registro común de acciones (coordinador): resultado del pendiente y de su aviso
        "    import importlib.util as _u\n"
        f"    _s=_u.spec_from_file_location('registro_jarvis',{str(HOME / 'plugins/hilo-comun/registro.py')!r}); _r=_u.module_from_spec(_s); _s.loader.exec_module(_r)\n"
        f"    _r.apuntar('pendiente', {d['accion'][:300]!r}, 'pendiente', 'hecha' if ok else 'fallida', ('aviso entregado. ' if entregado else 'AVISO NO ENTREGADO. ')+msg[:400])\n"
        "except Exception: pass\n"
        "d=json.load(open(p)); d['estado']='hecho' if ok else 'fallido'; d['resultado']=msg[:1500]; d['aviso_entregado']=entregado\n"
        "d['terminado']=dt.datetime.now().astimezone().isoformat(timespec='minutes'); json.dump(d,open(p,'w'),ensure_ascii=False,indent=1)\n")
    subprocess.Popen([sys.executable, "-I", "-c", script], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, start_new_session=True)


def main():
    """Un solo vigilante a la vez, y con el mismo cerrojo que usa la herramienta al crear/cancelar:
    nadie más puede cambiar un pendiente mientras se comprueba y se reclama (no se lanza dos veces ni
    resucita uno cancelado)."""
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / ".cerrojo", "w") as c:
        try:
            fcntl.flock(c, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return  # sigue en marcha la vuelta anterior
        _vuelta()


def _vuelta():
    ahora = dt.datetime.now().astimezone()
    for f in sorted(DIR.glob("p-*.json")):
        try:
            d = json.loads(f.read_text())
        except (OSError, ValueError):
            continue
        if d.get("estado") == "en_marcha" and d.get("disparado") and \
                ahora - dt.datetime.fromisoformat(d["disparado"]) > dt.timedelta(minutes=45):
            d["estado"] = "fallido"; d["resultado"] = "se quedó a medias (más de 45 min sin terminar)"
            guardar(d); log(f"{d['id']} atascado en marcha: fallido")
            subprocess.run([HERMES, "send", "-t", "telegram",
                            f"⏳ Un pendiente se quedó a medias y no sé si llegó a hacerse ({d['tipo']} = {d['valor']}): {d['accion'][:300]}"],
                           capture_output=True, timeout=120)
            continue
        if d.get("estado") != "activo":
            continue
        try:
            if ahora > dt.datetime.fromisoformat(d["caduca"]):  # primero el plazo: nunca se hace algo ya caducado
                d["estado"] = "caducado"
                guardar(d)
                log(f"{d['id']} caducado (antes de comprobar la condición)")
                subprocess.run([HERMES, "send", "-t", "telegram",
                                f"⏳ Un pendiente ha caducado y NO lo he hecho ({d['tipo']} = {d['valor']}): {d['accion'][:300]}. "
                                "Si aún lo quieres, pídemelo de nuevo."], capture_output=True, timeout=120)
                continue
            cumplido, detalle, inicial = SENSORES[d["tipo"]](d)
            if inicial is not None and d.get("inicial") is None:
                d["inicial"] = inicial
                guardar(d)
                log(f"{d['id']} estado inicial apuntado")
                continue
            if cumplido:
                d["estado"] = "en_marcha"
                d["disparado"] = ahora.isoformat(timespec="minutes")
                d["detalle"] = detalle
                guardar(d)
                log(f"{d['id']} CUMPLIDO ({d['tipo']}={d['valor']}): despierto a Jarvis")
                despertar(d, detalle)
            elif ahora > dt.datetime.fromisoformat(d["caduca"]):
                d["estado"] = "caducado"
                guardar(d)
                log(f"{d['id']} caducado")
                subprocess.run([HERMES, "send", "-t", "telegram",
                                f"⏳ Un pendiente ha caducado sin cumplirse ({d['tipo']} = {d['valor']}): {d['accion'][:300]}"],
                               capture_output=True, timeout=120)
            else:
                guardar(d)  # guarda resoluciones (p. ej. 'ultimo' → id real)
        except Exception as e:  # un pendiente roto no para a los demás
            d["errores"] = d.get("errores", 0) + 1
            log(f"{d['id']} error del sensor: {e!r}")
            if d["errores"] >= 30:
                d["estado"] = "fallido"
                d["resultado"] = f"el vigilante no pudo comprobar la condición: {e!r}"[:500]
                subprocess.run([HERMES, "send", "-t", "telegram",
                                f"⏳ No puedo vigilar un pendiente ({d['tipo']} = {d['valor']}): {e!r}"[:900]],
                               capture_output=True, timeout=120)
            guardar(d)


if __name__ == "__main__":
    main()
