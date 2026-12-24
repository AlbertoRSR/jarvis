# Jarvis HUD: the PC app

Jarvis' window on your Windows computer. Use it to talk to him, see your agenda and important email at a glance, and let him use the computer for you.

It's the same Jarvis as on Telegram: what you tell him in one place he knows in the other. To install it: [The Windows app](INSTALL.md#8-the-windows-app). The app's own menus are in Spanish; the Spanish label is in brackets below.

![Jarvis' window with the chat](../img/hud-ventana.png)

## Opening and closing it

- **Open:** double-click **Jarvis** on the desktop or in the Start menu.
- **Close:** right-click the Jarvis icon by the clock (click the ^ arrow if you can't see it) and choose **Salir** (Quit). Or right-click Jarvis on the taskbar and choose **Close window**.
- **Closing it is harmless:** Jarvis lives on the server and still answers on Telegram. He just can't use the computer.

It doesn't open by itself at startup unless you ask for it (**Arrancar con Windows**, in the icon's menu).

## The three sizes

| Size | What for | How |
|---|---|---|
| **Window** | Everyday use: chat, agenda, email and tasks | This is how it opens |
| **Small** | A circle in the corner, always at hand | **Pequeño** button or `Ctrl+Alt+J` |
| **Large** | Fills the screen | **Grande** button or `Ctrl+Alt+G`; `Esc` to go back |

When small, click the circle to talk or double-click to enlarge it. Drag the bar at the top to move it.

![Small size](../img/hud-pequeno.png)

## Talking to him

**In writing**, if you haven't added a voice key: type at the bottom and press **Enter**. `Shift+Enter` starts a new line. You'll see when he's thinking, and the conversation is still there when you reopen the app.

**By voice**, with an OpenAI key: say **"Hey Jarvis"**, click the circle or press `Ctrl+Alt+Space`. To finish, say "adiós" or press `Esc`. Add the key by running `./instalar.sh` again on the server; the app switches by itself. Voice is paid separately.

**What to ask:** "what do I have tomorrow?", "open YouTube", "remind me on Friday to call the accountant", "connect my email", "I want an AI to handle my invoices". The **Qué sé hacer** (What I can do) tab has many more examples.

## Letting him use your computer

Opening programs and websites always works. To click buttons and type in any window he needs Windows-MCP, which the installer offers at the end.

- **He warns you first,** with a notice at the top of the screen, before taking the mouse and keyboard.
- **He lets go after every action.** If you move the mouse, he stops.
- **Passwords, codes and payments** are always yours to do. To send, delete, accept or grant permissions, he asks for your yes at that moment.
- **Emergency exit:** `Ctrl+Alt+Shift+Backspace`, all four at once, gives you control back.
- **To forbid it completely:** untick **Dejar que Jarvis use este PC** in the icon's menu.

It isn't foolproof: watch the screen while he works.

## The icon by the clock

Left-click shows or hides the window. Right-click opens the menu:

| Option | What it does |
|---|---|
| Mostrar / ocultar | Show or hide the window |
| Hablar con Jarvis | Starts voice, or takes you to the chat if there's no voice |
| Cambiar tamaño | Switches between small and window |
| Chats de Claude Code | Your Claude Code chats on the server, such as the Programmer |
| Qué sé hacer | Everything you can ask, with examples |
| Efectos 3D | 3D effects, see below. Off by default |
| Salir del modo seguro | Leave safe mode; only shown if the app didn't close properly last time |
| Escucha de «Hey Jarvis» | With voice: stops listening for the call until you tick it or restart the app |
| Dejar que Jarvis use este PC | Permission to open programs and use mouse and keyboard |
| Avisos y ayudas para juegos | Watches which game you play and moves aside in full screen. Off by default |
| Grabar para entrenar el oído | With voice: stores pieces of what the microphone hears on **your server**, so he learns when you are talking to him. Off by default |
| Sonidos | Beeps when activated |
| Arrancar con Windows | Open at startup. Off by default |
| Abrir registro de errores | The file to show when something fails |
| Salir | Quit |

## Shortcuts

| Keys | What they do |
|---|---|
| `Ctrl+Alt+Space` | Talk to Jarvis |
| `Ctrl+Alt+J` | Small or window |
| `Ctrl+Alt+G` | Large |
| `Ctrl+Alt+H` | Claude Code chats |
| `Ctrl+Alt+O` · `Ctrl+Alt+M` | Office and map (with 3D effects) |

## 3D effects

By default the app runs in **light mode**: simple drawing that doesn't use the graphics card. Everything works the same.

3D effects add a particle core, an office with your team of agents and a map of your documents. **Turn them on only if your PC has a good graphics card:** on a basic one they can stutter or even freeze Windows. When you turn them on, the app restarts and measures the first seconds; if they run badly, it goes back to light mode by itself.

## If it's slow or freezes

1. **If the mouse and keyboard don't respond,** try `Ctrl+Alt+Shift+Backspace`.
2. **If that doesn't help,** press `Ctrl+Shift+Esc`, find **Jarvis HUD** and click **End task**.
3. **If nothing responds,** hold the power button for about 10 seconds.
4. **When you open it again** you'll see **safe mode** (modo seguro): just the chat, no 3D, and he can't use your computer. Stay there if the PC froze; if you only force-closed it, choose **Volver a lo normal** (Back to normal).
5. **Report it** to the Programmer, or [on GitHub](https://github.com/AlbertoRSR/jarvis/issues), with the log. Read it before sending: it may contain your server's name and things you asked for.

**Stop it opening at startup:** `Ctrl+Shift+Esc` → **Startup apps** → Jarvis HUD → **Disable**.

**The log** is at `%APPDATA%\Jarvis HUD\jarvis-hud.log` (also **Abrir registro de errores** in the icon's menu).

**"Sin conexión" (no connection):** check that the server is on and that you're online. The app keeps retrying.

## Updating and removing it

**Update:** on the server, `cd ~/jarvis && ./instalar.sh --actualizar` and then `~/jarvis-hud/construir-app.sh`. Then run the [install command](INSTALL.md#8-the-windows-app) on the PC again.

**Remove:** untick **Arrancar con Windows**, quit the app and paste this into PowerShell:

```powershell
Remove-Item "$env:LOCALAPPDATA\Programs\Jarvis HUD", "$env:APPDATA\Jarvis HUD" -Recurse -Force
Remove-Item "$([Environment]::GetFolderPath('Desktop'))\Jarvis.lnk", "$([Environment]::GetFolderPath('Programs'))\Jarvis.lnk" -ErrorAction SilentlyContinue
```

If you installed Windows-MCP: `uv tool uninstall windows-mcp`. Jarvis stays on your server and on Telegram.
