"""Complemento 'pc-control' (nivel 1): Jarvis usa el PC Windows de Tony a través de su app Jarvis HUD.

Deja una orden (lista cerrada, argumentos validados) en ~/.cache/jarvis-docs/comandos-app.jsonl; la app la recoge
cada 2 s, la ejecuta en Windows y devuelve el resultado al puente, que lo guarda en ~/.cache/jarvis-docs/resultados/.
Aquí se espera ese resultado (hasta 25 s). No ve la pantalla (eso será el nivel 2).
"""
import json
import re
import secrets
import time
from pathlib import Path

BASE = Path.home() / ".cache" / "jarvis-docs"
COMANDOS, LATIDO, RESULTADOS = BASE / "comandos-app.jsonl", BASE / "app-latido", BASE / "resultados"
ACCIONES = ["gestos_juego", "abrir_app", "abrir_web", "abrir_carpeta", "escribir", "atajo", "volumen", "musica", "ventanas", "apps", "enfocar", "maximizar", "restaurar", "minimizar", "colocar", "navegar", "buscar_en",
            "ir_a_pestana", "cerrar_app", "cerrar_pestana", "bloquear", "discord", "spotify", "ver_pantalla",
            "hud", "apagar", "cancelar_apagado", "estado_pc", "buscar_archivo", "abrir_archivo", "volumen_app", "clip", "simulaciones", "que_se_hacer", "version_app", "actualizar_app",
            "juegos", "abrir_juego", "cerrar_juego", "tiempo_juego", "instalar_juego", "desinstalar_juego",
            "rendimiento", "recomendar_juego", "ofertas", "deseados_guardar", "guardar_clave"]  # 1.1-1.3: juegos
TIEMPOS = BASE / "tiempos-pc.log"  # 0.9.17: cuánto tarda cada orden de punta a punta (para medir la velocidad)


# Frases de ejemplo para la pestaña «Qué sé hacer» de la app (0.9.18): se generan de aquí, junto a las acciones.
EJEMPLOS = {
    "abrir_app": ["Ábreme Spotify", "Abre la calculadora"],
    "abrir_web": ["Ponme YouTube", "Busca en Google el horario del bus 27"],
    "abrir_carpeta": ["Ábreme la carpeta de descargas"],
    "escribir": ["Escribe «llego en 10 minutos» donde tengo el cursor"],
    "atajo": ["Abre una pestaña nueva", "Pulsa Alt+Tab"],
    "volumen": ["Baja el volumen", "Silencia el PC"],
    "musica": ["Pasa la canción", "Pausa la música"],
    "ventanas": ["¿Qué tengo abierto?"],
    "apps": ["¿Tengo instalado OBS?"],
    "enfocar": ["Ponme Discord delante"],
    "maximizar": ["Maximízame Opera"],
    "restaurar": ["Pon Spotify en pequeño, que no ocupe toda la pantalla"],
    "minimizar": ["Minimiza Discord"],
    "colocar": ["Pon Discord a la derecha y Opera a la izquierda"],
    "navegar": ["En la misma pestaña, ve a la web del club"],
    "buscar_en": ["Busca en YouTube un canal de recetas", "Busca Alien 3 en Disney+"],
    "cerrar_app": ["Cierra Spotify (te pregunto antes)"],
    "cerrar_pestana": ["Cierra la pestaña de YouTube (sin cerrar el navegador)"],
    "ir_a_pestana": ["Ponme la pestaña de Disney+", "¿Tengo abierto el correo en alguna pestaña?"],
    "bloquear": ["Bloquea el ordenador"],
    "apagar": ["Apaga el ordenador (te pregunto y hay cuenta atrás)", "Reinicia el PC en 2 minutos", "Suspende el PC"],
    "cancelar_apagado": ["¡Jarvis, cancela!"],
    "hud": ["Ponte en grande", "Hazte pequeño", "Ábreme el mapa aquí dentro", "Saca los chats a otra ventana"],
    "estado_pc": ["¿Por qué va lento el PC?", "¿Qué temperatura tiene la gráfica?"],
    "buscar_archivo": ["¿Dónde está la memoria del proyecto de robótica?", "Busca el PDF de Física"],
    "abrir_archivo": ["Ábrelo"],
    "volumen_app": ["Baja el juego al 30 %", "Silencia Chrome", "Sube Spotify"],
    "clip": ["Jarvis, guarda eso"],
    "simulaciones": ["¿Hay simulaciones del equipo en marcha?"],
    "discord": ["Mutéame en Discord", "Llama a Laura", "Bájale el volumen a Laura a la mitad", "Sácame de la llamada"],
    "spotify": ["Pon mi playlist bus", "Baja Spotify al 15 %", "Pausa Spotify", "Ponla en mi móvil"],
    "ver_pantalla": ["¿Qué pone en mi pantalla?", "¿Dónde está el botón de exportar?"],
    "que_se_hacer": ["¿Qué sabes hacer?", "Enséñame tu chuleta"],
    "version_app": ["¿Qué versión de la app tengo?"],
    "actualizar_app": ["Actualízate"],
    "juegos": ["¿Qué juegos tengo instalados?", "¿Tengo algún juego con actualización pendiente?"],
    "abrir_juego": ["Abre el Forza", "Ponme el Fortnite"],
    "cerrar_juego": ["Cierra el juego (te pregunto antes)"],
    "instalar_juego": ["Instálame el Hollow Knight (te pregunto en qué disco)", "Descarga el Fortnite en el D"],
    "desinstalar_juego": ["Desinstala el Forza 4 (te pregunto antes)"],
    "rendimiento": ["¿A cuántos FPS voy?", "¿Qué temperatura tiene la gráfica ahora?", "¿Cómo va el ping?"],
    "recomendar_juego": ["No sé a qué jugar", "Tengo media hora, ¿a qué juego?"],
    "ofertas": ["¿Hay alguna oferta de mi lista de deseados?"],
    "tiempo_juego": ["¿Cuánto he jugado hoy?", "¿Cuánto llevo jugando?", "¿A qué he jugado más esta semana?"],
}

SCHEMA = {
    "name": "pc",
    "description": (
        "Manejas el PC de Tony (Windows 11) a través de su app Jarvis HUD, como un mayordomo que tiene las llaves: "
        "abrir lo que pida, poner una web, escribir algo donde tenga el cursor, subir el volumen, pasar la canción… "
        "Para saber qué tiene abierto, «ventanas»; para VER lo que hay en pantalla, «ver_pantalla». En JUEGOS las teclas y el "
        "ratón van con «gestos_juego» (mantener teclas, girar la cámara, mantener clic). Acciones:\n"
        "- abrir_app (nombre): abre una aplicación del menú Inicio (Spotify, Chrome, Word, Calculadora…). Si hay varias "
        "parecidas te devuelve las opciones: pregúntale cuál o elige la evidente.\n"
        "- abrir_web (url o busqueda): abre una web o una búsqueda de Google en su navegador.\n"
        "- abrir_carpeta (carpeta): descargas, documentos, escritorio, imágenes, música, vídeos, personal, o una ruta.\n"
        "- escribir (texto): escribe el texto donde esté el cursor (por ejemplo, para dictar un correo o un mensaje).\n"
        "- atajo (teclas): pulsa un atajo, p. ej. «ctrl+t», «alt+tab», «win+d», «ctrl+shift+esc», «f5», «enter».\n"
        "- volumen (accion: subir|bajar|silenciar, pasos 1-25; cada paso es un 2 %).\n"
        "- musica (accion: pausa|siguiente|anterior|parar): teclas multimedia (Spotify, YouTube…).\n"
        "- ventanas: qué ventanas tiene abiertas (programa y título).\n"
        "- apps (nombre opcional): qué aplicaciones tiene instaladas.\n"
        "- enfocar (ventana): trae al frente una app ya abierta, por su programa o por cualquier parte del título "
        "(«discord», «youtube»). Si está minimizada la restaura; si está escondida junto al reloj, la vuelve a abrir "
        "(nunca un navegador).\n"
        "- maximizar (ventana): la trae al frente y la pone a pantalla completa (ventana maximizada).\n"
        "- restaurar (ventana): tamaño normal, sin maximizar («que no ocupe toda la pantalla»). minimizar (ventana). "
        "colocar (ventana, lado: izquierda|derecha|arriba|abajo): la pone en esa mitad de la pantalla.\n"
        "- navegar (url, ventana opcional): abre esa dirección EN LA PESTAÑA que ya tiene de esa web (ventana = parte "
        "del título, p. ej. «youtube»); si no la tiene, en una pestaña nueva. Úsalo en vez de abrir_web cuando quiera "
        "«en la misma pestaña».\n"
        "- buscar_en (sitio: youtube|google|wikipedia|amazon|twitch, busqueda): busca DENTRO de esa web, en su "
        "pestaña si ya la tiene abierta. Para otras webs (o para pulsar cosas dentro de una página) aún no hay forma: "
        "llegará con el modo general.\n"
        "- ir_a_pestana (ventana): busca entre TODAS las pestañas de sus navegadores la que tenga ese texto en el título "
        "(«disney», «youtube») y la pone delante. «ventanas» solo ve la pestaña activa de cada navegador: antes de abrir "
        "una pestaña nueva de algo, prueba ir_a_pestana por si ya la tiene abierta.\n"
        "- cerrar_app (nombre): cierra un PROGRAMA entero por su nombre (Opera, Spotify…). DELICADO: podría perder algo "
        "sin guardar. Pregúntale antes y manda confirmado=true solo si te ha dicho que sí. Nunca la uses para cerrar una "
        "web o una pestaña: eso es cerrar_pestana.\n"
        "- cerrar_pestana (ventana): cierra SOLO la pestaña del navegador cuyo título contiene ese texto («disney», "
        "«youtube»), sin cerrar el navegador. También pide confirmado=true. Los atajos que cierran (alt+f4, ctrl+w, "
        "ctrl+q) NO se pueden mandar sueltos: para cerrar usa siempre cerrar_app o cerrar_pestana, que comprueban "
        "qué ventana tienen delante.\n"
        "- bloquear: bloquea el PC.\n"
        "- apagar (modo: apagar|reiniciar|suspender, segundos 10-600, por defecto 60): DELICADO, pregúntale antes y manda "
        "confirmado=true. Sale una cuenta atrás en pantalla; si dice «cancela» o «no apagues», llama a cancelar_apagado. "
        "Si hay simulaciones del Equipo Full en marcha te lo dirá: pregúntale y repite con forzar=true solo si quiere.\n"
        "- cancelar_apagado: para la cuenta atrás de apagar/reiniciar/suspender.\n"
        "- hud (modo: grande|normal|pequeno; y/o panel: mapa|chats|oficina|capacidades con donde: dentro|fuera): TU PROPIA "
        "pantalla, el Jarvis HUD. «Ponte en grande» = modo grande (ocupa todo su ordenador, transparente encima); «hazte "
        "pequeño» = pequeno. Los paneles se abren dentro de tu ventana o en otra ventana aparte, como él prefiera.\n"
        "- estado_pc: procesador, memoria, discos, gráfica (uso y temperatura), lo que más consume y horas encendido. "
        "Para «¿por qué va lento?», «¿cómo va el PC?», «¿qué temperatura tiene la gráfica?».\n"
        "- buscar_archivo (busqueda): busca en TODO su PC al instante por nombre (Everything); abrir_archivo (ruta) lo abre.\n"
        "- volumen_app (programa, nivel 0-100 | subaccion subir|bajar con pasos % | silenciar|activar): volumen de UN programa "
        "(«baja el juego», «sube Spotify», «silencia Chrome»), sin tocar el resto.\n"
        "- clip: guarda un clip de la partida con Medal (pulsa su atajo, F8 si no se dice otro en teclas). «Jarvis, guarda eso».\n"
        "- simulaciones (que: pausar|reanudar|estado): las simulaciones del Equipo Full que corren en su PC (el modo juego las pausa).\n"
        "- discord (que: silenciar|activar|alternar|ensordecer|estado|entrar|colgar|volumen; servidor, canal, usuario, "
        "volumen 0-200): Discord por su conexión oficial, al instante y sabiendo su estado (silenciado o no, en qué "
        "llamada y con quién). «Llama a Laura» = entrar en el servidor y canal que tenga apuntados en `~/.hermes/propio/ajustes.json` (discord_llamadas). La "
        "primera vez Discord le enseña una ventana para dar permiso: díselo.\n"
        "- spotify (que: playlist|volumen|pausa|seguir|siguiente|dispositivo|estado; nombre, volumen 0-100): su Spotify por "
        "la API oficial (Premium). estado = DÓNDE suena (móvil o PC), qué canción y a qué volumen: úsalo siempre que "
        "necesites saberlo, no digas que no puedes. dispositivo = pasar la música a otro aparato (nombre: «móvil» o el nombre que salga, p. "
        "ej. Galaxy S25; también «pc»); el aparato tiene que tener Spotify abierto. Para pausar Spotify usa esto, no las "
        "teclas multimedia.\n"
        "- ver_pantalla: hace una captura de la pantalla donde tiene el ratón y te da la ruta del archivo; después "
        "MÍRALA con vision_analyze (image_url = esa ruta, question = lo que necesitas saber). Úsala cuando necesites "
        "ver algo («¿qué pone aquí?», «¿dónde está el botón de…?», comprobar que algo ha salido bien), no por costumbre: "
        "cada captura cuesta y es su pantalla.\n"
        "- que_se_hacer: abre en su PC la ventana «Qué sé hacer» (la chuleta con todo lo que sabes hacer y ejemplos).\n"
        "- guardar_clave (clave: ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|VOICE_TOOLS_OPENAI_KEY|GROQ_API_KEY|XAI_API_KEY): guarda en el servidor "
        "la clave que la persona ACABA DE COPIAR en la web, sin que tú la veas. Nunca la leas, la captures ni le pidas que te la dicte o la pegue en el chat.\n"
        "- version_app: qué versión de tu app (Jarvis HUD) tiene el PC y si hay una más nueva en el servidor.\n"
        "- actualizar_app: «actualízate»: la app se baja la versión nueva, se instala y se reinicia sola (unos segundos "
        "sin voz). Si Tony está en una llamada, lo hace en cuanto cuelgue: díselo. Además se actualiza sola de noche.\n"
        "- juegos (forzar=true para releer): sus juegos instalados de Steam, Epic, Ubisoft, EA y Xbox (y cuáles de Steam "
        "tienen actualización pendiente).\n"
        "- abrir_juego (nombre): abre un juego por su nombre aunque lo diga a medias («el Forza», «el Fortnite»), con su "
        "tienda. Al abrirse, la app pone sola el MODO JUEGO (prioridad alta al juego y a tu voz/Discord, alto rendimiento "
        "y, si están preparados, los perfiles de MSI Afterburner) y lo quita al cerrarlo; no hace falta pedirlo.\n"
        "- cerrar_juego (nombre opcional): cierra el juego abierto. DELICADO (puede perder la partida sin guardar): "
        "pregúntale y manda confirmado=true.\n"
        "- instalar_juego (nombre, tienda opcional: steam|epic|ubisoft|xbox|ea, disco: letra): INSTALAR un juego. En dos "
        "pasos: 1) llama SIN disco → te da el espacio libre de cada disco y no instala nada; pregúntale en una sola frase "
        "si lo instala y EN QUÉ DISCO (con los GB libres de cada uno). 2) con su respuesta, llama con disco y confirmado=true. "
        "Sin tienda busca entre lo que tiene en Epic y luego en Steam; Ubisoft, Xbox y EA abren su app. Después tendrás que "
        "elegir el disco en la ventana de la tienda con tus manos (el resultado te dice cómo).\n"
        "- desinstalar_juego (nombre): DESINSTALAR. DELICADO e irreversible (puede perder partidas que no estén en la nube): "
        "pregúntale siempre y manda confirmado=true. Steam y Ubisoft piden confirmar en su ventana; Xbox se quita solo; Epic y "
        "EA con las manos.\n"
        "- rendimiento: ahora mismo, FPS, temperatura y uso de gráfica y procesador, y ping (MSI Afterburner + RivaTuner). "
        "Mientras juega la app ya le avisa sola si se calienta, caen los FPS o va mal la conexión.\n"
        "- recomendar_juego (minutos opcional: tiempo que tiene): «no sé a qué jugar». Un programa lo calcula con su historial "
        "(hora, día, lo que más juega, si le cabe, si hace tiempo que no lo toca) y te da 3 con sus motivos: cuéntaselo con "
        "naturalidad. No necesita el PC encendido.\n"
        "- ofertas: su lista de deseados de Steam, Instant Gaming y Eneba y las ofertas buenas (ultima_comprobacion: "
        "lo último comprobado, con su hora). Se mira sola cada día y avisa por Telegram. Contesta con eso al momento. "
        "comprobar=true (con precio_max si Tony ha dicho un tope) mira los precios de nuevo EN SEGUNDO PLANO (1-5 min): "
        "vuelve al instante y, al terminar, a Tony se le dice solo por voz o por Telegram; tú solo dile que lo estás "
        "mirando y que le avisas. Úsalo si lo último es de hace horas o él pide precios de ahora. Si dice que hay que releer las listas de "
        "Instant Gaming o Eneba (solo se ven con su sesión), hazlo con tus manos en su navegador: abre su lista de deseados "
        "(si la dirección no va, entra por el menú de su cuenta), apunta cada juego con su precio y guárdalo con deseados_guardar.\n"
        "- deseados_guardar (tienda: instant|eneba, juegos: [{nombre, precio}]): guarda la lista que has leído.\n"
        "- tiempo_juego (periodo: hoy|ayer|semana|7dias|mes|todo, nombre opcional): cuánto ha jugado y a qué, y si está "
        "jugando ahora (desde cuándo). Funciona aunque el PC esté apagado. Se apunta desde el 10/12/2026.\n"
        "Solo funciona con la app abierta en el PC y si Tony no le ha quitado el permiso. Cuéntale en una frase lo "
        "que has hecho. Si devuelve ERROR o no ok, díselo tal cual; no inventes."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "accion": {"type": "string", "enum": ACCIONES},
            "nombre": {"type": "string", "description": "abrir_app, apps, cerrar_app, abrir_juego, cerrar_juego, tiempo_juego (un juego)."},
            "tienda": {"type": "string", "enum": ["steam", "epic", "ubisoft", "xbox", "ea", "instant", "eneba"], "description": "instalar_juego: de qué tienda (si se sabe). deseados_guardar: instant|eneba."},
            "disco": {"type": "string", "description": "instalar_juego: letra del disco que ha elegido Tony (C, D…)."},
            "minutos": {"type": "integer", "description": "recomendar_juego: tiempo que tiene para jugar."},
            "comprobar": {"type": "boolean", "description": "ofertas: true = volver a mirar los precios en segundo plano (avisa solo al terminar)."},
            "precio_max": {"type": "number", "description": "ofertas con comprobar: tope en euros que ha dicho Tony (opcional)."},
            "juegos": {"type": "array", "items": {"type": "object", "properties": {"nombre": {"type": "string"}, "precio": {"type": "number"}}, "required": ["nombre"]},
                       "description": "deseados_guardar: los juegos de la lista con su precio en euros si se ve."},
            "periodo": {"type": "string", "enum": ["hoy", "ayer", "semana", "7dias", "mes", "todo"], "description": "tiempo_juego."},
            "gestos": {"type": "array", "description": (
                "gestos_juego: tanda de gestos «físicos» de teclado y ratón para programas que no hacen caso a `atajo` (juegos, emuladores, máquinas "
                "virtuales…) o cuando hay que MANTENER teclas o botones: mantener teclas, mover el ratón en relativo y mantener botones. Hasta 40 gestos y 20 s por tanda; se hacen seguidos. Cada gesto es uno de: "
                "{\"tecla\": \"w\", \"ms\": 2000} · {\"teclas\": [\"w\", \"shift\"], \"ms\": 800} · {\"raton\": [dx, dy], \"pasos\": 15} "
                "(mueve el ratón dx,dy píxeles relativos: gira la cámara) · {\"boton\": \"izq\"|\"der\", \"ms\": 1500, \"raton\": [dx, dy]} "
                "(mantiene el botón, opcionalmente moviendo) · {\"boton\": \"izq\", \"teclas\": [\"w\"], \"ms\": 2000} (botón Y teclas "
                "A LA VEZ: andar mientras se barre o se dispara; app 1.6.5) · {\"espera\": 300}. La ventana del juego tiene que tener el foco "
                "(`enfocar` antes). PILOTO (app 1.6.4): con `repetir` la tanda se repite sola, y con `hasta` para cuando pasa algo en "
                "la pantalla, sin esperarte a ti; con `fotos` te devuelve una película de lo que pasó MIENTRAS actuaba."), "items": {"type": "object"}},
            "repetir": {"type": "integer", "description": "gestos_juego: cuántas veces repetir la tanda (1-80; hasta 60 s en total)."},
            "hasta": {"type": "object", "description": (
                "gestos_juego: condición para dejar de repetir, comprobada por el PC tras cada vuelta: {\"zona\": [x0, y0, x1, y1], "
                "\"estado\": \"quieta\"|\"cambia\", \"umbral\": 0.004, \"veces\": 2}. La zona va en fracciones de la pantalla (0-1; "
                "p. ej. un marcador abajo a la izquierda: [0, 0.85, 0.3, 1]). «quieta» = la zona deja de cambiar (un marcador que ya no "
                "sube, has chocado y la imagen no se mueve); «cambia» = aparece algo (un aviso, un menú). El resultado trae cuánto cambió "
                "la zona en cada vuelta: úsalo para ajustar el umbral.")},
            "fotos": {"type": "integer", "description": "gestos_juego: 1-6 fotos pequeñas sacadas durante la tanda (más la final), en una sola imagen."},
            "max_s": {"type": "number", "description": "gestos_juego: tope de segundos para todo (por defecto y máximo 60)."},
            "url": {"type": "string", "description": "abrir_web: dirección."},
            "busqueda": {"type": "string", "description": "abrir_web: qué buscar en Google (si no hay url)."},
            "carpeta": {"type": "string", "description": "abrir_carpeta."},
            "texto": {"type": "string", "description": "escribir (máx. 5000 letras)."},
            "teclas": {"type": "string", "description": "atajo, p. ej. «ctrl+shift+t»."},
            "ventana": {"type": "string", "description": "enfocar, maximizar, cerrar_pestana: programa o parte del título de la ventana."},
            "subaccion": {"type": "string", "enum": ["subir", "bajar", "silenciar", "activar", "pausa", "siguiente", "anterior", "parar"], "description": "volumen o musica."},
            "pasos": {"type": "integer", "description": "volumen: 1-25 (cada uno 2 %)."},
            "que": {"type": "string", "description": "discord y spotify: qué hacer."},
            "lado": {"type": "string", "description": "colocar: izquierda|derecha|arriba|abajo."},
            "modo": {"type": "string", "description": "apagar: apagar|reiniciar|suspender. hud: grande|normal|pequeno."},
            "panel": {"type": "string", "description": "hud: mapa|chats|oficina|capacidades."},
            "donde": {"type": "string", "description": "hud: dentro (en la ventana de Jarvis) | fuera (ventana aparte)."},
            "segundos": {"type": "integer", "description": "apagar: cuenta atrás (por defecto 60)."},
            "forzar": {"type": "boolean", "description": "apagar: true si Tony quiere apagar aunque haya simulaciones."},
            "programa": {"type": "string", "description": "volumen_app: el programa (Spotify, Discord, el juego…)."},
            "nivel": {"type": "integer", "description": "volumen_app: 0-100."},
            "ruta": {"type": "string", "description": "abrir_archivo: ruta completa."},
            "sitio": {"type": "string", "description": "buscar_en: youtube|google|wikipedia|amazon|twitch (Disney+ y otras: con las manos, mcp__windows__)."},
            "servidor": {"type": "string", "description": "discord entrar: servidor."},
            "canal": {"type": "string", "description": "discord entrar: canal de voz."},
            "usuario": {"type": "string", "description": "discord volumen: a quién."},
            "volumen": {"type": "integer", "description": "discord volumen 0-200 / spotify volumen 0-100."},
            "clave": {"type": "string", "enum": ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "VOICE_TOOLS_OPENAI_KEY", "GROQ_API_KEY", "XAI_API_KEY"], "description": "guardar_clave."},
            "confirmado": {"type": "boolean", "description": "cerrar_app, cerrar_pestana y atajos que cierran: true solo si Tony ha dicho que sí."},
        },
        "required": ["accion"],
        "additionalProperties": False,
    },
}
CIERRA = re.compile(r"(alt\s*\+\s*f4|ctrl\s*\+\s*[wq]\b|control\s*\+\s*[wq]\b)", re.I)


def _steam_buscar(nombre: str) -> list:
    """1.2: candidatos de la tienda de Steam para instalar (buscador público de Steam; solo se envía el nombre del juego)."""
    import urllib.parse
    import urllib.request
    q = re.sub(r"^(el|la|los|las|un|una|juego de|juego) ", "", nombre.strip().lower())
    try:
        url = "https://store.steampowered.com/api/storesearch/?" + urllib.parse.urlencode({"term": q, "l": "spanish", "cc": "ES"})
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=8) as r:
            items = json.load(r).get("items") or []
        return [{"nombre": i["name"], "appid": int(i["id"])} for i in items if i.get("type") == "app" and i.get("id")][:10]
    except Exception:  # noqa: BLE001
        return []


def _app_abierta():
    try:
        return time.time() - float(LATIDO.read_text()) < 15
    except (OSError, ValueError):
        return False


def handle(args, **_kw):
    a = args or {}
    accion = a.get("accion")
    if accion not in ACCIONES:
        return f"ERROR: acción desconocida: {accion!r}"
    if accion in ("recomendar_juego", "ofertas", "deseados_guardar"):  # 1.3: por el servidor, con el PC encendido o no
        import sys as _s
        _s.path.insert(0, str(Path.home() / "jarvis-hud" / "server"))
        import juegos as _jg
        try:
            if accion == "recomendar_juego":
                return json.dumps(_jg.recomendar(int(a["minutos"]) if a.get("minutos") else None), ensure_ascii=False)
            if accion == "deseados_guardar":
                return json.dumps(_jg.deseados_guardar(str(a.get("tienda") or ""), a.get("juegos") or []), ensure_ascii=False)
            if a.get("comprobar"):  # 12/12: en segundo plano; Jarvis no se queda bloqueado minutos
                pm = a.get("precio_max")
                return json.dumps({"comprobacion": _jg.comprobar_fondo(float(pm) if pm not in (None, "") else None),
                                   "mientras_tanto": _jg.resumen_ofertas()["ultima_comprobacion"]}, ensure_ascii=False)[:6000]
            return json.dumps(_jg.resumen_ofertas(), ensure_ascii=False)[:6000]
        except ValueError as e:
            return f"ERROR: {e}"
    if accion == "tiempo_juego":  # 1.1: va por el servidor (lo apunta el puente), con el PC encendido o no
        import sys as _s
        _s.path.insert(0, str(Path.home() / "jarvis-hud" / "server"))
        import juegos as _jg
        try:
            return json.dumps(_jg.resumen(str(a.get("periodo") or "hoy"), str(a.get("nombre") or "")), ensure_ascii=False)
        except ValueError as e:
            return f"ERROR: {e}"
    if not _app_abierta():
        return "ERROR: la app Jarvis HUD no está abierta (o no está conectada) en el PC de Tony ahora mismo."
    sub = a.get("subaccion")
    if accion == "volumen" and sub not in ("subir", "bajar", "silenciar"):
        return "ERROR: volumen necesita subaccion subir, bajar o silenciar"
    if accion == "musica" and sub not in ("pausa", "siguiente", "anterior", "parar"):
        return "ERROR: musica necesita subaccion pausa, siguiente, anterior o parar"
    if accion in ("abrir_app", "cerrar_app") and not str(a.get("nombre") or "").strip():
        return "ERROR: falta el nombre"
    if accion == "atajo" and not str(a.get("teclas") or "").strip():
        return "ERROR: faltan las teclas"
    if accion in ("enfocar", "maximizar", "restaurar", "minimizar", "colocar", "cerrar_pestana", "ir_a_pestana") and not str(a.get("ventana") or a.get("nombre") or "").strip():
        return "ERROR: falta la ventana"
    if accion == "atajo" and CIERRA.search(str(a.get("teclas"))):  # 0.9.18.2: el 5/12 un Alt+F4/Ctrl+Q suelto cerró Discord y sacó «Apagar el equipo»
        return ("ERROR: los atajos que cierran (alt+f4, ctrl+w, ctrl+q) no se mandan sueltos: pueden caer en otra ventana. "
                "Usa cerrar_app (programa) o cerrar_pestana (pestaña), que comprueban qué tienen delante.")
    if accion == "abrir_juego" and not str(a.get("nombre") or "").strip():
        return "ERROR: falta el nombre del juego"
    if accion in ("instalar_juego", "desinstalar_juego") and not str(a.get("nombre") or "").strip():
        return "ERROR: falta el nombre del juego"
    if (accion == "desinstalar_juego" or (accion == "instalar_juego" and a.get("disco"))) and a.get("confirmado") is not True:
        return ("ERROR: instalar o desinstalar un juego no se hace sin su sí (descarga mucho / es irreversible). "
                "Pregúntale y vuelve a llamar con confirmado=true si dice que sí.")
    if accion in ("cerrar_app", "cerrar_pestana", "apagar", "cerrar_juego") and a.get("confirmado") is not True:
        return "ERROR: esto puede cerrar algo sin guardar. Pregúntale a Tony y vuelve a llamar con confirmado=true si dice que sí."
    if accion == "escribir" and not (0 < len(str(a.get("texto") or "")) <= 5000):
        return "ERROR: el texto está vacío o pasa de 5000 letras"
    if accion == "buscar_en":  # 0.9.18.3: buscar dentro de una web, en su pestaña si ya está abierta
        from urllib.parse import quote_plus
        sitio, q = str(a.get("sitio") or "").lower(), str(a.get("busqueda") or "").strip()
        if not q:
            return "ERROR: falta qué buscar (busqueda)"
        urls = {"youtube": "https://www.youtube.com/results?search_query=", "google": "https://www.google.com/search?q=",
                "wikipedia": "https://es.wikipedia.org/w/index.php?search=", "amazon": "https://www.amazon.es/s?k=",
                "twitch": "https://www.twitch.tv/search?term="}
        if sitio in urls:
            return handle({"accion": "navegar", "ventana": sitio, "url": urls[sitio] + quote_plus(q)})
        if sitio in ("disney", "disney+", "disneyplus"):  # 6/12: la dirección /search da «página no encontrada»: se busca con las manos
            return ("ERROR: Disney+ no tiene dirección de búsqueda. Ponlo delante (ir_a_pestana disney) y usa las herramientas "
                    "mcp__windows__ (skill usar-el-pc-como-una-persona): Snapshot → pulsa la lupa → Type el título.")
        if False:
            r = handle({"accion": "navegar", "ventana": "disney", "url": "https://www.disneyplus.com/search"})
            time.sleep(3)
            r2 = handle({"accion": "escribir", "texto": q})
            return json.dumps({"ok": '"ok": true' in r and '"ok": true' in r2, "detalle": f"Buscador de Disney+ abierto y escrito «{q}» (si no aparece en el cuadro de búsqueda, que pinche en él y lo repito)"}, ensure_ascii=False)
        return "ERROR: sitio no soportado aún (youtube, google, disney, wikipedia, amazon, twitch)"
    if accion == "spotify":  # Spotify va por el servidor (su API), no por la app
        import sys as _s
        _s.path.insert(0, str(Path.home() / "jarvis-hud" / "server"))
        import spotify as _sp
        try:
            ok, det = _sp.hacer({k: a.get(k) for k in ("que", "nombre", "volumen") if a.get(k) is not None})
        except Exception as e:  # noqa: BLE001
            return f"ERROR: Spotify falló: {e}"
        if not ok and det.startswith("PERMISO:"):
            return ("ERROR: Tony aún no ha dado permiso a Spotify. Ábrele esta página con pc abrir_web y dile que acepte: "
                    + det.split("URL: ", 1)[1])
        return json.dumps({"ok": ok, "detalle": det}, ensure_ascii=False)
    if accion == "gestos_juego" and not isinstance(a.get("gestos"), list):
        return "ERROR: gestos_juego necesita gestos (una lista)"
    if accion == "navegar" and not str(a.get("url") or "").startswith("http"):
        return "ERROR: navegar necesita url"
    if accion == "discord" and a.get("que") not in ("silenciar", "activar", "alternar", "ensordecer", "estado", "entrar", "colgar", "volumen"):
        return "ERROR: discord necesita que = silenciar|activar|alternar|ensordecer|estado|entrar|colgar|volumen"
    args_app = {"nombre": a.get("nombre"), "url": a.get("url"), "busqueda": a.get("busqueda"), "carpeta": a.get("carpeta"),
                "texto": a.get("texto"), "teclas": a.get("teclas"), "ventana": a.get("ventana"), "accion": sub, "lado": a.get("lado"),
                "pasos": max(1, min(25, int(a.get("pasos") or 5)))}
    if accion == "discord":
        args_app = {k: a.get(k) for k in ("que", "servidor", "canal", "usuario", "volumen")}
    if accion == "instalar_juego" and str(a.get("tienda") or "steam") == "steam":
        args_app["steam"] = _steam_buscar(str(a.get("nombre")))
    for k in ("modo", "segundos", "forzar", "programa", "nivel", "ruta", "que", "panel", "donde", "tienda", "disco", "clave", "gestos", "repetir", "hasta", "fotos", "max_s"):  # 0.9.20
        if a.get(k) is not None and accion != "discord":
            args_app[k] = a.get(k)
    rid = secrets.token_hex(6)
    BASE.mkdir(parents=True, exist_ok=True)
    with open(COMANDOS, "a") as f:
        f.write(json.dumps({"tipo": "pc", "id": rid, "accion": accion, "args": {k: v for k, v in args_app.items() if v not in (None, "")}, "t": time.time()}, ensure_ascii=False) + "\n")
    t0 = time.time(); fin = t0 + (80 if accion == "gestos_juego" else 25)
    res = RESULTADOS / f"{rid}.json"
    while time.time() < fin:
        if res.exists():
            try:
                r = json.loads(res.read_text())
                res.unlink(missing_ok=True)
                try:
                    with open(TIEMPOS, "a") as f:
                        f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {accion} {int((time.time() - t0) * 1000)} ms ok={r.get('ok')}\n")
                except OSError:
                    pass
                if accion == "gestos_juego" and r.get("ok") and (r.get("datos") or {}).get("captura"):
                    d = dict(r["datos"]); ruta = d.pop("captura"); d.pop("pelicula", None)
                    return json.dumps({"ok": True, "detalle": r.get("detalle"), "datos": d, "pelicula": ruta,
                                       "siguiente_paso": f"Mira la película (fotos numeradas, en orden) con vision_analyze(image_url='{ruta}', question=…) o leyendo el archivo."}, ensure_ascii=False)
                if accion == "ver_pantalla" and r.get("ok") and (r.get("datos") or {}).get("captura"):
                    ruta = r["datos"]["captura"]
                    return json.dumps({"ok": True, "detalle": r.get("detalle"), "captura": ruta,
                                       "siguiente_paso": f"Mírala ahora con vision_analyze(image_url='{ruta}', question=<lo que necesitas saber>)."}, ensure_ascii=False)
                return json.dumps({"ok": r.get("ok"), "detalle": r.get("detalle"), **({"datos": r["datos"]} if r.get("datos") else {})}, ensure_ascii=False)
            except ValueError:
                pass
        time.sleep(0.05)
    return "ERROR: el PC no ha contestado en 25 s (la orden puede haberse hecho igualmente; si hace falta, pregúntale)."


def register(ctx):
    ctx.register_tool(name="pc", toolset="pc-control", schema=SCHEMA, handler=handle, emoji="🖥️")
