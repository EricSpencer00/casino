// The run state machine. Pure: step(state, action) returns a new state or throws.
// Ericbucks live only here, inside one run (LEGAL_FIREWALL.md rule 2).

import { CardId, FULL_DECK } from "./cards";
import { HandType } from "./hands";
import { MODS, modDef, modPrice, sellPrice } from "./modifiers";
import { stream } from "./rng";
import { BOSSES, BossId, ModInst, score, ScoreResult } from "./score";

export const ANTES = 8;
export const BLINDS_PER_ANTE = 3;
export const BASE_HANDS = 4;
export const BASE_DISCARDS = 3;
export const BASE_HAND_SIZE = 8;
export const MAX_PLAY = 5;
export const MAX_MODS = 5;
export const SHOP_SLOTS = 3;
export const REROLL_BASE = 3;
export const INTEREST_CAP = 5;

const ANTE_TARGET = [200, 600, 1500, 3500, 7500, 14000, 25000, 42000];
const BLIND_SCALE = [1, 1.5, 2];
const BLIND_REWARD = [3, 4, 5];
const HARD_SCALE = 1.6;

export type Phase = "blind" | "shop" | "won" | "lost";

export type Action =
  | { t: "play"; cards: CardId[] }
  | { t: "discard"; cards: CardId[] }
  | { t: "buy"; slot: number }
  | { t: "sell"; index: number }
  | { t: "move"; index: number; to: number }
  | { t: "reroll" }
  | { t: "next" };

export interface Payout {
  blind: number;
  hands: number;
  interest: number;
  mods: number;
  total: number;
}

export interface RunState {
  seed: string;
  hard: boolean;
  phase: Phase;
  ante: number; // 1..8
  blind: number; // 0 small, 1 big, 2 boss
  boss: BossId | null; // set during a boss blind
  target: number;
  score: number; // this blind
  handsLeft: number;
  discardsLeft: number;
  handSize: number;
  draw: CardId[]; // top of shoe is index 0
  hand: CardId[];
  discarded: CardId[];
  played: CardId[];
  typesPlayed: HandType[];
  handsPlayedThisBlind: number;
  bucks: number;
  mods: ModInst[];
  shop: { offers: (string | null)[]; rerolls: number };
  last: ScoreResult | null;
  payout: Payout | null;
  stats: { total: number; best: number; cleared: number };
}

export const targetFor = (ante: number, blind: number, hard: boolean) =>
  Math.round((ANTE_TARGET[ante - 1] * BLIND_SCALE[blind] * (hard ? HARD_SCALE : 1)) / 10) * 10;

export const bossFor = (seed: string, ante: number): BossId => BOSSES[stream(seed, "boss", ante).int(BOSSES.length)];

const passiveSum = (mods: ModInst[], k: "hands" | "discards" | "handSize" | "interestCap") =>
  mods.reduce((a, m) => a + (modDef(m.id).passive?.[k] ?? 0), 0);

export const rerollCost = (s: RunState) => REROLL_BASE + s.shop.rerolls;

function drawUp(s: RunState): RunState {
  const need = Math.max(0, s.handSize - s.hand.length);
  return { ...s, hand: [...s.hand, ...s.draw.slice(0, need)], draw: s.draw.slice(need) };
}

function startBlind(s: RunState): RunState {
  const boss = s.blind === 2 ? bossFor(s.seed, s.ante) : null;
  const deck = stream(s.seed, "deck", s.ante, s.blind).shuffle(FULL_DECK);
  const next: RunState = {
    ...s,
    phase: "blind",
    boss,
    target: targetFor(s.ante, s.blind, s.hard),
    score: 0,
    handsLeft: BASE_HANDS + passiveSum(s.mods, "hands"),
    discardsLeft: boss === "one-discard" ? 1 : BASE_DISCARDS + passiveSum(s.mods, "discards"),
    handSize: BASE_HAND_SIZE + passiveSum(s.mods, "handSize") - (boss === "short-hand" ? 1 : 0),
    draw: deck,
    hand: [],
    discarded: [],
    played: [],
    typesPlayed: [],
    handsPlayedThisBlind: 0,
    last: null,
    shop: { offers: [], rerolls: 0 },
  };
  return drawUp(next);
}

function rollShop(s: RunState): (string | null)[] {
  const owned = new Set(s.mods.map((m) => m.id));
  const pool = MODS.map((m) => m.id).filter((id) => !owned.has(id));
  const rng = stream(s.seed, "shop", s.ante, s.blind, s.shop.rerolls);
  return rng.shuffle(pool).slice(0, SHOP_SLOTS);
}

export function newRun(seed: string, hard = false): RunState {
  const s: RunState = {
    seed,
    hard,
    phase: "blind",
    ante: 1,
    blind: 0,
    boss: null,
    target: 0,
    score: 0,
    handsLeft: 0,
    discardsLeft: 0,
    handSize: BASE_HAND_SIZE,
    draw: [],
    hand: [],
    discarded: [],
    played: [],
    typesPlayed: [],
    handsPlayedThisBlind: 0,
    bucks: 4,
    mods: [],
    shop: { offers: [], rerolls: 0 },
    last: null,
    payout: null,
    stats: { total: 0, best: 0, cleared: 0 },
  };
  return startBlind(s);
}

function assertCards(s: RunState, cards: CardId[], max: number) {
  if (cards.length < 1 || cards.length > max) throw new Error("select 1–" + max + " cards");
  if (new Set(cards).size !== cards.length) throw new Error("duplicate card");
  for (const c of cards) if (!s.hand.includes(c)) throw new Error("card not in hand");
}

export class IllegalAction extends Error {}

export function legal(s: RunState, a: Action): boolean {
  try {
    step(s, a);
    return true;
  } catch {
    return false;
  }
}

export function step(s: RunState, a: Action): RunState {
  try {
    return stepInner(s, a);
  } catch (e) {
    throw e instanceof IllegalAction ? e : new IllegalAction((e as Error).message);
  }
}

function stepInner(s: RunState, a: Action): RunState {
  switch (a.t) {
    case "play": {
      if (s.phase !== "blind") throw new Error("not in a blind");
      assertCards(s, a.cards, MAX_PLAY);
      if (s.boss === "five-only" && a.cards.length !== Math.min(5, s.hand.length)) throw new Error("play 5");
      const res = score({
        played: a.cards,
        mods: s.mods,
        boss: s.boss,
        handsPlayedThisBlind: s.handsPlayedThisBlind,
        handsLeft: s.handsLeft,
        discardsLeft: s.discardsLeft,
        drawPile: s.draw.length,
        bucks: s.bucks,
        typesPlayed: s.typesPlayed,
      });
      let n: RunState = {
        ...s,
        hand: s.hand.filter((c) => !a.cards.includes(c)),
        played: [...s.played, ...a.cards],
        handsLeft: s.handsLeft - 1,
        handsPlayedThisBlind: s.handsPlayedThisBlind + 1,
        typesPlayed: [...s.typesPlayed, res.type],
        score: s.score + res.total,
        bucks: s.bucks + res.bucks,
        last: res,
        payout: null,
        stats: { ...s.stats, total: s.stats.total + res.total, best: Math.max(s.stats.best, res.total) },
      };
      if (n.score >= n.target) return clearBlind(n);
      if (n.handsLeft === 0) return { ...n, phase: "lost" };
      return drawUp(n);
    }
    case "discard": {
      if (s.phase !== "blind") throw new Error("not in a blind");
      if (s.discardsLeft < 1) throw new Error("no discards");
      assertCards(s, a.cards, MAX_PLAY);
      const bucks = s.mods.reduce((b, m) => b + (modDef(m.id).discardBucks ?? 0), 0);
      const mods = s.mods.map((m) => ({ ...m, n: modDef(m.id).onDiscard?.(m.n) ?? m.n }));
      return drawUp({
        ...s,
        hand: s.hand.filter((c) => !a.cards.includes(c)),
        discarded: [...s.discarded, ...a.cards],
        discardsLeft: s.discardsLeft - 1,
        bucks: s.bucks + bucks,
        mods,
        last: null,
      });
    }
    case "buy": {
      if (s.phase !== "shop") throw new Error("shop closed");
      const id = s.shop.offers[a.slot];
      if (!id) throw new Error("empty slot");
      if (s.mods.length >= MAX_MODS) throw new Error("rack full");
      if (s.bucks < modPrice(id)) throw new Error("not enough ericbucks");
      const offers = s.shop.offers.slice();
      offers[a.slot] = null;
      return { ...s, bucks: s.bucks - modPrice(id), mods: [...s.mods, { id, n: 0 }], shop: { ...s.shop, offers } };
    }
    case "sell": {
      if (s.phase !== "shop") throw new Error("shop closed");
      const m = s.mods[a.index];
      if (!m) throw new Error("no modifier");
      return { ...s, bucks: s.bucks + sellPrice(m.id), mods: s.mods.filter((_, i) => i !== a.index) };
    }
    case "move": {
      if (s.phase !== "shop" && s.phase !== "blind") throw new Error("run over");
      if (!s.mods[a.index] || a.to < 0 || a.to >= s.mods.length || a.to === a.index) throw new Error("bad move");
      const mods = s.mods.slice();
      const [m] = mods.splice(a.index, 1);
      mods.splice(a.to, 0, m);
      return { ...s, mods };
    }
    case "reroll": {
      if (s.phase !== "shop") throw new Error("shop closed");
      const cost = rerollCost(s);
      if (s.bucks < cost) throw new Error("not enough ericbucks");
      const n = { ...s, bucks: s.bucks - cost, shop: { ...s.shop, rerolls: s.shop.rerolls + 1 } };
      return { ...n, shop: { ...n.shop, offers: rollShop(n) } };
    }
    case "next": {
      if (s.phase !== "shop") throw new Error("shop closed");
      const last = s.blind === BLINDS_PER_ANTE - 1;
      return startBlind({ ...s, ante: last ? s.ante + 1 : s.ante, blind: last ? 0 : s.blind + 1, payout: null });
    }
  }
}

function clearBlind(s: RunState): RunState {
  const cap = INTEREST_CAP + passiveSum(s.mods, "interestCap");
  const mods = s.mods.map((m) => ({ ...m, n: modDef(m.id).onBlindCleared?.(m.n, s.handsPlayedThisBlind) ?? m.n }));
  const p = {
    blind: BLIND_REWARD[s.blind],
    hands: s.handsLeft,
    interest: Math.min(cap, Math.floor(Math.max(0, s.bucks) / 5)),
    mods: s.mods.reduce((a, m) => a + (modDef(m.id).payout ?? 0), 0),
  };
  const payout: Payout = { ...p, total: p.blind + p.hands + p.interest + p.mods };
  const n: RunState = {
    ...s,
    mods,
    bucks: s.bucks + payout.total,
    payout,
    stats: { ...s.stats, cleared: s.stats.cleared + 1 },
  };
  if (s.ante === ANTES && s.blind === BLINDS_PER_ANTE - 1) return { ...n, phase: "won" };
  const shopState: RunState = { ...n, phase: "shop", shop: { offers: [], rerolls: 0 } };
  return { ...shopState, shop: { offers: rollShop(shopState), rerolls: 0 } };
}

/** Replays an action log from a seed. The basis of provable fairness and leaderboard verification. */
export function replay(seed: string, hard: boolean, actions: Action[]): RunState {
  return actions.reduce(step, newRun(seed, hard));
}

/** Leaderboard key: blinds cleared, then total score. Higher is better. */
export const rankKey = (s: RunState) => [s.stats.cleared, s.stats.total] as const;
