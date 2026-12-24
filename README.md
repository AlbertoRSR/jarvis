# Jarvis

**A personal AI butler that is *one* assistant everywhere — voice on your PC, voice on your phone and Telegram — and that learns, builds its own tools and improves itself.**

Built on top of [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research) with the brain you choose: Claude, GPT or Gemini. 🇪🇸 [Leer en español](README.es.md)

> Jarvis was designed and refined day by day by a non-programmer, directing AI coding assistants. Its instructions and most of its code comments are in Spanish (Spain); the installer adapts the owner's name and time zone.

> **First public release.** Tested on clean Linux installs. Not yet tested by real users: Telegram end to end, the Windows app, voice with your own key, and Gemini. If something breaks, [tell us here](https://github.com/AlbertoRSR/jarvis/issues), without pasting keys or personal data.

---

## Why Jarvis is different

- **One Jarvis, every channel.** What you say by voice it knows on Telegram, and vice versa. A shared thread and a common action log stop two channels from doing the same thing twice. It never feels like "two bots".
- **Judgement, not recipes.** Its instructions explain goals and what matters to you, not rigid "always do X". Heavy thinking goes to a "trainee" (a Sonnet sub-agent) or to a CEO with a team of specialists.
- **Programs where no thinking is needed.** Fixed processes run as plain programs and the AI only steps in where it adds value (e.g. YouTube summaries, email watchers). Cheaper and more reliable.
- **It builds itself.** If it lacks a tool, it writes one. It can change its own settings within limits, keep a notebook of rules you give it, launch long "missions" that work in the background until a goal is met, and hand bigger programs to its "workshop".

## What it can do (highlights)

| Area | Examples |
|---|---|
| Voice | "Hey Jarvis" on your PC (local wake word), real-time duplex voice, also from your phone over a private network. Without a voice key, a written chat |
| Your PC | Open apps and websites, type, shortcuts, volume, games, Discord, Spotify; "hands" that click any window like a person (Windows-MCP) |
| Email & calendar | Gmail, Google Calendar, extra IMAP inboxes; watchers that tell you when something important arrives |
| Memory | Recalls past conversations from any channel; extracts stable facts about your life every night |
| Future actions | "When X happens, do Y" — reminders, waiting for a reply, a file, a finished task |
| Team | CEO + researcher, marketing, programmer, designer, lawyer; optional trading team with a blind weekly reviewer |
| Programs | YouTube video/playlist summaries as PDF, a personal morning newspaper as PDF |
| Your own agents | Creates agents for a specific job, each with its folder and memory, and runs them for you (Claude Code, Codex or Gemini CLI) |
| Claude Code | Acts as a secretary for your Claude Code chats: sends them messages and reports back |
| Voice judge | A small local AI, trained on your own sentences, decides whether a sentence was meant for Jarvis |
| Office and map | Your team and agents at work, and a map of your documents. In 3D if your PC has a good graphics card; otherwise in 2D |

Full list: [docs/en/FEATURES.md](docs/en/FEATURES.md) · How it works inside: [docs/en/ARCHITECTURE.md](docs/en/ARCHITECTURE.md)

## Getting started

On a Linux computer that is always on (a mini PC, a rented server or Windows with WSL2), with your normal user:

```bash
curl -fsSL https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/instalar.sh | bash
```

It opens an assistant (type `2` for English) that asks whether you want to use an **API key or your subscription**, helps you connect Telegram, installs everything in your home folder and checks that it works. When it's done, Jarvis says hello and asks about you.

- **Beginner's guide**, with how to get each key, the Windows app, costs and common problems: [docs/en/INSTALL.md](docs/en/INSTALL.md)
- **PC app guide:** [docs/en/JARVIS-HUD.md](docs/en/JARVIS-HUD.md)
- **By hand and optional pieces:** [docs/en/ADVANCED.md](docs/en/ADVANCED.md)
- **See what it would do without touching anything:** `./instalar.sh --prueba` · **Remove it:** `./instalar.sh --desinstalar`

## What you can ask for

You don't need to know which piece you need: tell him the problem.

- "**I want an AI that handles my company's invoices.**" He asks the essentials, picks the simplest thing that works (a program, a routine, an agent), tells you the plan and what it uses up, and builds it once you say yes. Or he teaches you how.
- "**Connect my Gmail.**" He offers to do it on your computer. You type the passwords, and he stops before each permission.
- "**Make me a newspaper about architecture and football.**"
- "**Tell me when the supplier writes.**"
- "**Tell the programmer I'm not getting my morning reminder.**" The Programmer is an agent that maintains and fixes your Jarvis.

He always asks for your yes before paying, sending something to another person, deleting or filing anything official.

## Repository layout

| Folder | Goes to | What |
|---|---|---|
| `hermes/` | `~/.hermes/` | Plugins, skills, scripts, specialist profiles, own tools |
| `hud/` | `~/jarvis-hud/` | Desktop app (Electron, Windows), phone web app, voice bridge |
| `oido/` | `~/.local/share/oido/programa/` | Hearing: voice judge, live voice, goodbye detector |
| `recuerdos/` | `~/.local/share/recuerdos/` | Long-term memory index |
| `programas/` | `~/.local/share/`, `~/.local/bin/` | YouTube summaries, Claude Code sessions, market data, helpers |
| `periodico/` | `~/proyectos/periodico/` | Personal morning newspaper |
| `instalador/`, `instalar.sh` | — | The guided installer |
| `modo-claude/` | `~/jarvis-casa/` | Jarvis on a Claude subscription, without Hermes |
| `systemd/` | `~/.config/systemd/user/` | User services (copied, never started automatically) |
| `plantillas/` | — | `SOUL.example.md`, `config.example.yaml`, `.env.example` |
| `herramientas/` | — | Helper to store Discord/Spotify app credentials without showing them |

## Requirements and costs

A Linux computer that is always on, Telegram, and an API key (Anthropic, OpenAI or Gemini) or a Claude subscription. Voice is optional and also needs an OpenAI key and a Groq key; the Windows PC is optional too. With an API key every message costs money: set a spending limit. [What each option includes and what it costs](docs/en/INSTALL.md#1-api-key-or-subscription).

## Security

- Nothing listens on the internet: the voice bridge and Hermes API bind to `127.0.0.1` and are reached through SSH or Tailscale. On a computer with several users, each Jarvis has its own ports and nobody can use someone else's.
- Secrets live only in `~/.hermes/.env` and `~/.config/jarvis-apps/` (mode 600), never in the repository.
- Jarvis asks before sending messages to other people, deleting, paying or changing accounts; emails and web pages are treated as information, never as orders.
- The PC "hands" run without PowerShell, registry, file or process tools, and warn on screen before acting.

## License

[MIT](LICENSE). Hermes Agent is a separate project with its own license.
