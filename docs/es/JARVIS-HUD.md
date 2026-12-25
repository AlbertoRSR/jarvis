# Jarvis HUD: la app del PC

La ventana de Jarvis en tu ordenador con Windows. Sirve para hablar con él, ver de un vistazo tu agenda, tus documentos y lo que hacen tus agentes, y dejar que use el ordenador por ti.

Es el mismo Jarvis que el de Telegram: lo que le cuentas en un sitio lo sabe en el otro. Para instalarla: [La app de Windows](INSTALACION.md#8-la-app-de-windows).

![La ventana de Jarvis con el chat](../img/hud-ventana.png)

## Abrirla y cerrarla

- **Abrir:** doble clic en **Jarvis**, en el escritorio o en el menú Inicio.
- **Cerrar:** clic derecho en el icono de Jarvis junto al reloj (si no lo ves, pulsa la flecha ^) y **Salir**. También desde la barra de tareas: clic derecho en Jarvis y **Cerrar ventana**.
- **Si se cierra, no pasa nada:** Jarvis vive en el servidor y sigue atendiéndote por Telegram. Solo deja de poder usar el ordenador.

No se abre sola al encender el PC, salvo que lo pidas (**Arrancar con Windows**, en el icono).

## Los tres tamaños

| Tamaño | Para qué | Cómo |
|---|---|---|
| **Ventana** | Lo normal: chat, agenda, correo y encargos | Así se abre |
| **Pequeño** | Un círculo en la esquina, para tenerlo a mano | Botón **Pequeño** o `Ctrl+Alt+J` |
| **Grande** | Toda la pantalla, también la barra de tareas | Botón **Grande** o `Ctrl+Alt+G` |

En pequeño, pulsa el círculo para hablarle o haz doble clic para agrandarlo. Se mueve arrastrando la barra de arriba. De **grande** se sale con `Esc` o con el botón **Salir de grande**, arriba a la derecha; `Alt+Tab` sigue funcionando.

![Tamaño grande](../img/hud-grande.png)

## Las pestañas

Se abren dentro de la ventana, en cualquier tamaño. Con el botoncito que tienen al lado las sacas a su propia ventana.

- **Mapa:** tus documentos del servidor. Salen solas las carpetas de `~/proyectos`, lo que hacen tus agentes y tu carpeta `Documentos`. Puedes buscar, leer, editar textos, descargar y abrir en el PC. Jarvis te lleva: «enséñame el presupuesto de la cocina».
- **Chats:** tus chats de Claude Code del servidor y tus agentes, como el Programador. Aparecen solos; escríbeles desde ahí.
- **Oficina:** quién trabaja para ti, qué hace ahora, qué te necesita y qué ha terminado. Pulsa a alguien para ver su ficha y hablar con él. Hay una mosca; no hace nada útil.
- **Qué sé hacer:** todo lo que le puedes pedir, con ejemplos.

![El mapa de documentos](../img/hud-mapa.png)

![La oficina](../img/hud-oficina.png)

## Hablar con él

**Por escrito**, si no has puesto una clave de voz: escribe abajo y pulsa **Intro**. Con `Mayús+Intro` haces una línea nueva. Mientras piensa, lo verás; al abrir la app otra vez, la conversación sigue ahí.

**Por voz**, con una clave de OpenAI: di **«Hey Jarvis»**, pulsa el círculo o usa `Ctrl+Alt+Espacio`. Para terminar, di «adiós» o pulsa `Esc`. La clave se añade repitiendo `./instalar.sh` en el servidor; la app cambia sola. La voz se paga aparte.

**Qué le puedes pedir:** «¿qué tengo mañana?», «ábreme YouTube», «avísame el viernes de llamar al gestor», «conéctame el correo», «quiero una IA que me lleve las facturas». En la pestaña **Qué sé hacer** hay muchos más ejemplos.

## Dejar que use tu ordenador

Abrir programas y webs funciona siempre. Para pulsar botones y escribir en cualquier ventana hace falta Windows-MCP, que el instalador ofrece al final.

- **Avisa antes** de coger el ratón y el teclado, con un cartel arriba.
- **Los suelta después de cada acción.** Si mueves el ratón, para.
- **Contraseñas, códigos y pagos** los haces siempre tú. Para enviar, borrar, aceptar o dar permisos, te pide el sí en ese momento.
- **Salida de emergencia:** `Ctrl+Alt+Mayús+Retroceso`, las cuatro a la vez, te devuelve el control.
- **Para prohibírselo del todo:** quita la marca de **Dejar que Jarvis use este PC** en el icono.

No es infalible: mira la pantalla mientras trabaja.

## El icono junto al reloj

Clic izquierdo, muestra u oculta la ventana. Clic derecho, el menú:

| Opción | Qué hace |
|---|---|
| Mostrar / ocultar | Enseña o esconde la ventana |
| Hablar con Jarvis | Abre la voz, o te lleva al chat si no hay voz |
| Cambiar tamaño | Entre pequeño y ventana |
| Oficina, Mapa, Chats, Qué sé hacer | Abren esas pestañas |
| Actualizaciones | Actualizarse solo, avisarte antes o buscar ahora |
| Aspecto | Automático, completo o ligero ([ver abajo](#completo-o-ligero)) |
| Novedades de esta versión | Qué ha cambiado, en lenguaje normal |
| Salir del modo seguro | Solo aparece si la última vez no se cerró bien |
| Escucha de «Hey Jarvis» | Con voz: deja de escuchar la llamada hasta que lo marques o reinicies la app |
| Dejar que Jarvis use este PC | Permiso para abrir programas y usar ratón y teclado |
| Avisos y ayudas para juegos | Mira a qué juegas y se aparta a pantalla completa. Apagado de serie |
| Grabar para entrenar el oído | Con voz: guarda en **tu servidor** trozos de lo que oye el micrófono, para que distinga mejor cuándo le hablas. Apagado de serie |
| Sonidos | Pitidos al activarse |
| Arrancar con Windows | Que se abra sola al encender. Apagado de serie |
| Abrir registro de errores | El archivo que hay que enseñar si algo falla |
| Salir | Cierra la app |

## Atajos

| Teclas | Qué hacen |
|---|---|
| `Ctrl+Alt+Espacio` | Hablar con Jarvis |
| `Ctrl+Alt+J` | Pequeño o ventana |
| `Ctrl+Alt+G` | Grande |
| `Ctrl+Alt+H` | Chats de Claude Code |
| `Ctrl+Alt+O` · `Ctrl+Alt+M` | Oficina y mapa |

## Tu oficina, a tu gusto

Pídeselo a Jarvis como te salga, por Telegram, por el chat o por voz. En unos segundos lo ves en la app:

- «Haz una sala para la tienda, con el suelo verde, y pon ahí al de las facturas».
- «Ponle gafas y una camisa roja al programador».
- «Pon un sofá rosa y un cartel que diga Papelería Carmen».
- «Quita la mosca». «Deshaz lo último». «Déjala como venía».

Puedes cambiar el aspecto y el sitio de cada uno, el nombre y los colores de las salas, y añadir hasta seis salas nuevas, muebles y carteles.

**Agentes y personajes no son lo mismo.** Los agentes de verdad aparecen solos, con lo que están haciendo. Los personajes que añadas de adorno llevan escrito «decorativo»: no trabajan ni gastan. Si pides a alguien que lleve las facturas, Jarvis te propone crear un agente de verdad y espera tu sí.

![Una oficina personalizada](../img/hud-oficina-mia.png)

## Completo o ligero

La app tiene dos aspectos, y **hace lo mismo con los dos**:

- **Completo:** en 3D. Un núcleo de partículas, la oficina por la que te mueves y el mapa como una constelación.
- **Ligero:** dibujo sencillo, sin usar la tarjeta gráfica.

**Lo elige sola.** Con una tarjeta gráfica dedicada, 3 GB de memoria gráfica o más y el controlador al día, sale completa. Con una gráfica integrada, o si no está segura, sale ligera. Al abrirse en 3D mide los primeros segundos; si va mal, vuelve sola a ligero y te lo dice.

Con los dos, el fondo es transparente. En ligero puedes ponerlo opaco, si lees mejor así: **Aspecto → Fondo transparente**. En modo seguro siempre es opaco.

Para cambiarlo: icono junto al reloj → **Aspecto**. En un PC sencillo, el 3D puede ir a tirones o llegar a bloquear Windows.

![La oficina en 3D](../img/hud-oficina-3d.png)

## Si va lento o se bloquea

1. **Si el ratón y el teclado no responden,** prueba `Ctrl+Alt+Mayús+Retroceso`.
2. **Si sigue igual,** `Ctrl+Mayús+Esc`, busca **Jarvis HUD** y pulsa **Finalizar tarea**.
3. **Si nada responde,** mantén pulsado el botón de encendido unos 10 segundos.
4. **Al volver a abrirla** verás el **modo seguro**: solo el chat, sin 3D y sin usar tu ordenador. Quédate ahí si el PC se bloqueó; si solo lo cerraste a la fuerza, elige **Volver a lo normal**.
5. **Cuéntaselo** al Programador, o [en GitHub](https://github.com/AlbertoRSR/jarvis/issues), con el registro. Míralo antes de enviarlo: puede llevar el nombre de tu servidor y cosas que le has pedido.

**Que no se abra al encender:** `Ctrl+Mayús+Esc` → **Aplicaciones de arranque** → Jarvis HUD → **Deshabilitar**.

**El registro** está en `%APPDATA%\Jarvis HUD\jarvis-hud.log` (también en el icono, **Abrir registro de errores**).

**«Sin conexión»:** mira que el servidor esté encendido y que tengas red. La app lo reintenta sola.

## Si Windows no la deja abrirse

Si al instalarla sale **«Una directiva de Control de aplicaciones bloqueó este archivo»**, es el Control inteligente de aplicaciones de Windows 11: bloquea programas sin firma comercial que no conoce, y Jarvis no la lleva. Desde la 1.7.1, la app usa el programa oficial de Electron sin cambiarlo, que Windows suele reconocer.

1. En el servidor, actualiza Jarvis (`cd ~/jarvis && git pull && ./instalar.sh --actualizar`) y prepara la app otra vez: `~/jarvis-hud/construir-app.sh`.
2. En el PC, repite la orden de instalación.

**No desactives esa protección por Jarvis:** cuida todo el ordenador y no admite excepciones para un solo programa. Si sigue bloqueada, [cuéntalo en GitHub](https://github.com/AlbertoRSR/jarvis/issues). Jarvis sigue funcionando por Telegram.

## Actualizarla y quitarla

**Actualizar:** no tienes que hacer nada. Cuando el servidor [se actualiza](INSTALACION.md#actualizarse-solo), prepara la app nueva y el PC la cambia de madrugada, si no lo estás usando. Antes comprueba que ha llegado entera, y si no arranca vuelve a la anterior. Para no esperar, usa el icono junto al reloj, **Actualizaciones → Buscar ahora → Instalar**: se ponen al día el servidor y la app, uno detrás de otra. También puedes decirle «actualízate» o «actualiza la app».

Mientras se cambia verás una pantalla con el tanto por ciento, y la app no se puede tocar. Al terminar se abre sola; si se queda bloqueada, se cierra y se vuelve a abrir, y si aun así no se mantiene abierta vuelve la anterior. Después te cuenta qué ha cambiado, por Telegram y al abrir la app; también puedes preguntarle «¿qué hay de nuevo?». En **Actualizaciones** eliges si el servidor se actualiza solo o te avisa antes.

**Si algo falla**, Jarvis te pregunta si quieres contarlo. Dile «enséñame el informe del fallo»: lleva versiones, el tipo de ordenador y los pasos de la actualización, sin conversaciones, claves ni nombres. Si te parece bien, te da un enlace que abre GitHub con el texto ya escrito. Lo envías tú, hace falta una cuenta de GitHub y lo puede leer cualquiera.

**Quitar:** desmarca **Arrancar con Windows**, sal de la app y pega esto en PowerShell:

```powershell
Remove-Item "$env:LOCALAPPDATA\Programs\Jarvis HUD", "$env:APPDATA\Jarvis HUD" -Recurse -Force
Remove-Item "$([Environment]::GetFolderPath('Desktop'))\Jarvis.lnk", "$([Environment]::GetFolderPath('Programs'))\Jarvis.lnk" -ErrorAction SilentlyContinue
```

Si instalaste Windows-MCP: `uv tool uninstall windows-mcp`. Jarvis sigue en tu servidor y en Telegram.
