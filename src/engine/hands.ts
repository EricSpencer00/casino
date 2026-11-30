import { CardId, rank, suit } from "./cards";

export const HAND_TYPES = [
  "high",
  "pair",
  "twopair",
  "trips",
  "straight",
  "flush",
  "fullhouse",
  "quads",
  "straightflush",
] as const;
export type HandType = (typeof HAND_TYPES)[number];

/** Base chips and mult per hand. Our own table. */
export const BASE: Record<HandType, { chips: number; mult: number }> = {
  high: { chips: 5, mult: 1 },
  pair: { chips: 12, mult: 2 },
  twopair: { chips: 24, mult: 2 },
  trips: { chips: 36, mult: 3 },
  straight: { chips: 40, mult: 4 },
  flush: { chips: 44, mult: 4 },
  fullhouse: { chips: 52, mult: 5 },
  quads: { chips: 80, mult: 7 },
  straightflush: { chips: 120, mult: 9 },
};

export const HAND_NAME: Record<HandType, string> = {
  high: "High card",
  pair: "Pair",
  twopair: "Two pair",
  trips: "Three of a kind",
  straight: "Straight",
  flush: "Flush",
  fullhouse: "Full house",
  quads: "Four of a kind",
  straightflush: "Straight flush",
};

export interface Evaluated {
  type: HandType;
  /** Played cards that score, in played order. */
  scoring: CardId[];
}

function isStraight(ranks: number[]): boolean {
  if (ranks.length !== 5) return false;
  const r = [...new Set(ranks)].sort((a, b) => a - b);
  if (r.length !== 5) return false;
  if (r[4] - r[0] === 4) return true;
  return r.join() === "2,3,4,5,14"; // ace low
}

/** Best poker hand formed by 1–5 played cards. */
export function evaluate(played: CardId[]): Evaluated {
  if (played.length < 1 || played.length > 5) throw new Error("play 1–5 cards");
  const ranks = played.map(rank);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = played.length === 5 && new Set(played.map(suit)).size === 1;
  const straight = isStraight(ranks);
  const all = played.slice();
  const withRanks = (rs: number[]) => played.filter((c) => rs.includes(rank(c)));

  if (straight && flush) return { type: "straightflush", scoring: all };
  if (groups[0][1] === 4) return { type: "quads", scoring: withRanks([groups[0][0]]) };
  if (groups[0][1] === 3 && groups[1]?.[1] === 2) return { type: "fullhouse", scoring: all };
  if (flush) return { type: "flush", scoring: all };
  if (straight) return { type: "straight", scoring: all };
  if (groups[0][1] === 3) return { type: "trips", scoring: withRanks([groups[0][0]]) };
  if (groups[0][1] === 2 && groups[1]?.[1] === 2)
    return { type: "twopair", scoring: withRanks([groups[0][0], groups[1][0]]) };
  if (groups[0][1] === 2) return { type: "pair", scoring: withRanks([groups[0][0]]) };
  const top = played.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  return { type: "high", scoring: [top] };
}

const ORDER = new Map(HAND_TYPES.map((t, i) => [t, i]));
export const contains = (type: HandType, sub: "pair" | "trips"): boolean => {
  if (sub === "pair") return ["pair", "twopair", "trips", "fullhouse", "quads"].includes(type);
  return ["trips", "fullhouse", "quads"].includes(type);
};
export const handRank = (t: HandType) => ORDER.get(t)!;
