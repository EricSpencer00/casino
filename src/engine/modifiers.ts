import { CardId, isFace, isRed, rank, suit } from "./cards";
import { contains, HandType } from "./hands";

/** What a modifier sees while a hand scores. */
export interface ScoreCtx {
  played: CardId[];
  scoring: CardId[];
  type: HandType;
  handsPlayedThisBlind: number; // before this hand
  handsLeft: number; // including this hand
  discardsLeft: number;
  drawPile: number;
  bucks: number;
  isBoss: boolean;
}

export interface Effect {
  chips?: number;
  mult?: number;
  xmult?: number;
  bucks?: number;
}

export interface Passive {
  hands?: number;
  discards?: number;
  handSize?: number;
  interestCap?: number;
}

export type Rarity = 1 | 2 | 3;
export const PRICE: Record<Rarity, number> = { 1: 4, 2: 6, 3: 8 };

export interface ModDef {
  id: string;
  name: string;
  /** Short rule, shown on inspect. Mechanics only. */
  rule: string;
  rarity: Rarity;
  card?: (c: CardId, x: ScoreCtx, n: number) => Effect | null;
  hand?: (x: ScoreCtx, n: number) => Effect | null;
  passive?: Passive;
  /** Ericbucks paid when a blind is cleared. */
  payout?: number;
  /** Counter updates. n is the modifier's own counter. */
  onDiscard?: (n: number) => number;
  onBlindCleared?: (n: number, handsUsed: number) => number;
  /** Ericbucks per discard action. */
  discardBucks?: number;
  /** Special scoring flags. */
  kicker?: boolean;
  rebuy?: boolean;
}

const ranksOf = (cs: CardId[]) => cs.map(rank);
function longestRun(cs: CardId[]): number {
  const r = [...new Set(ranksOf(cs))].sort((a, b) => a - b);
  if (r.includes(14)) r.unshift(1);
  let best = r.length ? 1 : 0;
  let cur = 1;
  for (let i = 1; i < r.length; i++) {
    cur = r[i] === r[i - 1] + 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
  }
  return best;
}
const odd = (c: CardId) => [14, 3, 5, 7, 9].includes(rank(c));

export const MODS: ModDef[] = [
  { id: "house-money", name: "House Money", rule: "+4 mult", rarity: 1, hand: () => ({ mult: 4 }) },
  { id: "felt-burn", name: "Felt Burn", rule: "+40 chips", rarity: 1, hand: () => ({ chips: 40 }) },
  { id: "red-rail", name: "Red Rail", rule: "Scoring ♥ ♦: +3 mult", rarity: 1, card: (c) => (isRed(suit(c)) ? { mult: 3 } : null) },
  { id: "black-rail", name: "Black Rail", rule: "Scoring ♠ ♣: +18 chips", rarity: 1, card: (c) => (!isRed(suit(c)) ? { chips: 18 } : null) },
  { id: "court", name: "Court", rule: "Scoring J Q K: +10 chips, +2 mult", rarity: 2, card: (c) => (isFace(c) ? { chips: 10, mult: 2 } : null) },
  { id: "lowball", name: "Lowball", rule: "Scoring 2–5: +4 mult", rarity: 1, card: (c) => (rank(c) <= 5 ? { mult: 4 } : null) },
  { id: "ace-hole", name: "Ace in the Hole", rule: "Scoring A: ×1.25 mult", rarity: 2, card: (c) => (rank(c) === 14 ? { xmult: 1.25 } : null) },
  { id: "sevens-out", name: "Sevens Out", rule: "Scoring 7: ×1.3 mult", rarity: 2, card: (c) => (rank(c) === 7 ? { xmult: 1.3 } : null) },
  { id: "parity", name: "Parity", rule: "Scoring odd: +2 mult. Even: +12 chips", rarity: 1, card: (c) => (odd(c) ? { mult: 2 } : { chips: 12 }) },
  { id: "tip-jar", name: "Tip Jar", rule: "Scoring 7 or A: +1 ericbuck", rarity: 1, card: (c) => ([7, 14].includes(rank(c)) ? { bucks: 1 } : null) },
  { id: "doubles", name: "Doubles", rule: "Any pair: +30 chips, +3 mult", rarity: 1, hand: (x) => (contains(x.type, "pair") ? { chips: 30, mult: 3 } : null) },
  { id: "triple-lock", name: "Triple Lock", rule: "Any three of a kind: +20 chips, +8 mult", rarity: 2, hand: (x) => (contains(x.type, "trips") ? { chips: 20, mult: 8 } : null) },
  { id: "runway", name: "Runway", rule: "Straight: +70 chips", rarity: 2, hand: (x) => (x.type === "straight" || x.type === "straightflush" ? { chips: 70 } : null) },
  { id: "suited-up", name: "Suited Up", rule: "Flush: ×1.6 mult", rarity: 2, hand: (x) => (x.type === "flush" || x.type === "straightflush" ? { xmult: 1.6 } : null) },
  { id: "full-boat", name: "Full Boat", rule: "Full house: +15 mult", rarity: 2, hand: (x) => (x.type === "fullhouse" ? { mult: 15 } : null) },
  { id: "four-bells", name: "Four Bells", rule: "Four of a kind: ×2.5 mult", rarity: 3, hand: (x) => (x.type === "quads" ? { xmult: 2.5 } : null) },
  { id: "high-roller", name: "High Roller", rule: "Play 5 cards: ×1.4 mult", rarity: 3, hand: (x) => (x.played.length === 5 ? { xmult: 1.4 } : null) },
  { id: "short-stack", name: "Short Stack", rule: "Play 3 or fewer: +12 mult", rarity: 1, hand: (x) => (x.played.length <= 3 ? { mult: 12 } : null) },
  { id: "spread", name: "Spread", rule: "+4 mult per suit scoring", rarity: 1, hand: (x) => ({ mult: 4 * new Set(x.scoring.map(suit)).size }) },
  { id: "full-spectrum", name: "Full Spectrum", rule: "All four suits played: ×1.8 mult", rarity: 3, hand: (x) => (new Set(x.played.map(suit)).size === 4 ? { xmult: 1.8 } : null) },
  { id: "ladder", name: "Ladder", rule: "+3 mult per card in longest run played", rarity: 2, hand: (x) => ({ mult: 3 * longestRun(x.played) }) },
  { id: "heat-lamp", name: "Heat Lamp", rule: "×0.15 mult per ♥ ♦ played", rarity: 2, hand: (x) => ({ xmult: 1 + 0.15 * x.played.filter((c) => isRed(suit(c))).length }) },
  { id: "kicker", name: "Kicker", rule: "Unscored played cards add chips", rarity: 2, kicker: true },
  { id: "rebuy", name: "Rebuy", rule: "Lowest scoring card scores twice", rarity: 3, rebuy: true },
  { id: "opening-bet", name: "Opening Bet", rule: "First hand of a blind: +20 mult", rarity: 2, hand: (x) => (x.handsPlayedThisBlind === 0 ? { mult: 20 } : null) },
  { id: "last-call", name: "Last Call", rule: "Last hand of a blind: ×2 mult", rarity: 2, hand: (x) => (x.handsLeft === 1 ? { xmult: 2 } : null) },
  { id: "empty-shoe", name: "Empty Shoe", rule: "+3 mult per hand already played this blind", rarity: 1, hand: (x) => ({ mult: 3 * x.handsPlayedThisBlind }) },
  { id: "slow-burn", name: "Slow Burn", rule: "+2 chips per card left in the shoe", rarity: 1, hand: (x) => ({ chips: 2 * x.drawPile }) },
  { id: "tight-table", name: "Tight Table", rule: "×0.1 mult per discard left", rarity: 2, hand: (x) => ({ xmult: 1 + 0.1 * x.discardsLeft }) },
  { id: "cold-streak", name: "Cold Streak", rule: "+1 mult per discard made since bought", rarity: 2, hand: (_x, n) => ({ mult: n }), onDiscard: (n) => n + 1 },
  { id: "hot-hand", name: "Hot Hand", rule: "×0.25 mult per blind cleared in one hand", rarity: 3, hand: (_x, n) => ({ xmult: 1 + 0.25 * n }), onBlindCleared: (n, used) => (used === 1 ? n + 1 : n) },
  { id: "night-shift", name: "Night Shift", rule: "Boss blind: ×1.5 mult", rarity: 2, hand: (x) => (x.isBoss ? { xmult: 1.5 } : null) },
  { id: "tall-stack", name: "Tall Stack", rule: "+1 mult per 4 ericbucks held", rarity: 2, hand: (x) => ({ mult: Math.floor(Math.max(0, x.bucks) / 4) }) },
  { id: "bankroll", name: "Bankroll", rule: "+3 chips per ericbuck held", rarity: 1, hand: (x) => ({ chips: 3 * Math.max(0, x.bucks) }) },
  { id: "pit-boss", name: "Pit Boss", rule: "+1 hand per blind", rarity: 3, passive: { hands: 1 } },
  { id: "dealers-tell", name: "Dealer's Tell", rule: "+1 discard per blind", rarity: 2, passive: { discards: 1 } },
  { id: "wide-grip", name: "Wide Grip", rule: "+1 card in hand", rarity: 3, passive: { handSize: 1 } },
  { id: "comped", name: "Comped", rule: "+3 ericbucks per blind cleared", rarity: 1, payout: 3 },
  { id: "vault", name: "Vault", rule: "Interest cap +5", rarity: 2, passive: { interestCap: 5 } },
  { id: "muck-money", name: "Muck Money", rule: "+1 ericbuck per discard", rarity: 1, discardBucks: 1 },
];

export const MOD_BY_ID = new Map(MODS.map((m) => [m.id, m]));
export const modDef = (id: string): ModDef => {
  const m = MOD_BY_ID.get(id);
  if (!m) throw new Error("unknown modifier " + id);
  return m;
};
export const modPrice = (id: string) => PRICE[modDef(id).rarity];
export const sellPrice = (id: string) => Math.floor(modPrice(id) / 2);
