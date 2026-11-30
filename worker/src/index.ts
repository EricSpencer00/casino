// ericbucks API: accounts, collectibles, transfers, verified runs, Stripe Checkout (test mode).
// Every route that changes ownership is in this file; LEGAL_FIREWALL.md maps each rule to a line here.
import { Action, dailySeed, replay } from "../../src/engine";
import { CATALOG, DAY_MS, DESIGN, MILESTONES, TRANSFER_LOCK_DAYS } from "../../src/collectibles";

export interface Env {
  DB: D1Database;
  STRIPE_SECRET_KEY: string; // wrangler secret put (Eric only)
  STRIPE_WEBHOOK_SECRET: string; // wrangler secret put (Eric only)
  STRIPE_LIVE?: string; // must equal "approved" before a live key is accepted
  STRIPE_API?: string; // override for local tests
  SITE: string; // e.g. https://ericspencer.us/casino/
  ALLOWED_ORIGINS: string; // comma separated
}

const LOCK_MS = TRANSFER_LOCK_DAYS * DAY_MS;
const HANDLE = /^[a-z0-9_]{3,20}$/i;

class HttpError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const randomId = (bytes = 16) => {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

interface Account {
  id: string;
  handle: string;
  flagged: number;
}

async function auth(req: Request, env: Env): Promise<Account> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) throw new HttpError(401, "sign in");
  const a = await env.DB.prepare("SELECT id, handle, flagged FROM accounts WHERE token_hash = ?").bind(await sha256(token)).first<Account>();
  if (!a) throw new HttpError(401, "sign in");
  return a;
}

async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "bad json");
  }
}

// ---------------------------------------------------------------- accounts

async function createAccount(req: Request, env: Env) {
  const { handle } = await body<{ handle: string }>(req);
  if (!HANDLE.test(handle ?? "")) throw new HttpError(400, "handle: 3–20 letters, digits, _");
  const token = randomId(32);
  const id = randomId(12);
  try {
    await env.DB.prepare("INSERT INTO accounts (id, token_hash, handle, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, await sha256(token), handle, Date.now())
      .run();
  } catch {
    throw new HttpError(409, "handle taken");
  }
  return json({ id, handle, token }, 201);
}

async function me(req: Request, env: Env) {
  const a = await auth(req, env);
  const { results } = await env.DB.prepare("SELECT id, design, source, lock_until FROM instances WHERE owner = ? ORDER BY created_at")
    .bind(a.id)
    .all();
  const c = await env.DB.prepare("SELECT credit_cents FROM accounts WHERE id = ?").bind(a.id).first<{ credit_cents: number }>();
  return json({ id: a.id, handle: a.handle, credit: c?.credit_cents ?? 0, items: results });
}

// ---------------------------------------------------------------- promo codes

/** Codes are created by Eric with scripts/promo.sh against D1 directly; no route creates them. */
async function redeem(req: Request, env: Env) {
  const a = await auth(req, env);
  const { code } = await body<{ code: string }>(req);
  const hash = await sha256(String(code ?? "").trim().toUpperCase());
  const promo = await env.DB.prepare("SELECT cents FROM promo_codes WHERE code_hash = ? AND uses < max_uses AND (expires_at IS NULL OR expires_at > ?)")
    .bind(hash, Date.now())
    .first<{ cents: number }>();
  if (!promo) throw new HttpError(404, "no such code");
  const [claim] = await env.DB.batch([
    env.DB.prepare("INSERT INTO promo_redemptions (code_hash, account, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(hash, a.id, Date.now()),
    env.DB.prepare("UPDATE promo_codes SET uses = uses + 1 WHERE code_hash = ? AND uses < max_uses AND changes() = 1").bind(hash),
    env.DB.prepare("UPDATE accounts SET credit_cents = credit_cents + ? WHERE id = ? AND (SELECT changes()) = 1").bind(promo.cents, a.id),
  ]);
  if (!claim.meta.changes) throw new HttpError(409, "already redeemed");
  const r = await env.DB.prepare("SELECT credit_cents FROM accounts WHERE id = ?").bind(a.id).first<{ credit_cents: number }>();
  return json({ credit: r?.credit_cents ?? 0 });
}

// ---------------------------------------------------------------- transfers (rule 4, rule 6)

async function transfer(req: Request, env: Env) {
  const a = await auth(req, env);
  const { instance, to } = await body<{ instance: string; to: string }>(req);
  const dest = await env.DB.prepare("SELECT id, flagged FROM accounts WHERE handle = ?").bind(to ?? "").first<{ id: string; flagged: number }>();
  if (!dest) throw new HttpError(404, "no such player");
  if (dest.id === a.id) throw new HttpError(400, "already yours");
  if (a.flagged || dest.flagged) throw new HttpError(403, "account restricted");
  const now = Date.now();
  // Single guarded UPDATE: owner of record, lock expired. Mirrors Collectibles.tla Transfer.
  const [upd] = await env.DB.batch([
    env.DB.prepare("UPDATE instances SET owner = ?1 WHERE id = ?2 AND owner = ?3 AND lock_until <= ?4").bind(dest.id, instance, a.id, now),
    env.DB.prepare(
      "INSERT INTO transfers (instance, from_acct, to_acct, at) SELECT ?1, ?2, ?3, ?4 WHERE changes() = 1",
    ).bind(instance, a.id, dest.id, now),
  ]);
  if (!upd.meta.changes) {
    const row = await env.DB.prepare("SELECT owner, lock_until FROM instances WHERE id = ?").bind(instance).first<{ owner: string; lock_until: number }>();
    if (!row || row.owner !== a.id) throw new HttpError(404, "not yours");
    throw new HttpError(423, "locked until " + new Date(row.lock_until).toISOString().slice(0, 10));
  }
  return json({ ok: true });
}

async function history(env: Env, id: string) {
  const item = await env.DB.prepare(
    "SELECT i.id, i.design, i.source, i.created_at, a.handle AS owner FROM instances i JOIN accounts a ON a.id = i.owner WHERE i.id = ?",
  ).bind(id).first();
  if (!item) throw new HttpError(404, "no such item");
  const { results } = await env.DB.prepare(
    "SELECT f.handle AS from_handle, t.handle AS to_handle, at FROM transfers JOIN accounts f ON f.id = from_acct JOIN accounts t ON t.id = to_acct WHERE instance = ? ORDER BY seq",
  ).bind(id).all();
  return json({ item, transfers: results });
}

// ---------------------------------------------------------------- purchases (rule 1, rule 3)

/** The one statement that mints a purchased item: only for a checkout already marked paid, once per checkout. */
const mintPaid = (env: Env, checkoutId: string, design: string, account: string, now: number) =>
  env.DB.prepare(
    "INSERT INTO instances (id, design, owner, buyer, source, lock_until, created_at) SELECT ?1, ?2, ?3, ?3, 'purchase', ?4, ?5 " +
      "WHERE EXISTS (SELECT 1 FROM checkouts WHERE session_id = ?1 AND state = 'paid') ON CONFLICT(id) DO NOTHING",
  ).bind(checkoutId, design, account, now + LOCK_MS, now);

function stripeKey(env: Env): string {
  const k = env.STRIPE_SECRET_KEY ?? "";
  if (!k) throw new HttpError(503, "payments not configured");
  // Test mode until Eric approves live (after the attorney review).
  if (k.startsWith("sk_live_") && env.STRIPE_LIVE !== "approved") throw new HttpError(503, "live payments not approved");
  return k;
}

/** Return URLs go back to the page that asked, if it is one of ours; otherwise to the public site. */
function siteFor(req: Request, env: Env): string {
  const origin = req.headers.get("origin") ?? "";
  return env.ALLOWED_ORIGINS.split(",").includes(origin) ? origin + new URL(env.SITE).pathname : env.SITE;
}

async function checkout(req: Request, env: Env) {
  const a = await auth(req, env);
  if (a.flagged) throw new HttpError(403, "account restricted");
  const { design } = await body<{ design: string }>(req);
  const d = DESIGN.get(design);
  // Only fixed-price designs are for sale. The price is the catalog price, shown before buying.
  if (!d || d.source.type !== "price") throw new HttpError(400, "not for sale");
  const owned = await env.DB.prepare("SELECT 1 FROM instances WHERE owner = ? AND design = ?").bind(a.id, design).first();
  if (owned) throw new HttpError(409, "already yours");

  // Promo credit covers the catalog price: buy without Stripe. One transaction: debit, record a
  // paid checkout, mint. Credit is cosmetic-only store credit, never ericbucks, never cash.
  const credit = await env.DB.prepare("SELECT credit_cents FROM accounts WHERE id = ?").bind(a.id).first<{ credit_cents: number }>();
  if ((credit?.credit_cents ?? 0) >= d.source.cents) {
    const id = "credit_" + randomId(12);
    const now = Date.now();
    const [debit] = await env.DB.batch([
      env.DB.prepare("UPDATE accounts SET credit_cents = credit_cents - ?1 WHERE id = ?2 AND credit_cents >= ?1").bind(d.source.cents, a.id),
      env.DB.prepare(
        "INSERT INTO checkouts (session_id, account, design, cents, state, via, created_at) SELECT ?1, ?2, ?3, ?4, 'paid', 'credit', ?5 WHERE changes() = 1",
      ).bind(id, a.id, design, d.source.cents, now),
      mintPaid(env, id, design, a.id, now),
    ]);
    if (!debit.meta.changes) throw new HttpError(409, "credit changed, try again");
    return json({ owned: design });
  }

  const form = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(d.source.cents),
    "line_items[0][price_data][product_data][name]": `ericbucks ${d.kind}: ${d.name}`,
    "line_items[0][price_data][product_data][description]": "Cosmetic only. No cash value. Does not affect gameplay.",
    client_reference_id: a.id,
    "metadata[account]": a.id,
    "metadata[design]": design,
    success_url: siteFor(req, env) + "?locker=1&paid={CHECKOUT_SESSION_ID}",
    cancel_url: siteFor(req, env) + "?locker=1",
  });
  const r = await fetch((env.STRIPE_API ?? "https://api.stripe.com") + "/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: "Bearer " + stripeKey(env), "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const s = (await r.json()) as { id?: string; url?: string; error?: { message: string } };
  if (!r.ok || !s.id || !s.url) throw new HttpError(502, s.error?.message ?? "checkout failed");
  await env.DB.prepare("INSERT INTO checkouts (session_id, account, design, cents, state, created_at) VALUES (?, ?, ?, ?, 'open', ?)")
    .bind(s.id, a.id, design, d.source.cents, Date.now())
    .run();
  return json({ url: s.url });
}

/** Stripe-Signature: t=<ts>,v1=<hex hmac of "t.body">. */
export async function verifyStripe(payload: string, header: string, secret: string, now = Date.now()): Promise<boolean> {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(now / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== parts.v1.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ parts.v1.charCodeAt(i);
  return diff === 0;
}

async function webhook(req: Request, env: Env) {
  const payload = await req.text();
  if (!env.STRIPE_WEBHOOK_SECRET || !(await verifyStripe(payload, req.headers.get("stripe-signature") ?? "", env.STRIPE_WEBHOOK_SECRET)))
    throw new HttpError(400, "bad signature");
  const ev = JSON.parse(payload) as { type: string; data: { object: Record<string, any> } };
  const o = ev.data.object;
  const now = Date.now();

  if (ev.type === "checkout.session.completed" && o.payment_status === "paid") {
    const c = await env.DB.prepare("SELECT account, design, state FROM checkouts WHERE session_id = ?").bind(o.id).first<{ account: string; design: string; state: string }>();
    if (!c) return json({ ignored: true });
    // Idempotent: the instance id is the session id. Redelivery mints nothing (Collectibles.tla Webhook).
    await env.DB.batch([
      env.DB.prepare("UPDATE checkouts SET state = 'paid', payment_intent = ? WHERE session_id = ? AND state IN ('open', 'paid')").bind(o.payment_intent ?? null, o.id),
      mintPaid(env, o.id, c.design, c.account, now),
    ]);
    return json({ ok: true });
  }

  if (ev.type === "charge.refunded" || ev.type === "charge.dispute.created") {
    const pi = o.payment_intent;
    const c = await env.DB.prepare("SELECT session_id, account FROM checkouts WHERE payment_intent = ? AND state = 'paid'").bind(pi).first<{ session_id: string; account: string }>();
    if (!c) return json({ ignored: true });
    const inst = await env.DB.prepare("SELECT owner, buyer, lock_until FROM instances WHERE id = ?").bind(c.session_id).first<{ owner: string; buyer: string; lock_until: number }>();
    const insideLock = inst && now < inst.lock_until && inst.owner === inst.buyer;
    if (ev.type === "charge.refunded" && insideLock) {
      // Refund inside the lock: the buyer still holds it. Revoke. (Collectibles.tla Refund)
      await env.DB.batch([
        env.DB.prepare("UPDATE checkouts SET state = 'refunded' WHERE session_id = ?").bind(c.session_id),
        env.DB.prepare("DELETE FROM instances WHERE id = ?").bind(c.session_id),
      ]);
    } else {
      // Dispute, or a refund after the lock: revoke if the buyer still holds it; otherwise the item
      // stays with its holder and the buyer is restricted. (Collectibles.tla Chargeback)
      await env.DB.batch([
        env.DB.prepare("UPDATE checkouts SET state = 'disputed' WHERE session_id = ?").bind(c.session_id),
        env.DB.prepare("DELETE FROM instances WHERE id = ? AND owner = buyer").bind(c.session_id),
        env.DB.prepare("UPDATE accounts SET flagged = 1 WHERE id = ? AND NOT EXISTS (SELECT 1 FROM instances WHERE id = ? AND owner = buyer) AND EXISTS (SELECT 1 FROM instances WHERE id = ?)")
          .bind(c.account, c.session_id, c.session_id),
      ]);
    }
    return json({ ok: true });
  }
  return json({ ignored: true });
}

// ---------------------------------------------------------------- runs and leaderboard

async function submitRun(req: Request, env: Env) {
  let account: Account | null = null;
  if (req.headers.get("authorization")) account = await auth(req, env);
  const { seed, hard, actions } = await body<{ seed: string; hard: boolean; actions: Action[] }>(req);
  if (typeof seed !== "string" || seed.length > 64 || !Array.isArray(actions) || actions.length > 5000) throw new HttpError(400, "bad run");
  let end;
  try {
    end = replay(seed, !!hard, actions); // the server's own replay is the only score that counts
  } catch {
    throw new HttpError(400, "illegal action in run");
  }
  if (end.phase !== "won" && end.phase !== "lost") throw new HttpError(400, "run not finished");
  const today = dailySeed(new Date());
  const yesterday = dailySeed(new Date(Date.now() - DAY_MS));
  const day = account && (seed === today || seed === yesterday) ? seed.slice(6) : null;
  const id = randomId(12);
  const won = end.phase === "won";
  let ranked = false;
  if (account) {
    const res = await env.DB.prepare(
      "INSERT INTO runs (id, account, seed, hard, day, cleared, total, best, won, actions, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
    ).bind(id, account.id, seed, hard ? 1 : 0, day, end.stats.cleared, end.stats.total, end.stats.best, won ? 1 : 0, JSON.stringify(actions), Date.now()).run();
    ranked = !!day && res.meta.changes === 1;
    if (!ranked && day) {
      // Second daily attempt: kept off the board, still eligible for milestones.
      await env.DB.prepare(
        "INSERT INTO runs (id, account, seed, hard, day, cleared, total, best, won, actions, created_at) VALUES (?,?,?,?,NULL,?,?,?,?,?,?)",
      ).bind(id, account.id, seed, hard ? 1 : 0, end.stats.cleared, end.stats.total, end.stats.best, won ? 1 : 0, JSON.stringify(actions), Date.now()).run();
    }
  }
  // Milestones: skill only, checked on the replayed result (rule 3).
  const granted: string[] = [];
  if (account && !account.flagged) {
    for (const m of Object.values(MILESTONES)) {
      if (!m.met({ hard: !!hard, won, best: end.stats.best })) continue;
      const r = await env.DB.prepare(
        "INSERT INTO instances (id, design, owner, buyer, source, lock_until, created_at) VALUES (?, ?, ?, NULL, 'milestone', 0, ?) ON CONFLICT(id) DO NOTHING",
      ).bind(`m:${account.id}:${m.design}`, m.design, account.id, Date.now()).run();
      if (r.meta.changes) granted.push(m.design);
    }
  }
  return json({ id, seed, cleared: end.stats.cleared, total: end.stats.total, best: end.stats.best, won, ranked, granted });
}

async function leaderboard(url: URL, env: Env) {
  const day = url.searchParams.get("day") ?? new Date().toISOString().slice(0, 10);
  const hard = url.searchParams.get("hard") === "1" ? 1 : 0;
  const { results } = await env.DB.prepare(
    "SELECT a.handle, r.cleared, r.total, r.won FROM runs r JOIN accounts a ON a.id = r.account WHERE r.day = ? AND r.hard = ? ORDER BY r.cleared DESC, r.total DESC, r.created_at ASC LIMIT 50",
  ).bind(day, hard).all();
  return json({ day, hard: !!hard, rows: results });
}

// ---------------------------------------------------------------- router

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get("origin") ?? "";
    const allowed = env.ALLOWED_ORIGINS.split(",").includes(origin);
    const cors: Record<string, string> = allowed
      ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST", vary: "origin" }
      : {};
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const p = url.pathname.replace(/^\/api/, "");
      let res: Response;
      if (req.method === "GET" && p === "/catalog") res = json(CATALOG);
      else if (req.method === "POST" && p === "/account") res = await createAccount(req, env);
      else if (req.method === "GET" && p === "/me") res = await me(req, env);
      else if (req.method === "POST" && p === "/redeem") res = await redeem(req, env);
      else if (req.method === "POST" && p === "/transfer") res = await transfer(req, env);
      else if (req.method === "GET" && p.startsWith("/items/")) res = await history(env, decodeURIComponent(p.slice(7)));
      else if (req.method === "POST" && p === "/checkout") res = await checkout(req, env);
      else if (req.method === "POST" && p === "/stripe/webhook") return await webhook(req, env);
      else if (req.method === "POST" && p === "/runs") res = await submitRun(req, env);
      else if (req.method === "GET" && p === "/leaderboard") res = await leaderboard(url, env);
      else throw new HttpError(404, "not found");
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return json({ error: e instanceof HttpError ? e.message : "server error" }, status, cors);
    }
  },
};
