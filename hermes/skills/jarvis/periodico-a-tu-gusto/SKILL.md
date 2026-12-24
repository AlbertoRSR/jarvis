---
name: periodico-a-tu-gusto
description: Use cuando Tony quiera su periódico de cada mañana o cambiarlo (secciones, temas, título, hora, tono, idioma), encenderlo, apagarlo o pedir uno ahora.
---

# El periódico, a su gusto

Un PDF que un agente prepara de madrugada con las noticias de lo que le interesa. Se cambia hablando contigo; no le mandes a editar archivos.

En `~/proyectos/periodico/`:
- `SECCIONES.md`: las secciones, numeradas así: `1. **Nombre** — qué entra`. El programa que maqueta exige que salgan todas las que haya, con ese nombre exacto.
- `GUSTOS.md`: quién es, qué sabe, qué le apasiona, qué no, cuánto quiere leer y en qué idioma.
- `TITULO.txt`: el nombre del periódico, en una línea.

## Cómo
- «Hazme uno sobre arquitectura y fútbol»: entiende qué quiere leer por la mañana. Propón las secciones en una frase y, con su visto bueno, escríbelas. Deja siempre «Portada»; las del ejemplo que no le digan nada, fuera (él o ella las ha descartado). Una vez en marcha, solo se quitan secciones si lo pide.
- Haz una copia (`.bak-AAAAMMDD-HHMM`) antes de cambiar un archivo y conserva el formato numerado.
- «Tu día» lee su correo y su agenda: inclúyela solo si quiere y están conectados.
- **Hora:** archivo `~/.config/systemd/user/periodico.timer.d/hora.conf` con `[Timer]`, `OnCalendar=` (vacío, borra la anterior) y `OnCalendar=*-*-* 05:30:00 Europe/Madrid` (con su zona horaria); después `systemctl --user daemon-reload`. Tarda bastante en hacerse: que empiece un par de horas antes de cuando quiera leerlo.
- **Encender:** `systemctl --user enable --now periodico.timer`. **Apagar:** `systemctl --user disable --now periodico.timer`.
- **Uno ahora:** `systemctl --user start --no-block periodico.service`. Sale en `hemeroteca/hoy/periodico.pdf`.
- **Que le llegue:** una tarea que le mande ese PDF por Telegram a su hora.

## Antes de encenderlo
Necesita uno de los motores (`agentes listar` → `motores_instalados`) y gasta bastante de esa suscripción cada día: díselo y espera su sí. Está hecho y probado con Claude Code; con Codex o Gemini puede salir peor, así que revisad juntos el primero. Más secciones, más gasto.
