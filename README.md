# GRAYHAVEN — A Pixel Noir Murder Mystery

A monochrome, pixel-art murder mystery in the spirit of the old black-and-white
detective shows. Rain never stops. Nobody tells the truth.

**Current build: v0.1 — the Lobby.** Players create a case room, get a 4-letter
code, and their crew joins from any browser — no accounts, no installs.

## How it works

- **Hosting:** pure static site (HTML/CSS/JS), designed for **GitHub Pages**.
  Nothing to install, nothing to expire.
- **Multiplayer:** the lobby syncs over [ntfy.sh](https://ntfy.sh), a free,
  public, account-free pub/sub relay. The host's tab is authoritative: it keeps
  the room state and broadcasts it every few seconds; guests send `join`,
  `ready`, and `leave` messages. Room codes are 4 characters drawn from an
  unambiguous alphabet (no `0/O`, `1/I/L`).
- **No build step.** Open `index.html` or serve the folder — that's it.

## Run it locally

```sh
cd grayhaven
python3 -m http.server 8080
# open http://localhost:8080
```

(Any static server works. Double-clicking `index.html` also works in most
browsers, but a local server is closer to the real thing.)

## Deploy to GitHub Pages

1. Create a new repository on GitHub (e.g. `grayhaven`).
2. Push this folder:
   ```sh
   git init
   git add .
   git commit -m "GRAYHAVEN v0.1 — pixel noir lobby"
   git branch -M main
   git remote add origin git@github.com:YOUR_USER/grayhaven.git
   git push -u origin main
   ```
3. In the repo: **Settings → Pages → Source: Deploy from a branch →
   `main` / `/ (root)` → Save.**
4. Your game is live at `https://YOUR_USER.github.io/grayhaven/` within a
   minute or two. Share the link — or share `?room=CODE` join links directly.

## How to play (lobby build)

1. One player clicks **OPEN A CASE**, picks a name and a pixel portrait, and
   gets a room code.
2. Everyone else opens the page, picks **JOIN A CASE**, and types the code
   (or uses the copied join link).
3. Everyone readies up; the host clicks **BEGIN INVESTIGATION**.
4. The case file opens… the full investigation arrives in the next build.

Keep the host's tab open — the room lives in that tab.

## Known limits (v0.1)

- The host tab is the server; if it closes, the room dissolves (guests get a
  "HOST LOST" warning). Backgrounded tabs may be throttled by the browser, so
  the host should keep the tab visible.
- The ntfy.sh relay is a shared free service — fine for game nights, not a
  promise of uptime. Swapping in another transport (WebSocket server,
  Firebase, etc.) only means rewriting the small `Net` object in `game.js`.

## Roadmap

- [x] Pixel noir lobby: animated rain city, portraits, room codes
- [ ] Chapter One: the manor, the body, the interview room
- [ ] Evidence board: clues, suspects, alibis
- [ ] Accusation phase and endings
- [ ] More chapters, more portraits, more rain

## Files

| File         | What it is                                      |
|--------------|-------------------------------------------------|
| `index.html` | The whole app: menu, lobby, case-file screens   |
| `style.css`  | Monochrome pixel styling, CRT scanlines, flicker|
| `game.js`    | Scene renderer, sprites, sound, lobby netcode   |

Made with rain, trench coats, and zero color.