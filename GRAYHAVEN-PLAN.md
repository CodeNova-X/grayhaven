# GRAYHAVEN — Implementation Plan (living document)

> **v0.8.0 — CLUE (shipped from the uncommitted pivot work):** the game is
> now the board game Clue. Full-body 12x18 sprites with walk frames move on
> an 11x11 manor board (9 rooms, corridor BFS, entry tiles terminal).
> Host-authoritative roll/move/suggest/refute/accuse-clue; hands and the
> envelope are host-only secrets dealt over private topics; bots deduce
> with holder-set propagation (passes + shown cards) and take an educated
> guess after 60 suggestions so all-bot games always end. Verified:
> /tmp/clue_test.mjs (deal + reachability + boardPath) and
> /tmp/clue_sim.mjs (20 all-bot games, all terminate) ALL PASS, plus a
> live TV+phone playtest (roll, move, human suggestion refuted by a bot).
> The old evidence/floor/vote deduction code is still in the file but
> unreachable — the flow now goes intro -> play -> verdict only.

Last updated at v0.6.0 (commit a6bd227). This is the working roadmap for turning
the single-case vignette into a replayable, sellable noir party game.

> **DIRECTION CHANGE (owner):** the game is pivoting toward the shape of *Weapons Drawn* —
> everyone is both suspect and detective, phones carry private prompts/actions/votes, the big
> screen reveals shared clues — and the owner asked for AI (voice and/or LLM). **v0.6.0 landed
> the pivot core + voice.** The LLM is deferred to an opt-in later (owner chose "voice now,
> LLM opt-in later"). See "The pivot" and "AI" sections below.

## Where we are

- **Live:** https://codenova-x.github.io/grayhaven/ (repo CodeNova-X/grayhaven, Pages from main/root).
- **Shipped v0.6.0 "EVERYONE IS A SUSPECT" (the pivot core + voice):**
  - **Role deck v2:** every seat is dealt a private **objective** (`OBJECTIVES`, `dealObjectives`).
    The murderer slips away (`escape`); 1–2 houseguests are hiding something and must survive the
    vote (`survive`); the rest must name the killer (`solve`). Objectives ride a private `deal`
    per client + a host-only `Game.localObjectives` map — **never the public state** until the
    reveal. The phone role card reads **YOU ARE A SUSPECT** + the objective. The verdict reveals
    and scores them on a scoreboard (`s.case.objectives`, rendered in `renderVerdictPanel`).
    The deduction itself is untouched (bot bloc still suspicion-based; catch rate as tuned).
  - **Voice of the house (AI option A):** `Narration` module — Web Speech API (no key, no server,
    no audio files). With sound on, it reads the phase beats (`VOICE_LINES`) + the verdict aloud on
    the **big screen only** (`Game.mode === 'tv'`), gated on `Sound.on`, deeper/slower, graceful
    fallback when unsupported. Tied to the sound toggle via `Sound.setOn`.
  - Verified: harness ALL PASS (objective-deal + objective-scoring checks); live playtest confirmed
    the verdict scoreboard, the phone role card, and the voice path running clean with sound on.
- **Shipped v0.5.1 "THE SCORE":** dense procedural noir loop (pad + walking bass + ninth arpeggio +
  legato melody tiling all 32 steps + per-bar boom, held leading tone). Score data at top level
  (`NOIR_CHORDS/NOIR_ARP_PAT/NOIR_MELODY`) so the harness verifies density. Plus **C5**: a murmur
  ticker under the TV evidence list.
- **Shipped v0.5.0 "THE RECKONING":** the deduction is no longer a formality.
  - Per-bot private suspicion (`SUSPECT_NOISE`, `seedSuspicion`, `weighClueInto`, `rumorShiftInto`):
    every detective gets a gut hunch + weighs each exhibit with doubt/over-read.
    Monte-Carlo (4000 games, board in play): **catch 67.9% / walked 25.4% / mistrial 6.7%**.
  - PLANT A RUMOR now lifts its target (+4) and drags suspicion off the murderer (-2) — can flip a top vote.
  - THE BOARD's pins break a vote dead heat (tiebreak in `tallyVotes`); mistrial only when the room truly can't agree.
  - Third degree: answers land even if the floor slips to accusation; a second question can't overwrite a
    witness on the stand; a silent witness is answered for by the HOUSE after 15s (`scheduleWitnessTimeout`).
  - Cufflink reworded to hearsay; vote ties are no longer coin flips; verdict personal lines branch on
    role + caught + mistrial (`Game.myRole.role`).
- **Harnesses (re-runnable, in /tmp):**
  - `/tmp/case_logic_test.mjs` — headless invariants (extracts pure logic from game.js between markers).
  - `/tmp/balance_tune.mjs` — Monte-Carlo catch/mistrial/walked measurement; mutates `SUSPECT_NOISE`.
  - `/tmp/net_e2e.mjs` — shipping Net against real brokers.

## The audit findings (from the pacing/balance audit) — status

FIXED in v0.5.0: C1 (uncertain verdict), C2 (rumor inert), C3 (third-degree swallowed),
O2 (cufflink), O4 (verdict lines), O5 (coin-flip ties), O8 (witness hang), O9 (pins cosmetic).
DEFERRED: **C4** (cross-case solve records wiped every case — fix alongside the multi-case session).
FIXED in v0.5.1: **C5** (the evidence-phase bot murmur now surfaces in a ticker under the TV evidence list).

## The pivot — GRAYHAVEN, Weapons-Drawn shaped (owner direction)

Borrow the *shape* of Weapons Drawn without copying its mechanics. What changes for GRAYHAVEN:

1. **Everyone is both suspect and detective.** Today one seat is the murderer and the rest are
   innocent detectives who wait. Pivot: every player is a guest with a **secret** — a motive, an
   alibi gap, or a piece of evidence. The murderer still exists, but *everybody* has something to
   hide and *everybody* can be accused. Non-murderers stop being spectators.
2. **Phones carry private prompts and actions.** Each detective privately: (a) authors or picks a
   piece of **secret evidence** that enters the case file, and (b) takes a **secret action** with a
   private outcome (search a room, check an alibi, destroy a lead). Choice-based prompts are the
   safe default (no moderation surface); free-text is a later, guarded option.
3. **The big screen keeps the room on the same page.** Shared clues (timeline, suspect list,
   evidence cards) reveal one piece at a time — the existing evidence phase, extended.
4. **Discussion matters, then a phone vote.** Brief window to talk/bluff/trade theories, then lock
   the accusation on the phone — the existing floor + accusation.
5. **Nobody is idle between reveals.** Non-accused players still investigate, submit theories, or
   pick which lead the group follows (the board, extended).
6. **A satisfying reveal + scoring.** Show what happened, how the clues fit, and award points for
   solving it, spotting a lie, or landing a convincing bluff.
7. **Unsolved cases come back.** A wrong vote or mistrial returns the case for a quick **final
   round** before the night ends.
8. **A night = 2–3 cases + intermissions + a running scoreboard** (the case-engine session).

## AI — can it be woven in? (owner question)

Yes, within the free/no-key constraint. Three options, in order of safety:

- **A. Voice narration — Web Speech API (RECOMMENDED, ship now).** Built into every browser, no
  key, no server, no network dependency for the core game. The HOUSE/narrator speaks phase
  announcements and the verdict aloud; suspects can be given voices. Huge atmospheric payoff for a
  noir murder mystery ("the rain won't stop, and neither does the voice of the house"). Works on TV
  and phones. Zero reliability risk.
- **B. LLM-driven suspects — free no-key endpoint (OPT-IN, later).** Possible via a free endpoint
  (e.g. Pollinations text API) to generate alibis/interrogations or run an "AI detective" seat.
  Real trade-offs: network dependency, latency, content moderation (player chat is a prompt-injection
  surface), and free-endpoint reliability. Must be opt-in with graceful fallback to the current bots.
  Changes the game's reliability profile — confirm before building.
- **C. Local in-browser LLM (WebLLM/Transformers.js) — SKIP.** No key, but hundreds of MB and WebGPU;
  unreliable on phones. Not worth it.

**Recommendation:** A now (safe, high value), B as an opt-in experiment once the pivot lands.

## The build roadmap (re-numbered around the pivot)

### v0.6.0 — EVERYONE IS A SUSPECT — SHIPPED (a6bd227)
- **Role deck v2:** DONE — every seat dealt a private objective (escape / survive / solve);
  phone role card reads YOU ARE A SUSPECT + the objective; verdict reveals + scores them.
- **Voice narration (AI option A):** DONE — Web Speech API, the house speaks the beats + verdict
  on the big screen, tied to the sound toggle, graceful fallback.
- **Scoring:** DONE for the single case (objective scoreboard at the verdict).
- MOVED OUT of v0.6.0 (still pending, now in v0.6.1): secret-evidence beat, secret actions,
  final round, multi-case night + running scoreboard.

### v0.6.1 — THE CASE FILE + THE NIGHT (remaining pivot mechanics + content)
- **Secret evidence:** each detective privately picks one piece that enters the case file
  (choice-based first — no moderation surface). Mixed with the generated exhibits.
- **Secret actions:** one private action per detective per case with a hidden outcome.
- **Final round:** an unsolved/mistrial case returns for one quick round before the night ends.
- **Case engine:** `CHAPTERS` data model + `generateCase(seed)`; 7–9 exhibits of mixed types;
  twist scheduler; night = 2–3 cases + intermissions + running scoreboard + finale rank-up;
  fixes **C4** (persistent records in `Game.records`). Bot personalities; season meta.

### v0.6.2 — THE SCENE SYSTEM (movement + changing backgrounds)
- Layered scene registry + camera/parallax; per-phase backgrounds (exterior / crime room / parlor /
  spotlight / storm); weather controller; portrait blink + speaking animation; transitions + a
  tension vignette. (The owner's earlier "more movement" ask — still queued.)

### v0.6.3 — NOT JUST TEXT (+ optional LLM)
- `ITEM_SPRITES` evidence; examine/clue-match beats; staged verdict drama; per-phase audio beds +
  twist stings + a tension riser. **LLM suspects (AI option B)** land here as an opt-in if the owner
  wants the dependency (owner's current call: "voice now, LLM opt-in later").

## Release ritual (every ship)
1. Bump version strings in 5 places TOGETHER: game.js header, index.html BOTH footers, style.css header,
   README header + Known limits — AND the `?v=` asset cache-buster in index.html.
2. `node --check game.js`; run `/tmp/case_logic_test.mjs` (ALL PASS) and `/tmp/balance_tune.mjs`.
3. Local playtest: `python3 -m http.server 8899` in the repo; fresh TV tab + phone tab
   (`?tv=1&cb=<uniq>` / `?phone=1&join=CODE&cb=<uniq>`, emulate mobile 390×844 BEFORE navigating phone).
   Tabs do NOT hot-reload — close/recreate after every code edit. Browser can reset tabs mid-test.
4. Commit + push; wait ~30-90s for Pages; live smoke test.
5. Compact at the milestone.

## Escaping gotcha
game.js stores some chars as literal `\uXXXX` escapes (e.g. `\u2192`, `\u2019`). For edits in those regions
use a **python heredoc** for byte-exact replacement; otherwise put REAL UTF-8 in newString and anchor
oldString on plain-ASCII context. Avoid `→` in new code. Verify with `od -c`/`grep` after escape-region edits.

## Known quirk (accepted)
An unvoted detective's caved-in vote at `takeVotes` can be correct, so "YOU NAMED THE MURDERER" can appear
for someone who never locked an accusation. (Audit P7 — don't count auto-votes toward solves, when touched.)