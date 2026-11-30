// Animation helpers. Every call names a curve from the motion spec.
//
// Transforms animate as one `transform` string so Motion can hand springs to WAAPI
// (compositor thread) instead of writing x/y/rotate/scale from JS every frame.
//
// Reduced motion removes movement, never time or meaning: springs become instant sets,
// dwell stays, numbers step visibly, and every change gets an opacity pulse.
import { animate } from "motion";
import { DUR, EASE, KICK, OFFSET, reduced, SPRING, SpringSpec } from "../design/motion";

export type Props = { x?: number; y?: number; rotate?: number; scale?: number };
type T = Required<Props>;

const pose = new WeakMap<HTMLElement, T>();
const ID: T = { x: 0, y: 0, rotate: 0, scale: 1 };
const css = (t: T) => `translate3d(${t.x}px, ${t.y}px, 0) rotate(${t.rotate}deg) scale(${t.scale})`;
const target = (el: HTMLElement, p: Props): T => {
  const t = { ...(pose.get(el) ?? ID), ...p };
  pose.set(el, t);
  return t;
};

/** Each new set/move/fall on an element bumps its generation; a superseded one never writes back. */
const gen = new WeakMap<HTMLElement, number>();
const bump = (el: HTMLElement) => {
  const g = (gen.get(el) ?? 0) + 1;
  gen.set(el, g);
  return g;
};

/** The element's on-screen pose right now (mid-animation included), from its computed matrix. */
function live(el: HTMLElement): string | null {
  if (!el.getAnimations().length) return null;
  const m = getComputedStyle(el).transform;
  if (!m || m === "none") return null;
  const v = m.match(/matrix\(([^)]+)\)/)?.[1].split(",").map(Number);
  if (!v || v.length !== 6) return null;
  const [a, b, , , e, f] = v;
  return css({ x: e, y: f, rotate: (Math.atan2(b, a) * 180) / Math.PI, scale: Math.hypot(a, b) });
}

/** The element's current transform animation: Motion's controls plus a settle that always fires. */
const running = new WeakMap<HTMLElement, { cancel: () => void }>();

/**
 * Run one transform animation on an element. Every promise this returns SETTLES: on finish, or
 * when a newer set/move/fall/kick supersedes it (Motion's own cancel() never settles its promise,
 * and a sequence awaiting it would hang). Only the newest animation writes its end pose back.
 */
function drive(el: HTMLElement, frames: [string, string], opts: object, writeBack: string | null): Promise<void> {
  running.get(el)?.cancel();
  const g = bump(el);
  return new Promise<void>((resolve) => {
    const ctl = animate(el, { transform: frames }, opts as any);
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      if (running.get(el) === handle) running.delete(el);
      resolve();
    };
    const handle = {
      cancel: () => {
        ctl.cancel();
        settle();
      },
    };
    running.set(el, handle);
    ctl.then(() => {
      if (writeBack !== null && gen.get(el) === g) el.style.transform = writeBack;
      settle();
    });
  });
}

/** Set transform immediately, cancelling anything in flight (its awaiters resume). */
export function set(el: HTMLElement, p: Props) {
  running.get(el)?.cancel();
  bump(el);
  for (const a of el.getAnimations()) a.cancel();
  el.style.transform = css(target(el, p));
}

/** Move on a named spring. Resolves at rest, or when superseded. */
export function move(el: HTMLElement, p: Props, spring: SpringSpec, delay = 0, from?: string | null): Promise<void> {
  if (reduced()) {
    set(el, p);
    return Promise.resolve();
  }
  // Explicit from-keyframe in the same function list: Motion never has to blend a matrix.
  const f = from ?? live(el) ?? css(pose.get(el) ?? ID);
  const to = css(target(el, p));
  return drive(el, [f, to], { ...spring, delay }, to);
}

/**
 * Move many elements at once: every live pose is read first, then every animation starts, so a
 * hand re-layout costs one style pass, not one per card.
 */
export function moveAll(list: [HTMLElement, Props, SpringSpec, number?][]): Promise<void>[] {
  const froms = list.map(([el]) => (reduced() ? null : live(el)));
  return list.map(([el, p, spring, delay], i) => move(el, p, spring, delay ?? 0, froms[i]));
}

/**
 * Move, then move again: the second leg runs only if nothing newer has taken the element over
 * (a resize, a retrigger). Used for the scoring card's rise-and-settle.
 */
export async function moveThen(el: HTMLElement, a: Props, sa: SpringSpec, b: Props, sb: SpringSpec): Promise<void> {
  const p = move(el, a, sa);
  const g = gen.get(el); // generation of this first leg
  await p;
  if (gen.get(el) !== g) return; // superseded: a newer move or set owns the element now
  await move(el, b, sb);
}

/** Tween under gravity: discarded and swept cards. */
export function fall(el: HTMLElement, p: Props, delay = 0): Promise<void> {
  if (reduced()) {
    set(el, p);
    return Promise.resolve();
  }
  const from = live(el) ?? css(pose.get(el) ?? ID);
  const to = css(target(el, p));
  return drive(el, [from, to], { duration: DUR.fall, ease: [...EASE.fall], delay }, to);
}

/** Opacity pulse: the reduced-motion cue that a number changed. */
export function pulse(el: HTMLElement) {
  if (el.closest(".hot, .heat, .won, .met")) return; // turning red is the cue; never fade red through pink, however red arrived
  animate(el, { opacity: [0.35, 1] }, { duration: DUR.pulse });
}

/** A kick: the element jumps and settles back. Numbers landing, tiles firing. */
export async function kick(el: HTMLElement, amount: number = KICK.number): Promise<void> {
  if (reduced()) return pulse(el);
  // Posed elements (cards, tiles) kick around their pose, starting from where they are right now.
  const base = pose.get(el);
  const at = (k: number) => (base ? css({ ...base, scale: base.scale * k }) : `scale(${k})`);
  const now = live(el) ?? at(1);
  const g0 = (gen.get(el) ?? 0) + 1;
  await drive(el, [now, at(amount)], { duration: DUR.windup, ease: [...EASE.snap] }, null);
  if (gen.get(el) !== g0) return; // superseded mid-wind-up
  await drive(el, [at(amount), at(1)], SPRING.kick, at(1));
}

/**
 * Count a number. Normal motion: eased per frame. Reduced motion: COUNT_STEPS visible steps
 * across the same duration, each with a pulse, so the count still reads as a count.
 */
export const COUNT_STEPS = 7;
export function count(from: number, to: number, onUpdate: (v: number) => void, duration: number = DUR.count, pulseEl?: HTMLElement): Promise<void> {
  if (from === to) {
    onUpdate(to);
    return Promise.resolve();
  }
  if (reduced()) {
    return (async () => {
      for (let i = 1; i <= COUNT_STEPS; i++) {
        onUpdate(from + ((to - from) * i) / COUNT_STEPS);
        if (pulseEl && i === 1) pulse(pulseEl); // one cue, not a strobe
        await wait(duration / COUNT_STEPS);
      }
    })();
  }
  return animate(from, to, { duration, ease: [...EASE.count], onUpdate } as any).then(() => undefined);
}

const heatTimers = new WeakMap<Element, number>();
/** Heat: red now; cool after `hold` seconds if given, else until cool(). One timer per element. */
export function heat(el: Element, hold?: number) {
  clearTimeout(heatTimers.get(el));
  el.classList.add("hot");
  if (hold !== undefined) heatTimers.set(el, window.setTimeout(() => el.classList.remove("hot"), hold * 1000));
}
export function cool(el: Element) {
  clearTimeout(heatTimers.get(el));
  el.classList.remove("hot");
}

/** The box of an element's glyphs (not its padded box), relative to `root`. */
export function glyphBox(el: HTMLElement, root: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const g = range.getBoundingClientRect();
  const r = root.getBoundingClientRect();
  return { x: g.left - r.left, y: g.top - r.top, w: g.width, h: g.height };
}

/** Headroom for a number's landing kick when docking a float beside it. */
export const KICK_ROOM = 1.3;

/**
 * The dock beside a number, on `side`, for a float that will change it to `next`: the edge the
 * number will have after it lands, kick included. Digits are tabular: growth is Δlength × 1ch.
 * One function for every screen, so no dock ever lags its number.
 */
export const dockEdge = (el: HTMLElement, root: HTMLElement, side: -1 | 1, next: string) => (): Pt => {
  const b = glyphBox(el, root);
  const cur = el.textContent ?? "";
  const ch = cur.length ? b.w / cur.length : 0;
  const grow = Math.max(0, next.length - cur.length) * ch + b.w * (KICK_ROOM - 1);
  return { x: side < 0 ? b.x - grow : b.x + b.w + grow, y: b.y + b.h / 2 };
};

/** Dwell. Kept under reduced motion: time carries the sequence, not movement. */
export const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));

const inFlight = new Map<string, HTMLElement>();
/** Lane offsets for floats, in px: beside and above the destination number. */
export const LANE = { dx: 40, gap: 8, clear: 16 };
/**
 * A number that leaves its source and is absorbed by its destination ("+11" into chips, "×1.5"
 * into mult, "+3" into the purse).
 *
 * Route: rise to a lane point above `ceiling` and beside the dock, then drop to the dock from
 * that side, so a float never moves at digit height or across another number. The dock is
 * re-measured before the final leg, so a number that grew meanwhile is never landed on.
 * Resolves on arrival so the destination changes on the same frame; the float is then absorbed
 * (slides into the number's edge, shrinks, fades over DUR.absorb). A newer flight to the same
 * key replaces an older one still in the air.
 */
export type Pt = { x: number; y: number };
export async function fly(layer: HTMLElement, key: string, from: Pt, dock: () => Pt, ceiling: number, text: string, hot: boolean, side: -1 | 1, budget: number, under = false) {
  const prev = inFlight.get(key);
  if (prev) absorb(prev, 0, DUR.scoreStepMin * (1 - FLIGHT));
  const f = document.createElement("div");
  f.className = "float" + (hot ? " heat" : "") + (side < 0 ? " l" : " r"); // shrinks toward the number's side
  f.innerHTML = `<span>${text}</span>`;
  layer.appendChild(f);
  inFlight.set(key, f);
  const done = () => {
    if (inFlight.get(key) === f) inFlight.delete(key);
  };
  if (reduced()) {
    set(f, from);
    pulse(f);
    await wait(Math.min(budget, DUR.scoreStepMin));
    f.remove();
    done();
    return;
  }
  // Both legs are timed to land inside the step that launched them (FLIGHT of the step budget),
  // so a number changes while its source is still hot. Decelerating ease: arrival is the rest.
  // `under`: the source sits beneath the destination (shop payouts), so the first leg runs level
  // until the float is clear of the destination's side, then it rises.
  const legs = under ? 2 : 3;
  const leg = (budget * FLIGHT) / legs;
  // Size without layout: floats are one tabular line at --t-hand.
  const em = parseFloat(getComputedStyle(f.firstElementChild as Element).fontSize) || 20; // style, not layout
  const w = text.length * em * 0.6;
  const h = em;
  set(f, { ...from, scale: 0.7 });
  const d0 = dock();
  if (under) {
    // Level until clear of the destination, then straight up into the dock: nothing above to avoid.
    await glide(f, { x: d0.x + side * (LANE.dx + w / 2), y: from.y, scale: 1 }, leg);
    if (!f.isConnected || inFlight.get(key) !== f) return done();
  } else {
    // Up first, then across above the hand name: no leg crosses the × or the other number.
    const top = ceiling - h / 2;
    await glide(f, { x: from.x, y: top, scale: 1 }, leg);
    if (!f.isConnected || inFlight.get(key) !== f) return done();
    await glide(f, { x: d0.x + side * (LANE.dx + w / 2), y: top, scale: 1 }, leg);
    if (!f.isConnected || inFlight.get(key) !== f) return done();
  }
  const d = dock();
  await glide(f, { x: d.x + side * (w / 2 + LANE.gap), y: d.y, scale: 1.05 }, leg);
  done();
  absorb(f, 0, Math.min(DUR.absorb, budget * (1 - FLIGHT))); // done before the next float to this dock lands
}

/** Fraction of a scoring step a float may spend in the air. */
export const FLIGHT = 0.85;

function glide(el: HTMLElement, p: Props, duration: number): Promise<void> {
  const to = css(target(el, p));
  // Raced against its own duration: a glide cancelled by absorb() must still resolve.
  return Promise.race([animate(el, { transform: to }, { duration, ease: [...EASE.heat] } as any).then(() => undefined), wait(duration + 0.05)]).then(() => {
    if (!el.dataset.absorbing) el.style.transform = to;
  });
}

/** A float is absorbed by its number: slides into the edge, shrinks, fades. Never pops. */
function absorb(f: HTMLElement, dx: number, duration: number = DUR.absorb) {
  if (!f.isConnected || f.dataset.absorbing) return;
  f.dataset.absorbing = "1";
  const t = pose.get(f) ?? ID;
  for (const a of f.getAnimations()) a.cancel();
  if (dx) f.style.transform = css(target(f, { x: t.x + dx }));
  // The label shrinks toward the number's side (transform-origin per side in CSS) and fades.
  const span = f.firstElementChild as HTMLElement;
  // Red is absorbed by scale alone (fading red would pass through pink); ink may also fade.
  const red = f.classList.contains("heat");
  if (!red) animate(f, { opacity: [1, 0] }, { duration, ease: [...EASE.snap] } as any);
  animate(span, { transform: ["translate(-50%, -50%) scale(1)", `translate(-50%, -50%) scale(${red ? 0 : 0.4})`] }, { duration, ease: [...EASE.snap] } as any).then(() => f.remove());
}

/** Tween to a pose without overshoot: for collapses that must stop exactly at zero. */
export function tween(el: HTMLElement, p: Props, duration: number): Promise<void> {
  if (reduced()) {
    set(el, p);
    return Promise.resolve();
  }
  const from = live(el) ?? css(pose.get(el) ?? ID);
  const to = css(target(el, p));
  return drive(el, [from, to], { duration, ease: [...EASE.snap] }, to);
}

/**
 * Scoring-animation collectibles. Cosmetic only: they decorate a card that is already scoring.
 * Ember: ink sparks thrown from the card's lower edge, pulled down by gravity. Ink: a ring
 * that spreads and thins. Both in ink: red belongs to the scoring itself, never to decoration.
 * Nothing under reduced motion.
 */
export function burst(layer: HTMLElement, kind: string, at: Pt) {
  if (reduced() || (kind !== "ember" && kind !== "ink")) return;
  if (kind === "ink") {
    const r = document.createElement("i");
    r.className = "burst ink";
    layer.appendChild(r);
    set(r, { ...at, scale: 0.3 });
    animate(r, { opacity: [1, 0], transform: [css(target(r, { scale: 0.3 })), css(target(r, { scale: 1.6 }))] }, { duration: DUR.cool, ease: [...EASE.heat] } as any).then(() => r.remove());
    return;
  }
  for (let k = 0; k < EMBERS; k++) {
    const e = document.createElement("i");
    e.className = "burst ember";
    layer.appendChild(e);
    set(e, at);
    const a = -Math.PI / 2 + ((k - (EMBERS - 1) / 2) / EMBERS) * Math.PI * 0.9;
    // Sparks leave the card's lower edge and fall away below it: never across the float lane.
    const peak = { x: at.x + Math.cos(a) * OFFSET.emberRise, y: at.y - Math.abs(Math.sin(a)) * OFFSET.emberRise * 0.4 };
    move(e, peak, SPRING.kick).then(() => fall(e, { x: peak.x + Math.cos(a) * OFFSET.emberDrift, y: peak.y + OFFSET.emberFall, scale: 0.4 })).then(() => e.remove());
  }
}
const EMBERS = 6;

/**
 * Turn a card face up or face down. The 3D flip exists only while turning; at rest a card is
 * one flat layer (no backface or preserve-3d compositing). Instant under reduced motion.
 */
export function turn(el: HTMLElement, down: boolean) {
  if (el.classList.contains("down") === down) return;
  if (reduced()) {
    el.classList.toggle("down", down);
    return;
  }
  el.classList.add("turning");
  requestAnimationFrame(() => {
    el.classList.toggle("down", down);
    setTimeout(() => el.classList.remove("turning"), DUR.turn * 1000);
  });
}
