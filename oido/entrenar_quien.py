"""¿Es la voz de Tony? Clasificador sobre la huella de voz (19/12/2026).

La referencia anterior (media de todas las grabaciones, huellas/dueno.npy) no separaba: reconocía a Tony en el 88 % y
daba por suyas el 54 % de las frases de vídeos. Aquí se entrena una regresión logística sobre la huella (256 números de
WeSpeaker) con lo que ya etiquetó el maestro: «para_jarvis» (Tony seguro) frente a «no_es_dueno» (vídeos, amigos por
Discord, otra gente). Se mide con validación cruzada por días y se guarda en ~/proyectos/oido/huellas/quien.json.
Uso: entrenar_quien.py   (volver a ejecutarlo cuando haya más etiquetas; el juez en directo lo recarga al reiniciarse)."""
import glob, json, os, time
import numpy as np
from numpy.linalg import solve

BASE = os.path.expanduser("~/proyectos/oido")
SALIDA = f"{BASE}/huellas/quien.json"
MIN_S = 1.5


def datos():
    lab = {}
    for f in sorted(glob.glob(f"{BASE}/etiquetas/2026-*.jsonl")) + sorted(glob.glob(f"{BASE}/etiquetas/2027-*.jsonl")):
        for l in open(f):
            try:
                d = json.loads(l)
            except ValueError:
                continue
            if d.get("maestro") != "local" and d.get("etiqueta") in ("para_jarvis", "no_es_dueno"):
                lab[(d["minuto"], d["i"])] = d["etiqueta"] == "para_jarvis"
    X, Y, D, cache = [], [], [], {}
    for (minuto, i), y in lab.items():
        if minuto not in cache:
            try:
                cache[minuto] = json.load(open(f"{BASE}/grabaciones/{minuto}.oido.json"))["trozos"]
            except (OSError, ValueError, KeyError):
                cache[minuto] = None
        tz = cache[minuto]
        if not tz or i >= len(tz):
            continue
        t = tz[i]
        if "huella" in t and t["fin"] - t["ini"] >= MIN_S and t.get("volumen", 1) >= 0.02:
            X.append(t["huella"]); Y.append(y); D.append(minuto[:10])
    # correcciones seguras hechas a mano (frases que sabemos de quién son): huellas/quien-extra.jsonl {"huella": [...], "dueno": true|false, "dia": "AAAA-MM-DD"}
    try:
        for l in open(f"{BASE}/huellas/quien-extra.jsonl"):
            d = json.loads(l); X.append(d["huella"]); Y.append(bool(d["dueno"])); D.append(d.get("dia", "extra"))
    except (OSError, ValueError):
        pass
    X = np.array(X, dtype=np.float64); X /= np.linalg.norm(X, axis=1, keepdims=True)
    return X, np.array(Y, dtype=bool), np.array(D)


def logreg(A, y, l2=5.0, it=25):
    A1 = np.hstack([A, np.ones((len(A), 1))]); w = np.zeros(A1.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-A1 @ w)); g = A1.T @ (p - y) + l2 * np.r_[w[:-1], 0]
        H = (A1 * (p * (1 - p))[:, None]).T @ A1 + l2 * np.eye(A1.shape[1]); w -= solve(H, g)
    return w


def main():
    X, Y, D = datos()
    X1 = np.hstack([X, np.ones((len(X), 1))]); S = np.full(len(X), np.nan)
    for dia in sorted(set(D)):
        a, b = D != dia, D == dia
        if Y[a].sum() >= 20 and (~Y[a]).sum() >= 20:
            S[b] = X1[b] @ logreg(X[a], Y[a].astype(float))
    ok = ~np.isnan(S); p = 1 / (1 + np.exp(-S[ok])); y = Y[ok]
    print(f"{int(Y.sum())} frases de Tony, {int((~Y).sum())} de otras voces, {len(set(D))} días")
    tabla = {}
    for u in (0.2, 0.3, 0.4, 0.5, 0.6):
        tabla[u] = (float(np.mean(p[y] >= u)), float(np.mean(p[~y] >= u)))
        print(f"  corte {u}: reconoce a Tony {tabla[u][0]:.1%} · da por suya una voz ajena {tabla[u][1]:.1%}")
    w = logreg(X, Y.astype(float))
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    json.dump({"w": [round(float(v), 5) for v in w], "min_s": MIN_S, "fecha": time.strftime("%Y-%m-%d %H:%M"),
               "n_dueno": int(Y.sum()), "n_otros": int((~Y).sum()), "validacion": {str(k): v for k, v in tabla.items()}}, open(SALIDA, "w"))
    print("guardado en", SALIDA)


if __name__ == "__main__":
    main()
