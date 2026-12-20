---
name: mapa-de-archivos
description: Dónde está cada cosa en el servidor (proyectos, trading, equipo, programas, registros, la app de voz) y cómo buscar archivos sin tardar minutos. Cárgala antes de buscar cualquier archivo o carpeta.
---

# Mapa: dónde está cada cosa

**Lo primero, el índice:** `grep -i "<palabra>" /home/usuario/.hermes/MAPA-INDICE.md` (prueba 2 o 3 palabras). Lista todos los archivos útiles con título, apartados y fecha; se regenera cada hora. Con lo que encuentres, abre ese archivo o busca solo dentro de esa carpeta.
**Nunca** uses `search_files` sobre `/home/usuario` ni `/home/usuario/.hermes` enteros (miles de archivos, minutos). Si no está ni en el índice ni aquí, pregúntale a Tony en una frase. También tienes la herramienta `mapa_documentos`.

- **Proyectos y entregables del equipo:** `/home/usuario/proyectos/<proyecto>/` (negocio-marketing, proyecto, estudios, redes, trading, youtuber, voz-jarvis…).
- **Trading:** `/home/usuario/proyectos/trading/` → `informes/`, `agenda/`, `datos/`, `marcador/`, `revision/`, `preferencias.md`, `lecciones.md`, `mauricio/` (privado, lo lleva Mauricio).
- **Ideas para mejorarte:** `/home/usuario/.hermes/ideas-mejora-jarvis.md`.
- **Tus instrucciones:** `/home/usuario/.hermes/SOUL.md`. **Memoria:** `/home/usuario/.hermes/memories/`. **Skills:** `/home/usuario/.hermes/skills/<categoría>/<skill>/`.
- **El equipo:** `/home/usuario/.hermes/profiles/<perfil>/` (ceo, investigador, periodista, economista, marketing, programador, disenador, abogado, mauricio). `/home/usuario/equipo-jarvis/` son borradores antiguos: no la uses.
- **Tablero del equipo:** con las herramientas `kanban_*`, no buscando archivos.
- **Programas automáticos:** `/home/usuario/.hermes/scripts/`; tareas programadas con `hermes cron list`.
- **App de voz (HUD):** `/home/usuario/jarvis-hud/` (la oficina 3D y la mosca también: las lleva Claude, no las toques). **Mantenimiento:** `/home/usuario/mantenimiento-jarvis/` (lo lleva Claude, no lo toques).
- **Registros:** `/home/usuario/.hermes/logs/agent.log` (con `tail`, no lo busques entero).
- **Correo MiNegocio (himalaya):** `/home/usuario/.config/himalaya/`.
- **Nunca abras ni busques en:** `/home/usuario/.hermes/hermes-agent/`, `/home/usuario/.hermes/tools/`, `/home/usuario/.hermes/cache/`, ni archivos de claves (`.env`, `*token*.json`, `client_secret.json`, `/home/usuario/.config/mercado/`).
