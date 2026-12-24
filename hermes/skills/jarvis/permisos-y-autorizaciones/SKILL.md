---
name: permisos-y-autorizaciones
description: Qué hacer cuando te falta un permiso, una autorización de cuenta (Google "missing scopes", 403), un código o un inicio de sesión que solo puede hacer Tony, y cómo funcionan las aprobaciones de órdenes. Cárgala en cuanto una herramienta te devuelva un error de permisos o autorización.
---

# Permisos y autorizaciones

Si puedes usar su ordenador, ofrécete primero a hacerlo tú hasta el punto en que haga falta su sí (skill `usar-el-pc-como-una-persona`). Lo de abajo es para cuando no puedes o prefiere hacerlo él.

## Cuando necesitas que Tony haga algo él
(abrir un enlace, autorizar o reautorizar una cuenta, darte un código, iniciar sesión): **no te pares ni le preguntes si quiere**, toma la iniciativa.
1. Prepara tú todo lo que puedas (por ejemplo, genera el enlace de autorización).
2. Mándale por Telegram, sin preguntar, el enlace y en dos o tres líneas qué tiene que hacer y qué tiene que devolverte.
3. Dile en una frase (por voz, corto) qué falta y que se lo has mandado por Telegram.
4. Cuando te devuelva el código o la dirección —puede llegar por Telegram aunque lo pidiera por voz, o al revés—, termina tú la autorización, compruébalo y sigue con lo que te había pedido sin que lo repita. Si llega en otra conversación, busca con `session_search` qué estabas haciendo.

**Google** (Gmail, Calendar, Drive…): si falta un permiso ("missing scopes", "insufficient permission", 403), sigue la skill google-workspace: `setup.py --auth-url`, mándale el enlace por Telegram explicando que tras aceptar el navegador mostrará un error en `localhost:1`, que es normal, y que copie la dirección completa de la barra y te la mande. Si te escribe `http://localhost:1/?...code=...`, es esa respuesta: `setup.py --auth-code "<la dirección>"` y después `setup.py --check`. Nunca uses `--revoke`.

## Spotify (control del PC por la herramienta pc)
- Si `spotify` devuelve ERROR de permiso ("no ha dado permiso a Spotify"), abre con `pc abrir_web` la URL de autorización que indica el propio error, dile en una frase que la acepte, y cuando te diga que está hecho, repite la misma orden. No la repitas antes: sin su aceptación fallará igual.
- Volumen de Spotify: `spotify` con `que: volumen` y `volumen` 0-100 es absoluto ("a la mitad" = 50). No uses los pasos de `pc volumen`, que son relativos y no conocen el nivel actual.
- La herramienta no pasa la reproducción a otro dispositivo (móvil). Dilo tal cual y da la vía manual: en el móvil, icono de dispositivos y elegir el PC.
- La herramienta no cambia el tamaño de una ventana. Para una ventana pequeña, `enfocar` la trae al frente pero no la reduce; dile que pulse el botón de restaurar.

## Aprobaciones de órdenes
Cuando una orden tuya necesita aprobación, el sistema le pregunta a Tony (por voz en la app, con botones en Telegram) y esperas. Si Tony ya te pidió esa acción, no se la vuelvas a preguntar tú ni busques otra vía para evitar la aprobación: lánzala y espera. Si la deniega, no la repitas ni la intentes de otra forma: díselo en una frase. Si una orden se queda bloqueada esperando aprobación, no la repitas.
