# Netplay: protocolo entre emulador, Veda Hub y salas

**Estado:** hito 1 (LAN, TCP, sin cifrado). El plan completo está en `TODO.md` §3–4.

## Idea

Veda Hub **no sabe de consolas**. Su papel es de **bus de sala**:
- Junta a los jugadores en una sala y le da a cada uno un número de jugador.
- Reenvía a los demás, sin mirarlos, los datos que manda cada emulador.

La lógica del juego en red vive en el emulador:
- el lockstep de entradas;
- el retardo de entrada y, más adelante, el rollback;
- el determinismo y el reparto de partidas.

Con esto, añadir una consola nueva no requiere tocar VH, y el mismo bus sirve para un "modo cable" (por ejemplo, el protocolo de BGB para cross-play con PC).

```
emulador ─local─► VH ─peer─► VH host (sala) ─peer─► VH ─local─► emulador
```

| Parte | Quién | Puerto |
|---|---|---|
| **Local** | el emulador habla con el VH de su consola | `127.0.0.1:8046` (solo loopback) |
| **Peer** | cada VH habla con el VH que hostea la sala | `:8047` (LAN; relay en el hito 2) |

El mismo código (`src/net.c`) va dentro de `vedahub.elf` y en `vedanet`, un binario para Mac o Linux. `vedanet` hace de VH de PC (GB5 en Mac) y, más adelante, de relay dedicado.

## Tramas

Las dos conexiones son TCP con `TCP_NODELAY`, y usan el mismo formato de trama:

```
u32 largo (big endian, incluye tipo)  ·  u8 tipo  ·  datos
```

| Tipo | Nombre | Datos |
|---|---|---|
| `1` | **CTRL** | JSON plano en UTF-8 (control, poco frecuente) |
| `2` | **DATA** | `u8 jugador` + bytes opacos (los datos del emulador) |

- **DATA del emulador a VH:** el campo `jugador` se ignora; VH pone el número del emisor.
- **DATA de VH al emulador:** `jugador` dice quién lo mandó.
- **Reparto:** VH reenvía cada DATA a **todos los demás** miembros de la sala, en orden y sin perder ninguno (TCP).
- **Límite:** una trama de 64 KiB como máximo. Un bloque grande (una partida o un estado) se trocea en varias DATA; el troceo es cosa del emulador.

## Control (CTRL)

Mensajes que el emulador manda a su VH:

| Mensaje | Efecto |
|---|---|
| `{"t":"host","sys":"gb","game":"<sha1 ROM>","max":2,"name":"<nick>","title":"<título>","icon":"<badge_name RA>"}` | crea una sala en este VH. `max` es 2–4; `title` e `icon` son opcionales y se muestran en Sala actual |
| `{"t":"join","addr":"<ip>[:puerto]","sys":"gb","game":"<sha1>","name":"<nick>"}` | se une a la sala de otro VH |
| `{"t":"leave"}` | sale de la sala; si era el host, la cierra |

Mensajes que VH manda al emulador:

| Mensaje | Cuándo |
|---|---|
| `{"t":"room","you":0,"addr":"192.168.0.211:8047"}` | sala creada (el host es el jugador 0) |
| `{"t":"joined","you":1,"max":2,"title":"…","icon":"…"}` | unido a una sala (con los datos del juego del host) |
| `{"t":"peer","player":1,"name":"Ana"}` | alguien entró |
| `{"t":"gone","player":1}` | alguien salió |
| `{"t":"closed","why":"…"}` | la sala se cerró o falló la conexión |
| `{"t":"error","why":"…"}` | la petición no se pudo hacer |

`why` puede valer:
- `full`: la sala está llena;
- `game`: `sys` o `game` no coinciden con los del host;
- `busy`: este VH ya está en una sala;
- `net`: falló la red;
- `host`: el host se fue;
- `proto`: trama inválida.

**Entre VH (peer):** el que se une manda `{"t":"join",…}` (igual que arriba). El host contesta `joined`, o `error` y cierra. Después, `peer`, `gone` y DATA viajan igual que en la conexión local. Por ahora la sala vive en el VH del host. En el hito 2 se mueve al relay sin cambiar los mensajes.

## Lo que hace el emulador (GB5), resumido

1. `host` o `join`, y esperar a `room`/`joined` y `peer`.
2. Arranque, por DATA (el formato lo decide GB5):
   - el host manda la semilla, la hora del RTC y el retardo;
   - cada jugador manda su partida;
   - todos comprueban los hashes de ROM y BIOS.
3. Bucle: cada frame manda `DATA = {frame u32, keys u16}` y avanza cuando tiene las teclas de todos para el frame `n - retardo`.
4. Al terminar, `leave`. Cada PS5 guarda solo la partida de su jugador.

## Seguridad

- **Hito 1:** la LAN es de confianza; sin cifrado. El puerto local solo acepta `127.0.0.1`.
- **Hito 2:** TLS hacia el relay, con huella fijada la primera vez (TOFU), e identidad con la cuenta de RA.
- **Ya en el hito 1:** límite de tamaño de trama, máximo 4 jugadores y una sala por VH.
