"""IA de despedidas: ¿Tony está dando por terminada la conversación con Jarvis?

Dos piezas:
1) Embeddings (modelo ya entrenado, MiniLM multilingüe, ONNX cuantizado): cada frase → 384 números según su SIGNIFICADO.
2) Juez (lo entrenamos nosotros): regresión logística sobre esos 384 números → probabilidad de despedida. Sus pesos se
   guardan en un archivo y ya no cambian hasta el siguiente entrenamiento («valores fijos»).

Uso:
  despedida.py entrenar        entrena con ~/proyectos/oido/despedidas/ejemplos.jsonl y guarda modelo.json
  despedida.py probar "frase"  dice la probabilidad
  despedida.py servidor        lee frases (una por línea, JSON {"texto"}) y contesta JSON (lo usa el puente de la app)
"""
import json, os, random, re, sys, time, unicodedata
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer

M = os.path.expanduser("~/.local/share/oido/modelos/minilm")
BASE = os.path.expanduser("~/proyectos/oido/despedidas")
MODELO = f"{BASE}/modelo.json"
REGISTRO = f"{BASE}/registro.jsonl"  # cada frase que juzga en uso real (para repasar y reentrenar)

_tok = _ses = None


def embeddings(frases):
    global _tok, _ses
    if _ses is None:
        _tok = Tokenizer.from_file(f"{M}/tokenizer.json"); _tok.enable_padding(); _tok.enable_truncation(64)
        o = ort.SessionOptions(); o.intra_op_num_threads = 2
        _ses = ort.InferenceSession(f"{M}/model_qint8_avx512_vnni.onnx", o, providers=["CPUExecutionProvider"])
    out = []
    for i in range(0, len(frases), 64):
        enc = _tok.encode_batch(frases[i:i + 64])
        ids = np.array([e.ids for e in enc], dtype=np.int64); m = np.array([e.attention_mask for e in enc], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": m}
        if "token_type_ids" in [x.name for x in _ses.get_inputs()]:
            feed["token_type_ids"] = np.zeros_like(ids)
        h = _ses.run(None, feed)[0]
        v = (h * m[..., None]).sum(1) / m.sum(1, keepdims=True)  # media de las palabras = la frase
        out.append(v / np.linalg.norm(v, axis=1, keepdims=True))
    return np.vstack(out)


# Pistas sencillas que el significado solo no distingue bien (las trampas): ¿pregunta?, ¿pide algo?, ¿TERMINA con una
# fórmula de despedida?, ¿la tiene en algún sitio?, largo. Con ellas el juez pasa del 54 % al 71 % de despedidas detectadas
# con menos de un 1 % de cuelgues sin querer (prueba del 4/12).
PIDE = set("pon ponme dime dile recuerda recuerdame recordar busca buscame abre abreme manda mandame envia enviame haz hazme mira "
           "apunta llama escribe pregunta preguntale cuentame explica explicame lee leeme sube baja quita cambia necesito quiero "
           "puedes podrias".split())
DESP = ["adios", "chao", "chau", "hasta luego", "hasta manana", "hasta pronto", "buenas noches", "nos vemos", "me voy", "me piro",
        "luego hablamos", "eso es todo", "nada mas", "hasta otra", "bye"]
# 19/12: quitado «ya esta» de DESP: Tony lo dice sobre todo como «ya está hecho» (colgaba sin querer)
PESO_PISTAS = 6.0


def _palabras(t):
    return re.sub(r"[^a-z0-9ñ ?¿]", " ", unicodedata.normalize("NFD", t.lower()).encode("ascii", "ignore").decode()).split()


def pistas(t):
    w = _palabras(t); s = " ".join(w); fin = " ".join(w[-4:])
    preg = 1.0 if ("?" in t or "¿" in t or (w and w[0] in ("como", "que", "cuando", "donde", "cual", "quien", "cuanto", "por"))) else 0.0
    return [preg, 1.0 if any(x in PIDE for x in w) else 0.0, 1.0 if any(p in fin for p in DESP) else 0.0,
            1.0 if any(p in s for p in DESP) else 0.0, min(len(w), 30) / 10]


def sigmoide(z):
    return 1 / (1 + np.exp(-z))


def entrenar_lr(X, y, l2=0.3, pasos=4000, lr=0.3):
    """Regresión logística a mano: ajusta w y b para que sigmoide(X·w+b) se parezca a y. Pesos de clase equilibrados."""
    w, b = np.zeros(X.shape[1]), 0.0
    peso = np.where(y == 1, len(y) / (2 * y.sum()), len(y) / (2 * (len(y) - y.sum())))
    for _ in range(pasos):
        p = sigmoide(X @ w + b); g = (p - y) * peso
        w -= lr * (X.T @ g / len(y) + l2 * w); b -= lr * g.mean()
    return w, b


def entrenar():
    filas = [json.loads(l) for l in open(f"{BASE}/ejemplos.jsonl")]
    textos = [f["texto"] for f in filas]; y = np.array([1.0 if f["despedida"] else 0.0 for f in filas])
    t = time.time(); E = embeddings(textos); print(f"embeddings de {len(textos)} frases en {time.time() - t:.1f} s")
    # Normalizar cada dimensión (centrar y escalar): sin esto los números son tan pequeños que el juez apenas se atreve
    media, desv = E.mean(0), E.std(0) + 1e-6
    X = np.hstack([(E - media) / desv, np.array([pistas(t) for t in textos]) * PESO_PISTAS])
    # Examen: 5 vueltas, cada vez se aparta un 20 % que el juez no ve al entrenar
    idx = list(range(len(y))); random.seed(7); random.shuffle(idx)
    probs = np.zeros(len(y))
    for k in range(5):
        prueba = idx[k::5]; ent = [i for i in idx if i not in set(prueba)]
        w, b = entrenar_lr(X[ent], y[ent]); probs[prueba] = sigmoide(X[prueba] @ w + b)
    # Umbral: el más bajo con el que como mucho un 1 % de las frases que NO son despedida habría colgado (colgar sin querer es lo peor)
    neg = np.sort(probs[y == 0])
    umbral = min(0.97, max(0.6, float(neg[int(len(neg) * 0.99)]) + 0.001)) if len(neg) else 0.8
    acierto = float(((probs >= umbral) == (y == 1)).mean())
    pierde = [textos[i] for i in range(len(y)) if y[i] == 1 and probs[i] < umbral]
    falsas = [textos[i] for i in range(len(y)) if y[i] == 0 and probs[i] >= umbral]
    w, b = entrenar_lr(X, y)  # el definitivo, con todos los ejemplos
    os.makedirs(BASE, exist_ok=True)
    json.dump({"w": [round(float(v), 6) for v in w], "b": float(b), "umbral": round(umbral, 3),
               "media": [round(float(v), 6) for v in media], "desv": [round(float(v), 6) for v in desv], "ejemplos": len(y),
               "despedidas": int(y.sum()), "examen": {"acierto": round(acierto, 3), "despedidas_no_detectadas": len(pierde),
                                                       "cuelgues_sin_querer": len(falsas)}, "hecho": time.strftime("%Y-%m-%d %H:%M")},
              open(MODELO, "w"))
    print(f"examen (frases que no vio): acierto {acierto:.1%} · umbral {umbral:.2f} · despedidas que se le escapan {len(pierde)} · "
          f"cuelgues sin querer {len(falsas)}")
    print("se le escapan (ejemplos):", pierde[:10])
    return acierto


_m = None


def probabilidad(texto):
    global _m
    if _m is None:
        d = json.load(open(MODELO)); _m = (np.array(d["w"]), d["b"], d["umbral"], np.array(d["media"]), np.array(d["desv"]))
    w, b, u, media, desv = _m
    # 19/12: el adiós suele ir al FINAL de una frase más larga («…vale, es ese. Adiós.») y la frase entera lo diluía.
    # Se juzga la frase entera y su último trozo (tras el último punto, signo o coma) y vale la nota más alta.
    trozos = [x.strip() for x in re.split(r"(?<=[.!?…])\s+|,\s*", texto) if x.strip()]
    frases = [texto] + (trozos[-1:] if len(trozos) > 1 else [])
    E = embeddings(frases)
    p = max(float(sigmoide(np.concatenate([(E[i] - media) / desv, np.array(pistas(f)) * PESO_PISTAS]) @ w + b))
            for i, f in enumerate(frases))
    return p, u


def main(a):
    if a[:1] == ["entrenar"]:
        entrenar()
    elif a[:1] == ["probar"]:
        for t in a[1:]:
            p, u = probabilidad(t); print(f"{p:.2f} {'DESPEDIDA' if p >= u else 'no'}  «{t}»")
    elif a[:1] == ["servidor"]:
        for linea in sys.stdin:
            try:
                t = str(json.loads(linea).get("texto", ""))[:300]
                p, u = probabilidad(t)
                r = {"p": round(p, 3), "despedida": p >= u}
                with open(REGISTRO, "a") as f:
                    f.write(json.dumps({"t": time.time(), "texto": t, **r}, ensure_ascii=False) + "\n")
            except Exception as e:  # noqa: BLE001
                r = {"error": str(e)[:200]}
            print(json.dumps(r), flush=True)
    else:
        print(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
