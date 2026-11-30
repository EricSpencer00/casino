import { CardId, rankGlyph, suit } from "../engine";

const SUIT_SVG: Record<number, string> = {
  0: '<path d="M50 4C50 4 8 38 8 62c0 16 14 26 28 24 6-1 10-4 12-8-1 10-6 16-14 19h32c-8-3-13-9-14-19 2 4 6 7 12 8 14 2 28-8 28-24C92 38 50 4 50 4z"/>',
  1: '<path d="M50 92S6 62 6 34C6 18 18 8 31 8c9 0 16 5 19 13 3-8 10-13 19-13 13 0 25 10 25 26 0 28-44 58-44 58z"/>',
  2: '<circle cx="50" cy="27" r="20"/><circle cx="27" cy="58" r="20"/><circle cx="73" cy="58" r="20"/><path d="M45 50c0 26-5 38-13 46h36c-8-8-13-20-13-46z"/>',
  3: '<path d="M50 3Q66 30 90 50 66 70 50 97 34 70 10 50 34 30 50 3z"/>',
};

export const suitSvg = (s: number, cls = "") => `<svg class="pip ${cls}" viewBox="0 0 100 100" aria-hidden="true">${SUIT_SVG[s]}</svg>`;

const SUIT_NAME = ["spades", "hearts", "clubs", "diamonds"];

export function cardEl(c: CardId, back: string): HTMLElement {
  const el = document.createElement("button");
  el.className = "card";
  el.dataset.card = String(c);
  el.setAttribute("aria-label", `${rankGlyph(c)} of ${SUIT_NAME[suit(c)]}`);
  el.innerHTML = `
    <div class="face">
      <div class="corner"><span class="rank">${rankGlyph(c)}</span>${suitSvg(suit(c))}</div>
      <div class="center">${suitSvg(suit(c))}</div>
    </div>
    <div class="back" style="background-image:url(${back})"></div>`;
  return el;
}
