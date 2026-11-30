export type Suit = 0 | 1 | 2 | 3; // spade, heart, club, diamond
export const SUITS: readonly Suit[] = [0, 1, 2, 3];
export const isRed = (s: Suit) => s === 1 || s === 3;

/** Card ids are 0..51: rank = 2 + id % 13, suit = floor(id / 13). */
export type CardId = number;
export const DECK_SIZE = 52;
export const FULL_DECK: readonly CardId[] = Array.from({ length: DECK_SIZE }, (_, i) => i);

export const rank = (c: CardId) => 2 + (c % 13); // 2..14, 14 = ace
export const suit = (c: CardId) => Math.floor(c / 13) as Suit;
export const isFace = (c: CardId) => rank(c) >= 11 && rank(c) <= 13;

/** Chips a card adds when it scores. */
export function cardChips(c: CardId): number {
  const r = rank(c);
  if (r === 14) return 11;
  if (r >= 11) return 10;
  return r;
}

const RANK_GLYPH = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const rankGlyph = (c: CardId) => RANK_GLYPH[rank(c) - 2];
export const SUIT_GLYPH = ["♠", "♥", "♣", "♦"] as const;
