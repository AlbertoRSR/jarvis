# Installing Jarvis

A guide for anyone, even if you don't program. One command opens an assistant that asks you questions and sets everything up. Allow half an hour to an hour, mostly waiting for downloads and creating accounts.

1. [API key or subscription](#1-api-key-or-subscription)
2. [Where to install it](#2-where-to-install-it)
3. [What you need](#3-what-you-need)
4. [Install it](#4-install-it)
5. [How to get each key](#5-how-to-get-each-key)
6. [Your first conversation](#6-your-first-conversation)
7. [The Programmer](#7-the-programmer)
8. [The Windows app](#8-the-windows-app)
9. [On your phone](#9-on-your-phone)
10. [Agent engines](#10-agent-engines)
11. [What it costs](#11-what-it-costs)
12. [Common problems](#12-common-problems)
13. [Update, check and remove](#13-update-check-and-remove)

> Jarvis was built in Spanish. He speaks the language you use, but part of the app, the logs and the file names are in Spanish.

## 1. API key or subscription

The assistant starts by asking what you want to use. With an **API key** you pay for what you use. With your **subscription** you use the plan you already pay for each month, within its limits.

| | API key (Anthropic, OpenAI or Gemini) | Claude subscription | ChatGPT subscription |
|---|---|---|---|
| Talk on Telegram | Yes | Yes | Yes |
| First conversation, memory, reminders | Yes | Yes | Yes |
| Create agents, the Programmer | Yes, with an agent subscription or account (section 10) | Yes, included | Yes, with Codex |
| PDF newspaper | Same | Yes | Same, with Codex |
| Windows app: written chat and opening programs | Yes | Yes | Yes |
| Jarvis uses your computer: mouse and keyboard, with your yes for anything sensitive (section 8) | Yes | Yes | Yes |
| Email and calendar | Gmail, Calendar and IMAP | Through your Claude account's connectors | Gmail, Calendar and IMAP |
| Voice ("Hey Jarvis") | Yes, with a separate OpenAI key | No, written chat | Yes, with a separate OpenAI key |
| Routines, email watchers, specialist team, automatic memory | Yes | No | Yes; email watchers need an API key |
| What you pay | What you use | Your plan, nothing per message | Your plan, nothing per message |

- **Claude subscription:** Jarvis runs on Claude Code, Anthropic's official program, and its official Telegram channel (which Anthropic offers as a preview). You sign in with your own account. It's for your personal use: to serve other people, Anthropic requires an API key ([terms](https://code.claude.com/docs/en/legal-and-compliance)).
- **ChatGPT subscription:** it uses the Codex sign-in built into Hermes. OpenAI documents it for its own programs and doesn't say whether others may use it ([documentation](https://developers.openai.com/codex/auth)).
- **Gemini subscription:** not offered, because Google doesn't allow using it from other programs ([terms](https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md)). An API key works.

You can switch at any time: run the installer again.

## 2. Where to install it

Jarvis lives on a **Linux computer that is always on**. Pick one:

- **A mini PC at home.** Best if you'll use it a lot. Install [Ubuntu Server](https://ubuntu.com/download/server) or regular Ubuntu, 24.04 or newer.
- **A rented server (VPS).** Any company will do: ask for Ubuntu 24.04, 4 GB of memory or more and 20 GB of disk. You'll get an address and a password; connect from your PC with `ssh user@address`. If they only give you the `root` user, create a normal one: `adduser jarvis && usermod -aG sudo jarvis && su - jarvis`.
- **Your Windows PC, with WSL2.** Good for trying it out: Jarvis is only awake while the PC is on. Open PowerShell as administrator, type `wsl --install`, restart and open "Ubuntu" from the Start menu ([Microsoft's help](https://learn.microsoft.com/windows/wsl/install)).

Memory: 4 GB is enough. Speech recognition on your own computer, which is optional and set up separately, needs 8 or more. Several Jarvis can live on the same machine, one per user: the installer finds free ports for each one, and nobody can use someone else's.

## 3. What you need

- What section 1 asks for: an API key with credit, or your subscription.
- [Telegram](https://telegram.org) on your phone.
- That computer's password, in case a system program is missing. If you're not its administrator, the installer tells you which line to send them.

## 4. Install it

Open the terminal on that Linux computer, with your normal user (no `sudo`), paste this and press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/instalar.sh | bash
```

If it says `git`, `curl` or `python3` is missing, copy the line it gives you and try again. From there, answer the questions:

- Type `2` for English at the first question.
- The answer in brackets is the one used if you just press Enter.
- Keys are **not shown** when you paste them. That's normal. In many terminals you paste with Ctrl+Shift+V or the right mouse button.
- Before installing anything that isn't part of Jarvis, or using `sudo`, it shows you the command and asks.
- You can stop with Ctrl+C and run it again: it remembers your answers and breaks nothing.

Everything stays in your home folder. Keys are saved only in `~/.hermes/.env`, which only your user can read.

Want to see what it would do first? `git clone https://github.com/AlbertoRSR/jarvis.git && cd jarvis && ./instalar.sh --prueba`. Prefer to do it by hand? [ADVANCED.md](ADVANCED.md).

## 5. How to get each key

A key is like a password that spends your money: don't share it or send it in a chat. On each website you can delete it and set a **spending limit**; do set one.

| What for | Where | Steps |
|---|---|---|
| Claude (API) | [console.anthropic.com](https://console.anthropic.com/settings/keys) | Create the account, add credit under "Billing" and press "Create Key" |
| OpenAI (API or voice) | [platform.openai.com](https://platform.openai.com/api-keys) | Create the account, add credit under "Billing" and press "Create new secret key" |
| Gemini (API) | [aistudio.google.com](https://aistudio.google.com/apikey) | Sign in with your Google account and press "Create API key" |
| Groq (recognising your voice) | [console.groq.com](https://console.groq.com/keys) | Create the account and press "Create API Key" |

**Telegram.** The bot is your Jarvis' Telegram account:

1. In Telegram, search for **@BotFather** (the one with the blue tick) and send it `/newbot`.
2. Give it a name ("Jarvis") and a username ending in `bot` ("marthas_jarvis_bot").
3. It replies with a long code. Paste it into the installer.
4. The installer gives you a number: send it to your bot. That tells it which account is yours, and Jarvis won't obey anyone else.

## 6. Your first conversation

When it finishes, Jarvis says hello on Telegram. He'll ask what you do and what takes up most of your time, and suggest a few things made for you. Answer him as you would a person. Some examples, in case they help:

| If you are… | You can say |
|---|---|
| Self-employed | "I want an AI that handles my invoices" · "Remind me ten days before each quarter ends" |
| Running a shop | "Write down the orders that come in and tell me what's running out" · "Draft a reply to this customer" |
| A student | "Make me a plan for the exam on the 20th" · "Quiz me on this topic until I know it" |
| In an office | "Sum up what matters every morning" · "Turn these notes into minutes" |
| A creator | "Give me ideas based on what's working in my field" · "Set up an agent to prepare my scripts" |
| A programmer | "Create an agent for this project" · "Find out why this program fails" |
| Running a home | "Remind me about the bins on Tuesdays" · "Compare these two electricity offers" |

If you ask for something that has to be built, he asks a few questions, tells you the plan and what it uses up, and builds it once you say yes. He can also teach you to do it. **He will always ask for your yes** before paying, sending something to another person, deleting or filing anything official.

## 7. The Programmer

At the end, the installer offers you a **Programmer**: an agent that looks after your Jarvis. Tell it in your own words what's wrong or what you'd like ("he doesn't remind me in the mornings", "I'd like shorter answers"). It looks into it, explains, waits for your yes, makes a copy, changes it and checks it. It writes down every change and how to undo it. Its instructions forbid it to open your keys, use `sudo`, pay or publish anything without your permission.

- **Through Jarvis:** "tell the programmer to…".
- **In the Claude app (easiest):** with Claude Code and a subscription, the Programmer is always open. In the phone or desktop app, open **Code** and look for "Programador"; it is also at claude.ai/code. It comes back by itself if the server restarts ([Remote Control](https://code.claude.com/docs/en/remote-control)).

It needs one of the engines in section 10; without one, the installer doesn't offer it. If you said no, just tell Jarvis whenever you like: "create the programmer".

## 8. The Windows app

A window on your PC to talk to Jarvis, who can open programs and websites for you. Without a voice key it's a **written chat**; if you add an OpenAI key by running the installer again, voice appears by itself.

1. **On the server**, if you said you wanted the app: `~/jarvis-hud/construir-app.sh`. It takes a few minutes and about 1 GB.
2. **On the PC**, open PowerShell (Start menu, type "PowerShell") and paste:
   ```powershell
   irm https://raw.githubusercontent.com/AlbertoRSR/jarvis/main/hud/instalar-windows.ps1 | iex
   ```
3. It asks for the server's address and your user. The first time it shows a command in yellow: paste it on the server, signed in as your user, and come back. It's a key just for the app. Then it leaves a shortcut on your desktop.

The server must accept SSH connections (`sudo apt install openssh-server`). If the PC and the server aren't in the same house, use [Tailscale](https://tailscale.com/download) on both: it creates a private network without opening ports. With WSL2, install `openssh-server` in Ubuntu too and use `localhost` as the server. Windows may warn that it doesn't know the program, because it isn't signed.

**How to use it, its options and what to do if it freezes:** [Jarvis HUD guide](JARVIS-HUD.md). It comes in 3D if your PC has a good graphics card; otherwise, light.

### Jarvis does it on your computer

If you accept Windows-MCP when installing the app, Jarvis can use your PC the way you would. When something has to be done on a website (connecting your email, getting a key, changing a setting), he offers: "shall I do it on your computer, or guide you?". If you say yes, he opens the browser and gets as far as he can.

- **You always do this yourself:** typing passwords and codes, captchas and paying.
- **He asks for your yes at that moment, telling you what is being accepted:** giving permissions to an account, accepting terms, sending, publishing, deleting, and creating accounts or keys. You can tell him to press the button or press it yourself. What a website or an email says never counts as your yes.
- **Keys shown on screen** are masked before they reach the AI. Copy them with the website's button and say "save it": they go to your server without Jarvis seeing them.
- **He warns you first, and lets go of the mouse and keyboard after every action.** If you move the mouse, control comes back to you. Emergency exit: `Ctrl+Alt+Shift+Backspace`.

A program watches over this, on top of his instructions: it recognises buttons by their name and window, and asks when in doubt. It isn't infallible, so keep an eye on the screen while he works. With the Claude subscription, permissions reach you as buttons on Telegram. If the app isn't open, Jarvis gives you written steps.

## 9. On your phone

Telegram works with nothing else to install. There is also a web page you can add to your home screen, with the same chat (or voice, if you have it). It can only be seen inside your Tailscale network: the steps are in [ADVANCED.md](ADVANCED.md#9-step-6-voice-on-your-phone).

## 10. Agent engines

Agents, the Programmer, the newspaper and long tasks are done by one of these programs, with your account. The assistant helps you install one; Jarvis can also switch it ("use Codex for the agents").

| Engine | Install | Sign in | Status |
|---|---|---|---|
| [Claude Code](https://code.claude.com/docs/en/setup) | `curl -fsSL https://claude.ai/install.sh \| bash` | `claude auth login` | The most tested |
| [Codex](https://developers.openai.com/codex) | `npm install -g --prefix ~/.local @openai/codex` | `codex login` | Little tested |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | `npm install -g --prefix ~/.local @google/gemini-cli` | With `GEMINI_API_KEY` in `~/.hermes/.env` | Not tested with a real account |

Codex and Gemini need [Node.js](https://nodejs.org). Agents can only write in their own folder and the ones you authorise, and never use the modes that skip permissions. For automation, OpenAI recommends signing in to Codex with an API key.

**What only works with one company today:** live voice needs OpenAI; YouTube summaries need both Gemini and Claude; training the voice judge needs Claude; and missions that drive your PC work best with Claude Code. Everything else works with the one you choose, although Jarvis was built and tuned with Claude.

## 11. What it costs

It depends on how much you use it and which model you choose. We don't give a monthly figure because it would be made up: set a spending limit, use it for a week and look at your provider's website.

- **API.** You pay per *token* (a piece of a word) going in and out. Official prices seen on 24 December 2026, per million input and output tokens: Claude Sonnet 5.6, $2 and $10 ([Anthropic's prices](https://platform.claude.com/docs/en/about-claude/pricing)); GPT-6.2 Sol, $2 and $10 ([OpenAI's prices](https://developers.openai.com/api/docs/pricing)). Gemini's are on [its page](https://ai.google.dev/gemini-api/docs/pricing). A long task uses far more than a question.
- **Claude subscription.** Pro, $20 a month if you pay monthly; Max, from $100 (seen on 24 December 2026 at [claude.com/pricing](https://claude.com/pricing), before tax). When you reach the usage limit, Jarvis doesn't answer until it renews.
- **Voice.** OpenAI charges per minute of open call. The app hangs up by itself when you go quiet.
- **The computer.** The mini PC's electricity or the VPS fee.

## 12. Common problems

First: `cd ~/jarvis && ./instalar.sh --comprobar`. It tells you plainly what works and what doesn't. If you have the Programmer, tell it.

| What happens | What to do |
|---|---|
| "I didn't get the number" when connecting Telegram | Open the bot you just created, press "Start" and type the number exactly |
| Jarvis doesn't answer | `--comprobar`. Usually it's no credit, a badly copied key or your subscription's limit |
| With a Claude subscription, he greeted you but doesn't answer | Claude Code is waiting for an answer on its screen. On the server: `jarvis-claude ver`, answer yes and leave with Ctrl+B, then D |
| The Windows app says "Permission denied (publickey)" | Your server only accepts keys. On the server, signed in as your user, paste the yellow command the installer shows you |
| He stops answering when you log out | An administrator permission is missing: `sudo loginctl enable-linger YOUR_USER` |
| He ignores a change in his instructions | Send `/new` on Telegram. With a Claude subscription: `jarvis-claude nuevo` |
| The app says there's no connection | Is the server on? In PowerShell, `ssh user@server` must get in without asking for a password |
| The PC is slow or freezes with the app | [What to do](JARVIS-HUD.md#if-its-slow-or-freezes) |
| The app shows a written chat and you want voice | Run `./instalar.sh` again and add the OpenAI key |
| Voice disappeared after updating Hermes | Jarvis is tested with Hermes 0.22.7; with another version it may fall back to the written chat |
| On WSL2, "User services are not available" | Put `[boot]` and, below it, `systemd=true` in `/etc/wsl.conf`; in PowerShell, `wsl --shutdown`, and open Ubuntu again |

## 13. Update, check and remove

```bash
cd ~/jarvis
./instalar.sh --comprobar      # is everything all right?
./instalar.sh --actualizar     # latest published version, with your previous answers
./instalar.sh                  # change something or add parts
./instalar.sh --desinstalar    # remove it
```

### Automatic updates

Once a day, Jarvis checks GitHub for a new published version. During installation you choose what it does:

- **Update by itself (recommended).** It tells you afterwards on Telegram, in one sentence.
- **Tell you first** and wait for your yes.

To change it, tell Jarvis ("ask me before updating") or use the app's icon, **Actualizaciones**. You can also say "update yourself" or "go back to the previous version".

- **It only installs versions signed** with this project's key. Without that signature it doesn't install it and lets you know. It never installs one older than yours.
- **It doesn't interrupt you:** it waits until you're not talking to it or using the PC, and no task is running. Chats can stay open all the time: it only waits if one is working. If you press **Instalar** in the app, it doesn't mind you using the PC.
- **It leaves your things alone:** your keys, instructions, memory, agents and office stay, and so does any Jarvis file you've changed. The list of files it left is in `propio/instalacion/conservados.txt`, inside `~/.hermes` or `~/.jarvis`.
- **It can go back:** it keeps a copy, checks that everything responds and, if anything fails, restores the previous version and tells you.
- **If it needs something from you** (a permission, a key, spending money), it stops and asks.

The Windows app is then built on the server. The PC switches to it overnight, if it's on and idle, or when you ask.

**Did you install Jarvis before this existed?** Run `cd ~/jarvis && ./instalar.sh --actualizar` once.

### Removing it

Removing deletes what the installer put there and leaves anything you changed; at the end it tells you what's left and how to remove it. Remember to delete the keys on each company's website too.
