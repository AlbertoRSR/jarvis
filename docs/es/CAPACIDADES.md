# Qué puede hacer Jarvis

Jarvis es un asistente personal que vive en un servidor tuyo y con el que hablas por voz (en el PC y en el móvil) o por Telegram. Este documento explica, sin tecnicismos, qué sabe hacer, con ejemplos de frases que se le pueden decir. Los ejemplos son orientativos: Jarvis interpreta lo que quieres decir, no necesita frases exactas.

Si buscas cómo funciona por dentro, lee [ARQUITECTURA.md](ARQUITECTURA.md). Para instalarlo, [INSTALACION.md](INSTALACION.md).

## Índice

1. [Cómo se habla con Jarvis](#1-cómo-se-habla-con-jarvis)
2. [Conversación, preguntas y búsquedas](#2-conversación-preguntas-y-búsquedas)
3. [Memoria: se acuerda de lo que habláis](#3-memoria-se-acuerda-de-lo-que-habláis)
4. [Correo, agenda y encargos para más tarde](#4-correo-agenda-y-encargos-para-más-tarde)
5. [Tu PC con Windows](#5-tu-pc-con-windows)
6. [Juegos](#6-juegos)
7. [Rutinas que le enseñas hablando](#7-rutinas-que-le-enseñas-hablando)
8. [Se ajusta y se mejora a sí mismo](#8-se-ajusta-y-se-mejora-a-sí-mismo)
9. [Encargos grandes: el equipo y el becario](#9-encargos-grandes-el-equipo-y-el-becario)
10. [Tus chats de Claude Code y el mapa de documentos](#10-tus-chats-de-claude-code-y-el-mapa-de-documentos)
11. [Resúmenes de vídeos de YouTube](#11-resúmenes-de-vídeos-de-youtube)
12. [Tu periódico de cada mañana](#12-tu-periódico-de-cada-mañana)
13. [Mercados y trading](#13-mercados-y-trading)
14. [Avisos que llegan solos](#14-avisos-que-llegan-solos)
15. [La app: lo que ves en pantalla](#15-la-app-lo-que-ves-en-pantalla)
16. [Qué necesita cada cosa (servicios externos)](#16-qué-necesita-cada-cosa-servicios-externos)
17. [Lo que no hace y cosas a tener en cuenta](#17-lo-que-no-hace-y-cosas-a-tener-en-cuenta)

---

## 1. Cómo se habla con Jarvis

Jarvis es **uno solo**, hables por donde hables. Lo que le cuentas por voz lo sabe cuando le escribes por Telegram, y al revés. Si una cosa ya la ha hecho por una vía (por ejemplo, mandar un correo), no la repite porque se lo pidas por otra.

| Vía | Cómo se usa |
|---|---|
| **Voz en el PC** | Con la app Jarvis HUD abierta, dices «Hey Jarvis» y hablas con normalidad. Puedes interrumpirle. Si dejas de hablar un rato, cuelga solo para no gastar. |
| **Voz en el móvil** | Una página web que se instala como app en el móvil. Solo funciona dentro de tu red privada (Tailscale). |
| **Chat de la app** | Si no hay clave de voz, la app del PC y la web del móvil enseñan un chat escrito. |
| **Telegram** | Le escribes o le mandas notas de voz a su bot. Te contesta por escrito (y puede contestar con voz). |

Algunas cosas útiles:

- «Cuelga» o «corta la llamada»: la app cuelga. «Ponme Discord delante y cuelga» hace lo primero y luego cuelga.
- «Para», «déjalo»: detiene lo que esté haciendo.
- «Empieza una conversación nueva»: Jarvis arranca limpio en todas las vías a la vez (es como mandar `/new` en Telegram).
- «Adiós», «hasta luego»: la app entiende que te despides y cuelga.

## 2. Conversación, preguntas y búsquedas

Puedes charlar con él, pedirle opinión o preguntarle cosas. Para lo que cambia con el tiempo (el tiempo, precios, horarios, noticias) busca en internet y te dice de dónde lo ha sacado.

- «¿Qué tiempo hará mañana?»
- «¿A cuánto está el bitcoin?»
- «¿A qué hora abre la biblioteca el sábado?»
- «Revísame este trabajo» (lo pasa a su «becario», ver [punto 9](#9-encargos-grandes-el-equipo-y-el-becario))

Tiene además algunas herramientas instantáneas propias, como el **tiempo** de cualquier sitio (Open-Meteo) y el **precio de cualquier criptomoneda** (CoinGecko), que contestan en menos de un segundo sin buscar en la web.

## 3. Memoria: se acuerda de lo que habláis

- **Busca solo en lo que habéis hablado.** Antes de cada respuesta, un programa busca en todas vuestras conversaciones (voz y Telegram) lo que viene al caso y se lo pone delante. No tienes que pedirle que «haga memoria».
- **Apunta datos estables de tu vida.** Cada noche un programa lee las conversaciones del día y anota lo que seguirá valiendo (tus cosas, tu gente, tus proyectos, tus preferencias).
- **Tiene notas fijas** con lo esencial (acuerdos contigo, estado de tus proyectos, preferencias).
- **Sabe lo que ya ha hecho.** Lleva un registro de todo lo que ha hecho con efectos (envíos, encargos, avisos). Puedes preguntarle si ya hizo algo.

Ejemplos:

- «¿Te acuerdas de qué plantas tengo?»
- «¿Qué te dije ayer del proyecto de robótica?»
- «¿Ya le has mandado el correo al profesor?»

## 4. Correo, agenda y encargos para más tarde

### Correo y agenda

- Lee, resume y busca en tus cuentas de correo: Gmail (con la skill google-workspace de Hermes) y otras cuentas por IMAP (con el programa himalaya). Una cuenta se puede marcar como **solo lectura**.
- Prepara respuestas, pero **solo envía si le dices que sí** (a tu propio correo sí puede mandar sin preguntar, por ejemplo un archivo).
- Mira y apunta citas en Google Calendar.

Ejemplos: «¿Tengo correos importantes?», «¿Qué tengo mañana?», «Apúntame dentista el jueves a las 5».

### «Cuando pase X, haz Y» (pendientes)

Jarvis solo piensa cuando alguien le habla. Para cumplir un encargo futuro, lo apunta y un vigilante (un programa sin IA que mira cada minuto) le despierta cuando se cumple la condición. Lo que haga te llega por Telegram. Condiciones posibles:

| Cuándo | Ejemplo |
|---|---|
| A una fecha y hora | «A las 18:00 recuérdame llamar al taller» |
| Cuando llegue un correo a Gmail que cumpla una búsqueda | «Avísame cuando conteste Ana» |
| Cuando termine una tarea del equipo | «Cuando el equipo termine el estudio, revísalo y mándamelo» |
| Cuando termine un resumen de YouTube | «Cuando esté el PDF, mándaselo también a mi correo» |
| Cuando aparezca o cambie un archivo | «Cuando aparezca el informe en esa carpeta, avísame» |

### Vigilantes de correo

Para enterarte de correos sin preguntar. Un programa mira los buzones cada X minutos y te avisa por Telegram.

- Modo **todos**: cada correo nuevo que cumpla un filtro (sin IA, gratis).
- Modo **importantes**: una IA barata decide cuáles merecen aviso, con el criterio que le des (por defecto: personas concretas que te piden algo, nada automático).
- Puede terminar tras el primer aviso («avísame cuando llegue la factura») o despertar a Jarvis para hacer algo con el correo («cuando llegue la factura, guárdala»).
- Nunca avisa dos veces del mismo correo y nunca mueve, marca ni borra correos.

Ejemplos: «Avísame de lo importante del correo del trabajo», «Durante dos días dime cada correo de la universidad».

## 5. Tu PC con Windows

Con la app Jarvis HUD abierta en tu PC, Jarvis puede usarlo como un mayordomo que tiene las llaves. **Antes de tocar algo visible, la app te avisa en pantalla (y por voz)**; puedes configurar que solo avise, que avise y espere unos segundos, o que pregunte siempre.

### Órdenes directas

| Qué | Ejemplos |
|---|---|
| Abrir aplicaciones, webs y carpetas | «Ábreme Spotify», «Ponme YouTube», «Ábreme la carpeta de descargas» |
| Buscar dentro de una web (YouTube, Google, Wikipedia, Amazon, Twitch) | «Busca en YouTube vídeos de guitarra» |
| Pestañas del navegador | «Ponme la pestaña del correo», «Cierra la pestaña de YouTube» (pregunta antes) |
| Ventanas | «¿Qué tengo abierto?», «Maximiza Chrome», «Pon Discord a la derecha», «Minimiza Spotify» |
| Escribir por ti donde está el cursor | «Escribe "llego en 10 minutos"» |
| Atajos de teclado | «Abre una pestaña nueva», «Pulsa Alt+Tab» |
| Volumen general y de cada programa | «Baja el volumen», «Silencia Chrome», «Baja el juego al 30 %» |
| Música (teclas multimedia) | «Pasa la canción», «Pausa la música» |
| Spotify (cuenta Premium) | «Pon mi playlist de estudiar», «Baja Spotify al 15 %», «Ponla en mi móvil», «¿Qué está sonando?» |
| Discord | «Mutéame», «Llama a Laura» (entra en el canal que tengas apuntado para esa persona), «Sácame de la llamada», «Bájale el volumen a Laura» |
| Buscar y abrir archivos (con Everything) | «Busca el PDF de Física», «Ábrelo» |
| Estado del PC | «¿Por qué va lento el PC?», «¿Qué temperatura tiene la gráfica?» |
| Cerrar programas | «Cierra Spotify» (siempre pregunta antes) |
| Bloquear, apagar, reiniciar, suspender | «Bloquea el ordenador», «Apaga el PC en 2 minutos» (pregunta antes y hay cuenta atrás; «¡cancela!» lo para) |
| Ver tu pantalla | «¿Qué pone en mi pantalla?», «¿Dónde está el botón de exportar?» (hace una captura, la mira y se borra a las 24 h) |
| Su propia ventana | «Ponte en grande», «Hazte pequeño», «Ábreme el mapa», «Saca los chats a otra ventana» |
| Clips de partida (Medal) | «Jarvis, guarda eso» |
| La propia app | «¿Qué versión de la app tengo?», «Actualízate» |
| Su chuleta | «¿Qué sabes hacer?» abre la ventana «Qué sé hacer», que se genera sola a partir de sus herramientas |

### Las «manos»: usar el PC como una persona

Para lo que no es una orden directa (pulsar un botón dentro de una web, rellenar un cuadro, elegir un resultado, cambiar un ajuste de una app), Jarvis usa **Windows-MCP**: lee los botones y controles de las ventanas y los pulsa, escribe y se desplaza. Por seguridad está instalado sin las herramientas peligrosas (PowerShell, registro de Windows, archivos y procesos). Si mueves el ratón, recuperas el control al instante.

- «Busca *Alien* en Disney+ y ponla»
- «En Discord, abre el chat de Laura»

### Rapidez

Las órdenes directas por voz las resuelve una parte rápida de Jarvis (los «reflejos») en uno o dos segundos. Si algo exige pensar, recordar o buscar, pasa sola al Jarvis completo, sin que tengas que hacer nada.

## 6. Juegos

- Conoce tus juegos instalados de Steam, Epic, Ubisoft, EA y Xbox y te dice cuáles tienen actualización.
- Abre un juego aunque digas el nombre a medias («el Forza», «r6») y activa solo el **modo juego** (más prioridad al juego y a la voz, alto rendimiento y, si los tienes preparados, perfiles de MSI Afterburner). Al cerrar el juego, todo vuelve a la normalidad.
- Mientras juegas vigila FPS, temperaturas y ping (con MSI Afterburner y RivaTuner) y te avisa si algo va mal. Los límites se cambian hablando.
- Instala y desinstala juegos (siempre pregunta antes; al instalar te dice el espacio libre de cada disco).
- Apunta cuánto juegas y a qué, aunque el PC esté apagado cuando preguntas.
- Te recomienda a qué jugar según tus costumbres y el tiempo que tengas.
- Vigila tu lista de deseados (Steam, Instant Gaming y Eneba) y te avisa de las buenas ofertas por Telegram.
- Puede manejar un juego con teclado y ratón «físicos» (mantener teclas, girar la cámara, mantener clic) para retos sencillos.

Ejemplos: «¿Qué juegos tengo con actualización?», «Ponme el Fortnite», «¿A cuántos FPS voy?», «Avísame solo si la gráfica pasa de 85 grados», «¿Cuánto he jugado esta semana?», «Tengo media hora, ¿a qué juego?», «¿Hay alguna oferta de mi lista de deseados?».

## 7. Rutinas que le enseñas hablando

Una rutina es un programa pequeño que le enseñas con palabras. La ejecuta un motor **sin IA** (rápido y fiable). Se puede lanzar:

- **por una frase**: «Cuando te diga "modo estudio", abre Spotify, pon la lista de lofi y abre el temario»;
- **a una hora**: «De lunes a viernes a las 8, ábreme el correo»;
- **por un evento del PC**: al encenderlo, al abrir un programa o al empezar un juego.

Los pasos pueden ser cualquier orden del PC, Spotify o Discord, esperar, decirte algo por voz, un aviso en pantalla, un mensaje de Telegram, pedirle algo al propio Jarvis (para saludos o resúmenes que cambian cada día) y **condiciones** («si ya tengo abierta la pestaña de Disney+…», «si es entre semana…», «si están conectados los cascos…»). También hay **modos con fin**: «modo estudio hasta las 8» (durante ese tiempo la app vigila si abres un juego y te lo recuerda).

Ejemplos: «¿Qué rutinas tengo?», «Borra la rutina de buenas noches», «Pausa la rutina del correo».

## 8. Se ajusta y se mejora a sí mismo

- **Reglas que le das.** «A partir de ahora…», «no me digas…», «avísame siempre que…». Las apunta en un cuaderno que se le pone delante en cada respuesta, por voz y por Telegram, desde ese mismo momento.
- **Ajustes de sus programas.** Cambia él mismo valores con límites: cómo avisa antes de usar tu PC, los grados de la gráfica para avisar jugando, si usa la voz en directo o la vía barata… «Pregúntame antes de tocar mi ordenador», «no hace falta que lo digas en voz alta».
- **Herramientas propias.** Si le pides algo que se va a repetir y no tiene cómo hacerlo, puede crearse una herramienta pequeña y rápida, probarla y usarla desde ese momento.
- **El taller.** Para cambios grandes en sus programas (la app, el puente de voz, sus complementos), encarga el trabajo a un programador (Claude Code) que trabaja aparte, con copias de seguridad, y te avisa al terminar.
- **Misiones largas.** Para un objetivo de muchos pasos («aprende a…», «consigue que…»), lanza una misión que trabaja aparte, sin límite de turnos, con su propio método (mirar, leer el manual, probar, medir, apuntar lo aprendido). Te va contando los hitos por voz; puedes seguirla en directo desde el móvil, darle pistas a mitad («ve más rápido») o pararla.

Ejemplos: «A partir de ahora no me leas los correos de publicidad», «Avísame solo si la gráfica pasa de 85 grados», «Aprende a jugar a este juego y consigue pasar el primer nivel», «¿Cómo va la misión?».

> El taller y las misiones usan Claude Code con una suscripción de Claude. Jarvis vigila el límite de uso de esa suscripción para dejar margen para ti y para otras tareas (por ejemplo, el periódico).

## 9. Encargos grandes: el equipo y el becario

Jarvis hace de secretario: lo del día a día lo resuelve él, y lo que exige pensar mucho lo delega.

- **El becario** es un ayudante con un modelo más potente para trabajo fino en directo: revisar un documento tuyo, escribir algo importante.
- **El equipo de especialistas** lo dirige un **CEO**, que recibe el encargo de Jarvis por un tablero de tareas (Kanban), lo reparte, revisa el resultado y decide si está listo. Especialistas incluidos:

| Especialista | Para qué |
|---|---|
| Investigador | Información fiable, datos, competencia y mercado, con fuentes |
| Periodista | Noticias de actualidad con fecha y fuente (también lo que se comenta en X) |
| Economista | Mercados, empresas, cripto, con datos reales; prepara el informe diario de trading |
| Marketing | Estrategia, mensajes, campañas, emails para vender |
| Programador | Webs, scripts y automatizaciones (no despliega nada sin tu permiso) |
| Diseñador | Identidad visual, maquetas, páginas e imágenes; convierte sus diseños a PDF |
| Abogado | Orientación legal (normativa española y europea) para tus proyectos |

Ejemplos: «Encarga al equipo un estudio de mercado para mi negocio», «¿Cómo va el encargo del equipo?».

Cada encargo al equipo cuesta bastante más que hablar con Jarvis, así que solo lo usa cuando hace falta; si duda, te pregunta.

## 10. Tus chats de Claude Code y el mapa de documentos

- **Secretario de tus chats de Claude Code.** Si tienes chats de Claude Code trabajando en el servidor, Jarvis puede ver cuáles hay, escribirles de tu parte y contarte lo que contestan. Si tardan, te avisa cuando respondan (por la misma vía por la que se lo pediste). Los chats se configuran en `programas/sesiones-claude/sesiones.py`.
  - «Dile al programador que ya he probado el cambio»
  - «¿Qué ha respondido el chat de estudios?»
- **Mapa de documentos.** La app enseña los archivos de tus proyectos como burbujas en 3D. Jarvis puede buscar un documento y llevarte volando hasta él, o abrir la ventana de chats.
  - «Enséñame en el mapa el informe de ventas», «Abre el mapa de documentos», «Ábreme la ventana de chats»

### Lo hace él en tu ordenador

- «Conéctame el Gmail», «sácame una clave de Groq», «cambia este ajuste»: se ofrece a hacerlo en tu PC. Para en contraseñas, captchas y pagos, que son tuyos, y pide tu sí antes de dar permisos, aceptar condiciones, enviar, publicar o borrar ([cómo funciona](INSTALACION.md#jarvis-lo-hace-en-tu-ordenador)).

### Agentes propios y el Programador

Jarvis puede **crear una IA para un trabajo concreto**, con su carpeta, sus instrucciones, su memoria y, si quieres, su horario. Se lo pides contándole el problema y él elige: muchas veces basta con un programa o una rutina. Trabajan con Claude Code, Codex o Gemini CLI.

- «Quiero una IA que me lleve las facturas»
- «Dile al de facturas que faltan las de noviembre», «¿Qué agentes tengo?», «Para al de los guiones»
- «Dile al programador que por las mañanas no me llega el aviso»: el **Programador** es el agente que mantiene tu Jarvis. Diagnostica, te explica el cambio y lo hace con tu sí.

## 11. Resúmenes de vídeos de YouTube

Hace un PDF con una guía de lectura, un resumen explicado y un resumen detallado de un vídeo o de una lista entera, y te lo manda por Telegram. Gemini «ve» los vídeos y Claude redacta.

- **Cuesta dinero** (orientativo: unos 1,2 $ por hora de vídeo). Antes de encargarlo te dice el coste y te da dos opciones: **normal** (rápido, a la hora que elijas, incluso de madrugada) o **por lotes** (mitad de precio, pero tarda: normalmente 1-3 horas, sin garantía).
- Puedes ver la cola, cambiar la hora, cancelar, reintentar uno que falló (sin pagar dos veces lo ya hecho) o pedir que te reenvíe un PDF.

Ejemplos: «Resúmeme este vídeo», «¿Cuánto costaría resumir esta lista?», «¿Cómo van mis vídeos?», «Mándame otra vez el último resumen».

## 12. Tu periódico de cada mañana

Cada madrugada un programa con Claude prepara un **periódico personal en PDF** con las secciones que tú elijas (en el ejemplo: portada, tu día, inteligencia artificial, ciencia, espacio, tecnología, mercados, España, mundo…), con fotos, fuentes y el estado de cada noticia (anunciado, preprint, verificado, oficial…). No repite noticias ya contadas salvo que hayan avanzado. Jarvis te lo manda por la mañana.

Se cambia hablando: «hazme uno sobre arquitectura y fútbol», «quita los mercados», «llámalo La Gaceta de Marta». Lo prepara tu motor de agentes (Claude Code es el más probado) y gasta bastante de esa suscripción.

## 13. Mercados y trading

Opcional, para quien opera en bolsa. **Nada de esto es asesoramiento financiero**: Jarvis nunca dice «compra» o «vende» ni cuánto invertir.

- **Informe diario** (lunes a viernes): el economista, con noticias del periodista y datos de mercado reales (Alpaca, EODHD, Binance, FRED, Finnhub), prepara ideas con escenarios, niveles y riesgos. Te llega por Telegram por la mañana.
- **Preguntas sobre el informe**: «Más de NVDA», «¿Cómo van las ideas?». Si comentas tus gustos («menos cripto»), el economista los tiene en cuenta desde el siguiente informe.
- **Marcador semanal** con precios reales y **revisor semanal a ciegas**: primero juzga el razonamiento sin conocer los resultados y después los compara, para que el economista mejore sin sobrecorregir.
- **Alertas de mercado** cada 5 minutos.
- **Mauricio**: un asistente de trading aparte, con su propio bot de Telegram, que aprende cómo operas a partir de tu diario de operaciones y de por qué las haces.

## 14. Avisos que llegan solos

Sin que preguntes, te llegan por Telegram:

- lo que hayas pedido con «cuando pase X» y los vigilantes de correo;
- el resultado de los encargos del equipo, del taller y de las misiones (los intermedios no, para no llenarte de mensajes);
- **problemas del servidor**: un vigilante revisa cada 10 minutos que Jarvis, los servicios, las claves, el disco y la memoria estén bien, y avisa solo cuando algo pasa a estar mal (y otra vez cuando se arregla);
- **falta de saldo** en un proveedor de IA (y cuando vuelve a funcionar);
- ofertas de juegos, alertas de mercado, el informe diario y el periódico, si los usas.

## 15. La app: lo que ves en pantalla

La app Jarvis HUD (Windows) es la ventana de Jarvis en tu PC. Sale completa, en 3D, si el PC tiene buena gráfica; si no, ligera, con lo mismo en 2D. Cómo se usa: [JARVIS-HUD.md](JARVIS-HUD.md). Tiene:

- **chat escrito** cuando no hay clave de voz: el mismo Jarvis, con lo que habéis hablado por Telegram;
- modo pequeño, normal y **grande** (ocupa toda la pantalla; en 3D, transparente y dejando pasar el ratón);
- pestañas que se abren dentro de su ventana o aparte: **mapa de documentos**, **chats de Claude Code**, **oficina** (tus agentes y el equipo de especialistas trabajando en sus mesas, según el tablero real) y **«Qué sé hacer»**;
- **arranque seguro**: si la última vez no se cerró bien, abre solo el chat;
- cifras del PC (procesador, memoria, gráfica);
- un aviso propio por encima de todo cuando Jarvis va a usar el PC;
- actualización sola por la noche o cuando se lo pides. El servidor también se pone al día solo, con versiones firmadas y vuelta atrás.

La oficina se cambia hablando: aspecto y sitio de cada uno, salas, muebles, carteles y personajes decorativos, todo con deshacer. En la oficina hay una mosca que anda, vuela, come y se asusta. Funciona con unas reglas sencillas, sin gastar IA.

## 16. Qué necesita cada cosa (servicios externos)

| Capacidad | Depende de |
|---|---|
| Jarvis en general, becario, equipo | API de Anthropic, OpenAI o Gemini, o una suscripción ([qué cambia](INSTALACION.md#1-clave-de-api-o-suscripción)); reserva opcional en xAI (Grok) |
| Telegram | Un bot de Telegram |
| Voz en el PC y el móvil | API de OpenAI (voz en tiempo real); Groq para confirmar «Hey Jarvis» |
| Voz del móvil | Tailscale (red privada) |
| Notas de voz en Telegram | Groq (transcripción) y xAI (voz), configurados en Hermes |
| Gmail y Calendar | Cuenta de Google autorizada (skill google-workspace de Hermes) |
| Otras cuentas de correo | Acceso IMAP (himalaya) |
| Memoria a largo plazo en la nube | Honcho (opcional, de Hermes) |
| Búsquedas en X | xAI |
| Spotify | Cuenta Premium y una «app» de desarrollador de Spotify |
| Discord | Una «app» de desarrollador de Discord |
| Control del PC y manos | La app Jarvis HUD abierta, túnel SSH y Windows-MCP |
| Buscar archivos del PC | Everything (voidtools) |
| Rendimiento en juegos | MSI Afterburner y RivaTuner |
| Resúmenes de YouTube | Gemini (Google) y Claude |
| Agentes, Programador, periódico, taller y misiones | Claude Code, Codex o Gemini CLI con tu cuenta |
| Datos de mercado | Alpaca, EODHD, Binance, FRED, Finnhub (claves gratuitas) |
| Oído en directo (juez de voz) | Una gráfica para whisper.cpp (recomendado) |

## 17. Lo que no hace y cosas a tener en cuenta

- **Cuesta dinero.** Cada respuesta de Jarvis y cada encargo al equipo es una llamada de pago. La voz en tiempo real cobra por minuto de línea abierta (orientativo: unos 3 $ por hora), por eso la app cuelga sola tras unos segundos de silencio y «aparca» la voz mientras Jarvis trabaja. El contador de gasto interno de Hermes se queda corto: la referencia es la consola de cada proveedor.
- **Pide permiso para lo delicado**: enviar correos a otras personas, cerrar programas o pestañas, apagar el PC, instalar o desinstalar juegos, cambios grandes en otros chats.
- **Solo usa tu PC con la app abierta**, y puedes quitarle el permiso desde la app.
- **No opera en bolsa ni da consejos de inversión.**
- **En Telegram, los cambios en sus instrucciones no se notan hasta que mandas `/new`**: Hermes guarda las instrucciones al empezar cada conversación.
- **Funciona en Windows (PC) y Linux (servidor).** La app es para Windows 11.
