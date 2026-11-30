import { expect, test } from "@playwright/test";
import { API, d1, signed } from "./helpers";
import { botAction, newRun, step, Action } from "../src/engine";

const handle = () => "t" + Math.random().toString(36).slice(2, 10);

async function join(request: any) {
  const r = await request.post(`${API}/account`, { data: { handle: handle() } });
  expect(r.status()).toBe(201);
  const j = await r.json();
  return { ...j, h: { authorization: "Bearer " + j.token } };
}

test("purchase → webhook → owned; redelivery mints nothing; lock blocks transfer; chargeback after transfer flags buyer", async ({ request }) => {
  const a = await join(request);
  const b = await join(request);
  const c = await (await request.post(`${API}/checkout`, { headers: a.h, data: { design: "felt.linen" } })).json();
  const session = new URL(c.url).searchParams.get("paid")!;
  expect(session).toMatch(/^cs_test_/);

  const ev = { type: "checkout.session.completed", data: { object: { id: session, payment_status: "paid", payment_intent: "pi_" + session } } };
  for (let i = 0; i < 3; i++) {
    const { payload, header } = signed(ev);
    const r = await request.post(`${API}/stripe/webhook`, { headers: { "stripe-signature": header, "content-type": "application/json" }, data: payload });
    expect(r.status()).toBe(200);
  }
  let me = await (await request.get(`${API}/me`, { headers: a.h })).json();
  expect(me.items.filter((i: any) => i.design === "felt.linen")).toHaveLength(1);

  // Forged signature is rejected.
  const bad = await request.post(`${API}/stripe/webhook`, { headers: { "stripe-signature": "t=1,v1=00" }, data: JSON.stringify(ev) });
  expect(bad.status()).toBe(400);

  // Inside the 30-day lock: no transfer.
  const t1 = await request.post(`${API}/transfer`, { headers: a.h, data: { instance: session, to: b.handle } });
  expect(t1.status()).toBe(423);

  // Fast-forward past the lock, transfer, then chargeback: item stays with B, A is restricted.
  d1(`UPDATE instances SET lock_until = 0 WHERE id = '${session}'`);
  const t2 = await request.post(`${API}/transfer`, { headers: a.h, data: { instance: session, to: b.handle } });
  expect(t2.status()).toBe(200);
  // Not the owner any more: A can't move it again.
  expect((await request.post(`${API}/transfer`, { headers: a.h, data: { instance: session, to: b.handle } })).status()).toBe(404);
  const dispute = signed({ type: "charge.dispute.created", data: { object: { payment_intent: "pi_" + session } } });
  await request.post(`${API}/stripe/webhook`, { headers: { "stripe-signature": dispute.header }, data: dispute.payload });
  const bMe = await (await request.get(`${API}/me`, { headers: b.h })).json();
  expect(bMe.items.map((i: any) => i.design)).toContain("felt.linen");
  expect((await request.post(`${API}/checkout`, { headers: a.h, data: { design: "back.lattice" } })).status()).toBe(403);

  // Provenance is public.
  const hist = await (await request.get(`${API}/items/${session}`)).json();
  expect(hist.transfers).toHaveLength(1);
  expect(hist.item.owner).toBe(b.handle);
});

test("refund inside the lock revokes the item", async ({ request }) => {
  const a = await join(request);
  const c = await (await request.post(`${API}/checkout`, { headers: a.h, data: { design: "back.lattice" } })).json();
  const session = new URL(c.url).searchParams.get("paid")!;
  const done = signed({ type: "checkout.session.completed", data: { object: { id: session, payment_status: "paid", payment_intent: "pi_" + session } } });
  await request.post(`${API}/stripe/webhook`, { headers: { "stripe-signature": done.header }, data: done.payload });
  const refund = signed({ type: "charge.refunded", data: { object: { payment_intent: "pi_" + session } } });
  await request.post(`${API}/stripe/webhook`, { headers: { "stripe-signature": refund.header }, data: refund.payload });
  const me = await (await request.get(`${API}/me`, { headers: a.h })).json();
  expect(me.items).toHaveLength(0);
});

test("only fixed-price designs are for sale; milestones and defaults are not", async ({ request }) => {
  const a = await join(request);
  for (const design of ["back.eighth", "anim.ink", "back.house", "nope"]) {
    expect((await request.post(`${API}/checkout`, { headers: a.h, data: { design } })).status()).toBe(400);
  }
});

test("runs are scored by server replay; tampered runs are rejected; daily board counts first attempt", async ({ request }) => {
  const a = await join(request);
  const seed = "daily-" + new Date().toISOString().slice(0, 10);
  let s = newRun(seed, false);
  const log: Action[] = [];
  while (s.phase === "blind" || s.phase === "shop") {
    const act = botAction(s);
    s = step(s, act);
    log.push(act);
  }
  const r = await (await request.post(`${API}/runs`, { headers: a.h, data: { seed, hard: false, actions: log } })).json();
  expect(r.total).toBe(s.stats.total);
  expect(r.ranked).toBe(true);
  const again = await (await request.post(`${API}/runs`, { headers: a.h, data: { seed, hard: false, actions: log } })).json();
  expect(again.ranked).toBe(false);
  const tampered = [...log];
  tampered[0] = { t: "play", cards: [99] };
  expect((await request.post(`${API}/runs`, { headers: a.h, data: { seed, hard: false, actions: tampered } })).status()).toBe(400);
  const board = await (await request.get(`${API}/leaderboard?day=${seed.slice(6)}`)).json();
  expect(board.rows.some((row: any) => row.handle === a.handle)).toBe(true);
});

test("promo code: $100 credit once per account, buys cosmetics without Stripe, never cash", async ({ request }) => {
  const code = "E2E" + Math.random().toString(36).slice(2, 8).toUpperCase();
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update(code).digest("hex");
  d1(`INSERT INTO promo_codes (code_hash, cents, max_uses) VALUES ('${hash}', 10000, 2)`);
  const a = await join(request);
  const r = await request.post(`${API}/redeem`, { headers: a.h, data: { code: code.toLowerCase() } });
  expect(r.status()).toBe(200);
  expect((await r.json()).credit).toBe(10000);
  // Once per account.
  expect((await request.post(`${API}/redeem`, { headers: a.h, data: { code } })).status()).toBe(409);
  expect((await request.post(`${API}/redeem`, { headers: a.h, data: { code: "NOPE" } })).status()).toBe(404);
  // Credit buys a fixed-price cosmetic directly; no Stripe URL.
  const buy = await (await request.post(`${API}/checkout`, { headers: a.h, data: { design: "felt.linen" } })).json();
  expect(buy).toEqual({ owned: "felt.linen" });
  const me = await (await request.get(`${API}/me`, { headers: a.h })).json();
  expect(me.credit).toBe(10000 - 199);
  expect(me.items.map((i: any) => i.design)).toEqual(["felt.linen"]);
  // Bought with credit is still a purchase: 30-day lock applies.
  expect(me.items[0].lock_until).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  // Credit can't buy milestone items and has no route to move or cash it.
  expect((await request.post(`${API}/checkout`, { headers: a.h, data: { design: "back.eighth" } })).status()).toBe(400);
  // max_uses holds.
  const b = await join(request);
  const c = await join(request);
  expect((await request.post(`${API}/redeem`, { headers: b.h, data: { code } })).status()).toBe(200);
  expect((await request.post(`${API}/redeem`, { headers: c.h, data: { code } })).status()).toBe(404);
});
