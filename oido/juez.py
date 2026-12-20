"""JUEZ del oído de Jarvis (IA 4): ¿esta frase que ha dicho Tony iba PARA JARVIS?

Aprende de los apuntes del maestro (Claude Sonnet etiqueta por la noche, noche.py) — «sueña» con ellos — y queda con
valores fijos hasta el siguiente entrenamiento. Mismo método que la IA de despedidas (despedida.py):
  - significado de la frase (MiniLM multilingüe, 384 números) y de lo que se dijo justo antes (contexto),
  - pistas de la situación que la app SÍ sabe en el momento: ¿voz de Jarvis abierta?, ¿Jarvis hablando o acaba de
    hablar?, ¿saltó «Hey Jarvis»?, ¿es la voz de Tony (huella)?, volumen, duración, ¿nombra a Jarvis?, ¿pide algo?…
  - regresión logística con pesos fijos.
NO usa la marca «dueno-a-jarvis» (es la decisión de la voz de OpenAI, justo lo que el juez debe saber hacer solo).

Uso:
  juez.py entrenar          entrena con ~/proyectos/oido/etiquetas/*.jsonl y guarda ~/proyectos/oido/juez/modelo.json
  juez.py probar "frase" [--voz-abierta] [--hey]   probabilidad de que sea para Jarvis
"""
import glob, json, os, random, re, sys, time, unicodedata
from bisect import bisect_right
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from despedida import embeddings, entrenar_lr, sigmoide  # noqa: E402

BASE = os.path.expanduser("~/proyectos/oido")
DIR = f"{BASE}/juez"
MODELO = f"{DIR}/modelo.json"
POSITIVA = "para_jarvis"
NEGATIVAS = {"no_para_jarvis", "no_es_dueno", "invento"}
CONF_MIN = 0.6
PESO_PISTAS = 4.0
PESO_CONTEXTO = 0.5

PIDE = set("pon ponme dime dile recuerda recuerdame busca buscame abre abreme manda mandame envia enviame haz hazme mira "
           "apunta llama escribe pregunta cuentame explica explicame lee leeme sube baja quita cambia cierra cierrame apaga "
           "silencia silenciame activa para pausa minimiza maximiza actualiza actualizate puedes podrias".split())


def _palabras(t):
    return re.sub(r"[^a-z0-9ñ ?¿]", " ", unicodedata.normalize("NFD", (t or "").lower()).encode("ascii", "ignore").decode()).split()


NOMBRES_PISTAS = ["voz_abierta", "jarvis_hablando", "jarvis_hablo_hace_<10s", "hey_jarvis_cerca", "parecido_dueno",
                  "huella_fiable", "volumen", "duracion", "palabras", "nombra_jarvis", "empieza_por_jarvis", "pregunta",
                  "pide_algo", "sin_texto"]


def pistas(texto, s):
    w = _palabras(texto)
    preg = 1.0 if ("?" in texto or "¿" in texto or (w and w[0] in ("como", "que", "cuando", "donde", "cual", "quien", "cuanto", "cuantos", "por"))) else 0.0
    nombra = any(x in ("jarvis", "yarvis", "harvis", "jarbis") for x in w)
    empieza = bool(w) and (w[0] in ("jarvis", "yarvis", "harvis") or (len(w) > 1 and w[0] in ("hey", "oye", "ey", "eh") and w[1] in ("jarvis", "yarvis", "harvis")))
    p = s.get("parecido_dueno")
    return [s["voz_abierta"], s["jarvis_hablando"], s["jarvis_reciente"], s["hey"], (p if p is not None else 0.5),
            1.0 if s.get("huella_fiable") else 0.0, min(s.get("volumen", 0) * 5, 1.0), min(s.get("dur", 0), 10) / 5,
            min(len(w), 30) / 10, 1.0 if nombra else 0.0, 1.0 if empieza else 0.0, preg,
            1.0 if any(x in PIDE for x in w) else 0.0, 0.0 if w else 1.0]


# ------------------------------------------------------------------ situación de la app en cada instante
class Linea:
    """Eventos de la app de todas las grabaciones, ordenados: para saber si la voz estaba abierta, etc., en el instante t."""

    def __init__(self):
        ev = []
        self.anclas = []  # (t_inicio_minuto, voz_abierta según la app)
        for f in glob.glob(f"{BASE}/grabaciones/*/*[0-9].json"):
            try:
                d = json.load(open(f))
            except Exception:
                continue
            self.anclas.append((d["inicio"], bool((d.get("estado") or {}).get("voz_abierta"))))
            ev += [(e["t"], e["ev"]) for e in d.get("eventos", [])]
        ev.sort(); self.anclas.sort()
        self.t = [x[0] for x in ev]; self.e = [x[1] for x in ev]; self.ta = [a[0] for a in self.anclas]

    def _ultimo(self, t, tipos, desde):
        i = bisect_right(self.t, t) - 1
        while i >= 0 and self.t[i] >= desde:
            if self.e[i] in tipos:
                return self.t[i], self.e[i]
            i -= 1
        return None

    def en(self, t):
        u = self._ultimo(t, ("voz-abierta", "voz-cerrada"), t - 3600)
        if u:
            abierta = u[1] == "voz-abierta"
        else:
            j = bisect_right(self.ta, t) - 1
            abierta = self.anclas[j][1] if j >= 0 else False
        h = self._ultimo(t, ("jarvis-empieza", "jarvis-termina"), t - 120)
        hablando = 1.0 if h and h[1] == "jarvis-empieza" else 0.0
        reciente = 1.0 if (h and (h[1] == "jarvis-empieza" or t - h[0] < 10)) else 0.0
        hey = self._ultimo(t + 1.5, ("hey-jarvis",), t - 4)
        return {"voz_abierta": 1.0 if abierta else 0.0, "jarvis_hablando": hablando, "jarvis_reciente": reciente,
                "hey": 1.0 if hey else 0.0}


def ejemplos():
    """Frases etiquetadas por el maestro + su situación + lo dicho justo antes."""
    lin = Linea(); cache = {}; filas = []
    etiq = {}
    for f in sorted(glob.glob(f"{BASE}/etiquetas/2026-*.jsonl")):
        for l in open(f):
            d = json.loads(l)
            etiq[(d["minuto"], d["i"])] = d  # si se repite, vale la última
    for (minuto, i), d in etiq.items():
        if d["etiqueta"] != POSITIVA and d["etiqueta"] not in NEGATIVAS:
            continue
        if d.get("confianza", 0) < CONF_MIN:
            continue
        if minuto not in cache:
            try:
                cache[minuto] = (json.load(open(f"{BASE}/grabaciones/{minuto}.json")), json.load(open(f"{BASE}/grabaciones/{minuto}.oido.json")))
            except Exception:
                cache[minuto] = None
        if not cache[minuto]:
            continue
        meta, oido = cache[minuto]
        tr = oido.get("trozos") or []
        if i >= len(tr):
            continue
        z = tr[i]; t = meta["inicio"] + z["ini"]
        s = lin.en(t); s.update(parecido_dueno=z.get("parecido_dueno"), huella_fiable=z.get("huella_fiable"),
                               volumen=z.get("volumen", 0), dur=z["fin"] - z["ini"])
        antes = " ".join(x.get("texto", "") for x in tr[max(0, i - 2):i])
        filas.append({"texto": z.get("texto", ""), "antes": antes, "s": s, "y": 1.0 if d["etiqueta"] == POSITIVA else 0.0,
                      "grupo": minuto.split("/")[0] + "/" + minuto.split("/")[1][:4], "etiqueta": d["etiqueta"]})
    return filas


def matriz(filas, media=None, desv=None, mc=None, dc=None):
    E = embeddings([f["texto"] or "…" for f in filas])
    C = embeddings([f["antes"] or "…" for f in filas])
    if media is None:
        media, desv = E.mean(0), E.std(0) + 1e-6
        mc, dc = C.mean(0), C.std(0) + 1e-6
    P = np.array([pistas(f["texto"], f["s"]) for f in filas])
    return np.hstack([(E - media) / desv, (C - mc) / dc * PESO_CONTEXTO, P * PESO_PISTAS]), (media, desv, mc, dc)


def entrenar():
    t0 = time.time(); filas = ejemplos(); y = np.array([f["y"] for f in filas])
    print(f"{len(filas)} frases (para Jarvis {int(y.sum())}, no {int(len(y) - y.sum())}) · reunidas en {time.time() - t0:.1f} s")
    X, norm = matriz(filas); print(f"significados calculados en {time.time() - t0:.1f} s")
    # Examen honesto: se aparta por BLOQUES de conversación (10 min), no frase a frase, para que no «copie» del vecino
    grupos = sorted({f["grupo"] for f in filas}); random.seed(7); random.shuffle(grupos)
    pliegue = {g: k % 5 for k, g in enumerate(grupos)}
    probs = np.zeros(len(y))
    for k in range(5):
        pr = np.array([pliegue[f["grupo"]] == k for f in filas])
        w, b = entrenar_lr(X[~pr], y[~pr], l2=0.05, pasos=3000, lr=0.3); probs[pr] = sigmoide(X[pr] @ w + b)
    # Umbral: que como mucho un 2 % de las frases que NO eran para Jarvis le hagan creer que sí (despertarle sin querer)
    neg = np.sort(probs[y == 0]); umbral = float(min(0.97, max(0.5, neg[int(len(neg) * 0.98)] + 1e-3)))
    def informe(u):
        tp = int(((probs >= u) & (y == 1)).sum()); fp = int(((probs >= u) & (y == 0)).sum())
        return tp / y.sum(), fp / (len(y) - y.sum()), tp, fp
    rec, fpr, tp, fp = informe(umbral)
    # comparación: lo que hay hoy (solo «Hey Jarvis» o voz abierta)
    hoy = np.array([max(f["s"]["voz_abierta"], f["s"]["hey"]) for f in filas])
    hoy_rec = float(((hoy == 1) & (y == 1)).sum() / y.sum()); hoy_fp = float(((hoy == 1) & (y == 0)).sum() / (len(y) - y.sum()))
    w, b = entrenar_lr(X, y, l2=0.05, pasos=3000, lr=0.3)
    os.makedirs(DIR, exist_ok=True)
    escapan = [filas[i]["texto"] for i in np.argsort(probs) if y[i] == 1 and probs[i] < umbral][-15:]
    falsas = [(filas[i]["texto"], filas[i]["etiqueta"]) for i in np.argsort(-probs) if y[i] == 0 and probs[i] >= umbral][:15]
    media, desv, mc, dc = norm
    ex = {"detecta_para_jarvis": round(float(rec), 3), "falsas_alarmas": round(float(fpr), 4), "aciertos": tp, "falsas": fp,
          "hoy_regla_voz_abierta_o_hey": {"detecta": round(hoy_rec, 3), "falsas_alarmas": round(hoy_fp, 4)}}
    json.dump({"w": [round(float(v), 6) for v in w], "b": float(b), "umbral": round(umbral, 3),
               "media": [round(float(v), 6) for v in media], "desv": [round(float(v), 6) for v in desv],
               "media_ctx": [round(float(v), 6) for v in mc], "desv_ctx": [round(float(v), 6) for v in dc],
               "pistas": NOMBRES_PISTAS, "peso_pistas": PESO_PISTAS, "peso_contexto": PESO_CONTEXTO,
               "ejemplos": len(y), "para_jarvis": int(y.sum()), "examen": ex, "hecho": time.strftime("%Y-%m-%d %H:%M")},
              open(MODELO, "w"))
    json.dump({"escapan": escapan, "falsas": falsas}, open(f"{DIR}/fallos-examen.json", "w"), ensure_ascii=False, indent=1)
    print(f"EXAMEN (bloques de conversación que no vio): detecta {rec:.1%} de lo que era para Jarvis ({tp}) · "
          f"falsas alarmas {fpr:.2%} ({fp}) · umbral {umbral:.2f}")
    print(f"Regla de hoy (voz abierta o «Hey Jarvis»): detecta {hoy_rec:.1%} · falsas alarmas {hoy_fp:.2%}")
    print("Se le escapan (ej.):", escapan[-8:]); print("Falsas alarmas (ej.):", falsas[:8])
    print("Pesos de las pistas:", {n: round(float(v), 2) for n, v in zip(NOMBRES_PISTAS, w[-len(NOMBRES_PISTAS):])})
    return ex


def probar(texto, voz_abierta=False, hey=False):
    d = json.load(open(MODELO))
    f = {"texto": texto, "antes": "", "s": {"voz_abierta": float(voz_abierta), "jarvis_hablando": 0.0, "jarvis_reciente": 0.0,
                                            "hey": float(hey), "parecido_dueno": 0.85, "huella_fiable": True, "volumen": 0.1,
                                            "dur": max(0.6, len(texto.split()) * 0.35)}}
    X, _ = matriz([f], np.array(d["media"]), np.array(d["desv"]), np.array(d["media_ctx"]), np.array(d["desv_ctx"]))
    p = float(sigmoide(X[0] @ np.array(d["w"]) + d["b"]))
    return p, p >= d["umbral"]


if __name__ == "__main__":
    if sys.argv[1:2] == ["entrenar"]:
        entrenar()
    elif sys.argv[1:2] == ["probar"]:
        p, si = probar(sys.argv[2], "--voz-abierta" in sys.argv, "--hey" in sys.argv)
        print(f"{p:.2f} → {'PARA JARVIS' if si else 'no'}")
    else:
        print(__doc__)


_modelo = None


def probabilidades(filas):
    """filas = [{"texto", "antes", "s": situación}] → probabilidad de «para Jarvis» de cada una (modelo fijo)."""
    global _modelo
    if _modelo is None or _modelo[0] != os.path.getmtime(MODELO):
        d = json.load(open(MODELO)); _modelo = (os.path.getmtime(MODELO), d)
    d = _modelo[1]
    X, _ = matriz(filas, np.array(d["media"]), np.array(d["desv"]), np.array(d["media_ctx"]), np.array(d["desv_ctx"]))
    return sigmoide(X @ np.array(d["w"]) + d["b"]), d["umbral"]
