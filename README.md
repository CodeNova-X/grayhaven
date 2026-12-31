# GRAYHAVEN — A Pixel Noir Murder Mystery

A monochrome, pixel-art murder mystery in the spirit of the old black-and-white
detective shows. Rain never stops. Nobody tells the truth.

**Current build: v0.6.1 — Two Scores.** Two pieces of music, one switch: a
**recorded noir instrumental** that loops seamlessly, or the original
**procedural score** written in code — flip MUSIC on the big screen to A/B them.
The v0.6.0 pivot stands: nobody is a pure spectator any more. Every seat is dealt a private **objective** — the murderer
slips away, a couple of houseguests are hiding something and must survive the
vote, the rest must name the killer — and the verdict reveals what each of you
was playing at and whether you pulled it off. With sound on, **the house speaks**:
the browser's own speech engine reads the beats and the verdict aloud on the big
screen. One screen for the case (TV, monitor, projector), one screen per
detective (phone). The host opens a case and a QR code appears; detectives
scan it, pick a portrait, and take a seat. When the table is set, the host
deals the roles and the case begins: one of the six suspects is the murderer
— and they are at the table. On the big screen the cast takes a stage:
speaker spotlight, lines typed out live, exhibits tagged with the manor room
they came from, and a verdict that flickers in like a bad projector. Every
detective gets one question per case — **THE THIRD DEGREE** — and the
murderer's answers have a habit. Detectives also stake their theories on
**THE BOARD**, pinning exhibits to suspects in the open. The score is a
procedural noir loop — a sustained pad, a walking bass, and a legato melody
that never lifts off — and while the exhibits are being pulled the room is
never silent: the bots **mutter** about the fresh clue in a ticker under the
evidence list.

## How it works

- **Two screens.** The TV screen shows the room code, a QR code, the roster
  and the host controls. Phones open the join screen — scan the QR (or type
  the 4-letter code), enter a name, choose a portrait, tap in.
  Force a mode with `?tv=1` or `?phone=1` in the URL.
- **Hosting:** pure static site (HTML/CSS/JS), designed for **GitHub Pages**.
  Nothing to install, nothing to expire.
- **Multiplayer:** the lobby syncs over **MQTT** (pub/sub) on free public
  brokers — [HiveMQ](https://www.hivemq.com) and [EMQX](https://emqx.com),
  walked in order by every client so host and guests always land on the same
  one. No account, no API key, and WebSocket transport is exempt from CORS.
  The host's tab is authoritative: it keeps the room state and broadcasts it
  every few seconds (retained, timestamped); guests send `join` and `leave`
  messages. Room codes are 4 characters drawn from an unambiguous alphabet
  (no `0/O`, `1/I/L`).
  Free brokers come and go, so the transport is built to survive one going
  half-dead: a broker that opens a socket but never answers is abandoned
  after 3 seconds and the walk moves on; a socket that goes silent
  mid-game is caught by unanswered pings and the walk restarts; and every
  client keeps a second "bridge" socket open on the *other* broker that
  mirrors every message both ways, so even if two devices end up on
  different brokers they still hear each other.
  _Why not ntfy.sh?_ It was the first choice, but ntfy.sh 403-blocks every
  publish that comes from a web page, by design — see
  [docs.ntfy.sh/publish](https://docs.ntfy.sh/publish/#publishing-from-a-website).
- **The host is the screen, not a player.** To play yourself, scan your own
  QR on your phone — you'll be seated like anyone else.
- **Music & rain are code, not files.** The 8-bit noir loop (Am–F–C–E7,
  triangle bass, square arpeggio, echoed melody) and the rain are generated
  live with WebAudio. Toggle with **SOUND** (default off).
- **QR:** rendered locally by the vendored [qrcode-generator](https://github.com/nbdt/qrcode-generator)
  1.4.4 (Kazuhiko Arase, MIT) — no CDN, no network calls.
- **No build step.** Serve the folder — that's it.

## Run it locally

```sh
cd grayhaven
python3 -m http.server 8080
# TV screen:  http://localhost:8080
# Phone test: http://localhost:8080/?phone=1  (or open on your phone)
```

## Keyboard shortcuts (TV screen)

- **Space / Enter** — begin the investigation (once detectives are seated)
- **Escape** — close the case / leave

## Deploy to GitHub Pages

The repo is already set up: **Settings → Pages → Deploy from a branch →
`main` / `/ (root)`**. Push to `main` and the site updates within a minute.

## How to play (Chapter One)

1. On the big screen, click **OPEN A CASE**. A room code and QR appear.
2. Detectives scan the QR (or open the site and tap **I HAVE A ROOM CODE**),
   enter a name, pick a portrait, and join. Up to 6 suspects at the table —
   the host can also click **SEAT A BOT** to fill empty seats with AI.
3. The host clicks **BEGIN INVESTIGATION** (or presses Space). Roles are
   dealt privately to each phone: five innocents and one **murderer**.
4. **Evidence:** the host reveals exhibits, one at a time. Three are genuine
   physical evidence that point at the murderer; three are planted hearsay
   that frame the innocent. Weigh them carefully.
5. **The Floor:** everyone talks. Bots speak in character; humans type. The
   murderer lies, deflects, and once per game may **PLANT A RUMOR** — a
   public whisper that casts suspicion on someone else. Every detective may
   also **PUT A QUESTION** (the third degree) — one question, once, put to
   any suspect. Bots answer in character: the innocent answer for themselves;
   the murderer turns the question back on the room — seven times in ten,
   which is a fair, learnable tell. Question a human suspect and their phone
   becomes the witness stand. Every detective may also **PIN** an exhibit to
   a suspect on **THE BOARD** — three stakes per case, pinned in the open for
   the whole room to read.
6. **Accusation:** every seat votes. Majority rules; the verdict is revealed.

Keep the host's tab open — the room lives in that tab.

## Known limits (v0.6.1)

- The recorded score (`music/noir.mp3`) is an optional audio file; if it can't
  load, the game falls back to the procedural score, so the house is never silent.

- The host tab is the server; if it closes, the room dissolves (guests get a
  "HOST LOST" warning). Backgrounded tabs may be throttled by the browser, so
  the host should keep the tab visible — the wall clock only advances while
  the host tab is alive and awake.
- The public MQTT brokers are shared free services — fine for game nights,
  not a promise of uptime. If one is down, clients fall through to the next
  in the list. Swapping in another transport (your own WebSocket server,
  Firebase, etc.) only means rewriting the small `Net` object in `game.js`.

## Roadmap

- [x] Pixel noir lobby: animated rain city, portraits, room codes
- [x] Big screen + phone screens with QR join
- [x] Procedural 8-bit noir music + rain (WebAudio)
- [x] Chapter One: secret murderer, genuine vs. planted clues, bot suspects,
      chat, rumor-planting, accusation vote and verdict
- [x] Story mode: cinematic cast introduction, visual-novel dialogue with
      speaker portraits, and narration under every phase
- [x] Ten hand-built 32&times;32 portraits (detective, reporter, sergeant, widow,
      kid, butler, doctor, heiress, stranger, and the cat)
- [x] Story mode stage: cast row, spotlighted speaker, typewritten lines,
      skip-the-intro; Clue-style manor rooms on every exhibit; verdict drama
      (flicker title, staggered votes) that plays exactly once
- [x] Bots that remember what was just said and never repeat themselves
- [x] Verdict closure: a personal outcome line on the phone, a RECORDS line
      on the TV, and cross-case solve badges in the lobby roster
- [x] The wall clock: the floor (2:00) and the naming (1:00) run on a
      countdown; when it hits zero the house advances the case itself
- [x] The third degree: one question per detective — bots answer in
      character, and the murderer's deflection is a fair tell
- [x] The board: clues and suspects — theories pinned in the open for all to see
- [ ] More chapters, more rain

## Files

| File         | What it is                                      |
|--------------|-------------------------------------------------|
| `index.html` | The whole app: TV menu/lobby/briefing + phone   |
| `style.css`  | Monochrome pixel styling, CRT scanlines, flicker|
| `game.js`    | Scene, sprites, WebAudio music, lobby netcode   |
| `qr.js`      | Vendored QR generator (MIT)                     |

Made with rain, trench coats, and zero color.