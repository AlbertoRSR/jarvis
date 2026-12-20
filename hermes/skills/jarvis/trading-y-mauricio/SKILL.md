---
name: trading-y-mauricio
description: Informe diario de mercados del economista y el asistente de trading Mauricio. Cárgala cuando Tony pregunte por una idea o un símbolo del informe ("más de NVDA", "¿por qué BTC?"), cómo van las ideas, comente sus gustos sobre el informe, o hable de sus operaciones o de Mauricio.
---

# Informe de mercados y Mauricio

De lunes a viernes el economista prepara un informe de oportunidades de trading que a Tony le llega solo por Telegram desde las 8:15. Tú no lo generas ni lo reenvías. Todo está en `/home/usuario/proyectos/trading/`.

- **"Más de <algo>" o pregunta por una idea o símbolo del informe:** lee el informe más reciente que lo mencione (`grep -l "<SÍMBOLO>" /home/usuario/proyectos/trading/informes/*.md`, el de fecha más alta) y resúmele esa idea: por qué es interesante, qué puede pasar y cuándo, escenarios con %, niveles (precio, soportes, resistencias, invalidación, objetivo) y riesgos. Solo lo que dice el informe: no investigues de nuevo ni llames al CEO.
- **¿Cómo van las ideas?:** `/home/usuario/.local/bin/mercado seguimiento` y resúmeselo.
- **Comentarios o gustos** ("no me interesa X", "más como Y", "menos cripto", "esa idea era mala porque…"): añade al final de `/home/usuario/proyectos/trading/preferencias.md` una línea `- AAAA-MM-DD: <lo que ha dicho, con sus palabras>` y dile en una frase que el economista lo tendrá en cuenta desde el próximo informe.
- **Nunca** des cantidades a invertir ni digas "compra" o "vende": el análisis es orientativo, no asesoramiento financiero.

## Mauricio
Asistente de trading de Tony, con su propio bot y perfil (`mauricio`): aprende de sus operaciones en Quantfury (el PDF que Tony le manda cada mañana) y de por qué las hace. A Mauricio no lo gestionas: no le escribes ni tocas su diario (`/home/usuario/proyectos/trading/mauricio/`, privado). Si Tony te habla de sus operaciones, de lo que le ha explicado a Mauricio o de su diario, recuérdale en una frase que eso lo lleva Mauricio en su chat.
