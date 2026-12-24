# What Jarvis can do

Jarvis is a personal assistant that lives on a server you own. You talk to it by voice (on your PC and on your phone) or through Telegram. This document explains, without jargon, what it can do, with example phrases. The examples are only a guide: Jarvis works out what you mean, it does not need exact wording.

> Jarvis was built in Spanish, so its default instructions, examples and voice are in Spanish. The phrases below are translated so you can follow them.

If you want to know how it works inside, read [ARCHITECTURE.md](ARCHITECTURE.md). To install it, see [INSTALL.md](INSTALL.md).

## Contents

1. [How you talk to Jarvis](#1-how-you-talk-to-jarvis)
2. [Conversation, questions and searches](#2-conversation-questions-and-searches)
3. [Memory: it remembers what you talked about](#3-memory-it-remembers-what-you-talked-about)
4. [Email, calendar and things for later](#4-email-calendar-and-things-for-later)
5. [Your Windows PC](#5-your-windows-pc)
6. [Games](#6-games)
7. [Routines you teach it by talking](#7-routines-you-teach-it-by-talking)
8. [It tunes and improves itself](#8-it-tunes-and-improves-itself)
9. [Big jobs: the team and the intern](#9-big-jobs-the-team-and-the-intern)
10. [Your Claude Code chats and the document map](#10-your-claude-code-chats-and-the-document-map)
11. [YouTube video summaries](#11-youtube-video-summaries)
12. [Your morning newspaper](#12-your-morning-newspaper)
13. [Markets and trading](#13-markets-and-trading)
14. [Alerts that arrive on their own](#14-alerts-that-arrive-on-their-own)
15. [The app: what you see on screen](#15-the-app-what-you-see-on-screen)
16. [What each feature needs (external services)](#16-what-each-feature-needs-external-services)
17. [What it does not do, and things to keep in mind](#17-what-it-does-not-do-and-things-to-keep-in-mind)

---

## 1. How you talk to Jarvis

There is **only one Jarvis**, whichever way you talk to it. What you say by voice it knows when you write on Telegram, and the other way round. If it has already done something through one channel (for example, sending an email), it will not do it again because you ask through another.

| Channel | How it works |
|---|---|
| **Voice on the PC** | With the Jarvis HUD app open, say "Hey Jarvis" and talk normally. You can interrupt it. If you stop talking for a while, it hangs up to save money. |
| **Voice on the phone** | A web page you install as an app on your phone. It only works inside your private network (Tailscale). |
| **App chat** | Without a voice key, the PC app and the phone web page show a written chat. |
| **Telegram** | Write or send voice notes to its bot. It replies in text (and can reply with voice). |

Useful things to say:

- "Hang up" or "end the call": the app hangs up. "Bring Discord to the front and hang up" does the first thing and then hangs up.
- "Stop", "leave it": stops what it is doing.
- "Start a new conversation": Jarvis starts fresh on every channel at once (like sending `/new` on Telegram).
- "Bye", "see you": the app understands you are saying goodbye and hangs up.

## 2. Conversation, questions and searches

You can chat with it, ask for its opinion or ask questions. For things that change over time (weather, prices, opening hours, news) it searches the web and tells you where the answer comes from.

- "What will the weather be like tomorrow?"
- "How much is bitcoin?"
- "What time does the library open on Saturday?"
- "Review this paper for me" (it hands this to its "intern", see [section 9](#9-big-jobs-the-team-and-the-intern))

It also has a few instant tools of its own, such as the **weather** anywhere (Open-Meteo) and the **price of any cryptocurrency** (CoinGecko), which answer in under a second without a web search.

## 3. Memory: it remembers what you talked about

- **It searches your past conversations on its own.** Before each reply, a program searches all your conversations (voice and Telegram) for what is relevant and puts it in front of Jarvis. You do not have to ask it to "try to remember".
- **It notes stable facts about your life.** Every night a program reads the day's conversations and writes down what will stay true (your things, your people, your projects, your preferences).
- **It keeps permanent notes** with the essentials (agreements with you, project status, preferences).
- **It knows what it has already done.** It keeps a log of everything it has done that has effects (messages sent, jobs ordered, alerts). You can ask whether it already did something.

Examples:

- "Do you remember which plants I have?"
- "What did I tell you yesterday about the robotics project?"
- "Have you already sent the email to the professor?"

## 4. Email, calendar and things for later

### Email and calendar

- Reads, summarises and searches your email accounts: Gmail (with Hermes's google-workspace skill) and other accounts over IMAP (with the himalaya program). An account can be marked **read-only**.
- Drafts replies, but **only sends if you say yes** (it may send to your own inbox without asking, for example a file).
- Checks and adds events in Google Calendar.

Examples: "Do I have any important emails?", "What do I have tomorrow?", "Put the dentist on Thursday at 5".

### "When X happens, do Y" (pending tasks)

Jarvis only thinks when someone talks to it. To keep a promise about the future, it writes it down and a watcher (a program without AI that checks every minute) wakes it up when the condition is met. Whatever it does is sent to you on Telegram. Possible conditions:

| When | Example |
|---|---|
| At a date and time | "At 6 pm remind me to call the garage" |
| When a Gmail email matching a search arrives | "Tell me when Ana replies" |
| When a team task finishes | "When the team finishes the study, review it and send it to me" |
| When a YouTube summary finishes | "When the PDF is ready, also send it to my email" |
| When a file appears or changes | "When the report shows up in that folder, let me know" |

### Email watchers

To hear about emails without asking. A program checks the mailboxes every X minutes and alerts you on Telegram.

- **All** mode: every new email that matches a filter (no AI, free).
- **Important** mode: a cheap AI decides which ones deserve an alert, using the criteria you give (by default: real people asking you for something, nothing automated).
- It can stop after the first alert ("tell me when the invoice arrives") or wake Jarvis to act on the email ("when the invoice arrives, save it").
- It never alerts twice about the same email and never moves, marks or deletes emails.

Examples: "Tell me about anything important in my work email", "For the next two days, tell me about every email from the university".

## 5. Your Windows PC

With the Jarvis HUD app open on your PC, Jarvis can use it like a butler who has the keys. **Before it touches anything you would notice, the app warns you on screen (and by voice)**; you can choose whether it just warns, warns and waits a few seconds, or always asks.

### Direct commands

| What | Examples |
|---|---|
| Open apps, websites and folders | "Open Spotify", "Put YouTube on", "Open my downloads folder" |
| Search inside a site (YouTube, Google, Wikipedia, Amazon, Twitch) | "Search YouTube for guitar videos" |
| Browser tabs | "Show me the email tab", "Close the YouTube tab" (asks first) |
| Windows | "What do I have open?", "Maximise Chrome", "Put Discord on the right", "Minimise Spotify" |
| Type for you where the cursor is | "Type 'I'll be there in 10 minutes'" |
| Keyboard shortcuts | "Open a new tab", "Press Alt+Tab" |
| System and per-app volume | "Turn the volume down", "Mute Chrome", "Set the game to 30 %" |
| Music (media keys) | "Next song", "Pause the music" |
| Spotify (Premium account) | "Play my study playlist", "Spotify to 15 %", "Move it to my phone", "What's playing?" |
| Discord | "Mute me", "Call Laura" (joins the channel you saved for that person), "Take me out of the call", "Turn Laura down" |
| Find and open files (with Everything) | "Find the Physics PDF", "Open it" |
| PC status | "Why is the PC slow?", "How hot is the graphics card?" |
| Close programs | "Close Spotify" (always asks first) |
| Lock, shut down, restart, sleep | "Lock the computer", "Shut down the PC in 2 minutes" (asks first and shows a countdown; "cancel!" stops it) |
| Look at your screen | "What does my screen say?", "Where is the export button?" (takes a screenshot, looks at it, and it is deleted after 24 h) |
| Its own window | "Go big", "Make yourself small", "Open the map", "Move the chats to another window" |
| Game clips (Medal) | "Jarvis, save that" |
| The app itself | "Which version of the app do I have?", "Update yourself" |
| Its cheat sheet | "What can you do?" opens the "What I can do" window, which is generated automatically from its tools |

### The "hands": using the PC like a person

For anything that is not a direct command (clicking a button inside a website, filling in a box, choosing a result, changing an app setting), Jarvis uses **Windows-MCP**: it reads the buttons and controls of windows and clicks them, types and scrolls. For safety it runs without the dangerous tools (PowerShell, Windows registry, files and processes). If you move the mouse, you get control back instantly.

- "Search for *Alien* on Disney+ and play it"
- "In Discord, open the chat with Laura"

### Speed

Direct voice commands are handled by a fast part of Jarvis (its "reflexes") in one or two seconds. If something needs thinking, remembering or searching, it is passed on to the full Jarvis automatically, with nothing for you to do.

## 6. Games

- Knows your installed games from Steam, Epic, Ubisoft, EA and Xbox and tells you which ones have updates.
- Opens a game even if you only say part of the name ("the Forza", "r6") and switches on **game mode** by itself (higher priority for the game and the voice, high performance and, if you set them up, MSI Afterburner profiles). When you close the game, everything goes back to normal.
- While you play it watches FPS, temperatures and ping (with MSI Afterburner and RivaTuner) and warns you if something goes wrong. You change the limits by talking.
- Installs and uninstalls games (always asks first; before installing it tells you the free space on each drive).
- Tracks how long you play and what, even if the PC is off when you ask.
- Recommends what to play based on your habits and the time you have.
- Watches your wishlist (Steam, Instant Gaming and Eneba) and tells you about good deals on Telegram.
- Can drive a game with "physical" keyboard and mouse input (holding keys, turning the camera, holding a click) for simple challenges.

Examples: "Which of my games have updates?", "Start Fortnite", "What FPS am I getting?", "Only warn me if the graphics card goes over 85 degrees", "How much have I played this week?", "I have half an hour, what should I play?", "Any deals on my wishlist?".

## 7. Routines you teach it by talking

A routine is a small program you teach it with words. It is run by an engine **without AI** (fast and reliable). It can start:

- **from a phrase**: "When I say 'study mode', open Spotify, play the lofi playlist and open my notes";
- **at a time**: "Monday to Friday at 8, open my email";
- **from a PC event**: when it starts up, when a program opens or when a game starts.

Steps can be any PC, Spotify or Discord command, waiting, saying something by voice, an on-screen notification, a Telegram message, asking Jarvis itself for something (for greetings or summaries that change every day) and **conditions** ("if I already have the Disney+ tab open…", "if it's a weekday…", "if my headphones are connected…"). There are also **modes with an end**: "study mode until 8" (meanwhile the app watches whether you open a game and reminds you).

Examples: "What routines do I have?", "Delete the good night routine", "Pause the email routine".

## 8. It tunes and improves itself

- **Rules you give it.** "From now on…", "don't tell me…", "always warn me when…". It writes them in a notebook that is put in front of it on every reply, by voice and on Telegram, from that moment on.
- **Settings of its programs.** It changes values itself, within limits: how it warns before using your PC, the graphics card temperature for in-game alerts, whether it uses live voice or the cheaper path… "Ask me before touching my computer", "no need to say it out loud".
- **Its own tools.** If you ask for something that will happen again and it has no way to do it, it can create a small, fast tool, test it and use it from then on.
- **The workshop.** For big changes to its programs (the app, the voice bridge, its plugins), it hands the job to a programmer (Claude Code) that works separately, with backups, and tells you when it is done.
- **Long missions.** For a goal with many steps ("learn to…", "get it to…"), it launches a mission that works separately, with no turn limit, following its own method (look, read the manual, try, measure, write down what it learned). It tells you about milestones by voice; you can follow it live on your phone, give it hints halfway ("go faster") or stop it.

Examples: "From now on don't read me advertising emails", "Only warn me if the graphics card goes over 85 degrees", "Learn to play this game and get past the first level", "How is the mission going?".

> The workshop and the missions use Claude Code with a Claude subscription. Jarvis keeps an eye on that subscription's usage limit to leave room for you and for other jobs (for example, the newspaper).

## 9. Big jobs: the team and the intern

Jarvis acts as a secretary: it handles day-to-day things itself and delegates what needs a lot of thought.

- **The intern** is a helper with a stronger model for careful work in the moment: reviewing a document of yours, writing something important.
- **The team of specialists** is led by a **CEO**, who receives Jarvis's request through a task board (Kanban), splits the work, reviews the result and decides whether it is ready. Included specialists:

| Specialist | What for |
|---|---|
| Researcher | Reliable information, data, competitors and markets, with sources |
| Journalist | Current news with date and source (also what people say on X) |
| Economist | Markets, companies, crypto, with real data; writes the daily trading report |
| Marketing | Strategy, messaging, campaigns, sales emails |
| Programmer | Websites, scripts and automations (never deploys without your permission) |
| Designer | Visual identity, mock-ups, pages and images; turns designs into PDF |
| Lawyer | Legal guidance (Spanish and EU law) for your projects |

Examples: "Ask the team for a market study for my business", "How is the team's job going?".

Each job for the team costs much more than talking to Jarvis, so it only uses it when needed; if unsure, it asks you.

## 10. Your Claude Code chats and the document map

- **Secretary for your Claude Code chats.** If you have Claude Code chats working on the server, Jarvis can see which ones exist, write to them on your behalf and tell you what they answer. If they take a while, it tells you when they reply (through the same channel you used). Chats are configured in `programas/sesiones-claude/sesiones.py`.
  - "Tell the programmer I've tested the change"
  - "What did the study chat answer?"
- **Document map.** The app shows your project files as 3D bubbles. Jarvis can find a document and fly you to it, or open the chats window.
  - "Show me the sales report on the map", "Open the document map", "Open the chats window"

### He does it on your computer

- "Connect my Gmail", "get me a Groq key", "change this setting": he offers to do it on your PC. He stops at passwords, captchas and payments, which are yours, and asks for your yes before giving permissions, accepting terms, sending, publishing or deleting ([how it works](INSTALL.md#jarvis-does-it-on-your-computer)).

### Your own agents and the Programmer

Jarvis can **create an AI for a specific job**, with its own folder, instructions, memory and, if you like, schedule. Tell him the problem and he picks: often a program or a routine is enough. Agents work with Claude Code, Codex or Gemini CLI.

- "I want an AI that handles my invoices"
- "Tell the invoices one that November's are missing", "Which agents do I have?", "Stop the scripts one"
- "Tell the programmer I'm not getting my morning reminder": the **Programmer** is the agent that maintains your Jarvis. It diagnoses, explains the change and makes it once you say yes.

## 11. YouTube video summaries

It makes a PDF with a reading guide, an explained summary and a detailed summary of a video or a whole playlist, and sends it to you on Telegram. Gemini "watches" the videos and Claude writes.

- **It costs money** (roughly 1.2 USD per hour of video). Before ordering it tells you the cost and offers two options: **normal** (fast, at the time you choose, even overnight) or **batch** (half price, but slower: usually 1-3 hours, not guaranteed).
- You can check the queue, change the time, cancel, retry a failed one (without paying twice for what was already done) or ask it to resend a PDF.

Examples: "Summarise this video", "How much would it cost to summarise this playlist?", "How are my videos going?", "Send me the last summary again".

## 12. Your morning newspaper

Every night a program with Claude prepares a **personal newspaper in PDF** with the sections you choose (in the example: front page, your day, artificial intelligence, science, space, technology, markets, Spain, world…), with photos, sources and the status of each story (announced, preprint, verified, official…). It does not repeat stories already told unless they have moved on. Jarvis sends it to you in the morning.

You change it by talking: "make me one about architecture and football", "drop the markets", "call it The Martha Gazette". Your agent engine prepares it (Claude Code is the most tested) and it uses a fair amount of that subscription.

## 13. Markets and trading

Optional, for people who trade. **None of this is financial advice**: Jarvis never says "buy" or "sell" or how much to invest.

- **Daily report** (Monday to Friday): the economist, with news from the journalist and real market data (Alpaca, EODHD, Binance, FRED, Finnhub), prepares ideas with scenarios, levels and risks. It reaches you on Telegram in the morning.
- **Questions about the report**: "More on NVDA", "How are the ideas doing?". If you share your preferences ("less crypto"), the economist takes them into account from the next report.
- **Weekly scoreboard** with real prices and a **blind weekly reviewer**: it first judges the reasoning without knowing the results, then compares, so the economist improves without overcorrecting.
- **Market alerts** every 5 minutes.
- **Mauricio**: a separate trading assistant with its own Telegram bot, which learns how you trade from your trade log and from why you make each trade.

## 14. Alerts that arrive on their own

Without you asking, you get on Telegram:

- whatever you asked for with "when X happens" and the email watchers;
- the result of team jobs, workshop jobs and missions (not the intermediate steps, so you are not flooded);
- **server problems**: a watcher checks every 10 minutes that Jarvis, the services, the keys, the disk and the memory are fine, and only alerts when something goes wrong (and again when it is fixed);
- **out of credit** at an AI provider (and when it works again);
- game deals, market alerts, the daily report and the newspaper, if you use them.

## 15. The app: what you see on screen

The Jarvis HUD app (Windows) is Jarvis' window on your PC. It comes in 3D if the PC has a good graphics card; otherwise light, with the same things in 2D. How to use it: [JARVIS-HUD.md](JARVIS-HUD.md). It has:

- **written chat** when there's no voice key: the same Jarvis, with what you've said on Telegram;
- small, normal and **big** mode (fills the whole screen; in 3D, transparent and letting the mouse through);
- tabs that open inside its window or separately: **document map**, **Claude Code chats**, **office** (your agents and the team of specialists at their desks, according to the real board) and **"What I can do"**;
- **safe start**: if it didn't close properly last time, it opens just the chat;
- PC figures (CPU, memory, graphics card);
- its own notice on top of everything when Jarvis is about to use the PC;
- automatic updates at night or when you ask. The server keeps itself up to date too, with signed versions and rollback.

You customise the office by talking: looks, seats, rooms, furniture, signs and decorative characters, all with undo. There is a fly in the office: it walks, flies, eats and gets startled. It runs on a few simple rules and uses no AI.

## 16. What each feature needs (external services)

| Feature | Depends on |
|---|---|
| Jarvis in general, intern, team | Anthropic, OpenAI or Gemini API, or a subscription ([what changes](INSTALL.md#1-api-key-or-subscription)); optional fallback on xAI (Grok) |
| Telegram | A Telegram bot |
| Voice on PC and phone | OpenAI API (real-time voice); Groq to confirm "Hey Jarvis" |
| Phone voice | Tailscale (private network) |
| Telegram voice notes | Groq (transcription) and xAI (voice), configured in Hermes |
| Gmail and Calendar | An authorised Google account (Hermes's google-workspace skill) |
| Other email accounts | IMAP access (himalaya) |
| Long-term cloud memory | Honcho (optional, part of Hermes) |
| X searches | xAI |
| Spotify | A Premium account and a Spotify developer "app" |
| Discord | A Discord developer "app" |
| PC control and hands | Jarvis HUD app open, SSH tunnel and Windows-MCP |
| Finding files on the PC | Everything (voidtools) |
| In-game performance | MSI Afterburner and RivaTuner |
| YouTube summaries | Gemini (Google) and Claude |
| Agents, Programmer, newspaper, workshop and missions | Claude Code, Codex or Gemini CLI with your account |
| Market data | Alpaca, EODHD, Binance, FRED, Finnhub (free keys) |
| Live hearing (voice judge) | A GPU for whisper.cpp (recommended) |

## 17. What it does not do, and things to keep in mind

- **It costs money.** Every Jarvis reply and every team job is a paid call. Real-time voice is billed per minute of open line (roughly 3 USD per hour), which is why the app hangs up after a few seconds of silence and "parks" the voice while Jarvis works. Hermes's internal cost counter underestimates spending: the reference is each provider's console.
- **It asks before anything delicate**: sending emails to other people, closing programs or tabs, shutting down the PC, installing or uninstalling games, big changes in other chats.
- **It only uses your PC while the app is open**, and you can revoke that permission from the app.
- **It does not trade or give investment advice.**
- **On Telegram, changes to its instructions only apply after you send `/new`**: Hermes stores the instructions when each conversation starts.
- **It runs on Windows (PC) and Linux (server).** The app is for Windows 11.
