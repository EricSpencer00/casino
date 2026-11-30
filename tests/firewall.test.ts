// LEGAL_FIREWALL.md, rule by rule, as static checks on the source.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG, MILESTONES, TRANSFER_LOCK_DAYS } from "../src/collectibles";
import { newRun } from "../src/engine";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const files = (dir: string): string[] =>
  readdirSync(join(root, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : /\.(ts|html|css|sql)$/.test(d.name) ? [join(dir, d.name)] : [],
  );
const worker = read("worker/src/index.ts");
const schema = read("worker/schema.sql");

describe("rule 1: no money buys chance", () => {
  it("the engine imports nothing outside itself", () => {
    for (const f of files("src/engine")) {
      for (const m of read(f).matchAll(/from\s+["']([^"']+)["']/g)) expect(m[1].startsWith("./"), `${f} imports ${m[1]}`).toBe(true);
    }
  });
  it("a run is a function of seed and difficulty only", () => {
    expect(newRun.length).toBeLessThanOrEqual(2);
    const keys = Object.keys(newRun("x"));
    for (const k of keys) expect(k).not.toMatch(/cosmetic|back|felt|anim|account|paid|purchase/i);
  });
  it("purchases are cosmetic designs only", () => {
    for (const d of CATALOG) expect(["back", "felt", "anim"]).toContain(d.kind);
  });
});

describe("rule 2: ericbucks are in-run only", () => {
  // "ericbucks" is also the product name; look for the currency as a field, not the brand.
  const code = (s: string) => s.replace(/--.*$|\/\/.*$/gm, "");
  it("no table or column stores them", () => expect(code(schema)).not.toMatch(/(?<!eric)bucks/i));
  it("the Worker never reads or stores them", () => expect(code(worker)).not.toMatch(/(?<!eric)bucks/i));
  it("the client never persists them", () => {
    for (const f of files("src").filter((f) => !f.includes("engine"))) {
      const src = read(f);
      for (const m of src.matchAll(/(?:localStorage|sessionStorage|prefs)\.(?:setItem|set)\(([^)]*)\)/g)) expect(m[1]).not.toMatch(/buck|state|run/i);
    }
  });
});

describe("promo credit stays inside the firewall", () => {
  it("credit is cents of store credit, separate from ericbucks, and never negative", () => {
    expect(schema).toMatch(/credit_cents INTEGER NOT NULL DEFAULT 0 CHECK \(credit_cents >= 0\)/);
  });
  it("credit is spent only on fixed-price designs, through the same paid-checkout mint", () => {
    const fn = worker.slice(worker.indexOf("async function checkout"), worker.indexOf("/** Stripe-Signature"));
    expect(fn.indexOf('d.source.type !== "price"')).toBeLessThan(fn.indexOf("credit_cents"));
    expect(fn).toMatch(/mintPaid\(env, id, design, a\.id, now\)/);
  });
  it("no route transfers, withdraws or converts credit", () => {
    expect(worker.match(/credit_cents = credit_cents [+-]/g)).toHaveLength(2); // redeem (+), purchase (-)
    expect(worker).not.toMatch(/credit_cents = \?/);
  });
  it("no API route creates promo codes", () => expect(worker).not.toMatch(/INSERT INTO promo_codes/));
});

describe("rule 3: collectibles never come from chance", () => {
  it("every design has exactly one non-random source", () => {
    for (const d of CATALOG) expect(["default", "price", "milestone"]).toContain(d.source.type);
  });
  it("the Source type has no random variant", () => {
    const src = read("src/collectibles.ts");
    const type = src.slice(src.indexOf("export type Source"), src.indexOf("export type MilestoneKey"));
    expect(type).not.toMatch(/random|chance|loot|drop|box|pack|gacha/i);
  });
  it("every milestone points at a milestone-sourced design", () => {
    for (const [key, m] of Object.entries(MILESTONES)) {
      const d = CATALOG.find((x) => x.id === m.design)!;
      expect(d.source).toEqual({ type: "milestone", key });
    }
  });
  it("instances are minted in exactly two places: paid checkout and verified milestone", () => {
    expect(worker.match(/INSERT INTO instances/g)).toHaveLength(2);
    expect(worker).not.toMatch(/Math\.random/);
    expect(read("src/collectibles.ts")).not.toMatch(/Math\.random/);
  });
  it("prices are fixed in the catalog and shown before buying", () => {
    expect(worker).toMatch(/unit_amount\]": String\(d\.source\.cents\)/);
    expect(read("src/ui/screens.ts")).toMatch(/price\(d\.source\.cents\)/);
  });
});

describe("rule 4: transfers, no cash marketplace, 30-day lock", () => {
  it("the lock is 30 days and enforced in the single transfer UPDATE", () => {
    expect(TRANSFER_LOCK_DAYS).toBe(30);
    expect(worker).toMatch(/UPDATE instances SET owner = \?1 WHERE id = \?2 AND owner = \?3 AND lock_until <= \?4/);
  });
  it("no route moves money between players or lists items for sale", () => {
    expect(worker).not.toMatch(/listing|marketplace|offer|bid|payout|transfer_data|destination/i);
  });
});

describe("rule 5: no investment framing", () => {
  it("no player-facing copy frames collectibles as appreciating", () => {
    const bad = /invest|apprecia|gain(s)? value|grow(s)? in value|worth more|resale|resell|profit|rare|limited edition|scarce/i;
    for (const f of [...files("src"), "index.html"]) {
      if (f.endsWith("firewall.test.ts")) continue;
      expect(read(f), f).not.toMatch(bad);
    }
    // legal.html may only use these words to deny them.
    for (const line of read("legal.html").split("\n").filter((l) => bad.test(l))) expect(line).toMatch(/\bnot\b|\bnever\b|\bno\b/i);
  });
});

describe("rule 6: no covert trading", () => {
  it("ownership changes only through the owner's own transfer or a payment reversal", () => {
    expect(worker.match(/UPDATE instances SET owner/g)).toHaveLength(1);
    expect(worker.match(/DELETE FROM instances/g)).toHaveLength(2); // refund, chargeback
    expect(worker).not.toMatch(/admin|impersonat|house_account|as_user/i);
  });
  it("transfer history is public", () => expect(worker).toMatch(/p\.startsWith\("\/items\/"\)/));
});

describe("rule 7: visible disclosures", () => {
  it("every page carries the Legal link", () => expect(read("index.html")).toMatch(/class="legal-link" href="legal.html"/));
  it("the legal page states terms, privacy, and no cash value", () => {
    const l = read("legal.html");
    expect(l).toMatch(/id="terms"/);
    expect(l).toMatch(/id="privacy"/);
    expect(l).toMatch(/Collectibles have no cash value from us/);
  });
  it("the locker repeats the no-cash-value statement next to prices", () => expect(read("src/ui/screens.ts")).toMatch(/No cash value from us/));
});
