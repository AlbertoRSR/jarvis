"""Prepara los ejemplos para la IA de despedidas: Sonnet genera frases (y etiqueta las reales de Tony).
Salida: ~/proyectos/oido/despedidas/ejemplos.jsonl  {texto, despedida (bool), fuente}"""
import json, os
import anthropic

BASE = os.path.expanduser("~/proyectos/oido/despedidas")
def clave():
    for l in open(os.path.expanduser("~/.hermes/.env")):
        if l.startswith("ANTHROPIC_API_KEY="):
            return l.split("=", 1)[1].strip().strip('"').strip("'")
cliente = anthropic.Anthropic(api_key=clave())
CONTEXTO = ("Tony (España, 20 años, habla informal) habla por voz con Jarvis, su asistente. Queremos que la app cuelgue sola "
            "cuando Tony da por terminada la conversación. Una frase es DESPEDIDA si con ella Tony cierra la conversación "
            "(«bueno, me voy», «vale, chao», «hasta luego Jarvis», «gracias, eso es todo», «ya está, venga», «nada más, gracias», "
            "«me piro», «luego hablamos», «buenas noches Jarvis»). NO es despedida si sigue pidiendo o preguntando algo, aunque "
            "use esas palabras («¿cómo se dice adiós en inglés?», «dile adiós a mi madre de mi parte», «hasta luego no, espera», "
            "«me voy a duchar, recuérdamelo en diez minutos», «gracias, ¿y mañana qué tiempo hace?», «vale, y ahora pon música»), "
            "ni si solo confirma («vale», «sí», «perfecto», «genial»).")

def pedir(instruccion, esquema):
    r = cliente.messages.create(model="claude-sonnet-5-6", max_tokens=16000, system=CONTEXTO,
                                output_config={"effort": "low", "format": {"type": "json_schema", "schema": esquema}},
                                messages=[{"role": "user", "content": instruccion}])
    u = r.usage
    print(f"  tokens: entrada {u.input_tokens}, salida {u.output_tokens} · coste ≈ {(u.input_tokens * 2 + u.output_tokens * 10) / 1e6:.3f} $")
    return json.loads(next(b.text for b in r.content if b.type == "text"))

lista = {"type": "array", "items": {"type": "string"}}
print("1) frases generadas")
g = pedir("Escribe 200 frases DESPEDIDA y 300 frases que NO lo son (de ellas, al menos 90 trampas: con palabras de despedida "
          "pero que no cierran la conversación, y 60 confirmaciones o agradecimientos a mitad de conversación). Español de España, "
          "como habla Tony: informal, con muletillas («bueno», «vale», «pues nada», «venga»), a veces mal transcritas por el "
          "reconocedor de voz (sin tildes, palabras partidas). Variadas, sin repetir.",
          {"type": "object", "additionalProperties": False, "required": ["despedidas", "no_despedidas"],
           "properties": {"despedidas": lista, "no_despedidas": lista}})
reales = json.load(open(f"{BASE}/frases-reales.json"))["reales"]
print("2) tus frases reales etiquetadas")
e = pedir("Etiqueta cada una de estas frases reales de Tony: ¿es DESPEDIDA? Devuelve los índices de las que sí.\n\n"
          + "\n".join(f"{i}: {t}" for i, t in enumerate(reales)),
          {"type": "object", "additionalProperties": False, "required": ["despedidas"],
           "properties": {"despedidas": {"type": "array", "items": {"type": "integer"}}}})
si = set(e["despedidas"])
filas = ([{"texto": t, "despedida": True, "fuente": "sonnet"} for t in g["despedidas"]]
         + [{"texto": t, "despedida": False, "fuente": "sonnet"} for t in g["no_despedidas"]]
         + [{"texto": t, "despedida": i in si, "fuente": "real"} for i, t in enumerate(reales)])
with open(f"{BASE}/ejemplos.jsonl", "w") as f:
    for x in filas:
        f.write(json.dumps(x, ensure_ascii=False) + "\n")
print(f"guardados {len(filas)} ejemplos: {sum(x['despedida'] for x in filas)} despedidas, {sum(not x['despedida'] for x in filas)} no")
print("muestra despedidas:", g["despedidas"][:6]); print("muestra trampas:", g["no_despedidas"][:6])
print("reales que son despedida:", [reales[i] for i in sorted(si)][:12])
