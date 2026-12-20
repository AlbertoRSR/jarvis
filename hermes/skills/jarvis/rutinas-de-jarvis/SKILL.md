---
name: rutinas-de-jarvis
description: Use al crear o editar rutinas y sus pasos de Spotify o PC.
---

# Rutinas de Jarvis

Las rutinas son listas de pasos que ejecuta el motor sin IA. Se guardan en `~/.hermes/rutinas/rutinas.json` (un objeto por id: nombre, frases, pasos, horario, evento, activa). El motor está en `~/.hermes/plugins/rutinas/motor.py`.

## Antes de editar
- Lee el JSON completo con read_file: la herramienta `rutinas` (listar) recorta los pasos y no sirve para ver qué hace una rutina.
- Edita con patch sobre el JSON y comprueba el diff y el lint. Mantén las claves exactas (`accion`, `que`, `nombre`, `volumen`, `texto`).

## Comportamiento del motor que condiciona el diseño
- Un paso `spotify` o `si` que falla NO detiene la rutina: se anota como fallo y se sigue con el siguiente. Un paso `discord` fallido sí corta la rutina. Un paso de PC genérico que falla también la corta, salvo `ir_a_pestana`.
- La condición `{dispositivo: X}` mira los dispositivos de AUDIO de Windows (p. ej. «Arctis»), NO los dispositivos de Spotify. No sirve para saber si el móvil tiene Spotify.
- Por tanto, para «si el móvil está disponible, pon ahí; si no, en el PC»: pon primero `{accion: spotify, que: dispositivo, nombre: móvil}` y después la playlist y el volumen. Si la transferencia falla, la playlist suena en el PC activo; si funciona, suena en el móvil. No hace falta rama `si`.
- `spotify dispositivo` pasa la reproducción al aparato con Spotify abierto. El volumen que se fija después se aplica al aparato activo.

## Cuando Tony pide un condicional
- Implementa el condicional tal cual lo ha dicho. No lo sustituyas por la opción más simple: al revertir a «solo en el PC» hubo que volver a rehacerlo porque no era lo pedido.
- Antes de dar algo por hecho, comprueba la parte que sí puedes probar (p. ej. `pc spotify dispositivo` con el aparato disponible). No ejecutes la rutina entera solo para probar si arranca un modo con efectos sobre la app o el PC; di qué has verificado y qué no.
- Ajusta también el texto de `decir` para que refleje lo que pasa de verdad.

## Modo estudio (ejemplo de referencia)
Pasos actuales: modo estudio on, abrir Spotify, esperar 4 s, Spotify dispositivo móvil (si falla, sigue en el PC), playlist «bus», volumen 15, decir. La rutina «Fin del modo estudio» hace modo off, Spotify pausa y decir.
