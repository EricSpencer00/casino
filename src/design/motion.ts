// Motion spec. Every animation in the game uses one of these. No ad-hoc timings.
//
// Springs are the default: things with mass. Tweens exist only for counting, falling, and for
// values that have no physical body (a number, a glow).

let reducedCache: boolean | null = null;
export const reduced = (): boolean => {
  if (reducedCache === null) {
    if (typeof matchMedia === "undefined") return false;
    if (typeof location !== "undefined" && new URLSearchParams(location.search).has("reduced")) return (reducedCache = true);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    reducedCache = mq.matches;
    mq.addEventListener?.("change", (e) => (reducedCache = e.matches));
  }
  return reducedCache;
};

export interface SpringSpec {
  type: "spring";
  stiffness: number;
  damping: number;
  mass: number;
  restDelta: number;
  restSpeed: number;
}

const spring = (stiffness: number, damping: number, mass = 1): SpringSpec => ({
  type: "spring",
  stiffness,
  damping,
  mass,
  restDelta: 0.5,
  restSpeed: 8,
});

/** Named springs. Overshoot is intentional: ζ = damping / (2·√(stiffness·mass)). */
export const SPRING = {
  /** Dealt card landing in hand. ζ≈0.55, one visible overshoot. */
  deal: spring(420, 22, 1),
  /** Card lifting on select. Quick, ζ≈0.6. */
  lift: spring(700, 32, 0.8),
  /** Card thrown to the table. Heavier, ζ≈0.5. */
  throw: spring(300, 20, 1.1),
  /** Hand re-flowing after cards leave. Calm, ζ≈0.8. */
  settle: spring(380, 31, 1),
  /** Number or tile kick on landing. Snappy, ζ≈0.35. */
  kick: spring(900, 21, 0.5),
  /** A float travelling into its number. Fast, slightly under-damped. */
  fly: spring(520, 30, 0.6),
  /** Panels (shop, run end) arriving. ζ≈0.7. */
  panel: spring(260, 24, 1.1),
} as const;

/** Named kick sizes: how hard each kind of thing lands. */
export const KICK = {
  refuse: 0.94, // a tap the game declines
  nudge: 1.04, // a card that can't be selected
  name: 1.08, // hand name, modifier tile
  number: 1.14, // any number changing
  land: 1.1, // the score after a hand that didn't win the blind
  mult: 1.15, // +mult landing
  xmult: 1.3, // ×mult landing
  total: 1.25, // chips × mult becoming the total
  won: 1.22, // the score crossing the target
  toggle: 1.2, // a switch or a credit balance
  end: 1.18, // the final run total
} as const;

/** Named offsets in px for arrivals. */
export const OFFSET = {
  arrive: 12, // a tile or source settling into place
  calc: 10, // the calc rising into place
  reroll: 24, // fresh offers dropping in
  rerollScale: 0.92,
  emberRise: 34, // ember spark spread
  emberFall: 60, // ember spark drop
  emberDrift: 10,
} as const;

/** Named cubic-béziers for the few tweened values. */
export const EASE = {
  /** Counting: builds, runs, settles. Every digit place visibly rolls. */
  count: [0.65, 0, 0.35, 1] as const,
  /** Fall-away for discards and swept cards: accelerates under gravity. */
  fall: [0.55, 0, 1, 0.45] as const,
  /** Heat glow cooling. */
  heat: [0.2, 0.9, 0.2, 1] as const,
  /** Kick wind-up. */
  snap: [0.3, 0, 0.2, 1] as const,
};

/** Durations in seconds. */
export const DUR = {
  stagger: 0.045, // between dealt or thrown cards
  land: 0.24, // throw → first scoring beat (first overshoot, not rest)
  flip: 0.09, // delay before a dealt card turns face up mid-flight
  turn: 0.22, // the turn itself (card flip)
  absorb: 0.12, // a float shrinking into its number
  scoreStep: 0.34, // one scoring step (card or modifier)
  scoreStepMin: 0.14, // floor when a hand has many steps
  collapse: 0.28, // chips × mult → total
  handoff: 0.16, // total's kick → count starts
  count: 0.9, // total counting into the blind score
  won: 0.7, // dwell on a won blind before the shop arrives
  fall: 0.42, // discard/sweep fall
  cool: 0.35, // heat glow fading
  windup: 0.06, // kick wind-up
  ui: 0.18, // small UI state changes (press, toggle)
  pulse: 0.15, // reduced-motion opacity cue
} as const;

/** Time budget for one scoring step, so big hands don't drag. */
export const stepDuration = (steps: number) =>
  Math.max(DUR.scoreStepMin, Math.min(DUR.scoreStep, 2.6 / Math.max(1, steps)));

/** Exposes the spec to CSS as custom properties, so stylesheets never hard-code timing. */
export function motionCss(root: HTMLElement = document.documentElement) {
  const bez = (b: readonly number[]) => `cubic-bezier(${b.join(",")})`;
  for (const [k, v] of Object.entries(EASE)) root.style.setProperty(`--ease-${k}`, bez(v));
  for (const [k, v] of Object.entries(DUR)) root.style.setProperty(`--dur-${k}`, `${v}s`);
}
