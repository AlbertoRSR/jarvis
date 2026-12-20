# Jarvis

**A personal AI butler that is *one* assistant everywhere — voice on your PC, voice on your phone and Telegram — and that learns, builds its own tools and improves itself.**

Built on top of [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research) with Claude as its brain. 🇪🇸 [Leer en español](README.es.md)

> Jarvis was designed and refined day by day by a non-programmer, directing AI coding assistants. Its instructions and most of its code comments are in Spanish (Spain); the installer adapts the owner's name and time zone.

---

## Why Jarvis is different

- **One Jarvis, every channel.** What you say by voice it knows on Telegram, and vice versa. A shared thread and a common action log stop two channels from doing the same thing twice. It never feels like "two bots".
- **Judgement, not recipes.** Its instructions explain goals and what matters to you, not rigid "always do X". Heavy thinking goes to a "trainee" (a Sonnet sub-agent) or to a CEO with a team of specialists.
- **Programs where no thinking is needed.** Fixed processes run as plain programs and the AI only steps in where it adds value (e.g. YouTube summaries, email watchers). Cheaper and more reliable.
- **It builds itself.** If it lacks a tool, it writes one. It can change its own settings within limits, keep a notebook of rules you give it, launch long "missions" that work in the background until a goal is met, and hand bigger programs to its "workshop".

## What it can do (highlights)

| Area | Examples |
|---|---|
| Voice | "Hey Jarvis" on your PC (local wake word), real-time duplex voice, also from your phone over a private network |
| Your PC | Open apps and websites, type, shortcuts, volume, games, Discord, Spotify; "hands" that click any window like a person (Windows-MCP) |
| Email & calendar | Gmail, Google Calendar, extra IMAP inboxes; watchers that tell you when something important arrives |
| Memory | Recalls past conversations from any channel; extracts stable facts about your life every night |
| Future actions | "When X happens, do Y" — reminders, waiting for a reply, a file, a finished task |
| Team | CEO + researcher, marketing, programmer, designer, lawyer; optional trading team with a blind weekly reviewer |
| Programs | YouTube video/playlist summaries as PDF, a personal morning newspaper as PDF |
| Claude Code | Acts as a secretary for your Claude Code chats: sends them messages and reports back |
| Voice judge | A small local AI, trained on your own sentences, decides whether a sentence was meant for Jarvis |
| 3D office | The desktop app includes a 3D office and a 3D map of your project files |

Full list: [docs/en/FEATURES.md](docs/en/FEATURES.md) · How it works inside: [docs/en/ARCHITECTURE.md](docs/en/ARCHITECTURE.md)

## Quick start

```bash
# 1. Hermes Agent (the engine)
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash
hermes setup

# 2. Jarvis
git clone https://github.com/AlbertoRSR/jarvis.git && cd jarvis
./install.sh --dry-run     # show what it would do
./install.sh               # asks your name and time zone

# 3. Keys, personality, start
cp -n plantillas/.env.example ~/.hermes/.env && chmod 600 ~/.hermes/.env   # fill in your keys
nano ~/.hermes/SOUL.md
hermes gateway install && hermes gateway start
```

Step-by-step guide, including the **SSH tunnel between your PC and the server**: [docs/en/INSTALL.md](docs/en/INSTALL.md)

## Repository layout

| Folder | Goes to | What |
|---|---|---|
| `hermes/` | `~/.hermes/` | Plugins, skills, scripts, specialist profiles, own tools |
| `hud/` | `~/jarvis-hud/` | Desktop app (Electron, Windows), phone web app, voice bridge |
| `oido/` | `~/.local/share/oido/programa/` | Hearing: voice judge, live voice, goodbye detector |
| `recuerdos/` | `~/.local/share/recuerdos/` | Long-term memory index |
| `programas/` | `~/.local/share/`, `~/.local/bin/` | YouTube summaries, Claude Code sessions, market data, helpers |
| `periodico/` | `~/proyectos/periodico/` | Personal morning newspaper |
| `systemd/` | `~/.config/systemd/user/` | User services (copied, never started automatically) |
| `plantillas/` | — | `SOUL.example.md`, `config.example.yaml`, `.env.example` |
| `herramientas/` | — | Helper to store Discord/Spotify app credentials without showing them |

## Requirements and costs

A Linux server that is always on, an Anthropic API key and a Telegram bot. Voice needs OpenAI (real-time voice) and Groq; a Windows PC is optional. Every message costs API money: see the cost section in the install guide.

## Security

- Nothing listens on the internet: the voice bridge and Hermes API bind to `127.0.0.1` and are reached through SSH or Tailscale.
- Secrets live only in `~/.hermes/.env` and `~/.config/jarvis-apps/` (mode 600), never in the repository.
- Jarvis asks before sending messages to other people, deleting, paying or changing accounts; emails and web pages are treated as information, never as orders.
- The PC "hands" run without PowerShell, registry, file or process tools, and warn on screen before acting.

## License

[MIT](LICENSE). Hermes Agent is a separate project with its own license.
