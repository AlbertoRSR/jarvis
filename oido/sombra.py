"""Juez del oído en MODO SOMBRA (7/12, aprobado por Tony): según llegan los minutos grabados por la app, los pasa por
las tres IAs (procesar.py) y por el juez, y APUNTA lo que el juez habría hecho. No actúa: no abre ni cierra la voz.
Apunta en ~/proyectos/oido/juez/sombra.jsonl. Así, al etiquetar por la noche, ya no hay que procesar esos minutos."""
import glob, json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import juez  # noqa: E402

BASE = os.path.expanduser("~/proyectos/oido")
SALIDA = f"{BASE}/juez/sombra.jsonl"
VENTANA_S = 20 * 60   # solo minutos recientes (lo antiguo lo hace la noche)


class LineaReciente(juez.Linea):
    def __init__(self):  # como juez.Linea, pero solo con las últimas 2 horas (rápido)
        ev = []; self.anclas = []
        for f in sorted(glob.glob(f"{BASE}/grabaciones/*/*[0-9].json"))[-150:]:
            try:
                d = json.load(open(f))
            except Exception:
                continue
            self.anclas.append((d["inicio"], bool((d.get("estado") or {}).get("voz_abierta"))))
            ev += [(e["t"], e["ev"]) for e in d.get("eventos", [])]
        ev.sort(); self.anclas.sort()
        self.t = [x[0] for x in ev]; self.e = [x[1] for x in ev]; self.ta = [a[0] for a in self.anclas]


def pendientes():
    out = []
    for meta in sorted(glob.glob(f"{BASE}/grabaciones/*/*[0-9].json"))[-40:]:
        base = meta[:-5]
        if os.path.exists(base + ".oido.json") or not os.path.exists(base + ".webm"):
            continue
        try:
            d = json.load(open(meta))
        except Exception:
            continue
        if time.time() - d.get("fin", 0) < VENTANA_S:
            out.append((base, d))
    return out


def main():
    import procesar
    oido = None
    while True:
        try:
            nuevas = pendientes()
            if nuevas and oido is None:
                oido = procesar.Oido()
            for base, meta in nuevas:
                trozos, tardo, _ = oido.procesar(base + ".webm")
                if not trozos:
                    continue
                lin = LineaReciente(); filas = []
                for i, z in enumerate(trozos):
                    t = meta["inicio"] + z["ini"]; s = lin.en(t)
                    s.update(parecido_dueno=z.get("parecido_dueno"), huella_fiable=z.get("huella_fiable"),
                             volumen=z.get("volumen", 0), dur=z["fin"] - z["ini"])
                    filas.append({"texto": z.get("texto", ""), "antes": " ".join(x.get("texto", "") for x in trozos[max(0, i - 2):i]), "s": s, "t": t})
                ps, umbral = juez.probabilidades(filas)
                with open(SALIDA, "a") as f:
                    for i, (fi, p) in enumerate(zip(filas, ps)):
                        f.write(json.dumps({"minuto": base.split("grabaciones/")[1], "i": i, "hora": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(fi["t"])),
                                            "texto": fi["texto"], "prob": round(float(p), 3), "juez": "para_jarvis" if p >= umbral else "no",
                                            "app": {"voz_abierta": fi["s"]["voz_abierta"], "hey": fi["s"]["hey"]}, "tardo_s": round(tardo, 1)}, ensure_ascii=False) + "\n")
        except Exception as e:
            print(time.strftime("%H:%M:%S"), "error:", repr(e)[:300], flush=True)
        time.sleep(20)


if __name__ == "__main__":
    main()
