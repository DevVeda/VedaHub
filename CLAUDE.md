# Veda Hub (VH)

Evolución de **RA Hub** (`../retroachievementssrv`, repo `DevVeda/rahub`): payload en segundo plano para PS5 con jailbreak, UI web servida por el propio payload (pestaña Media de la PS5, o `http://<ps5-ip>:<puerto>` desde otro dispositivo). Plan de migración y temas por investigar: `../retroachievementssrv/TODO.md`.

Tres áreas:
1. **Social:** integraciones de gaming social. Hoy solo RetroAchievements; Pretendo (amigos e invitaciones) más adelante. Discord descartado: su Social SDK es binario cerrado y no corre en un payload.
2. **Jugar online:** multijugador por link para GB / GBC / GBA (P2P, LAN, servidores relay o privados). El juego local (varios mandos en una PS5) lo cubre GB5, no VH.
3. **Servidores:** los servidores que el usuario añadió, con huella fijada.

**Todo es por perfil PS5**, como en RA Hub: cuentas, amigos, ajustes y privacidad.

Estado: primer port hecho. Todo lo de RA Hub funciona en VH, con la UI XMB nueva. Jugar online y Servidores muestran "Próximamente" porque todavía no tienen backend.

## Código

- `src/`: C. El hub está en `hub.c` y `test_app.c` es la app de prueba; el resto son módulos compartidos.
- `web/`: páginas.
  - `hub.js`: el shell XMB.
  - `ra.js`: el render del overview de RA, puro (solo genera HTML).
  - `lib.js`: utilidades compartidas.
  - `lang/*.json`: los textos.
- `tests/page.test.mjs`: prueba `ra.js` y la página de test con node.
- `design/mockup.html`: el mockup de referencia.

Comandos:
- `make`: genera `build/vedahub.elf` y `build/vedahub-test.elf`.
- `make test`: corre las pruebas.
- `make install PS5_HOST=<ip>`: sube el hub a la PS5.

Decisiones del port:
- **Puerto 8045**, el mismo de RA Hub: las apps siguen usando `/session`, `/dorequest`, `/badge` y `/cheats` sin cambios.
- **`/cheats?s=gb|gbc`** elige la carpeta de libretro-database de Game Boy / Game Boy Color (sin `s`, GBA como en RA Hub).
- **Title ID:** `VDHB00001` (la app de prueba usa `VDHT00001`).
- **Datos:** `/data/vedahub`.
- **CSRF:** los POST exigen la cabecera `X-VedaHub`; `X-RAHub` también se acepta, para GB5 y las apps de RA Hub.
- **Migración desde RA Hub:**
  - Al arrancar, `/quit` también manda `X-RAHub`, para cerrar RA Hub si está ocupando el puerto.
  - Si un perfil no tiene sesión de VH, se usa la de `/data/rahub/session.<uid>` hasta que guarde una propia.
- **Nuevo en `/api/state`:** el campo `ip`, la IP LAN de la PS5. Sale de un socket UDP conectado, que no envía nada.
- **Payload Manager:** catálogo propio. Cada release sube `repo.json` (generado en `release.yml`) e `icons.json` (`pldmgr/icons.json`, icono 128 px desde `assets/icon.svg`). Los usuarios añaden `https://github.com/DevVeda/VedaHub/releases/latest/download/repo.json`.
- **Paleta y pestaña al iniciar:** se guardan en `localStorage` por perfil PS5 (ponytail: pasarlas al servidor si deben seguir al perfil entre dispositivos).
- **Mando:** teclas (flechas, Enter, Esc) y además Gamepad API (cruceta, ✕ y ○), sin duplicar pulsaciones.

## Commits

Formato Conventional Commits con ámbito: `tipo(ámbito): resumen` en minúsculas, sin punto final.
- Tipos: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`, `style`, `perf`.
- Ámbitos habituales: `net`, `ui`, `ra`, `api`, `build`, `release`, `docs`.
- Cuerpo opcional con viñetas cuando el cambio toca varias cosas.

## Glosario de UI

Usa estos nombres al hablar de la UI. Referencia visual: `design/mockup.html`.

| Nombre | En el mockup | Qué es |
|---|---|---|
| **Pantalla** | `.tv` | Raíz de la UI, pensada para la TV y para manejarse con el mando. |
| **Barra superior** | `.top` | Marca "VedaHub", dirección de acceso, perfil PS5 activo, estado NAT y hora. |
| **Dirección de acceso** | `.addr` | `http://<ip-ps5>:<puerto>`, junto a la marca, para abrir VH desde otro dispositivo de la red. Si Seguridad › Acceso web es "Solo consola", se oculta. |
| **Barra de categorías** | `.track` / `.strip` | **Carrusel** horizontal de categorías estilo XMB. La categoría activa queda **anclada a la izquierda**, sobre la columna de elementos (`CAT_X`), con la anterior atenuada a su izquierda. ← → para moverse. Da la vuelta: desde la última, → vuelve a la primera, y desde la primera, ← va a la última. |
| **Categoría** | `.cat` | Social · Jugar online · Servidores · Ajustes. La activa tiene la clase `.on`, se ve más grande y el icono toma el color de acento. |
| **Columna de elementos** | `.iwin` / `.ilist` | Lista vertical de la categoría activa, de 170 px. ↑ ↓ para moverse. |
| **Elemento** | `.it` | Una fila de la columna (icono + texto en una sola línea). |
| **Fila ancla** | `ANCHOR` | Posición fija del elemento con foco. La lista se desliza para mantener el foco en esa fila, y el resto se atenúa según su distancia. |
| **Panel de detalle** | `.det` | Contenido del elemento con foco. Tiene scroll propio. Más adelante, ✕ podría abrirlo como subpágina. |
| **Ayuda de controles** | `#hint` | Pista de botones. Cambia según la zona de foco. |

### Zonas de foco y controles

El foco está en una de dos zonas (`zone` en el mockup):

| Zona | ← → | ↑ ↓ | ✕ (Enter) | ○ (Esc / Retroceso) |
|---|---|---|---|---|
| **Columna** (`list`) | cambia de categoría (carrusel) | cambia de elemento (con rebote en los bordes) | entra al panel de detalle | — |
| **Detalle** (`det`, borde con el color de acento) | **navegación espacial**: va al enfocable más cercano en esa dirección. En una fila de opción, cambia el valor. Si a la izquierda no hay nada, vuelve a la columna. | navegación espacial. Si el panel no tiene enfocables, lo desplaza. | acciona el enfocable con foco | vuelve a la columna |

Al entrar al detalle, el foco cae en el elemento activo si lo hay (la paleta o la opción elegida); si no, en el primero.

### Enfocables del panel de detalle (`.f`)

| Nombre | Clase / helper | ← → | ✕ |
|---|---|---|---|
| **Fila de acción** | `.r.f` · `A()` | navegación espacial | ejecuta la acción de su píldora (Unirse, Invitar, Gestionar…) |
| **Botón** | `.bt.f` · `B()` | pasa al botón vecino | ejecuta la acción |
| **Fila de opción** | `.opt` · `O()` | cambia el valor (`‹ valor ›`) | pasa al siguiente valor |
| **Opción única** (radio) | `.radio` · `R()` | navegación espacial | la selecciona |
| **Tarjeta de paleta** | `.pc` | celda vecina | aplica la paleta |

- **Foco** (`.foc`): contorno de acento sobre el enfocable donde está el cursor.
- **Activo** (`.on`): la opción o la paleta que está aplicada. Foco y activo pueden estar en sitios distintos.
- **Aviso** (`#toast`): mensaje breve que confirma una acción.
- Todo lo que no tiene `.f` es solo informativo.

### Contenido de las categorías

- **Social:** RetroAchievements y Amigos (Pretendo, en espera: plan en `TODO.md` §1).
  - **Amigos**: los seguidos mutuos en RA (`/api/friends`) con su presencia de RA (`/api/friend?u=`), cada minuto mientras está abierto. "En VedaHub", Unirse e invitaciones esperan al servidor.
  - **Overview RA**: el panel de detalle de RetroAchievements. Es el overview de RA Hub dentro del panel, con scroll, y tiene estas partes:
    - **Hero**: avatar, nombre, "miembro desde" y lema.
    - **Cifras**: Hardcore, RetroPoints y rank.
    - **Jugando ahora**.
    - **Premios**: masterizados, superados y completados.
    - **Jugados recientemente**, con barra de progreso.
    - **Últimos logros**.
    - **Logro de la semana**.
    - **Quiero jugar**.
- **Jugar online:** Salas · Hostear · Unirse con código · En tu red (LAN).
- **Servidores:** relay oficial, servidores privados guardados y Añadir (dirección:puerto o QR).
- **Ajustes:**
  - **Tema**: selector de paletas.
  - **Pestaña al iniciar**: la categoría con la que abre VH (Social, Jugar online, Servidores o la última usada).
  - **Privacidad**.
  - **Seguridad**.
  - **Para apps**: API local.

### Multijugador: términos

- **Sala:** una partida abierta. La lista de Salas junta las de todas las fuentes.
- **Modo de conexión:** cómo viaja el tráfico del link. Puede ser P2P, LAN o servidor (relay o privado).
- **Visibilidad:** quién ve la sala. Pública (listada en su servidor), Amigos o Código (privada, se entra con `VEDA-XXXX` o QR).
- **Fuente:** el lugar de donde viene una sala: un servidor añadido o la LAN.
- **Huella fijada:** TOFU. Se guarda la huella SHA256 del servidor la primera vez; si cambia, aparece un aviso y no se conecta.

### Tema

- **Tokens** (variables CSS en `.tv`):

  | Token | Uso |
  |---|---|
  | `--bg` | fondo |
  | `--pn` | panel |
  | `--ln` | líneas |
  | `--tx` | texto |
  | `--mu` | texto atenuado |
  | `--ac` | acento |
  | `--a2` | acento secundario |

- **Paletas (9):**
  - Moradas: Rosé Pine, Catppuccin Mocha, Vino y Ciruela (estas dos últimas son propias).
  - Otros tonos: Nord, Tokyo Night, Everforest, Gruvbox y Rosé Pine Dawn (clara).
  - La paleta es un ajuste por perfil.

### Animaciones (estilo XMB)

- Solo se anima `transform` y `opacity`, para que vaya fluido en el WebKit de la PS5. Curva: `cubic-bezier(.22,.9,.24,1)`.
- **Deslizamiento de categoría:** cada categoría se coloca según su distancia circular a la activa. Al dar la vuelta, la categoría que salta de un extremo al otro se recoloca sin animación y entra con un fundido. La columna entra desde el lado hacia el que vas.
- **Deslizamiento de lista:** la columna se mueve para dejar el foco en la fila ancla.
- **Entrada de detalle:** fundido de opacidad con un desplazamiento de 8 px.
- **Rebote de borde:** un pequeño rebote al intentar pasar del primero o del último elemento.
- **Fundido de paleta:** los colores cambian en 0,5 s gracias a `@property`. Si el navegador no lo soporta, la paleta cambia de golpe.
- Con `prefers-reduced-motion` activado no hay animaciones.
