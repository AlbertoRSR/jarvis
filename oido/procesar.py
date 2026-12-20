"""Pasa grabaciones por las tres IAs ya hechas del oído de Jarvis:
1) ¿alguien habla? (Silero VAD) → frases con voz
2) ¿qué ha dicho? (Whisper large-v3-turbo) → frases cercanas en grupos (< 30 s) que van en tanda, con la hora
   de cada palabra; luego cada palabra vuelve a su frase (con contexto Whisper se equivoca menos)
3) ¿quién lo dice? (WeSpeaker) → huella de 256 números de cada frase y parecido con la de Tony
Uso: procesar.py [--rehacer] archivo.webm ...  → escribe archivo.oido.json al lado.
Sin --rehacer se salta las grabaciones ya procesadas."""
import json, os, subprocess, sys, time, zlib
import numpy as np, sherpa_onnx
from faster_whisper import BatchedInferencePipeline, WhisperModel

M = os.path.expanduser("~/.local/share/oido/modelos")
REF = os.path.expanduser("~/proyectos/oido/huellas/dueno.npy")  # huella de referencia (huella.py)
SR = 16000
UNIR_S = 3.0          # frases separadas por menos de 3 s van juntas a Whisper (así tiene contexto)
GRUPO_MAX_S = 25.0    # pero cada grupo dura menos de 30 s (Whisper escucha en ventanas de 30 s)
HUELLA_MIN_S = 1.0    # con menos de 1 s de voz la huella no es fiable


def leer_audio(ruta):
    """ffmpeg convierte cualquier audio a 16 kHz, un canal, números de -1 a 1."""
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", ruta, "-ar", str(SR), "-ac", "1", "-f", "f32le", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def trozos_con_voz(audio):
    cfg = sherpa_onnx.VadModelConfig()
    cfg.silero_vad.model = f"{M}/silero_vad.onnx"
    cfg.silero_vad.min_silence_duration = 0.4   # 0,4 s de silencio corta la frase
    cfg.silero_vad.min_speech_duration = 0.25
    cfg.sample_rate = SR
    vad = sherpa_onnx.VoiceActivityDetector(cfg, buffer_size_in_seconds=180)
    out = []
    def vaciar():
        while not vad.empty():
            out.append((vad.front.start, np.array(vad.front.samples, dtype=np.float32))); vad.pop()
    for i in range(0, len(audio), 512):
        vad.accept_waveform(audio[i:i + 512]); vaciar()
    vad.flush(); vaciar()
    return out


def en_bucle(texto):
    """Whisper a veces repite lo mismo sin fin. Un texto repetido se comprime muchísimo (como hace Whisper)."""
    t = texto.encode()
    return len(t) > 20 and len(t) / len(zlib.compress(t)) > 2.0


class Oido:
    def __init__(self):
        self.ex = sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(
            model=f"{M}/wespeaker_en_voxceleb_resnet34_LM.onnx", num_threads=4))
        self.modelo = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8", cpu_threads=8)
        self.whisper = BatchedInferencePipeline(self.modelo)  # en tanda: rápido
        self.ref = np.load(REF) if os.path.exists(REF) else None

    def huella(self, wav):
        s = self.ex.create_stream(); s.accept_waveform(SR, wav); s.input_finished()
        h = np.array(self.ex.compute(s)); return h / (np.linalg.norm(h) + 1e-9)

    def procesar(self, ruta):
        t0 = time.time()
        audio = leer_audio(ruta)
        trozos = trozos_con_voz(audio)
        tramos = [(ini / SR, (ini + len(wav)) / SR) for ini, wav in trozos]
        # Grupos de frases cercanas: cada grupo es un recorte del audio original (< 30 s) y van todos en tanda.
        grupos = []
        for a, b in tramos:
            if grupos and a - grupos[-1]["end"] < UNIR_S and b - grupos[-1]["start"] <= GRUPO_MAX_S:
                grupos[-1]["end"] = b
            else:
                grupos.append({"start": a, "end": b})
        palabras = []
        if grupos:
            segs, _ = self.whisper.transcribe(audio, language="es", beam_size=5, word_timestamps=True,
                                              clip_timestamps=grupos, batch_size=8, condition_on_previous_text=False)
            palabras = [w for s in segs for w in (s.words or [])]
        # Cada palabra va a la frase más cercana a su centro (0 si cae dentro).
        reparto = [[] for _ in tramos]
        sueltas = []
        for w in palabras:
            c = (w.start + w.end) / 2
            dist = [0 if a <= c <= b else min(abs(c - a), abs(c - b)) for a, b in tramos]
            i = int(np.argmin(dist))
            (reparto[i] if dist[i] <= UNIR_S else sueltas).append(w)
        res = []
        for (ini, wav), (a, b), mias in zip(trozos, tramos, reparto):
            texto = "".join(w.word for w in mias).strip()
            otra_vez = False
            if b - a >= 1.0 and (not texto or en_bucle(texto)):
                # Segunda oportunidad: esta frase sola, con el modo normal (reintenta si detecta un bucle).
                segs, _ = self.modelo.transcribe(wav, language="es", beam_size=5, word_timestamps=True,
                                                 condition_on_previous_text=False)
                mias = [w for s in segs for w in (s.words or [])]
                texto = "".join(w.word for w in mias).strip(); otra_vez = True
            volumen = float(np.sqrt(np.mean(wav ** 2)))
            seguridad = float(np.mean([w.probability for w in mias])) if mias else 0.0
            h = self.huella(wav)
            fiable = b - a >= HUELLA_MIN_S
            dueno = float(h @ self.ref) if self.ref is not None else None
            # Sospecha (posible invento de Whisper o ruido): sin palabras, muy flojo, o voz que no es de Tony.
            sospecha = not mias or volumen < 0.025 or (fiable and dueno is not None and dueno < 0.5)
            res.append({"ini": round(a, 2), "fin": round(b, 2), "texto": texto, "volumen": round(volumen, 4),
                        "seguridad": round(seguridad, 3), "huella_fiable": fiable, "segunda_oportunidad": otra_vez,
                        "parecido_dueno": None if dueno is None else round(dueno, 3), "sospechoso": sospecha,
                        "huella": [round(float(x), 4) for x in h]})
        sueltas = [w.word.strip() for w in sueltas]
        salida = ruta.rsplit(".", 1)[0] + ".oido.json"
        json.dump({"audio_s": round(len(audio) / SR, 1), "tardo_s": round(time.time() - t0, 1), "trozos": res,
                   "palabras_fuera_de_frase": sueltas}, open(salida, "w"), ensure_ascii=False)
        return res, time.time() - t0, sueltas


def main(args):
    rehacer = "--rehacer" in args
    rutas = [r for r in args if not r.startswith("--")]
    pendientes = [r for r in rutas if rehacer or not os.path.exists(r.rsplit(".", 1)[0] + ".oido.json")]
    if not pendientes:
        print("nada nuevo"); return
    oido = Oido()
    for ruta in pendientes:
        res, tardo, sueltas = oido.procesar(ruta)
        print(f"== {os.path.basename(ruta)} · {len(res)} frases · {tardo:.1f} s")
        for r in res:
            quien = "" if r["parecido_dueno"] is None else f" · Tony {r['parecido_dueno']:.2f}{'' if r['huella_fiable'] else '?'}"
            print(f"  {'↻' if r['segunda_oportunidad'] else ' '}{r['ini']:5.1f}-{r['fin']:5.1f} s  vol {r['volumen']:.3f}{quien}{'  ⚠ SOSPECHOSO' if r['sospechoso'] else ''}  «{r['texto']}»")
        if sueltas:
            print(f"  (palabras fuera de frase: {' '.join(sueltas)})")


if __name__ == "__main__":
    main(sys.argv[1:])
