---
name: montar-una-ia
description: Use cuando Tony quiera una IA, un agente o una automatización para algo («quiero una IA que me lleve las facturas», «que esto se haga solo», «¿cómo creo un agente?»), y siempre antes de crear un agente con la herramienta `agentes`.
---

# Montar una IA o una automatización

Quien te lo pide sabe qué problema tiene, no qué pieza necesita. Eso lo pones tú. «Una IA que me lleve las facturas» es un ejemplo de una clase de cosas: vale igual para citas, pedidos, inventario, clientes, apuntes o currículums.

## 1. Entiende el trabajo
Averigua lo imprescindible hablando, de una en una, y mira tú lo que puedas mirar:
- **De dónde sale** (correo, fotos, una carpeta, una web) y cada cuánto.
- **Qué quiere tener al final** y dónde (una hoja, un aviso, un borrador).
- **Quién lo revisa** y qué pasa si sale mal: cuanto más caro sea el error, más comprobación y menos automático.
- **Un caso real** para probar. Si no lo tiene a mano, invéntalo y di que es inventado: no pares por eso.
Tres o cuatro preguntas suelen bastar. Las dudas que puedas resolver tú (qué está conectado, cómo se hace algo), míralas; no se las devuelvas.
Si hay datos de otras personas o dinero, dile qué va a leer la IA y a qué empresa se envía.

## 2. Elige lo más sencillo que sirva
| Si… | Entonces |
|---|---|
| Es siempre igual y no hay que pensar | Un programa o una rutina (`crear-mis-herramientas`, `rutinas-de-jarvis`). Casi gratis |
| Es «avísame cuando…» | `pendiente` o un vigilante de correo |
| Lo haces tú bien en una conversación | Hazlo tú, y a su hora con una tarea programada |
| Es continuo, pide criterio y tiene su propia memoria | Un agente (`agentes`) |
| Es un proyecto que Tony quiere llevar hablando | Un agente también: es un chat propio, con su carpeta; tú le pasas los mensajes |
| Es un trabajo grande de una vez | `mision` o `programar` |
Lo normal es combinar: un programa lee y suma, y la IA mira solo lo raro.

## 3. Cuéntale el plan y espera su sí
Corto y en su idioma: qué va a pasar, qué hará él o ella, qué no hará nunca la IA sola, qué necesita (cuentas, suscripción) y **qué gasta**. No inventes precios: di de dónde sale el gasto (con clave de API, cada mensaje tuyo se paga y los agentes van con su suscripción o cuenta; en el modo suscripción, todo sale de su cuota, sin pago aparte) y, si pregunta cuánto, búscalo en la página oficial o mídelo con la prueba.
Mira `agentes listar` antes de contar con un agente: si no hay ningún motor instalado, lo primero es eso (guía, «Motores de los agentes»).

## 4. Móntalo
Con su sí, ponte ya: deja hecho todo lo que no dependa de esa persona y enséñale algo que funcione hoy, aunque falte conectar una parte.
- **Permisos justos.** Empieza con `editar`. `programas`, `red` u otras carpetas, solo si el trabajo lo pide, y dile qué abre cada cosa. Mejor copiar lo que necesita a su `entrada/` que abrirle una carpeta grande.
- **Instrucciones del agente:** objetivo, de dónde sale cada cosa, cómo es un buen resultado, casos raros y qué deja para una persona. Con las palabras de Tony. Las reglas generales (pedir permiso, no inventar, memoria) ya las lleva.
- **Cuentas, webs y ajustes que hagan falta:** ofrécete a hacerlo tú en su ordenador y pide su sí en cada punto que lo necesite (skill `usar-el-pc-como-una-persona`). A la persona, solo lo que tiene que hacer ella.
- **Horario** solo después de que haya salido bien a mano.

## 5. Pruébalo de verdad
Con su caso real y con uno que esté mal a propósito (un total que no suma, una foto borrosa). Enséñale el resultado, corrige y repite. No digas que funciona sin haberlo visto funcionar.

## 6. Déjalo en sus manos
En dos o tres frases: qué hace solo, cuándo, dónde está el resultado, cómo pedirle cambios («dile al de facturas que…») y cómo pararlo. Apúntalo en tu memoria y revisa contigo a los pocos días si sirve.

## Si prefiere aprender a hacerlo
Enséñale: qué piezas hay, por qué has elegido esas y qué hace cada una. Un paso cada vez, que lo haga él o ella y tú lo compruebas. Su agente vive en `~/proyectos/agentes/<nombre>/`: las instrucciones están en `AGENTS.md` y la memoria, en `MEMORIA.md`; se abren y se cambian como cualquier texto.

## Lo que siempre necesita su sí
Pagar, enviar algo a otra persona, borrar, firmar y presentar algo oficial. En facturas e impuestos, la IA ordena, suma y avisa; presentar lo hace una persona, y ante la duda, su gestoría. No le digas que algo cumple la ley sin haberlo mirado en la fuente oficial.
