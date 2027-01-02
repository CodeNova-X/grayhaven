# GRAYHAVEN — A Pixel Noir Murder Mystery

A monochrome, pixel-art murder mystery in the spirit of the old black-and-white
detective shows. Rain never stops. Nobody tells the truth.

**Current build: v0.9.9 — CLUE.** The game is now the board game **Clue**,
in a noir manor. Six guests, six weapons, nine rooms. One person, one weapon
and one room are sealed in the envelope; the other eighteen cards are dealt
three each, privately, to your phone. Roll the die, walk your full-body
sprite through the corridors on the big screen, suggest in a room, and watch
who refutes — first refuter shows a card, face down, to you alone. Accuse
right and the house is yours; accuse wrong and you are eliminated (but you
may still refute). Two pieces of music, one switch: a **recorded noir
instrumental** that loops seamlessly, or the original **procedural score**
written in code — flip MUSIC on the big screen to A/B them. With sound on,
**the house speaks**: the browser's own speech engine reads the beats and the
verdict aloud on the big screen. One screen for the case (TV, monitor,
projector), one screen per detective (phone). The host opens a case and a QR
code appears; detectives scan it, type a name, then change a random full-body detective
with the arrows and take a seat. When the table is set, the host deals the cards and the case begins.

## How it works

- **Two screens.** The TV screen shows the room code, a QR code, the roster
  and the host controls. Phones open the join screen over HTTPS — scan the QR (or type
  the 4-letter code), type a name, then change a random detective
  with big arrow buttons, hit RANDOM if you like, and join.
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
- **QR:** rendered in the page by the vendored [qrcode-generator](https://github.com/nbdt/qrcode-generator)
  1.4.4 (Kazuhiko Arase, MIT) — no CDN, no network calls.
- **No build step.** Serve the folder — that's it.

## Play it on GitHub Pages

This game is meant to be played from GitHub Pages over HTTPS, so phones
can join by scanning the QR code:

1. Open **https://codenova-x.github.io/grayhaven/** on the big screen.
2. Click **OPEN A CASE** — a room code and QR code appear.
3. On each phone, scan the QR (or open the same HTTPS address and tap
   **I HAVE A ROOM CODE**). Type a name, change your random detective
   with the arrows, then **JOIN THE CASE**.

No server, no install, no localhost — the host tab is the room.

## Keyboard shortcuts (TV screen)

- **Space / Enter** — begin the investigation (once detectives are seated)
- **Escape** — close the case / leave

## Deploy to GitHub Pages

The repo is already set up: **Settings → Pages → Deploy from a branch →
`main` / `/ (root)`**. Push to `main` and the site updates within a minute.

## How to play

1. On the big screen, click **OPEN A CASE**. A room code and QR appear.
2. Detectives scan the QR (or open the site over HTTPS and tap **I HAVE A ROOM CODE**),
   enter a name, then change a random full-body detective with the arrows
   (or hit RANDOM) and join. Up to 6 suspects
   at the table — the host can also click **SEAT A BOT** to fill empty seats
   with AI.
3. The host clicks **BEGIN INVESTIGATION**. The intro plays, then the host
   opens the board: the envelope (one person, one weapon, one room) is
   sealed host-side and the other 18 cards are dealt three each, privately,
   to each phone.
4. **Your turn:** roll the die on your phone, then tap a highlighted square
   to walk there — stepping on a room's entry tile puts you in that room and
   ends the move. You may move again, end your turn, suggest, or accuse.
5. **Suggest** (only in a room, after moving there this turn): name a person
   and a weapon. The named suspect walks into the room, then players are
   asked in turn order — the first who holds one of the three cards shows
   it face down to you alone. If nobody can refute, the three cards are in
   the envelope. Talk in the chat while you play.
6. **Accuse** (from a room, on your turn): name a person and a weapon. The
   room is wherever you stand. Right — and the house is yours. Wrong — and
   you are eliminated, though you may still refute. If everyone else is
   eliminated, the last guest standing wins.

Keep the host's tab open — the room lives in that tab.

## Known limits (v0.9.9)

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
| `style.css`  | Greyscale-and-red pixel styling, CRT scanlines, flicker |
| `game.js`    | Scene, sprites, WebAudio music, lobby netcode   |
| `qr.js`      | Vendored QR generator (MIT)                     |

Made with rain, trench coats, and red.
## Music credit

Lobby track: "Noir Jazz Detective Midnight Mystery" by alex-morgan, via Pixabay (Pixabay Content License).
