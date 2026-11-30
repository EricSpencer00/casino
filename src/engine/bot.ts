// A greedy reference player. Used by tests, balance checks and the e2e smoke run.
import { CardId } from "./cards";
import { modPrice } from "./modifiers";
import { Action, RunState, MAX_MODS } from "./run";
import { score } from "./score";

function subsets(xs: CardId[], max: number): CardId[][] {
  const out: CardId[][] = [];
  const rec = (i: number, cur: CardId[]) => {
    if (cur.length) out.push(cur);
    if (cur.length === max) return;
    for (let j = i; j < xs.length; j++) rec(j + 1, [...cur, xs[j]]);
  };
  rec(0, []);
  return out;
}

export function bestPlay(s: RunState): { cards: CardId[]; total: number } {
  let best = { cards: [s.hand[0]], total: -1 };
  for (const cards of subsets(s.hand, 5)) {
    if (s.boss === "five-only" && cards.length !== Math.min(5, s.hand.length)) continue;
    const r = score({
      played: cards, mods: s.mods, boss: s.boss, handsPlayedThisBlind: s.handsPlayedThisBlind,
      handsLeft: s.handsLeft, discardsLeft: s.discardsLeft, drawPile: s.draw.length, bucks: s.bucks, typesPlayed: s.typesPlayed,
    });
    if (r.total > best.total) best = { cards, total: r.total };
  }
  return best;
}

export function botAction(s: RunState): Action {
  if (s.phase === "shop") {
    const slot = s.shop.offers.findIndex((id) => id && s.bucks >= modPrice(id));
    if (slot >= 0 && s.mods.length < MAX_MODS) return { t: "buy", slot };
    return { t: "next" };
  }
  const b = bestPlay(s);
  const need = (s.target - s.score) / s.handsLeft;
  if (b.total < need && s.discardsLeft > 0 && s.draw.length > 0) {
    const keep = new Set(b.cards);
    const toss = s.hand.filter((c) => !keep.has(c)).slice(0, 5);
    if (toss.length) return { t: "discard", cards: toss };
  }
  return { t: "play", cards: b.cards };
}
