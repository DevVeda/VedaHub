# GB5: requisitos para el netplay (hito 1)

Para implementar en el repo de GB5. El protocolo con Veda Hub está en `docs/netplay.md`, y el bus ya está hecho y probado (`make net-test` en veda-hub).

**Meta del hito 1:** intercambiar un Pokémon (Rojo/Azul) en LAN entre GB5 en la PS5 (host) y GB5 en el Mac (invitado).

## 1. Conexión con Veda Hub

- [ ] Abrir TCP a `127.0.0.1:8046`, con `TCP_NODELAY`. En la PS5 contesta Veda Hub. En el Mac contesta `build/vedanet` (de veda-hub), que hace de VH.
- [ ] Usar las tramas del protocolo: `u32 largo BE · u8 tipo · datos`.
  - Tipo 1 = CTRL (JSON).
  - Tipo 2 = DATA (`u8 jugador` + bytes).
  - Máximo 64 KiB por trama.
- [ ] Leer el socket **sin bloquear el frame**: con `poll` o un hilo lector y una cola.
- [ ] **Build de Mac:** dirección del bus configurable con la variable de entorno `VEDAHUB_NET` (por defecto `127.0.0.1:8046`). Así se pueden correr dos GB5 en el mismo Mac contra dos `vedanet` (`build/vedanet` y `build/vedanet -l 28046 -p 28047`).

## 2. Sala (UI en el Veda Menu → MULTI → "Online")

- [ ] **Hostear:** mandar `{"t":"host","sys":"gb","game":"<sha1 ROM>","max":<max_players del núcleo: 2 GB, 4 GBA>,"name":"<usuario RA o nick>","title":"<título>","icon":"<badge_name>"}`. `title` y `icon` salen de rcheevos (`rc_client_get_game_info()->title` y `->badge_name`). Si RA no identificó el juego, `icon` se omite y `title` sale de la **cabecera de la ROM**:
  - GB/GBC: `0x134`, 16 bytes (11 en cartuchos CGB nuevos, cuando `0x143` es `0x80` o `0xC0`);
  - GBA: `0xA0`, 12 bytes;
  - ASCII hasta el primer `0x00`, sin espacios al final. Si queda vacío, se omite. VH contesta con la dirección (`addr`, por ejemplo `192.168.0.50:8047`); mostrarla para dársela al otro jugador.
- [ ] **Unirse:** pedir la IP con el teclado de la PS5 y mandar `{"t":"join","addr":…,"sys":"gb","game":…,"name":…}`.
- [ ] Mostrar quién está en la sala (`peer` / `gone`) y los errores:
  - `game`: otra ROM;
  - `full`: la sala está llena;
  - `net`: falló la red;
  - `closed`: la sala ya no existe;
  - `host`: el host se fue.
- [ ] El host decide cuándo empezar.
- [ ] **Sistemas:** `sys` vale `gb`, `gbc` o `gba`. Mismo sistema y misma ROM (sha1). En el hito 1, Rubí↔Esmeralda no (ROM distinta); queda para después.

## 3. Arranque determinista (por DATA; el formato lo decide GB5)

El host manda la configuración:
- [ ] la **semilla** para `random.c` de SameBoy (y para cualquier otra fuente aleatoria);
- [ ] la **hora del RTC** (epoch fija) para los juegos con reloj (Oro/Plata/Cristal; en GBA, Rubí/Zafiro/Esmeralda). Durante la partida, el RTC avanza con los frames, no con el reloj del sistema;
- [ ] el **retardo de entrada** en frames (por ejemplo 2 en LAN).

Además:
- [ ] Cada jugador manda **su partida** (`.sav`), troceada en DATA de 64 KiB como máximo, con su hash.
- [ ] Cada jugador manda el **hash de la BIOS o boot ROM**. Si no coincide, se aborta con un mensaje claro.
- [ ] Todos crean las mismas máquinas con `link_new` y cargan en cada una la partida de su dueño (jugador 0 = máquina 0, …). No usar save states para arrancar: siempre un arranque limpio.

## 4. Bucle lockstep

- [ ] Cada frame `n`, mandar `DATA = {u32 frame, u16 teclas}` con las teclas locales para el frame `n + retardo`.
- [ ] Avanzar el frame `n` solo cuando estén las teclas de **todos** para `n`. Entonces se arma `keys[]` y se llama a `core->link_frame`.
- [ ] Si faltan teclas: no avanzar, repetir el último frame en pantalla y mostrar "esperando a <nombre>" pasado un rato.
- [ ] Mientras dure la partida, el audio y el vídeo vienen solo de la máquina local.
- [ ] Desactivar en netplay todo lo que rompe el determinismo:
  - save states;
  - rebobinar;
  - avance rápido y cámara lenta;
  - trucos;
  - cambiar opciones del núcleo.
- [ ] **Detección de desync:** cada N frames (por ejemplo 60), mandar un hash barato del estado (o de la RAM) y avisar si no coincide.

## 5. Fin de la partida

- [ ] Botón "Salir del online" → mandar `leave`. Si llega `gone`, `closed` o se corta la conexión, terminar limpio.
- [ ] Cada PS5 guarda **solo la partida de su jugador** (la máquina de su número), en su ruta de siempre. Las partidas de los demás se descartan.
- [ ] No guardar nada si hubo desync, o preguntar antes.

## 6. RetroAchievements

- [ ] En netplay, **solo softcore** (o RA desactivado) hasta revisar las reglas de RA. Hoy solo el jugador 1 tiene sesión.

## 7. Pruebas

- [ ] **Mac ↔ Mac:** dos GB5 contra dos `vedanet` en la misma máquina, con puertos distintos (`-l`/`-p`, igual que en `tests/net_test.py`).
- [ ] **PS5 (host) ↔ Mac:** intercambio en Rojo/Azul. Luego un combate.
- [ ] Repetir con Oro/Plata (con RTC) y medir con qué retardo se juega bien en LAN.

## Para más adelante (no en el hito 1)

- **Rollback** con save states, en lugar del retardo fijo.
- **GBA** con 2–4 jugadores.
- **ROMs distintas** del mismo grupo (Rubí↔Esmeralda).
- **"Modo cable"** con el protocolo de BGB, para cross-play GB/GBC con PC.
- **Unirse por código y relay**, cuando VH tenga el hito 2.
