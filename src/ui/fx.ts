// Animation helpers. Every call names a curve from the motion spec.
//
// Transforms animate as one `transform` string so Motion can hand springs to WAAPI
// (compositor thread) instead of writing x/y/rotate/scale from JS every frame.
//
// Reduced motion removes movement, never time or meaning: springs become instant sets,
// dwell stays, numbers step visibly, and every change gets an opacity pulse.
import { animate } from "motion";
import { DUR, EASE, reduced, SPRING, SpringSpec } from "../design/motion";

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

/** Set transform immediately, cancelling anything in flight. */
export function set(el: HTMLElement, p: Props) {
  for (const a of el.getAnimations()) a.cancel();
  el.style.transform = css(target(el, p));
}

/** Move on a named spring. Resolves at rest; sequences pace themselves with wait(), not this. */
export function move(el: HTMLElement, p: Props, spring: SpringSpec, delay = 0): Promise<void> {
  if (reduced()) {
    set(el, p);
    return Promise.resolve();
  }
  const to = css(target(el, p));
  return animate(el, { transform: to }, { ...spring, delay }).then(() => {
    el.style.transform = to;
  });
}

/** Tween under gravity: discarded and swept cards. */
export function fall(el: HTMLElement, p: Props, delay = 0): Promise<void> {
  if (reduced()) {
    set(el, p);
    return Promise.resolve();
  }
  const to = css(target(el, p));
  return animate(el, { transform: to }, { duration: DUR.fall, ease: [...EASE.fall], delay } as any).then(() => {
    el.style.transform = to;
  });
}

/** Opacity pulse: the reduced-motion cue that a number changed. */
export function pulse(el: HTMLElement) {
  if (el.classList.contains("hot")) return; // turning red is the cue; never fade red through pink
  animate(el, { opacity: [0.35, 1] }, { duration: DUR.pulse });
}

/** A kick: the element jumps and settles back. Numbers landing, tiles firing. */
export async function kick(el: HTMLElement, amount = 1.14): Promise<void> {
  if (reduced()) return pulse(el);
  const base = pose.get(el); // posed elements (cards, tiles) kick around their pose
  const at = (k: number) => (base ? css({ ...base, scale: base.scale * k }) : `scale(${k})`);
  // Explicit keyframe pairs with identical function lists: Motion never has to blend a matrix.
  await animate(el, { transform: [at(1), at(amount)] }, { duration: DUR.windup, ease: [...EASE.snap] } as any);
  await animate(el, { transform: [at(amount), at(1)] }, SPRING.kick);
  el.style.transform = at(1);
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
export async function fly(layer: HTMLElement, key: string, from: Pt, dock: () => Pt, ceiling: number, text: string, hot: boolean, side: -1 | 1, budget: number) {
  const prev = inFlight.get(key);
  if (prev) absorb(prev, 0);
  const f = document.createElement("div");
  f.className = "float" + (hot ? " heat" : "");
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
  const leg = (budget * FLIGHT) / 2;
  const w = f.offsetWidth;
  const h = f.offsetHeight;
  set(f, { ...from, scale: 0.7 });
  const d0 = dock();
  await glide(f, { x: d0.x + side * (LANE.dx + w / 2), y: ceiling - h / 2 - LANE.gap, scale: 1 }, leg);
  if (!f.isConnected || inFlight.get(key) !== f) return done();
  const d = dock();
  await glide(f, { x: d.x + side * (w / 2 + LANE.gap), y: d.y, scale: 1.05 }, leg);
  done();
  absorb(f, side * (w / 4)); // shrinks toward its own outer edge, away from the digits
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
function absorb(f: HTMLElement, dx: number) {
  if (!f.isConnected || f.dataset.absorbing) return;
  f.dataset.absorbing = "1";
  const t = pose.get(f) ?? ID;
  const end = target(f, { x: t.x + dx, scale: 0.4 });
  for (const a of f.getAnimations()) a.cancel();
  animate(f, { opacity: [1, 0], transform: [css(t), css(end)] }, { duration: DUR.absorb, ease: [...EASE.snap] } as any).then(() => f.remove());
}

/** Tween to a pose without overshoot: for collapses that must stop exactly at zero. */
export function tween(el: HTMLElement, p: Props, duration: number): Promise<void> {
  if (reduced()) {
    set(el, p);
    return Promise.resolve();
  }
  const to = css(target(el, p));
  return animate(el, { transform: to }, { duration, ease: [...EASE.snap] } as any).then(() => {
    el.style.transform = to;
  });
}
