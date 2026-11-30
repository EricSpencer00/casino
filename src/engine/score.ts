import { CardId, cardChips, isFace, rank, suit, Suit } from "./cards";
import { BASE, evaluate, HandType } from "./hands";
import { Effect, modDef, ScoreCtx } from "./modifiers";

export type BossId =
  | "mute-0"
  | "mute-1"
  | "mute-2"
  | "mute-3"
  | "mute-faces"
  | "one-discard"
  | "short-hand"
  | "five-only"
  | "no-repeat"
  | "half-base";
export const BOSSES: readonly BossId[] = [
  "mute-0", "mute-1", "mute-2", "mute-3", "mute-faces",
  "one-discard", "short-hand", "five-only", "no-repeat", "half-base",
];

export interface ModInst {
  id: string;
  /** The modifier's own counter (scaling modifiers). */
  n: number;
}

export interface Step {
  kind: "base" | "card" | "mod";
  card?: CardId;
  mod?: number; // rack index
  dChips: number;
  dMult: number;
  xMult: number;
  bucks: number;
  /** Running totals after this step. */
  chips: number;
  mult: number;
}

export interface ScoreInput {
  played: CardId[];
  mods: ModInst[];
  boss: BossId | null;
  handsPlayedThisBlind: number;
  handsLeft: number;
  discardsLeft: number;
  drawPile: number;
  bucks: number;
  typesPlayed: HandType[];
}

export interface ScoreResult {
  type: HandType;
  scoring: CardId[];
  muted: CardId[];
  steps: Step[];
  chips: number;
  mult: number;
  total: number;
  bucks: number;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function isMuted(c: CardId, boss: BossId | null): boolean {
  if (!boss) return false;
  if (boss.startsWith("mute-") && boss !== "mute-faces") return suit(c) === (Number(boss.slice(5)) as Suit);
  if (boss === "mute-faces") return isFace(c);
  return false;
}

export function score(inp: ScoreInput): ScoreResult {
  const ev = evaluate(inp.played);
  const muted = inp.played.filter((c) => isMuted(c, inp.boss));
  const scoring = ev.scoring.filter((c) => !muted.includes(c));
  const steps: Step[] = [];
  let { chips, mult } = BASE[ev.type];
  if (inp.boss === "half-base") {
    chips = Math.floor(chips / 2);
    mult = Math.max(1, Math.floor(mult / 2));
  }
  if (inp.boss === "no-repeat" && inp.typesPlayed.includes(ev.type)) {
    return { type: ev.type, scoring: [], muted: inp.played, steps: [], chips: 0, mult: 0, total: 0, bucks: 0 };
  }
  let bucks = 0;
  steps.push({ kind: "base", dChips: chips, dMult: mult, xMult: 1, bucks: 0, chips, mult });

  const ctx: ScoreCtx = {
    played: inp.played,
    scoring,
    type: ev.type,
    handsPlayedThisBlind: inp.handsPlayedThisBlind,
    handsLeft: inp.handsLeft,
    discardsLeft: inp.discardsLeft,
    drawPile: inp.drawPile,
    bucks: inp.bucks,
    isBoss: inp.boss !== null,
  };

  const apply = (kind: Step["kind"], e: Effect, card?: CardId, mod?: number) => {
    const dChips = e.chips ?? 0;
    const dMult = e.mult ?? 0;
    const xMult = e.xmult ?? 1;
    const b = e.bucks ?? 0;
    if (!dChips && !dMult && xMult === 1 && !b) return;
    chips += dChips;
    mult = r2((mult + dMult) * xMult);
    bucks += b;
    steps.push({ kind, card, mod, dChips, dMult, xMult, bucks: b, chips, mult });
  };

  const defs = inp.mods.map((m) => modDef(m.id));
  const rebuy = defs.some((d) => d.rebuy);
  const kicker = defs.some((d) => d.kicker);
  const lowest = scoring.length ? scoring.reduce((a, b) => (rank(b) < rank(a) ? b : a)) : -1;

  const scoreCard = (c: CardId) => {
    apply("card", { chips: cardChips(c) }, c);
    defs.forEach((d, i) => {
      const e = d.card?.(c, ctx, inp.mods[i].n);
      if (e) apply("mod", e, c, i);
    });
  };
  for (const c of scoring) {
    scoreCard(c);
    if (rebuy && c === lowest) scoreCard(c);
  }
  if (kicker) {
    for (const c of inp.played) {
      if (!scoring.includes(c) && !muted.includes(c)) apply("card", { chips: cardChips(c) }, c);
    }
  }
  defs.forEach((d, i) => {
    const e = d.hand?.(ctx, inp.mods[i].n);
    if (e) apply("mod", e, undefined, i);
  });

  return { type: ev.type, scoring, muted, steps, chips, mult, total: Math.floor(chips * mult), bucks };
}
