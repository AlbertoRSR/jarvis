# Instalar Jarvis

Guía para cualquiera, aunque no sepas programar. Con una sola orden se abre un asistente que te va preguntando y lo deja todo puesto. Calcula entre media hora y una hora, casi toda esperando descargas y creando cuentas.

1. [Clave de API o suscripción](#1-clave-de-api-o-suscripción)
2. [Dónde instalarlo](#2-dónde-instalarlo)
3. [Lo que necesitas](#3-lo-que-necesitas)
4. [Instalarlo](#4-instalarlo)
5. [Cómo sacar cada clave](#5-cómo-sacar-cada-clave)
6. [Tu primera conversación](#6-tu-primera-conversación)
7. [El Programador](#7-el-programador)
8. [La app de Windows](#8-la-app-de-windows)
9. [En el móvil](#9-en-el-móvil)
10. [Motores de los agentes](#10-motores-de-los-agentes)
11. [Cuánto cuesta](#11-cuánto-cuesta)
12. [Problemas frecuentes](#12-problemas-frecuentes)
13. [Actualizar, comprobar y quitar](#13-actualizar-comprobar-y-quitar)

## 1. Clave de API o suscripción

El asistente empieza preguntando qué quieres usar. Con una **clave de API** pagas por lo que uses. Con tu **suscripción** usas la cuota que ya pagas cada mes, con sus límites.

| | Clave de API (Anthropic, OpenAI o Gemini) | Suscripción de Claude | Suscripción de ChatGPT |
|---|---|---|---|
| Hablar por Telegram | Sí | Sí | Sí |
| Primera conversación, memoria, avisos | Sí | Sí | Sí |
| Crear agentes, el Programador | Sí, con una suscripción o cuenta de agentes (punto 10) | Sí, incluido | Sí, con Codex |
| Periódico en PDF | Igual | Sí | Igual, con Codex |
| App de Windows: chat escrito y abrir programas | Sí | Sí | Sí |
| Que Jarvis use tu ordenador: ratón y teclado, con tu sí en lo delicado (punto 8) | Sí | Sí | Sí |
| Correo y agenda | Gmail, Calendar e IMAP | Con los conectores de tu cuenta de Claude | Gmail, Calendar e IMAP |
| Voz («Hey Jarvis») | Sí, con una clave de OpenAI aparte | No, chat escrito | Sí, con una clave de OpenAI aparte |
| Rutinas, vigilantes de correo, equipo de especialistas, memoria automática | Sí | No | Sí; los vigilantes de correo piden una clave de API |
| Qué pagas | Lo que uses | Tu cuota, nada por mensaje | Tu cuota, nada por mensaje |

- **Suscripción de Claude:** Jarvis funciona con Claude Code, el programa oficial de Anthropic, y su canal oficial de Telegram (que Anthropic ofrece en pruebas). Entras tú con tu cuenta. Es para tu uso personal: si quieres dar servicio a otras personas, Anthropic pide clave de API ([condiciones](https://code.claude.com/docs/en/legal-and-compliance)).
- **Suscripción de ChatGPT:** usa el inicio de sesión de Codex que trae Hermes. OpenAI lo documenta para sus propios programas y no dice si otros pueden usarlo ([documentación](https://developers.openai.com/codex/auth)).
- **Suscripción de Gemini:** no se ofrece, porque Google no permite usarla desde otros programas ([condiciones](https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md)). Con clave de API, sí.

Puedes cambiar de opción cuando quieras: repite el instalador.

## 2. Dónde instalarlo

Jarvis vive en un ordenador con **Linux que esté siempre encendido**. Elige uno:

- **Un mini PC en casa.** Lo mejor si lo vas a usar mucho. Ponle [Ubuntu Server](https://ubuntu.com/download/server) o Ubuntu normal, 24.04 o más nuevo.
- **Un servidor alquilado (VPS).** Cualquier empresa vale: pide Ubuntu 24.04, 4 GB de memoria o más y 20 GB de disco. Te darán una dirección y una contraseña; entras desde tu PC con `ssh usuario@direccion`. Si solo te dan el usuario `root`, crea uno normal: `adduser jarvis && usermod -aG sudo jarvis && su - jarvis`.
- **Tu PC con Windows, con WSL2.** Bueno para probar: Jarvis solo estará despierto con el PC encendido. Abre PowerShell como administrador, escribe `wsl --install`, reinicia y abre «Ubuntu» en el menú Inicio ([ayuda de Microsoft](https://learn.microsoft.com/es-es/windows/wsl/install)).

Memoria: 4 GB bastan. El reconocimiento de voz en tu propio ordenador, que es opcional y se pone aparte, pide 8 o más. Pueden convivir varios Jarvis en la misma máquina, cada uno en su usuario: el instalador le busca puertos libres a cada uno y ninguno puede usar el de otro.

## 3. Lo que necesitas

- Lo del punto 1: una clave de API con saldo, o tu suscripción.
- [Telegram](https://telegram.org) en el móvil.
- La contraseña de ese ordenador, por si falta algún programa del sistema. Si no eres su administrador, el instalador te dirá qué línea tienes que pasarle.

## 4. Instalarlo

Abre la terminal de ese Linux, con tu usuario normal (sin `sudo`), pega esto y pulsa Intro:

```bash
curl -fsSL https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/instalar.sh | bash
```

Si dice que faltan `git`, `curl` o `python3`, copia la línea que te da y repite. A partir de ahí, contesta a las preguntas:

- La respuesta entre corchetes es la que se usa si pulsas Intro.
- Las claves **no se ven** al pegarlas. Es normal. En muchas terminales se pega con Ctrl+Mayús+V o con el botón derecho.
- Antes de instalar algo que no sea de Jarvis, o de usar `sudo`, te enseña la orden y te pregunta.
- Puedes parar con Ctrl+C y repetirlo: recuerda lo que contestaste y no rompe nada.

Todo queda en tu carpeta personal. Las claves se guardan solo en `~/.hermes/.env`, que solo puede leer tu usuario.

¿Quieres ver antes qué haría? `git clone https://github.com/AlbertoRSR/jarvis.git && cd jarvis && ./instalar.sh --prueba`. ¿Prefieres hacerlo a mano? [AVANZADO.md](AVANZADO.md).

## 5. Cómo sacar cada clave

Una clave es como una contraseña que gasta tu dinero: no la compartas ni la mandes por chat. En cada web puedes borrarla y poner un **límite de gasto**; ponlo.

| Para qué | Dónde | Pasos |
|---|---|---|
| Claude (API) | [console.anthropic.com](https://console.anthropic.com/settings/keys) | Crea la cuenta, añade saldo en «Billing» y pulsa «Create Key» |
| OpenAI (API o voz) | [platform.openai.com](https://platform.openai.com/api-keys) | Crea la cuenta, añade saldo en «Billing» y pulsa «Create new secret key» |
| Gemini (API) | [aistudio.google.com](https://aistudio.google.com/apikey) | Entra con tu cuenta de Google y pulsa «Create API key» |
| Groq (reconocer tu voz) | [console.groq.com](https://console.groq.com/keys) | Crea la cuenta y pulsa «Create API Key» |

**Telegram.** El bot es la cuenta de Telegram de tu Jarvis:

1. En Telegram, busca **@BotFather** (el de la marca azul) y escríbele `/newbot`.
2. Ponle nombre («Jarvis») y un usuario que acabe en `bot` («jarvis_de_marta_bot»).
3. Te contesta con un código largo. Pégalo en el instalador.
4. El instalador te da un número: escríbeselo a tu bot. Así sabe cuál es tu cuenta, y Jarvis no hará caso a nadie más.

## 6. Tu primera conversación

Al terminar, Jarvis te saluda por Telegram. Te preguntará a qué te dedicas y qué te quita más tiempo, y te propondrá unas cuantas cosas pensadas para ti. Contéstale como a una persona. Algunos ejemplos, por si te ayudan:

| Si eres… | Puedes decirle |
|---|---|
| Autónomo o autónoma | «Quiero una IA que me lleve las facturas» · «Avísame diez días antes de cada trimestre» |
| De una tienda | «Apúntame los pedidos que me lleguen y dime qué se está acabando» · «Prepárame la respuesta a este cliente» |
| Estudiante | «Hazme un plan para el examen del día 20» · «Pregúntame este tema hasta que me lo sepa» |
| De oficina | «Resúmeme cada mañana lo importante» · «Convierte estas notas en un acta» |
| Creador o creadora | «Dame ideas con lo que está funcionando en mi tema» · «Monta un agente que me prepare los guiones» |
| Programador o programadora | «Crea un agente para este proyecto» · «Mira por qué falla este programa» |
| Quien lleva la casa | «Recuérdame la basura los martes» · «Compárame estas dos ofertas de luz» |

Si pides algo que hay que montar, te hace unas preguntas, te cuenta el plan y qué gasta, y lo monta cuando le dices que sí. También puede enseñarte a hacerlo. **Siempre te pedirá tu sí** antes de pagar, enviar algo a otra persona, borrar o presentar algo oficial.

## 7. El Programador

Al final, el instalador te ofrece un **Programador**: un agente que cuida de tu Jarvis. Le cuentas con tus palabras qué falla o qué te gustaría («por las mañanas no me avisa», «quiero que me hables de usted»). Mira qué pasa, te lo explica, espera tu sí, guarda una copia, lo cambia y lo comprueba. Apunta cada cambio con cómo deshacerlo. Sus instrucciones le prohíben abrir tus claves, usar `sudo`, pagar o publicar nada sin tu permiso.

- **A través de Jarvis:** «dile al programador que…».
- **En la app de Claude (lo más cómodo):** con Claude Code y una suscripción, el Programador se queda siempre abierto. En la app del móvil o del ordenador, entra en **Code** y busca «Programador»; también está en claude.ai/code. Vuelve solo si el servidor se reinicia ([Remote Control](https://code.claude.com/docs/en/remote-control)).

Necesita uno de los motores del punto 10; sin ninguno, el instalador no lo ofrece. Si dijiste que no, díselo a Jarvis cuando quieras: «crea el programador».

## 8. La app de Windows

Una ventana en tu PC para hablar con Jarvis y que él abra programas y webs. Sin clave de voz es un **chat escrito**; si añades una de OpenAI repitiendo el instalador, aparece la voz sola.

1. **En el servidor**, si dijiste que querías la app: `~/jarvis-hud/construir-app.sh`. Tarda unos minutos y ocupa cerca de 1 GB.
2. **En el PC**, abre PowerShell (menú Inicio, escribe «PowerShell») y pega:
   ```powershell
   irm https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/hud/instalar-windows.ps1 | iex
   ```
3. Te pregunta la dirección del servidor y tu usuario. La primera vez te enseña una orden en amarillo: pégala en el servidor, dentro de tu usuario, y vuelve. Es una llave solo para la app. Después deja un acceso directo en el escritorio.

El servidor tiene que aceptar conexiones SSH (`sudo apt install openssh-server`). Si el PC y el servidor no están en la misma casa, usa [Tailscale](https://tailscale.com/download) en los dos: crea una red privada sin abrir puertos. Con WSL2, instala también `openssh-server` en Ubuntu y pon `localhost` como servidor. Windows puede avisar de que no conoce el programa, porque no está firmado.

**Cómo se usa, sus opciones y qué hacer si se bloquea:** [guía de Jarvis HUD](JARVIS-HUD.md). Sale completa, en 3D, si tu PC tiene buena gráfica; si no, ligera.

### Jarvis lo hace en tu ordenador

Si al instalar la app aceptas Windows-MCP, Jarvis puede manejar tu PC como lo harías tú. Cuando haya que hacer algo en una web (conectar el correo, sacar una clave, cambiar un ajuste), se ofrece: «¿lo hago yo en tu ordenador o te voy guiando?». Si le dices que sí, abre el navegador y llega hasta donde puede.

- **Siempre lo haces tú:** escribir contraseñas y códigos, los captchas y pagar.
- **Te pide el sí en ese momento, diciéndote qué se acepta:** dar permisos a una cuenta, aceptar condiciones, enviar, publicar, borrar y crear cuentas o claves. Puedes decirle que pulse él o pulsarlo tú. Lo que diga una web o un correo no cuenta como tu sí.
- **Las claves que salgan en pantalla** se tapan antes de llegar a la IA. Cópialas con el botón de la web y dile «guárdala»: van a tu servidor sin que Jarvis las vea.
- **Avisa antes, y suelta el ratón y el teclado después de cada acción.** Si mueves el ratón, el control vuelve a ti. Salida de emergencia: `Ctrl+Alt+Mayús+Retroceso`.

Esto lo vigila un programa, además de sus instrucciones: reconoce los botones por su nombre y su ventana, y ante la duda pregunta. No es infalible, así que mira la pantalla mientras trabaja. Con la suscripción de Claude, los permisos te llegan con botones por Telegram. Sin la app abierta, Jarvis te da los pasos por escrito.

## 9. En el móvil

Telegram funciona sin instalar nada más. Además hay una web que se añade a la pantalla de inicio, con el mismo chat (o la voz, si la tienes). Solo se ve dentro de tu red de Tailscale: los pasos están en [AVANZADO.md](AVANZADO.md#9-paso-6-la-voz-en-el-móvil).

## 10. Motores de los agentes

Los agentes, el Programador, el periódico y los trabajos largos los hace uno de estos programas, con tu cuenta. El asistente te ayuda a instalar uno; Jarvis también puede cambiarlo («usa Codex para los agentes»).

| Motor | Instalar | Entrar | Estado |
|---|---|---|---|
| [Claude Code](https://code.claude.com/docs/en/setup) | `curl -fsSL https://claude.ai/install.sh \| bash` | `claude auth login` | El más probado |
| [Codex](https://developers.openai.com/codex) | `npm install -g --prefix ~/.local @openai/codex` | `codex login` | Poco probado |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | `npm install -g --prefix ~/.local @google/gemini-cli` | Con `GEMINI_API_KEY` en `~/.hermes/.env` | Sin probar con una cuenta real |

Codex y Gemini necesitan [Node.js](https://nodejs.org). Los agentes solo escriben en su carpeta y en las que autorices, y nunca usan los modos que se saltan los permisos. Para automatizar, OpenAI recomienda entrar en Codex con clave de API.

**Lo que hoy solo funciona con una empresa:** la voz en directo necesita OpenAI; los resúmenes de YouTube, Gemini y Claude a la vez; el entrenamiento del juez de voz, Claude; y las misiones que manejan tu PC van mejor con Claude Code. Lo demás funciona con la que elijas, aunque Jarvis se ha hecho y ajustado con Claude.

## 11. Cuánto cuesta

Depende de cuánto lo uses y de qué modelo elijas. No damos una cifra al mes porque sería inventada: pon un límite de gasto, úsalo una semana y mira la web de tu proveedor.

- **API.** Se paga por *tokens* (trozos de palabra) que entran y salen. Precios oficiales vistos el 24/12/2026, por millón de tokens de entrada y de salida: Claude Sonnet 5.6, 2 $ y 10 $ ([precios de Anthropic](https://platform.claude.com/docs/en/about-claude/pricing)); GPT-6.2 Sol, 2 $ y 10 $ ([precios de OpenAI](https://developers.openai.com/api/docs/pricing)). Los de Gemini, en [su página](https://ai.google.dev/gemini-api/docs/pricing). Un encargo largo gasta mucho más que una pregunta.
- **Suscripción de Claude.** Pro, 20 $ al mes si pagas mes a mes; Max, desde 100 $ (vistos el 24/12/2026 en [claude.com/pricing](https://claude.com/pricing), sin impuestos). Cuando llegas al límite de uso, Jarvis no contesta hasta que se renueva.
- **Voz.** OpenAI cobra por minuto de llamada abierta. La app cuelga sola cuando callas.
- **El ordenador.** La luz del mini PC o la cuota del VPS.

## 12. Problemas frecuentes

Lo primero: `cd ~/jarvis && ./instalar.sh --comprobar`. Dice en claro qué va y qué no. Si tienes el Programador, cuéntaselo a él.

| Qué pasa | Qué hacer |
|---|---|
| «No me ha llegado el número» al conectar Telegram | Abre el bot que acabas de crear, pulsa «Iniciar» y escribe el número tal cual |
| Jarvis no contesta | `--comprobar`. Suele ser falta de saldo, una clave mal copiada o el límite de tu suscripción |
| Con suscripción de Claude, te saludó pero no contesta | Claude Code espera una respuesta en su pantalla. En el servidor: `jarvis-claude ver`, contesta que sí y sal con Ctrl+B y después D |
| La app de Windows dice «Permission denied (publickey)» | Tu servidor solo admite llave. Pega en él, dentro de tu usuario, la orden en amarillo que te enseña el instalador |
| Deja de contestar al cerrar la sesión | Falta un permiso del administrador: `sudo loginctl enable-linger TU_USUARIO` |
| No hace caso a un cambio en sus instrucciones | Mándale `/new` por Telegram. Con suscripción de Claude: `jarvis-claude nuevo` |
| La app dice que no hay conexión | ¿Está encendido el servidor? En PowerShell, `ssh usuario@servidor` tiene que entrar sin pedir contraseña |
| El PC va lento o se bloquea con la app | [Qué hacer](JARVIS-HUD.md#si-va-lento-o-se-bloquea) |
| La app sale por escrito y quieres voz | Repite `./instalar.sh` y pon la clave de OpenAI |
| La voz ha desaparecido tras actualizar Hermes | Jarvis está probado con Hermes 0.22.7; con otra versión puede quedarse en el chat escrito |
| En WSL2, «no encuentro los servicios de usuario» | Escribe `[boot]` y, debajo, `systemd=true` en `/etc/wsl.conf`; en PowerShell, `wsl --shutdown`, y vuelve a abrir Ubuntu |

## 13. Actualizar, comprobar y quitar

```bash
cd ~/jarvis
./instalar.sh --comprobar      # ¿va todo bien?
./instalar.sh --actualizar     # última versión publicada, con lo que ya contestaste
./instalar.sh                  # cambiar algo o añadir partes
./instalar.sh --desinstalar    # quitarlo
```

### Actualizarse solo

Una vez al día, Jarvis mira en GitHub si hay una versión publicada nueva. En la instalación eliges qué hace:

- **Actualizarse solo (recomendado).** Te lo cuenta después por Telegram, en una frase.
- **Avisarte antes** y esperar tu sí.

Para cambiarlo, díselo («avísame antes de actualizarte») o usa el icono de la app, **Actualizaciones**. También puedes decirle «actualízate» o «vuelve a la versión anterior».

- **Solo instala versiones firmadas** con la clave de este proyecto. Sin esa firma, no la instala y te avisa. Tampoco instala una más antigua que la tuya.
- **No te interrumpe:** espera a que no estés hablando con él, ni con el PC, ni haya un encargo en marcha. Los chats pueden estar siempre abiertos: solo espera si alguno está trabajando. Si pulsas **Instalar** en la app, no le importa que estés usando el PC.
- **No pisa lo tuyo:** tus claves, instrucciones, memoria, agentes y oficina se quedan, y también cualquier archivo de Jarvis que hayas cambiado. La lista de los que ha dejado está en `propio/instalacion/conservados.txt`, dentro de `~/.hermes` o `~/.jarvis`.
- **Sabe volver atrás:** guarda una copia, comprueba que todo responde y, si algo falla, deja la versión de antes y te lo dice.
- **Si necesita algo de ti** (un permiso, una clave, gastar dinero), para y te pregunta.

La app de Windows se prepara después en el servidor. El PC la cambia de madrugada, si está encendido y sin usar, o cuando se lo pidas.

**¿Instalaste Jarvis antes de que existiera esto?** Ejecuta una vez `cd ~/jarvis && ./instalar.sh --actualizar`.

### Quitarlo

Al desinstalar se borra lo que puso el instalador y se deja lo que hayas cambiado tú; al final te dice qué queda y cómo quitarlo. Acuérdate de borrar también las claves en la web de cada empresa.
