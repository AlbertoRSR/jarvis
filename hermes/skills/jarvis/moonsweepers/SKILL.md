---
name: moonsweepers
description: Use al jugar o hacer retos en MoonSweepers.
---
# MoonSweepers (aprendido el 19/12/2026)

Juego de barrer polvo lunar con escoba. Misión Garaje: 243/1200 kg. La escoba extraancha tiene capacidad de 24 kg; el contador de la investigación solo sube al entregar el polvo (rampa del colector / laboratorio), no al barrer.

## Cómo jugar con mis manos
- Antes de todo: `pc enfocar MoonSweepers`. Si el ratón deja de mover la cámara, el juego perdió el foco: repetir enfocar.
- Usar `pc gestos_juego` (los atajos normales no valen). Tandas cortas (menos de ~8 s con clic+ratón; si no, da timeout de 25 s aunque se ejecute). No lanzar dos gestos en paralelo.
- Ver progreso con `ver_pantalla` + vision_analyze (escoba X/24 kg y contador de polvo).

## Trucos que funcionan
- Lo mejor: con la escoba apoyada en suelo sucio, solo ANDAR con W (~1 kg/s). Ese estado salió tras saltar con espacio+W. Ejemplo: 2,5 a 7,9 kg en ~7 s.
- Barrido vertical: clic izq mantenido + ratón [0,300] 2 s y [0,-300] 2 s (~0,26 kg en 4 s, franja ancha). El horizontal solo hace un surco fino.
- Barrido en sitio: clic+[0,400] 900 ms, clic+[0,-400] 900 ms, girar [100-120,0]: ~0,1 kg por ciclo.
- Buscar suelo sucio: el indicador de sector (arriba dcha.) muestra el % limpio; menor % = más polvo. Las zonas sucias están más allá de la cinta, lejos de la estación.
- H = manual de campo (A/D pasa páginas). M = vistas del mapa (cerca, luna entera, salir). Q = empaquetar cápsulas. Rampa del colector = vender/entregar.
- Estaciones: matriz de mejoras (Limpieza = cabezales más anchos).

## Método de Tony (19/12): barrer por filas
- Mantener clic y avanzar con W, luego retroceder con S, y repetir por filas paralelas (desplazando lado con A/D entre filas), en vez de girar en el sitio. Más rápido y cubre suelo nuevo. Probarlo y medir % por minuto.

## Ojo
- El indicador de SECTOR es el del sector al que apuntas, no donde estás.
- Las cintas transportadoras (líneas negras desde la estación) te arrastran lejos (me llevó 27 m al colector). No pisarlas.
- Cada acción mía tiene retraso de segundos.

## Pendiente de aprender
- Empaquetar con Q y entregar el polvo en el colector para que suba el contador de 243 kg (la escoba llena con 24 kg quedó sin entregar el 19/12).
