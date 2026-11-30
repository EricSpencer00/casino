# Core-moment critique log

Each round: capture the core moment (`scripts/capture.ts`, 8 fps screencast at 412 px), hand frames + source to a separate critic agent with no context beyond `DESIGN_PRINCIPLES.md`, fix every failure, repeat until the critic finds none.

## Round 1 — 18 failures

| # | Failure | Fix |
|---|---------|-----|
| 1 | Reduced motion removed time, not motion: all steps fired in one tick | `wait()` keeps dwell; springs become instant sets; opacity pulse cue on every number |
| 2 | 0.9 s dead air waiting for throw spring to rest | Steps start at `DUR.land`, not at spring rest |
| 3 | Win split over three beats (bar red, number later) | Bar and number heat together the instant the count lands; sweep runs concurrently |
| 4 | Count had no visible inertia; no landing kick | `EASE.count` is now ease-in-out; kick on landing |
| 5 | Heat stacked into a red screen | Exactly one card and one modifier hot at a time, for one step |
| 6 | Red cooled through brown | Color cuts instantly; only the glow overlay fades (opacity) |
| 7 | "2,944 × 36.8" flashed on exit | Calc classes cleared after exit |
| 8 | Floats overprinted sources and stacked | Floats travel from the source into the chips/mult number and land with the kick |
| 9 | Eye ping-ponged between calc, table, rack | Calc sits directly above the table |
| 10 | Half the phone empty; hand cramped | Fixed table height; cards 20vw; hand and rack get the space |
| 11 | Selection unreadable at fan edges | Lift 0.32h from a flat baseline; selected cards rise above neighbours |
| 12 | Calc faded in; total popped; discards decelerated into the floor | Calc arrives on `kick`; × mult collapse on a spring; total flies into the score; sweep/discard fall on `EASE.fall` |
| 13 | Ad-hoc timings | All durations named in `motion.ts`, exported to CSS custom properties at boot |
| 14 | Perf: rect reads mid-animation, box-shadow transitions, permanent will-change, matchMedia per call | Rects cached per sequence; glow is an opacity-only pseudo-element; will-change only while moving; reduced-motion cached |
| 15 | Heat timers raced | One timer per element |
| 16 | More than three type sizes | Buttons and ranks on `--t-hand`; legal link on `--t-detail`; `--wd-tight` token used everywhere |
| 17 | Copy where shape could speak | Sort is now a glyph pair. **Kept** modifier names and boss words: 40 modifiers and 10 boss rules can't be carried by glyphs a new player hasn't learned; a name is the minimum. Rules stay hidden until tapped. |
| 18 | Unstyled "Legal" link on first paint | Critical style inlined |

## Round 2 — 13 failures (fresh critic, normal + reduced-motion captures)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Floats printed over the digits they fed; several in the air at once | Floats aim just above the number, are absorbed on arrival (`DUR.absorb`), digit changes on the same frame; a newer float to the same number replaces the older |
| 2 | Reduced motion: score jumped to final, won blind never red | Reduced count runs in 7 visible steps with a pulse each; `DUR.won` dwell after the score heats, both modes |
| 3 | Lifted cards covered neighbours' rank corners | Stacking stays by position; a lifted card never covers a corner |
| 4 | Calc line slid sideways as numbers grew | Calc is a 3-column grid anchored on ×, fixed-width tabular numbers |
| 5 | Total landed on the score then the score restarted from 1 | Calc counts down while score counts up, same duration; no second float |
| 6 | Main-thread transforms, layer churn, layout reads mid-sequence | All transforms are one `transform` string (WAAPI-eligible springs); permanent `will-change` on cards; modifier rects cached per sequence; score has `contain: layout` and fixed width; text written only when the formatted value changes |
| 7 | CSS flip ignored reduced motion; flip borrowed another moment's timing | `DUR.turn` for the flip; reduced-motion rule zeroes flip/press transitions |
| 8 | Chips-only modifiers flashed red; mult blinked red/black | Tiles heat only on mult steps; mult stays hot from its first change through the collapse |
| 9 | Grey vs ink carried emphasis in the calc | Weight carries it: regular for preview, black for live |
| 10 | Swept cards fell through the hand | Swept cards drop below the hand and leave off the side |
| 11 | Empty hole mid-screen | One flexible row, above the calc |
| 12 | Legal link overlapped Discard | Controls' bottom padding makes room |
| 13 | Unnamed dwell and offsets | `DUR.won`; chips leave a source's top-right, mult its top-left (no magic offset) |

## Round 3 — 8 failures (2 defects, 3 composition, 3 polish); reduced motion: none

| # | Failure | Fix |
|---|---------|-----|
| 1 | `kick()` blended a bare `scale()` against a matrix and shrank numbers to ~5% for a frame | Explicit keyframe pairs with identical function lists; final transform written back |
| 2 | Shop panel's arrival overshoot exposed the run screen below | Panel carries 25vh of paper below its edge; overshoot kept |
| 3 | Calc off-centre after collapse; floats aimed at padded boxes and landed beside digits | Floats aim at the glyph box (Range), measured at launch; at collapse the row springs so the total sits dead centre; chips width pinned so the name never slides |
| 4 | Mult stayed red through chip steps; cards stayed red through unrelated steps | Mult hot for one step per mult landing, cooled on chip steps; a card stays hot only for modifiers it triggered |
| 5 | Dead gap at rest; hand nearly touching controls | Slack split 2:1 above/below the table; hand clears the controls by `--s3` |
| 6 | Shoe card corner visible at screen edge | Shoe 1.4 card widths off-screen |
| 7 | Swept cards crossed the modifier tiles | Sweep exits sideways at table height |
| 8 | Calc not layout-contained | `contain: layout` |

Also fixed from the round-3 capture: the coin's faint square halo (alpha threshold), shop content centred vertically.

## Round 4 — 10 failures (2 defects, 4 moderate, 4 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Floats crossed the × and landed on the other number; rack floats crossed cards | Lanes: chips floats dock on the chips' left, mult floats on the mult's right, each approaching from its own side; floats travel behind cards |
| 2 | Reduced motion: score pulsed ~8 Hz through the count | One cue on the first step |
| 3 | Shop payout "+3 +3" had no source and stayed greyed at rest | Each payout carries its source glyph (blind marker, unplayed-hand pips, interest coin, modifier pip), flies into the purse and is removed |
| 4 | Won blind turned red 0.8 s after the score crossed the target | Heat and kick on the crossing frame; the rest of the count runs red |
| 5 | Reroll button was a bare price | Circular-arrow glyph; narrower than Next |
| 6 | Two wallets: HUD purse duplicated, then covered | The HUD purse travels into the shop purse on the panel spring |
| 7 | Calc off the screen axis | Hand name on its own centred line; numbers row anchored on × beneath |
| 8 | Goal bar off the score axis | Bar centred; target label hangs past its end |
| 9 | Lifted cards lost the fan's tilt and arc | Lift is a pure translate |
| 10 | No performance failure found in code | — |

## Round 5 — 11 failures (5 defects, 3 composition, 3 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Collapse blinked: × and mult hidden on the frame they started shrinking | They shrink on `SPRING.kick`; chips swap to the total as they reach zero, then kick |
| 2 | Countdown drifted right as the number shrank | Total mode is a single centred column; calc hides as the count reaches 0 |
| 3 | Mult floats docked on top of the digits | Floats dock by their near edge; numbers kick away from the × |
| 4 | Floats drew behind cards | Floats sit above every card and launch clear of their source |
| 5 | Dead frames between final score and shop | The hand leaves during the won dwell; the shop rises as the last card goes |
| 6 | Calc crowded the table; spacing inverted | Calc has `--s5` below it; slack split evenly |
| 7 | Selected cards sat behind neighbours | **Rejected after testing.** Selected-on-top hid the next card's rank corner and made it untappable (Playwright: click intercepted). Positional stacking kept, per round 2 #3; the 0.32h lift carries selection |
| 8 | Hot card cooled in two ways (colour snapped, glow faded) | Both snap |
| 9 | Empty payout band left in the shop | Row removed once the last payout lands |
| 10 | Target label pulled the score group off-axis | Label sits under the bar's right end |
| 11 | Glow fade repainted card layers | Moot: the glow no longer animates |

## Round 6 — 14 findings (7 defects, 3 composition, 4 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Collapse spring flipped × and mult through negative scale; chips re-flowed in one frame | Collapse is a no-overshoot tween (`EASE.snap`); total swaps as they vanish; chips FLIP to centre on `SPRING.kick` |
| 2 | Floats above cards covered rank corners | Floats under table cards; card floats launch clear above their card |
| 3 | Chips floats slid in at digit height | Two-leg route: rise to a lane above the numbers' top, beside the dock, then drop in from that side |
| 4 | Mult float absorbed over the grown number | Dock re-measured before the final leg; absorption slides into the number's edge |
| 5 | Shop payouts landed on the purse digits; purse changed late | Payouts use the same `fly` route, dock right of the purse number, digit changes on arrival |
| 6 | Shop jumped when the payout row was removed | Row keeps its space |
| 7 | Grey carried emphasis in rules and target | Ink at regular weight; grey only for spent/disabled |
| 8 | Dead air before the shop | Dwell with the hand in place, then the hand leaves and the panel rises under it |
| 9 | Offers showed final affordability while the purse still read 4 | Offers render against the shown purse and light up as payouts land |
| 10 | Stall after the total landed | Count starts after `DUR.handoff` |
| 11 | Selection double-coded with a border | Border dropped; lifted card casts `--e2` |
| 12 | Wallet crossed the goal bar | Wallet travels after the panel's edge clears the score |
| 13 | Layout read per step | Kept: one Range read per float launch and one per landing; the dock must be measured live or a grown number gets landed on (#4) |
| 14 | Empty table at rest | Preview rests over the table's centre and rises as cards are thrown |

## Round 7 — 6 findings (3 defects, 1 composition, 2 polish); no regressions

| # | Failure | Fix |
|---|---------|-----|
| 1 | Shop purse jumped to its final value after the first payout | Purse renders the shown value, not the engine total |
| 2 | Thrown cards covered the hand name and numbers | Calc rises in the same tick as the throw |
| 3 | Floats landed a step late (source already cool); replaced floats popped | Both legs are timed to land within the step that launched them (`FLIGHT` = 85% of the step), on a decelerating ease; replaced floats are absorbed, never popped; a cancelled glide still resolves |
| 4 | Deal and return-to-shoe crossed the rack | Shoe sits off the right edge at hand height |
| 5 | HUD purse inset from the edge | Number right-aligned, no reserved digit |
| 6 | End cards' rotated corners broke the gutter | Fan spread accounts for the end cards' rotation |

Also found by the full-run e2e test (not the critic): the won-blind exit cleared every card when its springs settled, wiping a next blind's hand if the player moved on quickly. `toShoe()` now detaches exactly the cards it moves.

## Round 8 — 8 findings (3 defects, 2 composition, 3 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Mult almost never showed red: cooled at the next chip step ~30 ms after heating | Mult holds red for one full step after each landing |
| 2 | Regression: "Flush 80" stood alone during the collapse | Swap at ~0.3 scale (35% of the snap tween); same tick under reduced motion |
| 3 | Shop panel rose across invisible white: score blinked out, shop popped in | Panel's top edge carries an upward ink shadow while it moves |
| 4 | Wallet changed size and position on handoff; purse reserved an empty digit | Traveller scales by type-size ratio with a pre-scaled gap; purse has no reserved digit |
| 5 | Empty payout band at rest | Payout row sits out of flow under the purse and is removed when done |
| 6 | Reduced motion: payout lost its source glyph before the number landed | Source stays and pulses; it goes on the tick the purse changes |
| 7 | Every payout landing rebuilt the shop DOM | Landing only toggles `.dim` and reroll's state |
| 8 | Two payout floats overlapped at the purse | Next payout rises after the last is absorbed |

## Round 9 — 8 findings (3 defects, 2 composition, 3 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Regression: mult red on chip steps, ink on mult steps (heat was timed from landings) | Mult heats with its float's launch and cools at the next step that applies no mult |
| 2 | Regression: floats docked against the old width and the grown number ran into them | Dock predicts the post-landing edge (tabular digits: Δlength × 1ch, plus kick headroom); absorption shrinks outward |
| 3 | The blind's payout glyph was never painted | Payout row reads for a beat before the first launch; only the "+n" leaves, the glyph stays until its payout lands |
| 4 | Rack duplicated and lurched during the shop rise | Shop rack waits for the panel to rest, then its tiles arrive |
| 5 | Shop actions moved off-thumb, different geometry from Play/Discard | Shop actions use the controls grid: Next where Play is, reroll where Discard is |
| 6 | Reduced motion: red arrived through pink | No opacity cue on hot elements: turning red is the cue |
| 7 | Dead air before the first payout | Payouts start at the wallet's first overshoot |
| 8 | Reduced motion pulsed the untouched "0" on first paint | No cue on mount |

Separately, the full-run Playwright test now passes: seed `e2e-24`, 8 antes, 24 blinds, through the real UI, 3.1 min.

## Round 10 — 6 findings (3 defects, 3 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Regression: shop rack rode up with the panel, vanished, arrived again | Rack hidden before the panel moves |
| 2 | Regression: reduced motion faded red floats through pink | No opacity cue on any red element (`.hot` or `.heat`) |
| 3 | Mult turned ink as its new value landed | Mult cools only on its own landing hold, after its kick; chip steps never cool it |
| 4 | Payout row popped in whole | Payout sources arrive on the rack's stagger |
| 5 | Absorbing float slid into the next float's lane | Absorbed in place |
| 6 | Reduced motion: HUD purse hung over the arrived shop | Under reduced motion the purse swaps on the panel's arrival tick, with one cue |

## Round 11 — 6 findings (3 defects, all regressions; 1 composition, 2 polish)

The regressions all came from timers and duplicated logic, so the fixes remove both:

| # | Failure | Fix |
|---|---------|-----|
| 1 | Reduced motion faded the won score through pink (red came from an ancestor class) | The cue skips any element inside `.hot`, `.heat`, `.won` or `.met` |
| 2 | Mult blinked ink between mult steps (landing-hold timer expired early) | No timer: at each step start, mult is red iff this step or the previous one applies mult |
| 3 | Shop purse grew into its own absorbing "+3" (shop dock had no growth prediction) | One `dockEdge()` in fx.ts, used by the calc and the purse |
| 4 | Blind payout source read as "one pip" | It is the HUD's blind track, this blind filled |
| 5 | First shop payout cut across the purse coin | Shop payouts run level until clear of the purse, then rise |
| 6 | Reduced motion: purse/rack reveal slipped past the panel's arrival | Reveal attached before the wait: it lands on the arrival tick |

## Round 12 — 7 findings (1 defect, 1 composition, 5 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Mult went red on the first card's chip-only step (base step counted as a mult step) | The base step never counts as "previous mult" |
| 2 | Scoring card's red frame hidden under its right neighbour on the table | The hot table card rises above the other table cards (still under floats) |
| 3 | Regression: "Flush 0" held after the count | Hide decided on the rounded string, in the same callback that writes it |
| 4 | Blind payout's level run crossed the waiting hands payout | Nearest source pays first |
| 5 | Absorbing float and next arrival overlapped at the mult dock | Floats shrink toward the number's side (per-side transform-origin) |
| 6 | Preview numbers changed with no kick (no cue under reduced motion) | Preview chips and mult kick when they change |
| 7 | Extra forced layout per float launch | Float size from label length × font size (style read, no layout); shop ceiling from the dock already measured |

## Round 13 — 10 findings (1 defect, 2 composition, 7 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Shop took purchases during the payout and the purse ended on the wrong total | A tap during payouts lands the rest at once; buys and reroll gate on the shown purse; the purse shows engine total minus what hasn't landed; one render after the payouts |
| 2 | Rack jumped 38 px between run screen and shop | The shop's rack sits at the run rack's measured y; purse and offers centre above it |
| 3 | Ember (a paid cosmetic) threw red across the table above everything | Embers are ink, under table cards, launched from the card's lower edge |
| 4 | Shop payout ceiling used the max font size | Ceiling is the purse's measured glyph box |
| 5 | Legal link outside the gutter | `right: var(--s4)` |
| 6 | Two mult floats side by side at the dock | Absorb finishes within its own step |
| 7 | Reduced motion: dealt cards blinked their backs | Under reduced motion, cards are dealt face up |
| 8 | Reduced motion: two cuts into the shop | One cut: no rise to wait for |
| 9 | Ad-hoc kick sizes, offsets, staggers, opacity curve | `KICK` and `OFFSET` tables in motion.ts; opacity on `--ease-snap` |
| 10 | Three compositor layers per card (backface/3D at rest) | 3D exists only while `.turning`; at rest a card is one flat layer |

## Round 14 — 5 findings (1 defect, a regression; 4 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Regression: under reduced motion `wait(0)` yielded a paint between hiding × mult and swapping the total | No wait at all under reduced motion: hide, swap and centre in one task |
| 2 | Red floats absorbed through pink | Red floats absorb by scale alone; only ink floats fade |
| 3 | Shop payouts zigzagged above the purse | Under-flights go level, then straight into the dock |
| 4 | Sort key had a grey hairline | 1.5 px ink, like every other control |
| 5 | Duplicate comment, stray blank lines | Removed |

## Round 15 — **no defects found**; 7 findings (2 code-level regressions the capture could not show, 5 polish)

| # | Failure | Fix |
|---|---------|-----|
| 1 | Regression: a scored card's z was never restored, so a hot card could tie with earlier ones and lose its left edge | Table cards stack by table position from the throw; one `coolCard()` restores it; only the hot card rises |
| 2 | Regression: the total's FLIP was overwritten by its kick on the same transform | FLIP on the numbers row (`SPRING.settle`), kick on the number |
| 3 | Floats rested on the hand-name line | Float ceiling is the hand name's top |
| 4 | First leg cut across the × and the other number | Three legs: up, across above the name, down into the dock |
| 5 | Payout row jammed between coin and offers | Equal gaps above and below the row |
| 6 | Purse coin outweighed the number | Coins are cap height |
| 7 | A won score kicked twice, the second with the wrong size | One kick on the crossing frame |

## Round 16 — **no defects found** (second clean round); 4 composition/polish items queued

Shop offers into the hand band; purse FLIP when it gains a digit; floats whose source sits directly under the numbers take the level route; a reduced-motion cue for numbers that are already red.

## QA pass (separate agent, full playthrough at 412/360/768 and landscape) — 11 bugs, all fixed

| # | Bug | Fix |
|---|-----|-----|
| 1 | Shop accepted buys before payouts started; purse could show −1 | The shop is "paying" from the moment it opens; any tap lands the remaining payouts first; sell guarded too |
| 2 | A card tapped mid-deal was selected but stayed down | The run is busy while a blind is dealt |
| 3 | Boss rule rendered inside the HUD's boss diamond | Selector scoped to the board slot |
| 4 | A failed Post blocked every later Post | Validity cleared after it's shown and on input |
| 5 | Resizing mid-animation left a card at the old layout | Each element's animation has a generation and a cancellable handle; a superseded animation never writes back |
| 6 | Shop rack overlapped actions after a resize | Shop re-places its rack on resize |
| 7 | Phone landscape hid the hand and controls | Short-viewport sizing by height; fan arc scales with card size and is reserved in the hand row |
| 8 | "Invalid keyframe value for property transform" when interrupting a deal | Every transform animation starts from an explicit keyframe read from the live matrix |
| 9 | Offer rule text ran into the price at 360 px | Offer is a column; price sits at the bottom of the flow |
| 10 | Raw "Failed to fetch" shown | Network failures read "offline" |
| 11 | Board's Hard toggle lacked `aria-pressed` | Added |

## Round 17 — 2 defects (both regressions from the QA changes, reproduced in Chrome, not visible in the capture), 1 composition, 2 polish

| # | Failure | Fix |
|---|---------|-----|
| 1 | **Freeze**: Motion's `cancel()` never settles its promise, so a Sort tap or a resize mid-deal left `deal()` awaiting forever and the run stuck | Every transform animation goes through one `drive()` whose promise always settles, on finish or when superseded; Sort is gated while cards are in the air; e2e test "interrupting a deal (sort tap, resize) never freezes the run" |
| 2 | Phone landscape shop: rack on the offers, Next off Play's geometry | The shop takes Play's exact rect for Next and the controls' for the row; short-viewport shop sizing; `align-content: safe center` |
| 3 | Rack blinked out during the shop rise | The run's rack stays painted above the rising panel and hands over to the shop's rack, same y, same frame |
| 4 | `kick()` outside the generation/handle system | Kicks start from the live pose, run through `drive()`, write back only if still current |
| 5 | One forced style pass per card per re-layout | `moveAll()` reads every live pose first, then starts every animation |

Test harness: taps now target a card's rank glyph (always visible) instead of a bounding-box offset, which on a rotated card can fall on its neighbour.

## Round 18 — 4 defects (edges found by live probing: rotation mid-score, landscape, shop exit, buy), 5 polish; capture itself clean

| # | Failure | Fix |
|---|---------|-----|
| 1 | Rotating mid-scoring left played cards at portrait coordinates; preview calc kept its old offset | Resize re-lays out table cards and a resting preview; the float ceiling is measured per float |
| 2 | Landscape: the scoring card's rise covered the chips × mult | Short viewports reserve the rise and glow under the calc |
| 3 | Leaving the shop revealed a stale run screen (old purse, red score at rest) that then snapped | The next blind is dispatched and drawn at rest under the panel before it leaves |
| 4 | A bought offer dropped onto the wrong tile, vanished, and a pill popped in elsewhere | The offer flies into its own measured slot, shrinking to its width; the rack's tiles FLIP to make room; the purse counts down. Selling shrinks the tile and FLIPs the rest; the purse counts up |
| 5 | Rotation during shop arrival sent the wallet to a stale target | Target measured when the travel starts, corrected for the panel's offset |
| 6 | Landscape floats parked on the goal row | Float ceiling clamped below the goal |
| 7 | Tip Jar ericbucks teleported | They fly from the card into the purse like every other number |
| 8 | A scoring card's chained settle could override newer moves now that superseded promises settle | `moveThen()`: the second leg runs only if the first is still current |
| 9 | Throw crosses the rack for one frame | Accepted: the rack sits between hand and table by design; resolves within a frame |

## Round 19 — capture clean (third round running); 5 defects on new shop paths, 2 composition, 2 polish

Sell tile reflowed the rack; two wallets on exit; dead air before the deal; a double buy showed a tile twice; the purse counted backwards on sell. Fixed: overlay sell box, purse travels back to the HUD and the run rack takes over on exit, deal when the panel clears the hand, purse owned by its count, only the name flies. Five tiles wrapping 4+1 and the landscape float lane: accepted as polish.

## Round 20 — calm paths hold, 60 fps under 4× CPU throttle; 5 defects, all from a second tap mid-animation

Patching each race could not converge, so the shop was restructured: **every shop action (buy, sell, reroll, leave) runs through one serial queue**, each finishing its landing before the next; a tap mid-animation is acknowledged at once and queued, never dropped or interleaved. **One function owns the purse**: it retargets a running count and writes the engine value when the last count lands. Sold tiles take no further taps; selling is tracked by modifier id. Run-screen tiles open one at a time and close on any other tap or on play. Overlays stay inside the gutter. The panel's moving edge carries its shadow on exit. Reduced motion leaves with one cut. All of round 20's probe scripts re-run clean: purse and HUD equal the engine after every race.
