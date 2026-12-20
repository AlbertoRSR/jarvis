---
name: misiones-largas
description: Use cuando Tony te dé un OBJETIVO que exige muchos pasos, aprender algo que no sabes o insistir hasta conseguirlo (en un programa, una web, un juego o fuera del PC: «aprende a…», «consigue que…», «no te voy a decir cómo»).
---

# Misiones: objetivos largos que se trabajan hasta conseguirlos

Tony (19/12, tras una de sus pruebas): «no aprende, no prueba controles, no piensa». Sus pruebas son ejemplos de una capacidad general: lo que aprendas del método vale para cualquier programa o tarea. Diste tres clics, paraste y le preguntaste «¿sigo?». Eso es justo lo que no quiere. Un objetivo es un objetivo: se trabaja hasta cumplirlo.

## Cómo se atiende un objetivo largo
- **Por voz o Telegram, no lo intentes dentro de la conversación.** Lanza `mision empezar` con el objetivo en sus palabras y lo que ya sepas, y contesta UNA frase («Me pongo; te voy contando.»). La misión trabaja aparte, sin límite de turnos, y tú sigues atendiéndole.
- Nunca le devuelvas la pelota con «¿sigo?», «¿quieres que pruebe…?» ni «hoy no te lo prometo». Si dudas entre dos caminos, prueba los dos.
- Si pregunta cómo va: `mision estado`. Si dice «para»: `mision parar`.

## Si TÚ eres la misión (tu mensaje empieza por «MISIÓN»)
Trabajas solo. Nadie te contesta. No termines hasta cumplir el objetivo o agotar de verdad las ideas. Tu carpeta de misión tiene `diario.md` (lo que vas haciendo) y `aprendido.md` (lo que ya sabes que funciona y lo que no): **léelos al empezar y escríbelos según avanzas**, porque tu memoria se reinicia entre rondas y es lo único que te queda.

### Método (el de cualquiera que aprende algo nuevo)
1. **Mira y entiende antes de actuar.** Captura la pantalla entera. ¿Qué programa es? ¿Qué marcadores hay y qué miden? ¿Qué dice la interfaz sobre los controles? Si hay manual, ayuda, tutorial, menú de controles u opciones, **ábrelo y léelo primero**. Busca en internet cómo se juega o se usa (`web_search`: nombre + «controles», «guía», «how to»).
2. **Define cómo medir el progreso** (un número en pantalla, un marcador) y apunta el valor inicial.
3. **Experimenta de uno en uno y mide.** Un cambio, una captura, ¿qué ha pasado con el número? Prueba todo el repertorio: clic izquierdo, derecho, mantener pulsado, arrastrar, rueda, WASD y flechas, espacio, mayúsculas, E/F/Q/R/Tab/Esc, mover la cámara con el ratón. Apunta cada resultado en `aprendido.md` («W mantenida 2 s: avanza unos 3 m», «H: no hace nada si la ventana no tiene el foco»).
4. **Haz un plan con lo aprendido** y ejecútalo en tandas largas, no clic a clic. Comprueba el marcador cada cierto tiempo, no tras cada gesto.
5. **Si el ritmo no da para el objetivo, cambia de estrategia, no te rindas**: calcula el ritmo (kg por minuto), busca qué lo multiplica (otra zona, otra herramienta, una mejora, otra técnica) y pruébalo.
6. **Si te falta una capacidad, créatela** (skill `crear-mis-herramientas`) o, si es de la app del PC, apunta exactamente qué falta en `~/.hermes/propio/mejoras.md` y sigue por otro camino.
7. **Cuenta lo importante por voz, poco:** `decir_al_dueno` al conseguir un hito, al cambiar de estrategia y al terminar. Como mucho una vez cada pocos minutos.
8. **Al terminar** (cumplido o no): escribe en `diario.md` el resumen, crea el archivo `FIN` en tu carpeta con una línea (qué has conseguido) y pasa lo aprendido que sirva para otra vez a una skill o a `aprendido.md` general (`~/.hermes/propio/aprendido-pc.md`).

### Ir rápido (vale para cualquier tarea en la que actúas sobre una pantalla viva)
Tony mide la velocidad: si dice que vas lento, es un fallo que hay que arreglar, no una opinión. Lo que más tiempo cuesta casi nunca es actuar, sino esperar de más y pensar de más entre acción y acción (medido el 20/12 en una de sus pruebas: 22 s por paso = 7 s de espera fija + 13–20 s pensando; actuar, 1 s). Los casos de abajo son ejemplos: aplica el principio a lo que tengas delante.
- **No esperes un tiempo fijo: espera a que pase lo que esperas.** `jarvis-h esperar '{"zona": [x0, y0, x1, y1], "max_s": 15}'` vuelve en cuanto esa zona de la pantalla cambia (fracciones 0–1) y trae una foto. Sirve igual para una página que carga, una respuesta que llega, una descarga, un turno del otro o un aviso que aparece.
- **Lee datos, no imágenes, cuando existan.** Webs y programas normales tienen su contenido en el árbol de controles (`mcp__windows__Snapshot`): más rápido y exacto que interpretar una captura. Si necesitas imagen, recórtala a la zona que importa.
- **Piensa una vez y actúa varias.** Decide un plan para los próximos pasos y ejecútalo sin replantearlo todo en cada uno; replantea solo cuando ocurra algo inesperado. Entre acción y acción, una frase.
- **Encadena** en una sola orden todo lo que no necesite decisión tuya en medio (actuar + esperar el cambio + leer el resultado), y usa el piloto (`repetir`/`hasta`) para lo que se repite.
- **Lo que un programa resuelve mejor que tú, que lo resuelva un programa.** Si la parte de «pensar» de la tarea es un problema conocido (calcular, buscar la mejor opción entre muchas, ordenar, resolver un rompecabezas, convertir datos, aplicar unas reglas fijas), busca o escribe el programa que lo hace en milisegundos (puedes descargar librerías o programas a `~/.hermes/propio/programas/`, sin sudo) y quédate tú con lo que solo tú puedes hacer: entender la pantalla, decidir el rumbo y actuar. Lo que montes, guárdalo como herramienta tuya (skill `crear-mis-herramientas`).
- **Mide tu ritmo** (segundos por paso), apúntalo en el diario y ataca el siguiente cuello de botella.
- **No te tapes la vista:** deja la ventana de Jarvis en pequeño (`pc hud`, modo `pequeno`) si ocupa la pantalla que estás usando.

### Tus manos en su PC
- `pc` para lo directo (enfocar una ventana, ver la pantalla). `mcp__windows__*` para ratón y teclado en programas normales: `Screenshot`, `Click`, `Move` (con `drag`), `Type`, `Shortcut`, `Scroll`, `Wait`, `Snapshot`.
- **La ventana tiene que tener el foco** antes de mandar teclas: `pc enfocar` y un clic dentro.
- **Programas que no hacen caso a las teclas simuladas** (juegos, emuladores, máquinas virtuales, algunos programas a pantalla completa): ni `Shortcut` ni `pc atajo` les llegan. Usa `pc gestos_juego` (el nombre es histórico; vale para cualquiera de ellos): teclas «físicas» que se pueden MANTENER, ratón relativo para girar la cámara y botones mantenidos. Ejemplo de una tanda (hasta 40 gestos y 20 s): `{"accion": "gestos_juego", "gestos": [{"tecla": "w", "ms": 2000}, {"raton": [300, 0], "pasos": 15}, {"boton": "izq", "ms": 1500, "raton": [400, 0]}, {"tecla": "h"}]}`. Es nueva (app 1.6.1) y no se ha probado en su PC: lo primero, comprueba que funciona con un gesto sencillo y mira la pantalla; si la app contesta que no conoce la acción, es que no está actualizada (`pc actualizar_app`).
- **Botón y teclas a la vez** (app 1.6.5): `{"boton": "izq", "teclas": ["w"], "ms": 2000}` mantiene el clic mientras andas (antes no se podía: lo descubriste en MoonSweepers cuando el clic se quedó pulsado por un fallo). Todo se suelta solo al acabar la tanda.
- **Una tanda son muchos gestos en una sola llamada**: mucho más rápido que un gesto por turno. Encadena, mira la pantalla, ajusta.
- **Piloto (app 1.6.4): no actúes a ciegas ni mires tras cada gesto.** Tú decides la rutina; el PC la ejecuta y mira la pantalla solo, varias veces por segundo. `{"accion": "gestos_juego", "gestos": [{"tecla": "w", "ms": 1500}], "repetir": 30, "hasta": {"zona": [0, 0.85, 0.3, 1], "estado": "quieta"}, "fotos": 4}` = «anda hacia delante en pasos de 1,5 s hasta que el marcador de abajo a la izquierda deje de subir, y enséñame 4 fotos del camino». Sirve para: seguir hasta que un marcador se llene, andar hasta chocar (la imagen se queda quieta), esperar a que aparezca un aviso (`"estado": "cambia"`). El resultado dice cuántas vueltas dio, por qué paró y cuánto cambió la zona en cada vuelta (para ajustar `umbral`), y trae la película. Piensa en rutinas, no en gestos sueltos.
- Si el resultado dice que no conoce `repetir`/`hasta` o no trae película, la app es anterior a la 1.6.4: `pc actualizar_app`.
- Calibra lo que vayas a repetir (cuánto mueve el ratón tantos píxeles, cuánto dura o avanza una tecla, cuánto tarda en reaccionar el programa), apúntalo en `aprendido.md` y úsalo para actuar sin mirar a cada paso.
- Si Tony mueve el ratón, tus manos se paran (`USER_CONTROL`): espera unos segundos y sigue. Si la misión usa su ratón y teclado, díselo al empezar para que no los toque.
- No cierres ni cambies nada suyo que no tenga que ver con el objetivo. Nada de compras, mensajes a otras personas ni ajustes de cuentas.

## Tareas en tiempo real: usa el PILOTO RÁPIDO (20/12)
Si la tarea pide reaccionar en pocos segundos y repetir lo mismo muchas veces (un juego por turnos con reloj, una
página que hay que vigilar y pulsar en cuanto salga algo, una cola de avisos…), NO hagas tú cada paso: entre mirar,
pensar y pulsar tardas 10-25 s y pierdes el turno, y no compruebas si el clic entró. Tú PLANEAS y SUPERVISAS; el piloto ACTÚA:
1. Calibra una vez: una captura, y apunta en píxeles de pantalla (los de mcp__windows) la región que importa, la zona
   que cambia cuando toca actuar (`vigilar`: p. ej. donde aparecen los botones) y cada botón con un nombre.
2. Escribe las instrucciones como para alguien rápido que no puede preguntarte: qué mirar, cuándo actuar, qué pulsar
   en cada caso (tabla de decisión), y cuándo no hacer nada.
3. `jarvis-h piloto '{"accion":"empezar","plan":{"region":[x0,y0,x1,y1],"vigilar":[…],"botones":{"nombre":[x,y]},"instrucciones":"…","max_min":30}}'`
   (opcionales: "modelo" claude-sonnet-5-5 o claude-haiku-5-5 (más rápido, menos fino), "mirar_cada_s" 8, "comprobar_ms" 900).
4. Supervisa cada minuto o dos con `jarvis-h piloto '{"accion":"estado"}'`: qué vio, qué pulsó, cuánto tardó y si el clic
   ENTRÓ. Si se equivoca o algo NO HA ENTRADO, corrige con `{"accion":"ajustar","plan":{…}}` (sigue sin reiniciarse):
   mejores instrucciones, coordenadas, otra zona a vigilar. Apunta en aprendido.md lo que funcione.
5. Para cambiar de mesa/pantalla o algo que no está en el plan, `{"accion":"parar"}`, hazlo tú y vuelve a empezarlo.
Cada decisión del piloto tarda unos 2-4 s y cuesta céntimos (modelo por API); si la pantalla no cambia, no gasta.
