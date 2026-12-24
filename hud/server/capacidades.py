"""«Qué sé hacer» (HUD 0.9.18): la chuleta de Jarvis, generada de las MISMAS definiciones de sus herramientas.

Lee (sin ejecutarlos) los complementos de Hermes: la descripción de cada herramienta (SCHEMA) y sus frases de ejemplo
(EJEMPLOS), más las skills propias de Jarvis. Si se añade una acción o una skill, aparece sola: nunca se queda desfasada.
"""
import ast, re, time
from pathlib import Path

H = Path.home()
_B = H / (".jarvis" if (H / ".jarvis/modo-claude").exists() else ".hermes")
PLUGINS = _B / "plugins"
SKILLS = H / "jarvis-casa/.claude/skills" if (H / ".jarvis/modo-claude").exists() else H / ".hermes" / "skills"

# Grupos de la pestaña: (título, complemento, nombre de la herramienta)
GRUPOS_HERRAMIENTAS = [
    ("Tu PC", "pc-control"),
    ("Rutinas que me enseñas", "rutinas"),
    ("Tus chats de Claude Code", "sesiones-claude"),
    ("Mapa de documentos", "mapa-documentos"),
    ("Tu oficina", "oficina"),
]
# Lo que no es una herramienta propia sino una skill o una capacidad de Hermes: con sus frases de ejemplo.
OTRAS = [
    ("Correo, agenda y recordatorios", [
        ("Correo", "Leo, resumo y busco en las cuentas que conectes; te preparo respuestas y solo envío si me dices que sí.",
         ["¿Tengo correos importantes?", "¿Ha contestado Ana?"]),
        ("Agenda", "Miro y apunto cosas en tu Google Calendar.", ["¿Qué tengo mañana?", "Apúntame dentista el jueves a las 5"]),
        ("Recordatorios y tareas para luego", "Apunto lo que haya que hacer más tarde y te aviso por Telegram a su hora.",
         ["Recuérdame mañana a las 10 lo del club", "Avísame cuando conteste el profesor"]),
        ("Resumen de la mañana", "Cada mañana te mando correo, agenda y noticias.", ["Ponme al día"]),
    ]),
    ("Pensar, buscar y encargar", [
        ("Preguntas y búsquedas", "Busco en internet y te digo la fuente.", ["¿Qué tiempo hará mañana en Madrid?", "¿SpaceX cotiza en bolsa?"]),
        ("Tu equipo de especialistas", "Encargos grandes al CEO y su equipo (investigar, programar, diseñar, legal, marketing).",
         ["Encarga al equipo un estudio de mercado para mi tienda"]),
        ("Trabajo fino", "Revisar un documento tuyo, escribir algo importante: lo hace mi becario con calma.", ["Revísame este trabajo"]),
        ("Resúmenes de YouTube", "Un PDF con el resumen de un vídeo o una lista entera (te digo el coste antes).", ["Resúmeme este vídeo"]),
        ("Mercados", "Te explico las ideas del informe diario del economista.", ["Más de NVDA", "¿Cómo van las ideas?"]),
    ]),
    ("Memoria", [
        ("Me acuerdo de lo que hablamos", "Por voz y por Telegram soy el mismo, y busco en todo lo que hemos hablado.",
         ["¿Te acuerdas de qué plantas tengo?", "¿Qué te dije ayer del proyecto de robótica?"]),
    ]),
]

if (H / ".jarvis/modo-claude").exists():   # con la suscripción de Claude: lo que hay de verdad en ese modo
    OTRAS = [
        ("Correo, agenda y recordatorios", [
            ("Correo", "Leo, resumo y busco en el correo que conectes; te preparo respuestas y solo envío si me dices que sí.", ["Conecta mi correo", "¿Tengo correos importantes?"]),
            ("Agenda", "Miro y apunto cosas en tu calendario.", ["Conecta mi calendario", "¿Qué tengo mañana?"]),
            ("Recordatorios", "Te aviso por Telegram a la hora que me digas, una vez o cada semana.", ["Recuérdame mañana a las 10 llamar al gestor", "Avísame cada lunes a las 9 de los pedidos"])]),
        ("Agentes que trabajan para ti", [
            ("Crear una IA para un trabajo", "Me cuentas el trabajo, te digo lo más sencillo que sirve y lo monto si te parece bien.", ["Quiero una IA que me lleve las facturas"]),
            ("El Programador", "Arregla, cambia y mejora este Jarvis, siempre con tu sí.", ["Crea el programador", "Dile al programador que no me llega el aviso de la mañana"]),
            ("Tus chats de Claude Code", "Leo lo último que han dicho y les escribo de tu parte.", ["¿Qué ha dicho el programador?"])]),
        ("Pensar y buscar", [
            ("Preguntas y búsquedas", "Busco en internet y te digo la fuente.", ["¿Qué tiempo hará mañana en Zaragoza?"]),
            ("Tus documentos", "Los encuentro y te los enseño en el mapa.", ["Enséñame el presupuesto de la cocina"])]),
        ("Memoria", [("Me acuerdo de lo que hablamos", "Por Telegram y en este chat soy el mismo.", ["¿Qué te dije ayer del proveedor?"])]),
    ]


def _schema_y_ejemplos(plugin):
    """Lee SCHEMA y EJEMPLOS de un complemento con ast (sin ejecutar su código)."""
    f = PLUGINS / plugin / "__init__.py"
    if not f.exists():
        return None, {}
    arbol = ast.parse(f.read_text())
    schema, ejemplos = None, {}
    for n in arbol.body:
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name):
            nombre = n.targets[0].id
            try:
                if nombre == "SCHEMA" and isinstance(n.value, ast.Dict):  # solo «name» y «description» (el resto puede usar constantes)
                    schema = {}
                    for k, v in zip(n.value.keys, n.value.values):
                        if isinstance(k, ast.Constant) and k.value in ("name", "description"):
                            schema[k.value] = ast.literal_eval(v)
                elif nombre == "EJEMPLOS":
                    ejemplos = ast.literal_eval(n.value)
            except ValueError:
                pass
    return schema, ejemplos


def _acciones(desc):
    """Las líneas «- accion (args): texto» de una descripción."""
    out = []
    for l in desc.splitlines():
        m = re.match(r"\s*-\s*([a-z_]+)\s*(\(([^)]*)\))?\s*(:\s*(.+))?", l)
        if m and (m.group(5) or m.group(3)):
            out.append((m.group(1), (m.group(5) or m.group(3)).strip()))
    return out


BONITO = {"abrir_app": "Abrir una aplicación", "abrir_web": "Abrir una web o buscar", "abrir_carpeta": "Abrir una carpeta",
          "escribir": "Escribir por ti", "atajo": "Pulsar atajos de teclado", "volumen": "Volumen", "musica": "Música",
          "ventanas": "Ver qué tienes abierto", "apps": "Ver qué tienes instalado", "enfocar": "Traer una ventana al frente",
          "maximizar": "Maximizar una ventana", "cerrar_app": "Cerrar un programa", "cerrar_pestana": "Cerrar una pestaña", "ir_a_pestana": "Buscar una pestaña", "hud": "Mi pantalla (grande, pequeña, pestañas)", "apagar": "Apagar, reiniciar o suspender", "cancelar_apagado": "Cancelar el apagado", "estado_pc": "Cómo va el PC", "buscar_archivo": "Buscar un archivo", "abrir_archivo": "Abrir un archivo", "volumen_app": "Volumen de un programa", "clip": "Guardar un clip (Medal)", "restaurar": "Ventana a tamaño normal", "minimizar": "Minimizar", "colocar": "Poner una ventana a un lado", "navegar": "Ir a una web en la misma pestaña", "buscar_en": "Buscar dentro de una web", "discord": "Discord", "spotify": "Spotify",
          "bloquear": "Bloquear el PC", "ver_pantalla": "Ver tu pantalla", "que_se_hacer": "Esta chuleta",
          "version_app": "Versión de la app", "actualizar_app": "Actualizarme"}


RESUMEN = {  # para las herramientas de una sola ficha: qué hace, dicho a Tony
    "oficina": "Cambio tu oficina a tu gusto: el aspecto y el sitio de cada uno, personajes de adorno, salas nuevas, muebles, colores, carteles y la mosca. Todo se puede deshacer.",
    "rutinas": "Me enseñas programas: «si te digo X, haz esto», «a las 8 abre esto», «al encender el PC…», con condiciones («si ya hay pestaña de Disney+…») y modos con fin («modo estudio hasta las 8»). Los hago yo solo, al momento.",
    "sesiones-claude": "Hablo con tus chats de Claude Code (el Programador de Jarvis y los que tú configures) y te cuento lo que contestan.",
    "mapa-documentos": "Busco cualquier documento de tus proyectos y te lo enseño en el mapa, o te abro la ventana de chats.",
}


# Algunas descripciones están escritas para Jarvis (técnicas): aquí, dichas a Tony.
QUE = {"juegos": "Conozco tus juegos instalados de Steam, Epic, Ubisoft, EA y Xbox, y te digo cuáles tienen actualización.", "abrir_juego": "Abro cualquier juego por su nombre, aunque lo digas a medias («el Forza», «el gta 5», «r6»), y pongo el modo juego solo; al cerrarlo, todo vuelve a la normalidad.", "cerrar_juego": "Cierro el juego que tengas abierto (te pregunto antes).", "instalar_juego": "Te instalo un juego de Steam, Epic, Ubisoft, Xbox o EA (te digo el espacio libre y te pregunto antes).", "desinstalar_juego": "Te desinstalo un juego (siempre te pregunto antes).", "tiempo_juego": "Apunto cuánto juegas y a qué, y te lo digo: hoy, esta semana, este mes…", "rendimiento": "Mientras juegas vigilo FPS, temperaturas y ping, y te aviso si algo va mal; y te digo cómo va al momento.", "recomendar_juego": "Si no sabes a qué jugar, te recomiendo según tus costumbres y el tiempo que tengas.", "ofertas": "Vigilo tu lista de deseados de Steam, Instant Gaming y Eneba y te aviso de las buenas ofertas.", "deseados_guardar": "Apunto tu lista de deseados de Instant Gaming y Eneba (la leo en tu navegador).", "hud": "Me pongo en grande (ocupando todo tu ordenador, transparente encima), en ventana o en pequeño, y abro el mapa, los chats, la oficina o esta chuleta dentro de mi ventana o en otra aparte.", "apagar": "Apago, reinicio o suspendo el PC con una cuenta atrás de 60 s en pantalla; «cancela» lo para. Te pregunto antes.", "cancelar_apagado": "Paro la cuenta atrás de apagado.", "estado_pc": "Te digo cómo va el PC: procesador, memoria, discos, la gráfica (uso y temperatura) y qué es lo que más consume.", "buscar_archivo": "Encuentro cualquier archivo de tu PC al instante por su nombre y te lo abro.", "abrir_archivo": "Abro el archivo que hayamos encontrado.", "volumen_app": "Subo, bajo o silencio un solo programa (el juego, Spotify, Chrome…) sin tocar el resto.", "clip": "Guardo un clip de tu partida con Medal.", "restaurar": "Dejo una ventana a su tamaño normal, sin pantalla completa.", "minimizar": "Minimizo una ventana.", "colocar": "Pongo una ventana en la mitad izquierda o derecha de la pantalla.", "navegar": "Voy a una web en la pestaña que ya tienes abierta, sin abrir otra.", "buscar_en": "Busco dentro de YouTube, Google, Disney+, Wikipedia, Amazon o Twitch, en su misma pestaña.", "ir_a_pestana": "Busco entre todas tus pestañas la que quieras (Disney+, el correo…) y te la pongo delante.", "discord": "Te silencio o te quito el silencio al instante, te meto en un canal de voz («llama a Laura»), te saco de la llamada o le bajo el volumen a una persona.", "spotify": "Pongo tus playlists, cambio el volumen de Spotify, pauso, paso de canción o paso la música a tu móvil.", "abrir_app": "Abro cualquier aplicación del menú Inicio (Spotify, Chrome, Word…). Si hay varias parecidas, te pregunto cuál.", "volumen": "Subo, bajo o silencio el volumen del PC.", "ver_pantalla": "Hago una captura de la pantalla donde tienes el ratón y la miro para ayudarte. Solo cuando hace falta; se borra a las 24 h.",
       "que_se_hacer": "Te abro esta chuleta.", "cerrar_app": "Cierro un programa entero por su nombre. Siempre te pregunto antes.",
       "cerrar_pestana": "Cierro solo una pestaña del navegador, sin cerrar el navegador. Te pregunto antes.",
       "enfocar": "Te pongo delante una ventana que ya tienes abierta (y la restauro si estaba minimizada).",
       "actualizar_app": "Me bajo e instalo la versión nueva de la app (si estás en una llamada, al colgar).",
       "atajo": "Pulso cualquier atajo de teclado (Ctrl+T, Alt+Tab, Win+D…).", "abrir_carpeta": "Te abro una carpeta: descargas, documentos, escritorio… o una ruta."}


def _a_ti(t):
    for a, b in ((" su navegador", " tu navegador"), ("tiene abiertas", "tienes abiertas"), ("tiene instaladas", "tienes instaladas"),
                 ("de tu app", "de la app"), ("Abre una", "Abro una"), ("Abre en", "Abro en"), ("Escribe el texto", "Escribo el texto"), ("Bloquea el PC", "Bloqueo el PC"), ("Trae al frente", "Traigo al frente"), ("Pulsa un", "Pulso un"), ("Qué versión", "Qué versión"),
                 ("La trae al frente y la pone", "Te pongo la ventana delante y"), ("Qué ventanas", "Qué ventanas"), ("Teclas multimedia", "Pausa, siguiente y anterior con las teclas multimedia")):
        t = t.replace(a, b)
    return t


def _limpia(t):
    t = re.sub(r"\s+", " ", t).strip()
    return t[:1].upper() + t[1:] if t else t


def generar():
    grupos = []
    for titulo, plugin in GRUPOS_HERRAMIENTAS:
        schema, ejemplos = _schema_y_ejemplos(plugin)
        if not schema:
            continue
        acciones = [] if plugin in RESUMEN else _acciones(schema.get("description", ""))
        if acciones:  # herramienta con varias acciones: una ficha por acción
            items = [{"nombre": BONITO.get(a, a.replace("_", " ").capitalize()), "accion": a, "que": QUE.get(a) or _a_ti(_limpia(t)),
                      "ejemplos": ejemplos.get(a, [])} for a, t in acciones]
        else:  # herramienta de una sola ficha
            primera = RESUMEN.get(plugin) or re.split(r"(?<=[.!?])\s", schema.get("description", ""))[0]
            items = [{"nombre": titulo, "accion": schema.get("name"), "que": _limpia(primera), "ejemplos": ejemplos.get(schema.get("name"), [])}]
        grupos.append({"titulo": titulo, "items": items})
    for titulo, items in OTRAS:
        grupos.append({"titulo": titulo, "items": [{"nombre": n, "que": q, "ejemplos": e} for n, q, e in items]})
    return {"grupos": grupos, "generado": time.strftime("%Y-%m-%d %H:%M"),
            "nota": "Se genera de las definiciones de mis herramientas: si aprendo algo nuevo, aparece aquí solo."}


if __name__ == "__main__":
    import json
    d = generar()
    for g in d["grupos"]:
        print(f"## {g['titulo']} ({len(g['items'])})")
        for i in g["items"]:
            print(f"  - {i['nombre']}: {i['que'][:90]} | ej: {i['ejemplos'][:1]}")
    print(len(json.dumps(d, ensure_ascii=False)), "bytes")
