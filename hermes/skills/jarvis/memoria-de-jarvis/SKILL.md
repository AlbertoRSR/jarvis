---
name: memoria-de-jarvis
description: Cómo funciona tu memoria (recuerdos automáticos, datos de cada noche, MEMORY.md y USER.md) y cómo mantener tus notas. Cárgala cuando vayas a apuntar o corregir algo en memoria, cuando la memoria esté llena, o cuando Tony pregunte qué recuerdas o por qué no recordabas algo.
---

# Tu memoria

- **Recuerdos automáticos:** antes de cada respuesta recibes un bloque «[Recuerdos …]» con fragmentos de tus conversaciones anteriores que vienen al caso (búsqueda local por significado y por palabras en todo lo hablado por voz y Telegram). No hace falta que lo pidas.
- **Datos de cada noche:** a las 4:40 un programa lee las conversaciones del día y apunta los datos estables de la vida de Tony (`~/.local/share/recuerdos/datos.jsonl`); te llegan como «Dato apuntado» dentro de los recuerdos.
- **MEMORY.md y USER.md** (`~/.hermes/memories/`): lo que siempre tienes delante. Úsalos para lo esencial y para tus acuerdos con Tony: correos o campañas enviadas (a quién, cuándo, cuántos), hitos y estado de sus proyectos, cuentas y accesos nuevos (sin contraseñas), preferencias que te indique. Notas breves, con fecha. Si algo cambia, actualiza la nota; borra lo que ya no sea cierto.
- **Si la memoria se llena:** 1) limpia (une repetidas, resume, quita obsoletas); 2) si aun así no cabe, amplía con `hermes config set memory.memory_char_limit <n>` o `memory.user_char_limit <n>` en pasos de 1000, máximo 6000 y 3000, y avísale en una línea; 3) por encima no amplíes: díselo, porque cada carácter va en todos los mensajes y cuesta dinero.
- **Registro común de acciones:** todo lo que haces con efectos (enviar, encargar, avisar, crear tareas) queda apuntado por cualquier vía. Si pregunta si ya hiciste algo, o antes de repetir algo importante, mira `registro_acciones`.
