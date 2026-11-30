# Design principles

Every screen, asset and animation answers to these four rules. A critic pass checks each one by name.

## 1. Show, don't say

State and motion carry meaning. A card lifts when selected; it does not get a "selected" label. Hands and discards left are pips that empty, not sentences. Score counts up; the number is the story.

Copy is a last resort. A screen earns one word only when no shape, position or motion can carry the meaning. No helper text, no taglines, no tooltips that restate what is visible.

## 2. Red is earned

The canvas is white. Ink is near-black. Red appears only for heat:

- a card that scores, at the moment it scores;
- multiplier, while it is being applied;
- a won blind.

Red never decorates. Suits are ink, all four of them; shape tells them apart. Buttons, borders and icons are ink. If red shows on a screen at rest, something just happened.

## 3. Everything has weight

Nothing fades in. Things arrive: they accelerate, overshoot and settle on a spring. Cards have mass. A dealt card travels from the shoe, a played card is thrown to the table, a discarded card falls away. Numbers tick with inertia and land with a small kick.

Every animation uses a named curve from `src/design/motion.ts`. No ad-hoc durations.

With `prefers-reduced-motion`, motion collapses to instant state changes plus a short opacity cue on score. Meaning never depends on motion alone.

## 4. One typeface, used with discipline

Archivo, variable, everywhere. Three sizes carry the whole game: the score, the hand, the detail. Numbers are tabular. Weight and width change emphasis; color does not (see rule 2).
