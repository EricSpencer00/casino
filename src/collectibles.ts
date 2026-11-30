// Collectible catalog. Shared by the front end and the Worker.
// LEGAL_FIREWALL.md rule 3: a design comes from exactly one source, and the Source type has no
// random variant. Adding one is a type change a reviewer will see.

export type Source =
  | { type: "default" } // everyone has it; not an owned item
  | { type: "price"; cents: number } // fixed price, shown before buying
  | { type: "milestone"; key: MilestoneKey }; // earned by a verified run

export type MilestoneKey = "hard-win" | "hand-10k";
export type Kind = "back" | "felt" | "anim";

export interface Design {
  id: string;
  kind: Kind;
  name: string;
  source: Source;
  asset?: string; // path under the site base
}

export const CATALOG: readonly Design[] = [
  { id: "back.house", kind: "back", name: "House", source: { type: "default" }, asset: "backs/house.webp" },
  { id: "back.lattice", kind: "back", name: "Lattice", source: { type: "price", cents: 299 }, asset: "backs/lattice.webp" },
  { id: "back.eighth", kind: "back", name: "Eighth", source: { type: "milestone", key: "hard-win" }, asset: "backs/eighth.webp" },
  { id: "felt.white", kind: "felt", name: "White", source: { type: "default" } },
  { id: "felt.linen", kind: "felt", name: "Linen", source: { type: "price", cents: 199 }, asset: "felts/linen.webp" },
  { id: "anim.heat", kind: "anim", name: "Heat", source: { type: "default" } },
  { id: "anim.ember", kind: "anim", name: "Ember", source: { type: "price", cents: 199 } },
  { id: "anim.ink", kind: "anim", name: "Ink", source: { type: "milestone", key: "hand-10k" } },
];

export const DESIGN = new Map(CATALOG.map((d) => [d.id, d]));

/** Milestones are checked against a run the server has replayed itself. */
export const MILESTONES: Record<MilestoneKey, { design: string; met: (r: { hard: boolean; won: boolean; best: number }) => boolean }> = {
  "hard-win": { design: "back.eighth", met: (r) => r.hard && r.won },
  "hand-10k": { design: "anim.ink", met: (r) => r.best >= 10_000 },
};

export const TRANSFER_LOCK_DAYS = 30;
export const DAY_MS = 86_400_000;

export const price = (cents: number) => "$" + (cents / 100).toFixed(2);
