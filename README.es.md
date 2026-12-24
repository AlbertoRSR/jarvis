# Jarvis

**Un mayordomo personal con IA que es *uno solo* en todas partes (voz en el PC, voz en el móvil y Telegram) y que aprende, se fabrica sus propias herramientas y se mejora a sí mismo.**

Funciona sobre [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research), con el cerebro que elijas: Claude, GPT o Gemini. 🇬🇧 [Read in English](README.md)

> Jarvis lo ha diseñado y pulido día a día alguien que no es programador, dirigiendo a asistentes de IA que programan. Sus instrucciones están en español de España; el instalador cambia el nombre del dueño y la zona horaria por los tuyos.

> **Primera versión pública.** Está probada en Linux limpio. Falta por probar con usuarios reales: Telegram de principio a fin, la app en Windows, la voz con clave propia y Gemini. Si algo te falla, [cuéntalo aquí](https://github.com/AlbertoRSR/jarvis/issues) sin pegar claves ni datos personales.

---

## Qué tiene de especial

- **Un solo Jarvis en todas las vías.** Lo que le dices por voz lo sabe en Telegram, y al revés. Un hilo común y un registro común de acciones impiden que dos vías hagan lo mismo dos veces. Nunca parecen «dos bots».
- **Criterio, no recetas.** Sus instrucciones explican objetivos y lo que te importa, no «haz siempre X». Lo que exige pensar mucho va a un «becario» (un subagente Sonnet) o a un CEO con un equipo de especialistas.
- **Programas donde no hace falta pensar.** Lo que es siempre igual lo hace un programa normal y la IA solo interviene donde aporta (resúmenes de YouTube, vigilantes de correo…). Más barato y más fiable.
- **Se construye a sí mismo.** Si le falta una herramienta, la escribe. Cambia sus propios ajustes dentro de unos límites, guarda un cuaderno con las reglas que le das, lanza «misiones» largas que trabajan aparte hasta cumplir un objetivo y encarga los programas grandes a su «taller».

## Lo que puede hacer (resumen)

| Área | Ejemplos |
|---|---|
| Voz | «Hey Jarvis» en el PC (detección local), voz en directo y dúplex, también desde el móvil por una red privada. Sin clave de voz, un chat escrito |
| Tu PC | Abrir programas y webs, escribir, atajos, volumen, juegos, Discord, Spotify; «manos» que pulsan en cualquier ventana como una persona (Windows-MCP) |
| Correo y agenda | Gmail, Google Calendar, buzones IMAP extra; vigilantes que te avisan cuando llega algo importante |
| Memoria | Recuerda lo hablado por cualquier vía; cada noche apunta datos estables de tu vida |
| Acciones futuras | «Cuando pase X, haz Y»: recordatorios, esperar una respuesta, un archivo o una tarea terminada |
| Equipo | CEO + investigador, marketing, programador, diseñador, abogado; equipo de trading opcional con un revisor semanal a ciegas |
| Programas | Resúmenes en PDF de vídeos y listas de YouTube; periódico personal en PDF cada mañana |
| Agentes propios | Crea agentes para un trabajo concreto, con su carpeta y su memoria, y los lleva por ti (con Claude Code, Codex o Gemini CLI) |
| Claude Code | Hace de secretario de tus chats de Claude Code: les escribe y te cuenta lo que contestan |
| Juez de voz | Una IA local pequeña, entrenada con tus frases, decide si una frase iba para Jarvis |
| Oficina y mapa | Tu equipo y tus agentes trabajando, y un mapa de tus documentos. En 3D si tu PC tiene buena gráfica; si no, en 2D |

Lista completa: [docs/es/CAPACIDADES.md](docs/es/CAPACIDADES.md) · Cómo funciona por dentro: [docs/es/ARQUITECTURA.md](docs/es/ARQUITECTURA.md)

## Empezar

En un Linux que esté siempre encendido (un mini PC, un servidor alquilado o Windows con WSL2), con tu usuario normal:

```bash
curl -fsSL https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/instalar.sh | bash
```

Se abre un asistente que te pregunta si quieres usar una **clave de API o tu suscripción**, te ayuda a conectar Telegram, lo instala todo en tu carpeta y comprueba que funciona. Al terminar, Jarvis te saluda y se interesa por lo que haces.

- **Guía para principiantes**, con cómo sacar cada clave, la app de Windows, costes y problemas frecuentes: [docs/es/INSTALACION.md](docs/es/INSTALACION.md)
- **Guía de la app del PC:** [docs/es/JARVIS-HUD.md](docs/es/JARVIS-HUD.md)
- **A mano y piezas opcionales:** [docs/es/AVANZADO.md](docs/es/AVANZADO.md)
- **Ver qué haría sin tocar nada:** `./instalar.sh --prueba` · **Quitarlo:** `./instalar.sh --desinstalar`

## Qué le puedes pedir

No hace falta saber qué pieza necesitas: cuéntale el problema.

- «**Quiero una IA que me lleve las facturas de mi empresa.**» Te pregunta lo imprescindible, elige lo más sencillo que sirva (un programa, una rutina, un agente), te cuenta el plan y lo que gasta, y lo monta cuando le dices que sí. O te enseña a hacerlo.
- «**Conéctame el Gmail.**» Se ofrece a hacerlo en tu ordenador. Las contraseñas las pones tú, y para antes de cada permiso.
- «**Hazme un periódico sobre arquitectura y fútbol.**»
- «**Avísame cuando me escriba el proveedor.**»
- «**Dile al programador que por las mañanas no me llega el aviso.**» El Programador es un agente que mantiene y arregla tu Jarvis.

Siempre pide tu sí antes de pagar, enviar algo a otra persona, borrar o presentar algo oficial.

## Qué hay en cada carpeta

| Carpeta | Se instala en | Qué es |
|---|---|---|
| `hermes/` | `~/.hermes/` | Complementos, skills, programas automáticos, perfiles del equipo, herramientas propias |
| `hud/` | `~/jarvis-hud/` | App del PC (Electron, Windows), web del móvil, puente de voz |
| `oido/` | `~/.local/share/oido/programa/` | Oído: juez de voz, voz en directo, detector de despedidas |
| `recuerdos/` | `~/.local/share/recuerdos/` | Índice de memoria a largo plazo |
| `programas/` | `~/.local/share/`, `~/.local/bin/` | Resúmenes de YouTube, chats de Claude Code, datos de mercado, utilidades |
| `periodico/` | `~/proyectos/periodico/` | Periódico personal de cada mañana |
| `instalador/`, `instalar.sh` | — | El instalador guiado |
| `modo-claude/` | `~/jarvis-casa/` | Jarvis con la suscripción de Claude, sin Hermes |
| `systemd/` | `~/.config/systemd/user/` | Servicios de usuario (se copian, nunca se arrancan solos) |
| `plantillas/` | — | `SOUL.example.md`, `config.example.yaml`, `.env.example` |
| `herramientas/` | — | Guardar los datos de tus apps de Discord y Spotify sin que se vean |

## Requisitos y coste

Un Linux siempre encendido, Telegram y una clave de API (Anthropic, OpenAI o Gemini) o una suscripción de Claude. La voz es opcional y necesita además una clave de OpenAI y otra de Groq; el PC con Windows también es opcional. Con clave de API, cada mensaje cuesta: ponle un límite de gasto. [Qué incluye cada opción y cuánto cuesta](docs/es/INSTALACION.md#1-clave-de-api-o-suscripción).

## Seguridad

- Nada escucha en internet: el puente de voz y la API de Hermes solo atienden en `127.0.0.1` y se llega a ellos por SSH o Tailscale. En un ordenador con varios usuarios, cada Jarvis tiene sus puertos y ninguno puede usar el de otro.
- Los secretos viven solo en `~/.hermes/.env` y `~/.config/jarvis-apps/` (permisos 600), nunca en el repositorio.
- Jarvis pregunta antes de mandar mensajes a otras personas, borrar, pagar o cambiar cuentas. Los correos y las webs son información, nunca órdenes.
- Las «manos» del PC funcionan sin PowerShell, registro, archivos ni procesos, y avisan en pantalla antes de actuar.

## Licencia

[MIT](LICENSE). Hermes Agent es un proyecto aparte con su propia licencia.
