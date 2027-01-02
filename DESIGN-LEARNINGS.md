# GRAYHAVEN — DESIGN LEARNINGS

Research-only reference for judging/fixing GRAYHAVEN one aspect at a time.
Do NOT use this file as a judgement of the current build until a judging cycle
is explicitly opened. Research findings are generic/distilled rules; game
evidence must come from files/observation during a cycle.

Status: initial scaffold written before web research; findings appended below
as research completes. Each finding must carry a source URL.

---

## 1. How to use it — one-thing-at-a-time loop

1. **Pick ONE aspect** from §7 (ordered priority). Write it at the top of the
   cycle, e.g. `CYCLE: first-time join + start`.
2. **One judge at a time, never parallel.** No parallel subagents/judges on
   different aspects. Parallel judging creates conflicting fixes and
   un-attributable regressions.
3. **Judge ONE aspect -> fix -> re-judge SAME aspect -> only then next.**
   Do not move on because a fix "looks right"; the same judge (or a fresh
   judge briefed only on that aspect) must re-verify with evidence.
4. **Compact after each cycle.** Summarise: aspect, verdict, MUST-FIX items
   closed, evidence, residual risks. Append to §8 LEARNED LOG before starting
   the next aspect. Keep context small; do not carry whole prior judgements.
5. **Scope discipline.** A cycle may only change code serving that aspect.
   If a fix exposes a different aspect, log it as a LEARNED LOG note /
   deferred item — do not fix it in the same cycle.
6. **No fix without a failing observation first.** Reproduce/read the code
   path, name the file/function/line, then change. "Feels off" is not a
   defect.
7. **Re-judge must include a try-to-break pass** (§6) and a regression check
   of the aspect's happy path, not just the originally reported symptom.

---

## 2. Scoring rubric — 0–10, evidence required

Score each dimension only when it is the aspect under judgement (or, for a
whole-game sanity check, mark unjudged dimensions `—`, never guess).

| Score | Anchor |
|---|---|
| 0 | Broken / unusable. Happy path fails for a typical player. |
| 1–2 | Present but unreliable. Works only with luck, workarounds, or ideal conditions. |
| 3–4 | Works in the common case, but a foreseeable player hits a blocker, confusion, or unfair outcome. |
| 5 | Acceptable for a playtest. Usable end-to-end, rough edges do not block completion. |
| 6–7 | Good. Clear, mostly legible, recovers gracefully from common mistakes. |
| 8–9 | Strong. Hard to break in normal play; edge cases handled or clearly communicated. |
| 10 | Exceptional. Deliberate, polished, and robust under adversarial / degraded conditions. Reserve; needs strong evidence. |

Dimensions (score the ones in scope; record `n/a` otherwise):

- **Joinability** — can a new player get from QR/code to seated, first try?
- **Clarity** — does the player know whose turn it is, what they can do now, and what happened?
- **Legibility** — can board/sprites/cards be read at TV distance and on a phone?
- **Deduction integrity** — do suggestions/refutations/accusations preserve information fairness (no leaks, no dead ends)?
- **Turn flow / pacing** — does the game move at a human pace without stalls or idle waits?
- **Bot quality** — do bots act plausibly, visibly, and never hang the game?
- **Ceremony / readability of story beats** — intro/verdict communicate without re-reading?
- **Audio** — does sound help or distract; is it optional, non-blocking, fallible-safe?
- **Performance** — smooth on a TV browser + phones; no jank that hides state?
- **Accessibility** — readable contrast, target size, no colour-only meaning, keyboard / reduced-motion paths where applicable?

### Evidence rule

- Every score and every finding MUST cite evidence: `file:function/line`,
  a named function, a reproducible step sequence, or a direct observation
  from a live run. No vibes, no "feels like", no inference from another
  game's reputation.
- If evidence cannot be obtained, record `UNVERIFIED` and do not score above 5.
- Separate **observation** ("phone shows X after Y") from **inference**
  ("therefore players will be confused"). Label both.
- A MUST-FIX needs a reproduction or a code path that proves the failure.
  A SHOULD-FIX needs evidence of cost (confusion, stall, unfairness) in a
  common path. POLISH is only for after all MUST/SHOULD in the aspect close.

### Severity separation

- **MUST-FIX** — blocks completion, loses/ leaks private information, hangs
  the game, or makes an outcome unfair/unreachable. Blocks re-judge passing.
- **SHOULD-FIX** — common-path confusion, slow/stalling flow, legibility
  failure at distance, or bot behaviour that misleads. Should close before
  moving to the next aspect unless explicitly deferred in the LEARNED LOG.
- **POLISH** — cosmetic, delight, micro-copy, extra animation. Never blocks
  a cycle; do not let polish hide a MUST/SHOULD item.

Pass bar for an aspect: no open MUST-FIX, all SHOULD-FIX closed or
explicitly deferred with owner sign-off, score >= 6 on its primary dimension
(>= 7 for joinability and deduction integrity).

---

## 3. Research findings — distilled actionable rules

> Appended as searches complete. Each rule: RULE + Why + Source URL.
> Do not promote a rule to a game verdict without game evidence.

### 3a. Clue / Cluedo deduction design

- **RULE: Refutation order is information. Make it deterministic and public; only the card is private.** The suggester learns from *who* refutes (in turn order, first holder wins) as much as from the card shown. If order is hidden or arbitrary, deduction is unfair.
  Source: https://boardgamegeek.com/thread/3626615/trying-to-compile-a-list-of-advanced-strats-for-cl (refutations by others reveal information; more refuters = more information)
- **RULE: No-refutation must be a teachable signal, not silence.** In the classic design, no refutation means all three suggested cards are in the envelope. Surface that explicitly; do not let players infer it late or argue about it.
  Source: https://cs.gettysburg.edu/~tneller/papers/flairs06.pdf (Clue as propositional-logic deduction: hidden solution, truthful refutations are the evidence)
- **RULE: Truthful, forced answers are the engine — any discretionary / bluffable refutation breaks the logic.** Digital versions must preserve "must show if you hold it, first holder only, face-down/private".
  Source: https://boardgamegeek.com/thread/164837/sleuth-review-and-comparison-to-clue-and-mystery-o (in a game where opponents must answer truthfully, optimal questioning emerges; discretion changes the game)
- **RULE: Accusation is the only terminal deduction, and it must be distinct from a suggestion.** A wrong accusation should have a defined, visible cost (elimination / end), not be treated as just another suggestion.
  Source: https://manuals.plus/asin/B09SV79C52 (official rules structure: Character Selection, Deduction, Accusation as separate phases)
- **GAP:** Searches did not return a strong primary source on optimal suggestion frequency / "information per suggestion". Do not invent a numeric target; judge by whether no-refutation, refuter identity, and shown-card history are all tracked/visible in-game (§4.5).

### 3b. Jackbox-style TV + phone lobby / join

- **RULE: Join is browser-only, no app/download, no account.** The TV shows a code/QR; any phone browser joins. Friction (store download, login) is a join failure before gameplay starts.
  Source: https://jackbox.tv/ ("Type your room code to join a Jackbox game from any phone, tablet or laptop browser. No app or download needed.")
- **RULE: Offer BOTH QR scan and typed room code on the TV screen.** QR is fastest; typing is the fallback for broken cameras, glare, or a second household/TV. Neither alone is sufficient.
  Source: https://www.jackboxgames.com/the-jackbox-partyverse ("Use your TV remote, or scan the QR code on screen with your phone. You can also go to jackboxgames.com/tvcode")
- **RULE: The TV is the shared room state; phones are private inputs.** Public roster/progress on TV, secrets on phones. Do not put private hands/prompts on the shared screen.
  Source: https://partyjam.tv/en (Jackbox-style: create a room, share the code, play from phones — nothing to download, no accounts)
- **RULE: Keep the join path to a single obvious sequence, and make the TV roster visibly change on join.** Players need confirmation on both screens; a silent join looks broken.
  Source: https://www.reddit.com/r/localmultiplayergames/comments/1yxl3jh/i_made_a_free_jackboxstyle_party_game_for_the_tv/ (QR + phone, living room as a team; second household joining from its own TV — join must be legible to non-joiners too)
- **GAP:** No search result gave a numeric target for join time / lobby wait tolerance. Judge joinability by first-try success and visible confirmation (§4.1), not by an invented timeout.

### 3c. Pixel-art legibility at small sizes

- **RULE: Design/test at the rendered size, not the source size. Silhouette first.** A character that reads at 32px source may fail at TV/phone rendered size. Test still + walk frames at the exact on-screen scale and distance.
  Source: https://www.reddit.com/r/GameArt/comments/1pwx8ts/testing_sprite_readability_and_animation_clarity/ (testing silhouette clarity during attack/block frames)
- **RULE: Small sprites need one/two colours per part and a readable pose; keep detail low at 16–32px.** Extra detail at small size becomes noise, not character.
  Source: https://spritegen.io/guides/how-to-draw-a-pixel-art-character/ ("16x16 is room for a small character with a readable pose and one or two colors per part")
- **RULE: Contrast against background is a legibility feature, not decoration.** High contrast between sprite and background/rooms is what keeps tokens findable; check worst-case room backgrounds, not the average.
  Source: https://80.lv/articles/mastering-the-charm-of-low-poly-and-pixel-art-styles ("Readability is a big concern … there's often a huge contrast between my background …")
- **RULE: Compare every sprite at multiple sizes (e.g. 16 / 32 / 64) before shipping; ship the size where identity survives.** Starting size is not the shipping size.
  Source: https://spritefy.com/blog/pixel-art-game-ui-design ("Start a small character at 32x32, then compare all three sizes for camera, detail and …")
- **RULE: Animation must fake motion with clear frame-to-frame change; half-pixel tricks do not exist at pixel scale.** If a walk cycle looks like jitter or a static sprite, it fails — test motion, not just frames.
  Source: https://the-pixel.art/articles/pixel-art-animation-principles/ (pixel art fights slow-in/slow-out and arcs — "The craft is faking smooth change")

### 3d. Board-game digital adaptation: turn flow + information hiding

- **RULE: Reveal what will happen BEFORE the player commits, and make illegal moves impossible rather than punishing.** Physical play allows pausing and checking a rulebook; digital play must preview consequences and disable non-legal actions.
  Source: https://slateclub.co.uk/online-board-game-adaptations-regulations-clarity-and-moderation/ ("Good online games reveal what will happen prior to a user … In a physical game, users can pause, check the rulebook and talk through an edge case")
- **RULE: Keep flow focusable: one player analyses, others see the public state, no one is forced to watch dead time.** Turn order and "whose decision now" must be unmistakable on the shared screen.
  Source: https://analoggamestudies.org/2017/11/the-experience-of-flow-in-hobby-board-games/ ("all participants focus on the analysis of a specific set of …" — flow depends on a shared, legible focus)
- **RULE: Host/public screen = public information only; private state goes over a private channel.** Hidden roles, hands, and envelope must never ride the public broadcast, even briefly.
  Source: https://www.diva-portal.org/smash/get/diva2:1874280/FULLTEXT01.pdf (social-deduction adaptation: host screen displays the game's public information; hidden roles are private game state)
- **RULE: Optimise flow, micro-agency, and smart AI together — a faithful port that stalls is worse than a legible adaptation.** Digital adaptation is a redesign of pacing, not a screenshot of the board.
  Source: https://workinman.com/digital-board-games/ ("optimize flow, micro-agency, immersive UI, smart AI … bring board games to life digitally")
- **RULE: If a physical rule is ambiguous in the moment, the digital version must decide it deterministically (e.g. first refuter, entry-tile terminal) and show the decision.** Hidden tie-breaks read as bugs.
  Source: https://slateclub.co.uk/online-board-game-adaptations-regulations-clarity-and-moderation/ (regulations clarity as the core adaptation problem)

### 3e. Touch / phone controller UX, no scrolling

- **RULE: Design for the thumb zone, one-handed.** Put frequent/primary actions at the bottom, in reach without grip changes; top-of-screen actions are for rare/secondary use.
  Source: https://uxmovement.com/mobile/why-mobile-menus-belong-at-the-bottom-of-the-screen/ ("when users hold a mobile phone, their thumb has a limited range of motion")
- **RULE: Most mobile interaction is thumb-driven — size targets for fingers, not cursors.** Fat-finger tolerance: large, separated targets; never pack legal actions shoulder-to-shoulder.
  Source: https://www.outsystems.com/blog/posts/ux-for-mobile-fat-finger-design ("In mobile, interactions happen with a finger touch and not a cursor, so size does matter!")
- **RULE: Test the "complete the frequent task with one hand, no stretch, no wrong activation" test.** If a player must switch grip to confirm an action, the layout fails for that action.
  Source: https://upslidedesignstudio.com/blogs/one-handed-mobile-ux-design-best-practices-for-better-mobile-apps ("Can you complete your app's frequent task with one hand without stretching, switching grip or activating the wrong action?")
- **RULE: Thumb-zone placement does not excuse crowding — swipe/primary gestures get the easy reach, and everything else needs enough spacing.** Reach + separation are both requirements.
  Source: https://www.smashingmagazine.com/2016/09/the-thumb-zone-designing-for-mobile-users/ ("better to place swipe-gesture actions in easy-to-reach areas, while also allowing enough …")
- **RULE: No-scroll is a layout constraint, not a preference for this game: the phone is a controller, the TV is the display.** If a phone screen requires scrolling to find the next action, the controller has failed its one job.
  Source: https://uxmatters.com/mt/archives/2014/09/insights-on-switching-centering-and-gestures-for-touchscreens.php (touch interaction differs from mouse in range, grip, and gesture — design for the device in hand)

### 3f. Multiplayer waiting / bot pacing

- **RULE: Bots exist to fill seats and keep a game moving, not to hide that humans are missing.** Bot presence/count must be visible; a lobby that fills silently with bots deceives players about who is playing.
  Source: https://www.facebook.com/groups/thexboxecosystem/posts/1226204997819225/ ("Some games rely on bots to fill lobbies because it helps to reduce wait …" — fill is a waiting remedy, and its acceptability depends on transparency)
- **RULE: Bots must make a decision visibly and on a human-plausible cadence — instant, invisible bot turns read as a bug; endless bot waits read as a hang.** Bot actions need a perceptible think/act beat, announced like a human's.
  Source: https://www.mesocort.ai/blog/titan-ai-bots (bot systems contribute decisions on a continuous cadence — the useful lesson is cadence/visibility, not the millisecond figure; do not copy a real-time shooter cadence into a turn-based deduction game)
- **RULE: A bot-filled game must provably terminate.** If bots can pass forever (no suggestions, no accusations), waiting becomes a dead game. A bounded "eventually guess" / escalation rule is a correctness requirement, not a difficulty tweak.
  Source: https://www.reddit.com/r/playmygame/comments/1w5bziv/i_made_a_multiplayer_game_where_5_players_have_to/ (multiplayer with AI fill: the design problem is keeping a mixed human/AI room progressing to a resolution)
- **RULE: Bots must respect the same information rules as humans, or waiting players learn false deductions from bot behaviour.** A bot refuting/showing a card it could not know destroys trust in the whole refutation system.
  Source: https://www.diva-portal.org/smash/get/diva2:1874280/FULLTEXT01.pdf (hidden roles / private game state in social-deduction adaptations — information integrity applies to AI seats too)
- **GAP (honest):** The 6-search budget returned no authoritative source on optimal bot think-time (seconds) or wait-tolerance thresholds for party games. Do not invent numbers in a cycle. Judge bot pacing by: visible think beat, no stall > one human turn, all-bot termination, and information integrity (§4.6) — record observed delays from live runs instead.

---

## 4. "What good looks like" checklists

Check against evidence during a cycle. Unchecked + unobserved = UNVERIFIED,
not a pass.

### 4.1 Lobby / join
- [ ] Room code is short, unambiguous (no 0/O, 1/I/L), and shown large on TV.
- [ ] QR + manual code both work; typing is forgiving (case, auto-advance, no keyboard surprises).
- [ ] One obvious next step on phone at every stage (name -> character -> join).
- [ ] Join is idempotent / recoverable: refresh, back-button, or reconnect does not duplicate or lose a seat.
- [ ] TV roster updates visibly when someone joins/leaves; host can see "ready" state.
- [ ] Start is gated on a clear condition and the host can see that condition met.
- [ ] Bots can fill seats without masquerading as humans; bot count is visible.
- [ ] Error states (bad code, full room, host lost, broker down) say what happened and what to do next.

### 4.2 Phone controller
- [ ] Every phone action is visible without scrolling; primary action is thumb-reachable.
- [ ] Current turn / "your move" state is unmistakable on the phone, not only on TV.
- [ ] Legal actions are shown; illegal actions are disabled or explained, not silently ignored.
- [ ] Taps give immediate feedback (highlight, sound/haptic if available, state change).
- [ ] Private information (hand, prompts) is only on the owner's phone and is not in public state.
- [ ] Screens are usable one-handed; text is readable without pinch-zoom.
- [ ] Accidental taps are guarded for irreversible actions (accuse, leave).

### 4.3 Board readability
- [ ] Player can tell at TV distance: whose turn, where each token is, which room is current, and what just happened.
- [ ] Movement highlights show exactly the reachable set; entry/terminal rules are visible, not hidden knowledge.
- [ ] Rooms are distinguishable by shape/label, not colour alone.
- [ ] Last action (move, suggestion, refutation) is logged/highlighted long enough to read.
- [ ] Board remains legible on a small TV / projector; no critical info only in tiny text.

### 4.4 Rooms / sprites
- [ ] Sprites are identifiable as distinct characters at their rendered size, in motion and still.
- [ ] Walk direction/frame reads clearly; overlapping tokens do not hide each other.
- [ ] Character choice on phone previews the same sprite the TV shows.
- [ ] Room contents / weapon cues (if any) do not imply false deductions.

### 4.5 Deduction flow
- [ ] Suggestion asks in a deterministic, announced order; the first refuter is the one who shows.
- [ ] Refutation is private: only the suggester sees the card, face-down as designed, and no one else learns who held it beyond the public refuter identity.
- [ ] No-refutation outcome is explicit and teaches what it implies.
- [ ] Accusation is distinct from suggestion, confirmed, and its outcome (win / elimination / last-standing) is unambiguous.
- [ ] Players can track what they know (hand, seen cards, refuter identities) without relying on memory alone.
- [ ] Dead ends are prevented: a player always has a legal next action or a clear wait state with a reason.

### 4.6 Bots
- [ ] Bots move, suggest, refute, and accuse on a human-plausible cadence — never instant-invisible, never stalled.
- [ ] Bots respect the same information rules as humans (no peeking at envelope or other hands).
- [ ] Bot refutations are visible to the suggester and announced publicly only as "refuted".
- [ ] All-bot / bot-filled games provably terminate (no infinite pass loops).
- [ ] Bot difficulty / guess behaviour is bounded and does not instantly win or always lose.

### 4.7 Intro / ceremony
- [ ] Intro teaches the loop (join -> deal -> move -> suggest -> accuse) in under a minute, skippable, not re-played on refresh.
- [ ] Key beats are announced on TV and mirrored on phones so nobody needs to shout across the room.
- [ ] Verdict shows: solution, who accused, who won, and why — in that order, readable without scrolling on TV.
- [ ] Rejoin / replay path from verdict is obvious.

### 4.8 Audio
- [ ] Audio is off by default or clearly opt-in; toggling is obvious on both screens.
- [ ] Music/rain loops without clicks/gaps; failure falls back silently to a safe state.
- [ ] Speech/narration never blocks input, never repeats on refresh, and degrades gracefully if unsupported.
- [ ] No audio carries essential game information alone (visual equivalent exists).

### 4.9 Performance
- [ ] TV render stays smooth with all tokens/sprites + rain/animation active.
- [ ] Phones stay responsive during TV-side animations; no long tasks on input.
- [ ] State sync does not flood or drop actions under normal play; host-tab throttling is mitigated or warned.
- [ ] Assets are local / no render-blocking CDN dependency for the core loop.

### 4.10 Accessibility
- [ ] Meaning is never colour-only (turn, refutation, room identity).
- [ ] Text contrast and size pass at TV distance and on phones.
- [ ] Interactive targets are large enough for touch; focus/visible state is clear.
- [ ] Reduced-motion / no-speech preferences are respected or at least non-blocking.
- [ ] Game is playable if audio is off and if speech synthesis is unavailable.

---

## 5. Harsh-judge prompt template

Use verbatim, filling in the bracketed fields. One aspect, one judge.

```
You are a HARSH, evidence-only judge for GRAYHAVEN. You are judging ONE
aspect only: [ASPECT]. Do not judge, fix, or opine on any other aspect.
Read DESIGN-LEARNINGS.md §§1,2,4,[relevant checklist] and [files/functions
in scope]. Then:

1. Reproduce the happy path for [ASPECT] step by step, citing file:function
   or live observation for each claim.
2. TRY TO BREAK IT: [aspect-specific break attempts — e.g. refresh mid-join,
   bad code, full room, double-tap, wrong-room suggestion, accuse twice,
   bot-only game, host tab backgrounded, phone rotated]. Record pass/fail
   with evidence for each attempt.
3. Score ONLY the dimensions in scope using the 0-10 anchors in §2. Any
   dimension without evidence = UNVERIFIED, score capped at 5.
4. List findings as MUST-FIX / SHOULD-FIX / POLISH (§2), each with
   file:function, reproduction, and impact. No vibes.
5. Verdict: PASS (no MUST-FIX, SHOULD-FIX closed/deferred, primary score
   >=6, >=7 for joinability/deduction) or FAIL. If FAIL, state the single
   smallest fix that could make it re-passable.

ANTI-SYCOPHANCY: Do not praise, hedge, or soften. If something works, say
what evidence proves it. If you are unsure, say UNVERIFIED. Do not invent
features, URLs, or behaviour you did not observe. Do not suggest fixes
outside [ASPECT]. Do not edit any files — report only.
```

Anti-sycophancy rules for the judge (and for reading the report):

- Assume the current build is wrong until evidence proves otherwise.
- "Probably fine", "looks good", and "players will figure it out" are failures of the report.
- Every positive claim needs the same citation bar as a negative one.
- A fix that was just applied is guilty until re-judged: re-run the break
  attempts, not just the happy path.
- If the judge and the implementer disagree, evidence (reproduction / code
  path) wins, not seniority or prior cycles.

---

## 6. (Reserved — see §5 for judge template; numbering kept stable)

---

## 7. Ordered judging priority — most load-bearing first

Judge in this order, one at a time, per §1. Do not skip ahead because a
later aspect is more fun to fix.

1. **First-time join + start** — QR/code -> name -> character -> seated -> host starts. If this fails, nothing else matters.
2. **Core suggestion / refutation loop** — move into a room, suggest, ordered refutation, private card reveal, no-refutation meaning. This is the game's engine.
3. **Movement + board readability** — die, reachable highlights, entry-tile rule, token/room legibility at TV distance.
4. **Accusation + verdict / ending** — accuse confirmation, win/elimination/last-standing, solution reveal, replay path.
5. **Phone controller** — no-scroll, thumb-reach, legal-action clarity, private hand, turn signalling.
6. **Bots** — pacing, information integrity, refutation, termination in all-bot games.
7. **Intro / ceremony** — teaches the loop, announces beats, verdict readability.
8. **Rooms / sprites** — character distinctness, walk frames, overlap, phone/TV preview match.
9. **Information hiding / sync integrity** — no private-card leaks in public state, host-lost / broker fallback, reconnect.
10. **Audio** — opt-in, fallback, speech non-blocking, no audio-only information.
11. **Performance** — TV + phone smoothness under animation and sync load.
12. **Accessibility** — contrast, target size, colour-only meaning, reduced motion, audio-off playability.

---

## 8. LEARNED LOG (append-only)

Do not edit past entries. Add one entry per completed cycle, in §1 order.
Compact each entry; this log is the memory that survives context compaction.

### Entry template

```markdown
#### YYYY-MM-DD — CYCLE n: [ASPECT]
- Judge: [fresh / same judge]  Verdict: PASS | FAIL
- Scores: [dimension]=n (evidence: file:function / observation)
- MUST-FIX closed: [...]
- SHOULD-FIX closed / deferred: [...]
- POLISH noted: [...]
- Try-to-break attempts: [attempt -> pass/fail + evidence]
- What actually mattered: [1-3 sentences, no vibes]
- Residual risk / deferred: [...]
- Next aspect: [next in §7 only if PASS]
```

### Entries

<!-- append below; do not rewrite existing entries -->

#### 2027-01-02 — CYCLE 1: First-time join + start
- Judge: fresh (3 rounds: FAIL 6/5 -> FAIL 6/6 -> PASS) Verdict: PASS
- Scores: Joinability=8, Clarity=8, Accessibility=7 (evidence: live TV+2 phones, rooms KJYY/3B4M, order/control checks after refresh, wrong-code recovery, solo start timing)
- MUST-FIX closed: none found
- SHOULD-FIX closed: S1 persistent sessionStorage id + dropped-join retry + joinOrder tombstone splice (refresh no longer demotes first joiner); S2 #lobby-status element added, room code 40px, #qr-label added; S3 gatePending stops heartbeat leaking intro to phones; S4 join countdown + 5s hint; error recovery returns to name step with visible code field
- POLISH noted: phone input/button type small (12px/10px at desktop viewport); qr-label empty on success
- Try-to-break: refresh first joiner -> pass; wrong code -> pass; duplicate name -> pass; double-tap join -> pass; 0 humans -> pass; full room 6 -> pass; start timing 1.5s seat / 6s game -> pass
- What actually mattered: Identity must survive refresh AND join order must be host-tombstoned, because `leave` flushing is normal, not an edge case. A retained-state message is not join confirmation — only own seat in players is. Heartbeats must respect the ceremony gate, or every start desyncs.
- Residual risk / deferred: dropped-join retry never live-simulated (QoS 0 drop); real-phone widths unmeasured; POLISH items above
- Next aspect: 2. Core suggestion / refutation loop

#### 2027-01-02 — CYCLE 2: Core suggestion / refutation loop
- Judge: fresh (2 rounds) Verdict: PASS
- Scores: Deduction integrity=7, Clarity=7, Turn flow=7 (evidence: live 1 human + 5 bots, rooms JNKA; turn-2 board, first-holder refute, invalid-refute timer survival, no-refutation both branches, public pending stripped, 20/20 sims)
- MUST-FIX closed: M1 advanceTurn clears incoming player's room (humans could never move again after first room); M2 resolveRefutation validates before clearTimeout (one bad refute killed 30s auto-refute forever); M3 no-refutation claim unsound when suggester holds a card (branch + picker/host filter held person/weapon)
- SHOULD-FIX closed: S1 publicCase strips refuterId/order; S2 bots use only own hand + own seen cards; S3 duplicate suggester name in log
- POLISH noted: guest TV pending banner blank (refuterId stripped); 'FLOOR TURNS TO' log before refuter acts; held-card line says YOU on shared TV
- Try-to-break: invalid refute -> timer survives; held room suggestion -> sound message; held person/weapon -> filtered; second turn -> board; two holders -> first in order
- What actually mattered: A state field that is never cleared (player.room) silently dead-ends the whole loop; validate before cancelling safety timers; any "no one could refute" teaching must account for the suggester's own hand; bots must never aggregate other seats' deductions — isolation costs strength (11/20 sims hit 60-suggestion cap), so fix it with a PUBLIC pass tracker in the Bots cycle, never by restoring cross-seat aggregation.
- Residual risk / deferred: 30s auto-fire itself not waited out live; bot weakness deferred to Cycle 6 (public pass tracker)
- Next aspect: 3. Movement + board readability

#### 2027-01-02 — CYCLE 3: Movement + board readability
- Judge: fresh (2 rounds) Verdict: PASS
- Scores: Legibility=6, Clarity=7, Turn flow=7 (evidence: live TV 1280x732 + phone, highlights pixel-verified, banner 1256x25, dice settled at 16.8s, bot MOVES in host log, clue_test 9/9)
- MUST-FIX closed: none found (reachable math exhaustively verified, 0 mismatches all tiles x dice 1-6)
- SHOULD-FIX closed: TV reachable highlights; #play-banner unhidden as full-width row with die value; dice stays settled; token stagger 14px/-6px; corridor moves logged (human + bots); room labels scale with cell
- POLISH noted: phone label clipping at 9px floor (fixed after pass with measureText shrink, floor 6px); guest-TV pending banner
- Try-to-break: illegal tap -> host rejects, state unchanged; roll 1/4 highlights exact; room entry terminal
- What actually mattered: The shared display must carry the same legal-move information as the phone, or the TV is decoration. Persistent die/banner matter more than transient FX. Always check the smallest display for label regressions when scaling text by board size.
- Residual risk / deferred: third token on a tile would be worse; guest-TV pending banner
- Next aspect: 4. Accusation + verdict / ending

#### 2027-01-02 — CYCLE 4: Accusation + verdict / ending
- Judge: fresh (2 rounds) Verdict: PASS
- Scores: Deduction integrity=8, Clarity=8, Turn flow=8 (evidence: live out-of-turn rejection, correct/wrong/last-standing, phone NEW CASE -> lobby 1/6 humans only, rematch join, eliminated still refutes)
- MUST-FIX closed: none found
- SHOULD-FIX closed: resolveAccusation current-player guard; phone verdict first-joiner NEW CASE/CLOSE CASE (rc-new-case); returnToLobby prunes bots
- POLISH noted: TV verdict names accuser explicitly now; phone CLOSE CASE click untested; bot duplicate names with '2' suffix (out of scope)
- Try-to-break: out-of-turn correct envelope -> false, no state change; wrong person/weapon/room -> elimination; accuse during pending/opponent turn -> blocked
- What actually mattered: A shared host function is the real API — guard it at the function, not just at callers. Endings need the same first-joiner control model as the lobby, and rematch must reset bot seats or the lobby is full on arrival.
- Residual risk / deferred: phone picker accusation UI not exercised live; bot name duplicates
- Next aspect: 5. Phone controller

#### 2027-01-02 — CYCLE 5: Phone controller
- Judge: fresh (3 rounds) Verdict: PASS
- Scores: Legibility=6, Clarity=7, Accessibility=7 (evidence: live 390x844 + 844x390; pickers all stages 44px, confirm in fold; landscape move/verdict buttons same-row bottom<=390; hand privacy verified)
- MUST-FIX closed: M1 pickers render only the active group (accuse confirm was below fold); M2 picker targets 26px -> .pick-btn 44px
- SHOULD-FIX closed: S1 primaries slide down with slack; S2 illegal board tap shakes; S3 selection implicit in single-group stages; S4 accuse picker filters held/seen cards; S6 landscape two-column move step + row verdict controls
- DEFERRED: S5 board cells ~28px portrait (accepted: highlights exact, host gate rejects, shake feedback) — note implementer mis-stated 31px, judge measured 27.8px; landscape hand/LEAVE still below fold (POLISH)
- Try-to-break: illegal tap -> shake, state unchanged; double-tap roll/suggest/accuse -> single host action; hand absent in pickers
- What actually mattered: Render only the decision being made. Stacking all picker history is what broke no-scroll. Landscape needs a real two-column layout, not just a smaller board; flex-direction must be set explicitly when overriding a column base. Always re-measure, never assume a CSS fix fits.
- Residual risk / deferred: landscape board 179px makes highlights hard to read; hand below fold in landscape
- Next aspect: 6. Bots

