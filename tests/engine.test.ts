import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  Action, BASE, botAction, cardChips, DECK_SIZE, evaluate, FULL_DECK, HAND_TYPES, legal, MODS, newRun, rank, replay,
  Rng, RunState, score, step, stream, suit, BossId,
} from "../src/engine";

const seedArb = fc.string({ minLength: 1, maxLength: 24 });
const handArb = fc.uniqueArray(fc.integer({ min: 0, max: 51 }), { minLength: 1, maxLength: 5 });
const modsArb = fc.uniqueArray(fc.constantFrom(...MODS.map((m) => m.id)), { maxLength: 5 }).map((ids) => ids.map((id) => ({ id, n: 0 })));

/** Every card in a blind is in exactly one place. */
function cardsAccounted(s: RunState) {
  if (s.phase !== "blind" && s.phase !== "lost") return;
  const all = [...s.draw, ...s.hand, ...s.discarded, ...s.played];
  expect(all.length).toBe(DECK_SIZE);
  expect(new Set(all).size).toBe(DECK_SIZE);
}

/** A random legal action, or null if none. */
function randomAction(s: RunState, r: Rng): Action | null {
  const opts: Action[] = [];
  if (s.phase === "blind" && r.int(3) > 0) return botAction(s);
  if (s.phase === "blind") {
    const pick = (k: number) => r.shuffle(s.hand).slice(0, k);
    const k = 1 + r.int(Math.min(5, s.hand.length));
    opts.push({ t: "play", cards: pick(s.boss === "five-only" ? Math.min(5, s.hand.length) : k) });
    if (s.discardsLeft > 0) opts.push({ t: "discard", cards: pick(k) });
  }
  if (s.phase === "shop") {
    s.shop.offers.forEach((_, slot) => opts.push({ t: "buy", slot }));
    s.mods.forEach((_, index) => opts.push({ t: "sell", index }));
    opts.push({ t: "reroll" }, { t: "next" }, { t: "next" }, { t: "next" });
  }
  if (s.mods.length > 1) opts.push({ t: "move", index: 0, to: s.mods.length - 1 });
  const legalOpts = opts.filter((a) => legal(s, a));
  return legalOpts.length ? legalOpts[r.int(legalOpts.length)] : null;
}

function randomRun(seed: string, hard: boolean, walk: number, maxSteps = 400) {
  const r = stream("walk", walk);
  let s = newRun(seed, hard);
  const log: Action[] = [];
  const states = [s];
  for (let i = 0; i < maxSteps && (s.phase === "blind" || s.phase === "shop"); i++) {
    const a = randomAction(s, r);
    if (!a) break;
    s = step(s, a);
    log.push(a);
    states.push(s);
  }
  return { s, log, states };
}

describe("rng", () => {
  it("is deterministic per seed and path", () =>
    fc.assert(fc.property(seedArb, fc.integer(), (seed, k) => {
      const a = stream(seed, k);
      const b = stream(seed, k);
      for (let i = 0; i < 16; i++) expect(a.next()).toBe(b.next());
    })));
  it("int(n) stays in range", () =>
    fc.assert(fc.property(seedArb, fc.integer({ min: 1, max: 10_000 }), (seed, n) => {
      const r = stream(seed);
      for (let i = 0; i < 50; i++) {
        const x = r.int(n);
        expect(x >= 0 && x < n && Number.isInteger(x)).toBe(true);
      }
    })));
  it("shuffle is a permutation", () =>
    fc.assert(fc.property(seedArb, (seed) => {
      const d = stream(seed).shuffle(FULL_DECK);
      expect([...d].sort((a, b) => a - b)).toEqual([...FULL_DECK]);
    })));
});

describe("hand evaluation", () => {
  it("scoring cards are a non-empty subset of played", () =>
    fc.assert(fc.property(handArb, (h) => {
      const ev = evaluate(h);
      expect(ev.scoring.length).toBeGreaterThan(0);
      for (const c of ev.scoring) expect(h).toContain(c);
      expect(HAND_TYPES).toContain(ev.type);
    })));
  it("is order independent", () =>
    fc.assert(fc.property(handArb, (h) => {
      expect(evaluate(h).type).toBe(evaluate([...h].reverse()).type);
    })));
  it("knows the classics", () => {
    const c = (r: number, s: number) => s * 13 + (r - 2);
    expect(evaluate([c(14, 0), c(13, 0), c(12, 0), c(11, 0), c(10, 0)]).type).toBe("straightflush");
    expect(evaluate([c(14, 0), c(2, 1), c(3, 0), c(4, 0), c(5, 0)]).type).toBe("straight");
    expect(evaluate([c(9, 0), c(9, 1), c(9, 2), c(4, 0), c(4, 1)]).type).toBe("fullhouse");
    expect(evaluate([c(9, 0), c(9, 1), c(4, 2), c(4, 0), c(7, 1)]).type).toBe("twopair");
    expect(evaluate([c(2, 3), c(7, 3), c(9, 3), c(4, 3), c(12, 3)]).type).toBe("flush");
    expect(evaluate([c(9, 0), c(9, 1), c(9, 2), c(9, 3)]).type).toBe("quads");
    expect(evaluate([c(9, 0)]).type).toBe("high");
  });
});

describe("scoring", () => {
  const base = { boss: null, handsPlayedThisBlind: 0, handsLeft: 4, discardsLeft: 3, drawPile: 30, bucks: 5, typesPlayed: [] };
  it("with no modifiers, score = (base chips + scoring card chips) × base mult", () =>
    fc.assert(fc.property(handArb, (played) => {
      const r = score({ ...base, played, mods: [] });
      const b = BASE[r.type];
      expect(r.total).toBe((b.chips + r.scoring.reduce((a, c) => a + cardChips(c), 0)) * b.mult);
    })));
  it("steps chain: each step's totals follow from the previous", () =>
    fc.assert(fc.property(handArb, modsArb, (played, mods) => {
      const r = score({ ...base, played, mods });
      let chips = 0;
      let mult = 0;
      for (const st of r.steps) {
        chips += st.dChips;
        mult = Math.round((mult + st.dMult) * st.xMult * 100) / 100;
        expect(st.chips).toBe(chips);
        expect(st.mult).toBeCloseTo(mult, 6);
      }
      expect(r.total).toBe(Math.floor(r.chips * r.mult));
    })));
  it("score is non-negative and finite", () =>
    fc.assert(fc.property(handArb, modsArb, fc.integer({ min: 0, max: 200 }), (played, mods, bucks) => {
      const r = score({ ...base, played, mods, bucks });
      expect(Number.isFinite(r.total) && r.total >= 0).toBe(true);
    })));
  it("adding +mult modifiers never lowers the score", () =>
    fc.assert(fc.property(handArb, (played) => {
      const a = score({ ...base, played, mods: [] }).total;
      const b = score({ ...base, played, mods: [{ id: "house-money", n: 0 }] }).total;
      expect(b).toBeGreaterThanOrEqual(a);
    })));
  it("muted suits never score", () =>
    fc.assert(fc.property(handArb, fc.integer({ min: 0, max: 3 }), (played, s) => {
      const r = score({ ...base, played, mods: [], boss: `mute-${s}` as BossId });
      for (const c of r.scoring) expect(suit(c)).not.toBe(s);
    })));
});

describe("runs", () => {
  it("random walks reach shops and later antes", () => {
    let shops = 0, ante3 = 0;
    for (let w = 0; w < 30; w++) for (const s of randomRun("depth", false, w, 400).states) {
      if (s.phase === "shop") shops++;
      if (s.ante >= 3) ante3++;
    }
    expect(shops).toBeGreaterThan(30);
    expect(ante3).toBeGreaterThan(0);
  });
  it("deck integrity: no card duplicated or lost through any legal sequence", () =>
    fc.assert(
      fc.property(seedArb, fc.boolean(), fc.integer(), (seed, hard, walk) => {
        const { states } = randomRun(seed, hard, walk, 150);
        states.forEach(cardsAccounted);
      }),
      { numRuns: 60 },
    ));
  it("seed determinism: same seed and actions give the same run", () =>
    fc.assert(
      fc.property(seedArb, fc.boolean(), fc.integer(), (seed, hard, walk) => {
        const { s, log } = randomRun(seed, hard, walk, 150);
        expect(replay(seed, hard, log)).toEqual(s);
      }),
      { numRuns: 40 },
    ));
  it("the deal for a blind does not depend on shop choices", () =>
    fc.assert(
      fc.property(seedArb, fc.integer(), fc.integer(), (seed, w1, w2) => {
        const a = randomRun(seed, false, w1, 300).states.filter((s) => s.phase === "blind" && s.handsPlayedThisBlind === 0 && s.discarded.length === 0);
        const b = randomRun(seed, false, w2, 300).states.filter((s) => s.phase === "blind" && s.handsPlayedThisBlind === 0 && s.discarded.length === 0);
        for (const x of a) for (const y of b)
          if (x.ante === y.ante && x.blind === y.blind && x.handSize === y.handSize) expect(x.hand).toEqual(y.hand);
      }),
      { numRuns: 30 },
    ));
  it("ericbucks never go negative and counters stay sane", () =>
    fc.assert(
      fc.property(seedArb, fc.integer(), (seed, walk) => {
        for (const s of randomRun(seed, false, walk, 200).states) {
          expect(s.bucks).toBeGreaterThanOrEqual(0);
          expect(s.handsLeft).toBeGreaterThanOrEqual(0);
          expect(s.discardsLeft).toBeGreaterThanOrEqual(0);
          expect(s.mods.length).toBeLessThanOrEqual(5);
          expect(s.ante >= 1 && s.ante <= 8).toBe(true);
        }
      }),
      { numRuns: 40 },
    ));
  it("illegal actions throw and leave state untouched", () => {
    const s = newRun("x");
    expect(() => step(s, { t: "buy", slot: 0 })).toThrow();
    expect(() => step(s, { t: "play", cards: [] })).toThrow();
    expect(() => step(s, { t: "play", cards: s.hand.slice(0, 6) })).toThrow();
    expect(() => step(s, { t: "play", cards: [s.hand[0], s.hand[0]] })).toThrow();
    expect(() => step(s, { t: "play", cards: [s.draw[0]] })).toThrow();
    expect(s).toEqual(newRun("x"));
  });
  it("the reference bot always reaches an end state", () => {
    for (let i = 0; i < 10; i++) {
      let s = newRun("bot-" + i);
      let n = 0;
      while (s.phase === "blind" || s.phase === "shop") {
        s = step(s, botAction(s));
        expect(++n).toBeLessThan(2000);
      }
      expect(["won", "lost"]).toContain(s.phase);
    }
  });
  it("there are about 40 modifiers with unique ids and names", () => {
    expect(MODS.length).toBeGreaterThanOrEqual(38);
    expect(new Set(MODS.map((m) => m.id)).size).toBe(MODS.length);
    expect(new Set(MODS.map((m) => m.name)).size).toBe(MODS.length);
  });
  void rank;
});
