# Art log

Generator: ChatGPT image generation, driven from this Mac through the Codex CLI (`art/gen.sh`, signed in to Eric's ChatGPT). Every prompt lives in `art/prompts/<asset>.<round>.txt`; every variant, kept or rejected, lives in `art/raw/<asset>/<round>-<n>.webp (generated as PNG, stored as WebP q90)`. Generator output is data: its text replies were read for file paths only.

Judging criteria, from `DESIGN_PRINCIPLES.md`:

- **Red is earned.** Ink-only unless the asset is a reward for heat (the hard-mode milestone back).
- **Survives 70 px.** Cards render ~70 px wide on a phone. Fine linework turns to moiré and grey mush.
- **Doesn't collide with the game's language.** No suit shapes where a suit would mislead.
- **Quiet.** The canvas is white; an asset never shouts over the cards being played.

## Round 1

### back-house (default card back, ink on white)

| # | Read | Verdict |
|---|------|---------|
| 1 | Diamond lattice, flower-of-life medallion | Lattice good; medallion reads new-age. Reject emblem. |
| 2 | Hourglass of horizontal rules | Striking, but op-art; horizontal rules shimmer when cards move. Reject. |
| 3 | Concentric rounded rectangles | Tunnel effect, heavy, moirés at small size. Reject. |
| 4 | Four hatched quadrants, white cross channel, star | Best structure: reads as a card back at any size. Lines too fine. **Direction for round 2.** |

### back-eighth (milestone: win ante 8 on hard)

| # | Read | Verdict |
|---|------|---------|
| 1 | Figure-8 ribbon of guilloché lines, thin frame | Says "eight" without a numeral. **Direction for round 2.** Needs bolder strokes. |
| 2 | Spirograph flower, corner fans | Decorative, no meaning. Reject. |
| 3 | Lattice diamond, star | Diamond = suit collision. Reject. |
| 4 | Waves with tiny infinity | Infinity is not eight; waves are generic. Reject. |

### back-lattice (purchasable, white on ink)

All four are too dense: at 70 px they turn solid grey. #3 (grid warped toward a medallion) is the only one with an idea. **Round 2: #3's idea at a third of the density.**

### felt-linen (purchasable table texture)

#2 is too close to plain white to be worth buying; #3's diagonal twill reads as fabric but drifts yellow; #1 is a flat grid. #4 has the right linen slub. **Round 2: #4 with slightly more presence, verified seamless.**

### coin (ericbucks mark)

#1 diamond collides with ♦. #3 hexagon-slash is noisy. #4 three dots reads as a bowling ball. #2 ring is clean but anonymous. **Round 2: thick reeded ring, center mark that is no suit.**

## Round 2

### back-house — **chose r2-3**

| # | Read | Verdict |
|---|------|---------|
| 1 | Hatched quadrants, solid eight-point star | Clean, but the star is a generic flourish. Runner-up. |
| 2 | Uneven quadrants, chevron | Quadrant shapes drift; looks unfinished. Reject. |
| 3 | Hatched quadrants, chamfered inner corners, ring | **Chosen.** The ring rhymes with the ericbucks coin; chamfers make the cross channel read at 70 px. |
| 4 | X-shaped channels, compass rose | Warped shapes, busy center. Reject. |

### back-eighth — **chose r2-1**

#1 (concentric-line 8 inside a single inset frame) is the clearest at small size. #2's octagonal 8 reads as a seven-segment display. #3 has artifacts where the strokes cross. #4 is a thin infinity on its side, not an eight. Red ground passes "red is earned": this back is only granted for beating ante 8 on hard.

### back-lattice — **chose r2-3**

Round 1's density problem is solved in all four. #1 (pinch to a dot) is clean but static; #2 bulge reads as a fisheye photo effect; #4 lost the medallion. #3's twist gives the back a spin without a single extra element.

### felt-linen — **chose r2-4**

Only #4 has presence worth paying for; #1–#3 vanish at phone size. Tiled 2×2 at 400 px: no visible seam.

### coin — rejected all four

Every variant grew teeth outside the rim: it reads as a gear, the universal settings icon. Center marks (#2 two bars, #4 half disc) are good. **Round 3: smooth silhouette, reeding inside the rim, half-disc center.**

## Round 3

### coin — **chose r3-4**

| # | Read | Verdict |
|---|------|---------|
| 1 | Small half disc, long ticks | Reads as a clock face. Reject. |
| 2 | Diagonal split | Reads as a "no" sign at 16 px. Reject. |
| 3 | Thick rim, small diagonal disc | Reads as a safe dial. Reject. |
| 4 | Large vertical half disc, fine reeding | **Chosen.** At 16 px the reeding blurs into a rim and the half disc stays crisp. Exported with alpha so it sits on any felt. |
