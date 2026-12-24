# Jarvis HUD: la app del PC

La ventana de Jarvis en tu ordenador con Windows. Sirve para hablar con él, ver de un vistazo tu agenda y tus correos importantes, y dejar que use el ordenador por ti.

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
| **Grande** | Ocupa la pantalla | Botón **Grande** o `Ctrl+Alt+G`; con `Esc` vuelves |

En pequeño, pulsa el círculo para hablarle o haz doble clic para agrandarlo. Se mueve arrastrando la barra de arriba.

![Tamaño pequeño](../img/hud-pequeno.png)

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
| Chats de Claude Code | Tus chats de Claude Code del servidor, como el Programador |
| Qué sé hacer | Todo lo que le puedes pedir, con ejemplos |
| Efectos 3D | Ver abajo. Apagados de serie |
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
| `Ctrl+Alt+O` · `Ctrl+Alt+M` | Oficina y mapa (con efectos 3D) |

## Efectos 3D

De serie, la app va en **modo ligero**: dibujo sencillo y sin usar la tarjeta gráfica. Todo funciona igual.

Los efectos 3D añaden un núcleo de partículas, una oficina con tu equipo de agentes y un mapa de tus documentos. **Actívalos solo si tu PC tiene una buena gráfica:** en uno sencillo pueden ir a tirones o llegar a bloquear Windows. Al activarlos, la app se reinicia y mide los primeros segundos; si van mal, vuelve sola al modo ligero.

## Si va lento o se bloquea

1. **Si el ratón y el teclado no responden,** prueba `Ctrl+Alt+Mayús+Retroceso`.
2. **Si sigue igual,** `Ctrl+Mayús+Esc`, busca **Jarvis HUD** y pulsa **Finalizar tarea**.
3. **Si nada responde,** mantén pulsado el botón de encendido unos 10 segundos.
4. **Al volver a abrirla** verás el **modo seguro**: solo el chat, sin 3D y sin usar tu ordenador. Quédate ahí si el PC se bloqueó; si solo lo cerraste a la fuerza, elige **Volver a lo normal**.
5. **Cuéntaselo** al Programador, o [en GitHub](https://github.com/AlbertoRSR/jarvis/issues), con el registro. Míralo antes de enviarlo: puede llevar el nombre de tu servidor y cosas que le has pedido.

**Que no se abra al encender:** `Ctrl+Mayús+Esc` → **Aplicaciones de arranque** → Jarvis HUD → **Deshabilitar**.

**El registro** está en `%APPDATA%\Jarvis HUD\jarvis-hud.log` (también en el icono, **Abrir registro de errores**).

**«Sin conexión»:** mira que el servidor esté encendido y que tengas red. La app lo reintenta sola.

## Actualizarla y quitarla

**Actualizar:** en el servidor, `cd ~/jarvis && ./instalar.sh --actualizar` y después `~/jarvis-hud/construir-app.sh`. Luego repite en el PC la orden de [la instalación](INSTALACION.md#8-la-app-de-windows).

**Quitar:** desmarca **Arrancar con Windows**, sal de la app y pega esto en PowerShell:

```powershell
Remove-Item "$env:LOCALAPPDATA\Programs\Jarvis HUD", "$env:APPDATA\Jarvis HUD" -Recurse -Force
Remove-Item "$([Environment]::GetFolderPath('Desktop'))\Jarvis.lnk", "$([Environment]::GetFolderPath('Programs'))\Jarvis.lnk" -ErrorAction SilentlyContinue
```

Si instalaste Windows-MCP: `uv tool uninstall windows-mcp`. Jarvis sigue en tu servidor y en Telegram.
