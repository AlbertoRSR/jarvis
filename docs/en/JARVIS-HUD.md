# Jarvis HUD: the PC app

Jarvis' window on your Windows computer. Use it to talk to him, see your agenda, your documents and what your agents are doing at a glance, and let him use the computer for you.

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
| **Large** | The whole screen, taskbar included | **Grande** button or `Ctrl+Alt+G` |

When small, click the circle to talk or double-click to enlarge it. Drag the bar at the top to move it. Leave **large** with `Esc` or the **Salir de grande** button at the top right; `Alt+Tab` keeps working.

![Large size](../img/hud-grande.png)

## The tabs

They open inside the window, at any size. The little button next to each one moves it to its own window.

- **Mapa (map):** your documents on the server. The folders in `~/proyectos`, whatever your agents produce and your `Documents` folder show up by themselves. Search, read, edit text files, download and open them on the PC. Jarvis can take you there: "show me the kitchen budget".
- **Chats:** your Claude Code chats on the server and your agents, such as the Programmer. They appear by themselves; write to them from there.
- **Oficina (office):** who works for you, what they're doing now, what needs you and what's finished. Click someone to see their card and talk to them. There's a fly; it does nothing useful.
- **Qué sé hacer (what I can do):** everything you can ask, with examples.

![The document map](../img/hud-mapa.png)

![The office](../img/hud-oficina.png)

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
| Oficina, Mapa, Chats, Qué sé hacer | Open those tabs |
| Actualizaciones | Update by itself, tell you first, or check now |
| Aspecto | The look: automatic, full or light ([see below](#full-or-light)) |
| Novedades de esta versión | What's new, in plain words |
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
| `Ctrl+Alt+O` · `Ctrl+Alt+M` | Office and map |

## Make the office yours

Just ask Jarvis, on Telegram, in the chat or by voice. You'll see it in the app within seconds:

- "Make a room for the shop, with a green floor, and put the invoices agent there."
- "Give the programmer glasses and a red shirt."
- "Add a pink sofa and a sign that says Papelería Carmen."
- "Remove the fly." "Undo that." "Put it back how it was."

You can change how each one looks and where they sit, the names and colours of the rooms, and add up to six new rooms, furniture and signs.

**Agents and characters are different things.** Real agents show up by themselves, with what they're doing. Characters you add for decoration are labelled "decorativo": they don't work or cost anything. If you ask for someone to handle your invoices, Jarvis suggests creating a real agent and waits for your yes.

![A customised office](../img/hud-oficina-mia.png)

## Full or light

The app has two looks, and **does the same with both**:

- **Full (completo):** in 3D. A particle core, an office you can move around and the map as a constellation.
- **Light (ligero):** simple drawing that doesn't use the graphics card.

**It chooses by itself.** With a dedicated graphics card, at least 3 GB of graphics memory and an up-to-date driver, you get the full look. With integrated graphics, or when it isn't sure, you get the light one. When it opens in 3D it measures the first seconds; if they run badly, it goes back to light by itself and tells you.

Both have a see-through background. In light mode you can make it solid if that's easier to read: **Aspecto → Fondo transparente** (see-through background). In safe mode it's always solid.

To change it: icon by the clock → **Aspecto**. On a basic PC, 3D can stutter or even freeze Windows.

![The office in 3D](../img/hud-oficina-3d.png)

## If it's slow or freezes

1. **If the mouse and keyboard don't respond,** try `Ctrl+Alt+Shift+Backspace`.
2. **If that doesn't help,** press `Ctrl+Shift+Esc`, find **Jarvis HUD** and click **End task**.
3. **If nothing responds,** hold the power button for about 10 seconds.
4. **When you open it again** you'll see **safe mode** (modo seguro): just the chat, no 3D, and he can't use your computer. Stay there if the PC froze; if you only force-closed it, choose **Volver a lo normal** (Back to normal).
5. **Report it** to the Programmer, or [on GitHub](https://github.com/AlbertoRSR/jarvis/issues), with the log. Read it before sending: it may contain your server's name and things you asked for.

**Stop it opening at startup:** `Ctrl+Shift+Esc` → **Startup apps** → Jarvis HUD → **Disable**.

**The log** is at `%APPDATA%\Jarvis HUD\jarvis-hud.log` (also **Abrir registro de errores** in the icon's menu).

**"Sin conexión" (no connection):** check that the server is on and that you're online. The app keeps retrying.

## If Windows won't let it open

If the installer says **"An Application Control policy has blocked this file"**, that's Windows 11 Smart App Control: it blocks programs it doesn't know that have no commercial signature, and Jarvis has none. Since 1.7.1 the app uses the official Electron program unmodified, which Windows usually recognises.

1. On the server, update Jarvis (`cd ~/jarvis && git pull && ./install.sh --actualizar`) and build the app again: `~/jarvis-hud/construir-app.sh`.
2. On the PC, run the install command again.

**Don't turn that protection off for Jarvis:** it looks after the whole computer and has no exceptions for a single program. If it's still blocked, [tell us on GitHub](https://github.com/AlbertoRSR/jarvis/issues). Jarvis keeps working on Telegram.

## Updating and removing it

**Update:** there's nothing to do. When the server [updates](INSTALL.md#automatic-updates), it builds the new app and the PC switches to it overnight, if you're not using it. It first checks that it arrived intact, and goes back to the previous one if it doesn't start. If you'd rather not wait, use the icon by the clock, **Actualizaciones → Buscar ahora → Instalar** (Updates → Check now → Install): the server and then the app get updated. You can also say "update yourself" or "update the app".

While it changes you'll see a screen with the percentage, and the app can't be touched. It reopens by itself when it's done; if it freezes, it closes and reopens, and if it still doesn't stay open the previous one comes back. Afterwards he tells you what changed, on Telegram and when the app opens; you can also ask him "what's new?". Under **Actualizaciones** you choose whether the server updates by itself or tells you first.

**If something fails**, Jarvis asks whether you want to report it. Say "show me the failure report": it has versions, the kind of computer and the update steps, with no conversations, keys or names. If you're happy with it, he gives you a link that opens GitHub with the text already written. You send it yourself, you need a GitHub account, and anyone can read it.

**Remove:** untick **Arrancar con Windows**, quit the app and paste this into PowerShell:

```powershell
Remove-Item "$env:LOCALAPPDATA\Programs\Jarvis HUD", "$env:APPDATA\Jarvis HUD" -Recurse -Force
Remove-Item "$([Environment]::GetFolderPath('Desktop'))\Jarvis.lnk", "$([Environment]::GetFolderPath('Programs'))\Jarvis.lnk" -ErrorAction SilentlyContinue
```

If you installed Windows-MCP: `uv tool uninstall windows-mcp`. Jarvis stays on your server and on Telegram.
