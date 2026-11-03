# Veda Hub

**Your retro gaming hub for jailbroken PS5: accounts, friends and online play, per PS5 profile.**

Veda Hub is a background payload. It runs a page in the PS5 Media tab, styled after the XMB. It is the successor of RA Hub: everything RA Hub did, Veda Hub does too.

<p align="center"><img src="assets/icon0.png" width="128" alt="Veda Hub icon"></p>

<p align="center"><img src="docs/screenshots/retroachievements.png" width="49%" alt="RetroAchievements overview"> <img src="docs/screenshots/themes.png" width="49%" alt="Color themes"></p>

<p align="center"><a href="https://ko-fi.com/DevVeda"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi"></a></p>

## Highlights

- **Social.**
  - Sign in to [RetroAchievements](https://retroachievements.org) once, and every homebrew app gets your session from `http://127.0.0.1:8045/session`.
  - The profile overview shows points, rank, now playing, awards, recent games and achievements.
- **Per PS5 profile.** Each console profile has its own account and settings.
- **Made for the controller.**
  - Use the D-pad and the ✕ / ○ buttons.
  - Pick from 9 color themes.
  - Choose the category it opens on.
- **From any device.** It is in the Media tab as **Veda Hub**, and also at `http://<ps5-ip>:8045`. The address is shown in the top bar.
- **Few requests.** Data is cached and fetched only while the page is open.
- **No stored password.** Only the session token is kept.

## Install

Needs [Payload Manager](https://github.com/itsPLK/ps5-payload-manager).

**From Payload Manager (recommended, with updates):**
1. Go to **Settings → Manage Sources → Add Source**.
2. Add `https://github.com/DevVeda/VedaHub/releases/latest/download/repo.json`.
3. Install **Veda Hub** from that source.

**By hand:**
1. Download `vedahub.elf` from the [latest release](../../releases/latest).
2. Copy it over FTP to `/data/pldmgr/payloads/local/vedahub/vedahub.elf`.

Then launch **Veda Hub** from Payload Manager, open it in the Media tab and sign in. For the overview, add your Web API key from [retroachievements.org/settings](https://retroachievements.org/settings).

**Coming from RA Hub?** Veda Hub takes over port 8045 and closes RA Hub if it's running. Your RA Hub session is imported, so you don't need to sign in again. RA Hub is archived.

**Security:** your home network is trusted. The page uses plain HTTP, so your password crosses the network once, when you sign in. On networks you don't trust, sign in from the console.

## For app developers

Everything below answers on the console itself only (`127.0.0.1`).

**Session.** Returns the signed-in user, so your app doesn't need to ask for a password. Pass the PS5 user ID your app runs as (`sceUserServiceGetInitialUser`, hex) to get that profile's account. Without `u`, you get the profile in the foreground:

```sh
curl 'http://127.0.0.1:8045/session?u=10000001'
# {"user":"YourName","token":"…","key":"…"}
```

`token` is the Connect token (rcheevos' `rc_client_begin_login_with_token`). `key` is the Web API key.

**RetroAchievements requests.** Apps without TLS of their own can send their `dorequest.php` calls (rcheevos) through Veda Hub. It forwards them to RetroAchievements over HTTPS and returns RA's answer.

Your `User-Agent` is passed on, so RetroAchievements sees your app (for example `MyEmu/1.0.0 (PS5) rcheevos/12.5`), not Veda Hub. Without one, Veda Hub's own User-Agent is used.

POSTs need the `X-VedaHub` header. RA Hub's `X-RAHub` is still accepted, so apps built for RA Hub keep working.

```sh
curl -X POST -H 'X-VedaHub: 1' -A 'MyEmu/1.0.0 (PS5)' --data 'r=login2&u=YourName&t=…' http://127.0.0.1:8045/dorequest
```

**Achievement badges.** Returns the PNG for a badge name (rcheevos' `badge_name`):

```sh
curl -o badge.png 'http://127.0.0.1:8045/badge?u=12345'
```

**Cheats.** Returns a cheat file from [libretro-database](https://github.com/libretro/libretro-database)'s `cht/` folder for a system, as RetroArch `.cht` text. Pass its exact file name, URL-encoded, and `s=gba` (the default), `gbc` or `gb` for `Nintendo - Game Boy Advance`, `Nintendo - Game Boy Color` or `Nintendo - Game Boy`:

```sh
curl 'http://127.0.0.1:8045/cheats?f=Sonic%20Battle%20(World)%20(Code%20Breaker).cht'
curl 'http://127.0.0.1:8045/cheats?s=gbc&f=Pokemon%20-%20Crystal%20Version%20(USA%2C%20Europe)%20(Game%20Genie).cht'
```

Only `.cht` names from those folders are accepted (no paths). [GB5](https://github.com/DevVeda/gb5) uses this to refresh a game's cheats from its in-game menu.

**Online play (netplay bus).** Veda Hub is a room bus: it puts players in a room, gives each one a player number and forwards each emulator's data to the others without reading it. The lockstep and the game logic live in the emulator. Your emulator talks to its own Veda Hub over TCP on `127.0.0.1:8046`; each Veda Hub talks to the host's over `:8047` on the LAN. Protocol: [docs/netplay.md](docs/netplay.md). No emulator uses it yet.

```sh
curl 'http://127.0.0.1:8045/api/net'   # current room: role, game, address, players
curl 'http://127.0.0.1:8045/health'    # {"ok":true,"version":"…","uptime":…,"net":true}
```

`make build/vedanet` builds the same bus for macOS or Linux, so you can test an emulator on a computer without a PS5.

**Veda Hub Test** (`vedahub-test.elf` in the release) is a reference client.

## Roadmap

- **Online play with GB5:** link-cable play for GB, GBC and GBA titles built with [GB5](https://github.com/DevVeda/gb5). The room bus is already in Veda Hub; GB5 support comes next, starting on your local network. **Online play → Current room** will show the game, the players and the address to share.
- **Online play over the internet:** the official relay and private servers that GB5 ports can connect to, with pinned fingerprints (TLS). You'll be able to browse rooms, host, join with a `VEDA-XXXX` code and find rooms on your network automatically.
- **Future integrations (under study):** other gaming social networks.
- **VedaBox:** cross-play with original hardware, so a real Game Boy / GBA can play with Veda Hub over the link cable.

## Build

Needs:
- [ps5-payload-sdk](https://github.com/ps5-payload-dev/sdk)
- LLVM 18+
- Node, for the tests

Works on macOS and Linux (Windows via WSL). The system root certificates are embedded automatically, or you can pass `CACERT=/path/to/cacert.pem`.

```sh
make                                # build/vedahub.elf, build/vedahub-test.elf
make test                           # page check (Node)
make install PS5_HOST=<ps5-ip>      # upload to Payload Manager over FTP (install-test for the test app)
```

Layout:
- `src/`: C (`hub.c`, `test_app.c` and shared modules).
- `web/`: pages.
- `assets/`: icons; `icon.svg` is the source.
- `tests/`: page check.
- `design/`: UI mockup.

**Translations:** copy `web/lang/en.json` to `web/lang/<code>.json` (for example `fr.json` or `pt-BR.json`) and rebuild. The console language picks the file; missing texts fall back to English.

## Acknowledgements

- [RetroAchievements](https://retroachievements.org), for the community and the public API. Veda Hub is not affiliated with RetroAchievements.
- [ps5-payload-dev](https://github.com/ps5-payload-dev), for the PS5 payload SDK and its libraries.
- [itsPLK](https://github.com/itsPLK), for [Payload Manager](https://github.com/itsPLK/ps5-payload-manager).
- [libretro-database](https://github.com/libretro/libretro-database), for the GBA cheat files.
- [Tabler Icons](https://tabler.io/icons), for the UI icons.
- The color themes, for their palettes: [Rosé Pine](https://rosepinetheme.com), [Catppuccin](https://catppuccin.com), [Nord](https://www.nordtheme.com), [Tokyo Night](https://github.com/folke/tokyonight.nvim), [Everforest](https://github.com/sainnhe/everforest) and [Gruvbox](https://github.com/morhetz/gruvbox).
- Everyone who used RA Hub.

## AI disclosure

AI was used to create this software. Use it at your own discretion.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE). Bundled software is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
