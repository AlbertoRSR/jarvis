"""Mide la velocidad de las tres IAs del oído en la CPU con un archivo de audio."""
import sys, time, os
import numpy as np, soundfile as sf, sherpa_onnx
from faster_whisper import WhisperModel
M = os.path.expanduser("~/.local/share/oido/modelos")
audio, sr = sf.read(sys.argv[1], dtype="float32"); assert sr == 16000
dur = len(audio) / sr
print(f"audio: {dur:.1f} s")

# 1) ¿Alguien habla? (Silero VAD)
cfg = sherpa_onnx.VadModelConfig(); cfg.silero_vad.model = f"{M}/silero_vad.onnx"; cfg.sample_rate = 16000
vad = sherpa_onnx.VoiceActivityDetector(cfg, buffer_size_in_seconds=120)
t = time.time(); trozos = []
for i in range(0, len(audio), 512):
    vad.accept_waveform(audio[i:i + 512])
    while not vad.empty():
        trozos.append((vad.front.start / sr, len(vad.front.samples) / sr)); vad.pop()
vad.flush()
while not vad.empty(): trozos.append((vad.front.start / sr, len(vad.front.samples) / sr)); vad.pop()
tv = time.time() - t
print(f"1) detector de voz: {len(trozos)} trozos con voz, {sum(d for _, d in trozos):.1f} s de voz · tardó {tv:.2f} s ({dur/tv:.0f}x más rápido que tiempo real)")

# 2) ¿Quién lo dice? (huella de voz)
ex = sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=f"{M}/wespeaker_en_voxceleb_resnet34_LM.onnx", num_threads=4))
t = time.time()
s = ex.create_stream(); s.accept_waveform(16000, audio[:int(3 * sr)]); s.input_finished()
huella = np.array(ex.compute(s))
print(f"2) huella de voz: {huella.size} números por voz · 3 s de audio en {time.time()-t:.2f} s")

# 3) ¿Qué ha dicho? (Whisper)
m = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8", cpu_threads=int(sys.argv[2]) if len(sys.argv) > 2 else 8,
                 download_root=None)
t = time.time()
segs, info = m.transcribe(audio, language="es", vad_filter=False, beam_size=1)
texto = " ".join(x.text.strip() for x in segs)
tw = time.time() - t
print(f"3) voz a texto: {dur/tw:.1f}x más rápido que tiempo real ({tw:.1f} s para {dur:.0f} s) · «{texto[:90]}…»")
