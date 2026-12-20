"""Crea (o rehace) la huella de referencia de Tony: la media de las huellas de sus frases.
1) Junta las huellas de todas las grabaciones procesadas (*.oido.json), solo frases claras (≥1,5 s y volumen normal).
2) Media inicial → quita las que se parecen poco (<0,6: otra voz o ruido) → media otra vez.
Guarda ~/proyectos/oido/huellas/dueno.npy. Uso: huella.py"""
import glob, json, os
import numpy as np
BASE = os.path.expanduser("~/proyectos/oido")
H = []
for f in sorted(glob.glob(f"{BASE}/grabaciones/*/*.oido.json")):
    for t in json.load(open(f))["trozos"]:
        if t["fin"] - t["ini"] >= 1.5 and t.get("volumen", 1) >= 0.025:
            H.append(t["huella"])
H = np.array(H)
print(f"frases claras: {len(H)}")
ref = H.mean(0); ref /= np.linalg.norm(ref)
sim = H @ ref
buenas = H[sim >= 0.6]
print(f"parecido con la media: mín {sim.min():.2f} · media {sim.mean():.2f} · quito {len(H) - len(buenas)} que no parecen tuyas")
ref = buenas.mean(0); ref /= np.linalg.norm(ref)
os.makedirs(f"{BASE}/huellas", mode=0o700, exist_ok=True)
np.save(f"{BASE}/huellas/dueno.npy", ref)
print(f"huella de referencia guardada con {len(buenas)} frases · parecido de tus frases con ella: {np.mean(buenas @ ref):.2f}")
