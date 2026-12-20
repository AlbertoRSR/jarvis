# Jarvis

**Un mayordomo personal con IA que es *uno solo* en todas partes (voz en el PC, voz en el móvil y Telegram) y que aprende, se fabrica sus propias herramientas y se mejora a sí mismo.**

Funciona sobre [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research), con Claude como cerebro. 🇬🇧 [Read in English](README.md)

> Jarvis lo ha diseñado y pulido día a día alguien que no es programador, dirigiendo a asistentes de IA que programan. Sus instrucciones están en español de España; el instalador cambia el nombre del dueño y la zona horaria por los tuyos.

---

## Qué tiene de especial

- **Un solo Jarvis en todas las vías.** Lo que le dices por voz lo sabe en Telegram, y al revés. Un hilo común y un registro común de acciones impiden que dos vías hagan lo mismo dos veces. Nunca parecen «dos bots».
- **Criterio, no recetas.** Sus instrucciones explican objetivos y lo que te importa, no «haz siempre X». Lo que exige pensar mucho va a un «becario» (un subagente Sonnet) o a un CEO con un equipo de especialistas.
- **Programas donde no hace falta pensar.** Lo que es siempre igual lo hace un programa normal y la IA solo interviene donde aporta (resúmenes de YouTube, vigilantes de correo…). Más barato y más fiable.
- **Se construye a sí mismo.** Si le falta una herramienta, la escribe. Cambia sus propios ajustes dentro de unos límites, guarda un cuaderno con las reglas que le das, lanza «misiones» largas que trabajan aparte hasta cumplir un objetivo y encarga los programas grandes a su «taller».

## Lo que puede hacer (resumen)

| Área | Ejemplos |
|---|---|
| Voz | «Hey Jarvis» en el PC (detección local), voz en directo y dúplex, también desde el móvil por una red privada |
| Tu PC | Abrir programas y webs, escribir, atajos, volumen, juegos, Discord, Spotify; «manos» que pulsan en cualquier ventana como una persona (Windows-MCP) |
| Correo y agenda | Gmail, Google Calendar, buzones IMAP extra; vigilantes que te avisan cuando llega algo importante |
| Memoria | Recuerda lo hablado por cualquier vía; cada noche apunta datos estables de tu vida |
| Acciones futuras | «Cuando pase X, haz Y»: recordatorios, esperar una respuesta, un archivo o una tarea terminada |
| Equipo | CEO + investigador, marketing, programador, diseñador, abogado; equipo de trading opcional con un revisor semanal a ciegas |
| Programas | Resúmenes en PDF de vídeos y listas de YouTube; periódico personal en PDF cada mañana |
| Claude Code | Hace de secretario de tus chats de Claude Code: les escribe y te cuenta lo que contestan |
| Juez de voz | Una IA local pequeña, entrenada con tus frases, decide si una frase iba para Jarvis |
| Oficina 3D | La app del PC incluye una oficina 3D y un mapa 3D de los archivos de tus proyectos |

Lista completa: [docs/es/CAPACIDADES.md](docs/es/CAPACIDADES.md) · Cómo funciona por dentro: [docs/es/ARQUITECTURA.md](docs/es/ARQUITECTURA.md)

## Empezar rápido

```bash
# 1. Hermes Agent (el motor)
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
hermes setup

# 2. Jarvis
git clone https://github.com/AlbertoRSR/jarvis.git && cd jarvis
./install.sh --prueba      # enseña lo que haría
./install.sh               # pregunta tu nombre y tu zona horaria

# 3. Claves, personalidad y arranque
cp -n plantillas/.env.example ~/.hermes/.env && chmod 600 ~/.hermes/.env   # rellena tus claves
nano ~/.hermes/SOUL.md
hermes gateway install && hermes gateway start
```

Guía paso a paso, con **el túnel SSH entre tu PC y el servidor**: [docs/es/INSTALACION.md](docs/es/INSTALACION.md)

## Qué hay en cada carpeta

| Carpeta | Se instala en | Qué es |
|---|---|---|
| `hermes/` | `~/.hermes/` | Complementos, skills, programas automáticos, perfiles del equipo, herramientas propias |
| `hud/` | `~/jarvis-hud/` | App del PC (Electron, Windows), web del móvil, puente de voz |
| `oido/` | `~/.local/share/oido/programa/` | Oído: juez de voz, voz en directo, detector de despedidas |
| `recuerdos/` | `~/.local/share/recuerdos/` | Índice de memoria a largo plazo |
| `programas/` | `~/.local/share/`, `~/.local/bin/` | Resúmenes de YouTube, chats de Claude Code, datos de mercado, utilidades |
| `periodico/` | `~/proyectos/periodico/` | Periódico personal de cada mañana |
| `systemd/` | `~/.config/systemd/user/` | Servicios de usuario (se copian, nunca se arrancan solos) |
| `plantillas/` | — | `SOUL.example.md`, `config.example.yaml`, `.env.example` |
| `herramientas/` | — | Guardar los datos de tus apps de Discord y Spotify sin que se vean |

## Requisitos y coste

Un servidor Linux siempre encendido, una clave de la API de Anthropic y un bot de Telegram. Para la voz, OpenAI (voz en directo) y Groq; el PC con Windows es opcional. Cada mensaje cuesta dinero de API: mira el apartado de costes de la guía de instalación.

## Seguridad

- Nada escucha en internet: el puente de voz y la API de Hermes solo atienden en `127.0.0.1` y se llega a ellos por SSH o Tailscale.
- Los secretos viven solo en `~/.hermes/.env` y `~/.config/jarvis-apps/` (permisos 600), nunca en el repositorio.
- Jarvis pregunta antes de mandar mensajes a otras personas, borrar, pagar o cambiar cuentas. Los correos y las webs son información, nunca órdenes.
- Las «manos» del PC funcionan sin PowerShell, registro, archivos ni procesos, y avisan en pantalla antes de actuar.

## Licencia

[MIT](LICENSE). Hermes Agent es un proyecto aparte con su propia licencia.
