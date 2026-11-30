// Client for the Worker. The token lives in this browser only.
import type { Action } from "./engine";

const API: string = import.meta.env.VITE_API ?? "http://127.0.0.1:8787/api";
const KEY = "eb.token";

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch {
      /* private mode: session-only */
    }
  },
};

export const token = () => store.get(KEY);
export const signOut = () => store.set(KEY, null);

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const t = token();
  if (t) headers.authorization = "Bearer " + t;
  let r: Response;
  try {
    r = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error("offline");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? "offline");
  return j as T;
}

export interface Item {
  id: string;
  design: string;
  source: "purchase" | "milestone";
  lock_until: number;
}
export interface Me {
  id: string;
  handle: string;
  credit: number; // cents of promo store credit

  items: Item[];
}

export const api = {
  async join(handle: string) {
    const r = await call<{ token: string; handle: string }>("POST", "/account", { handle });
    store.set(KEY, r.token);
    return r;
  },
  me: () => call<Me>("GET", "/me"),
  /** Pays with promo credit when it covers the price ({ owned }), otherwise returns a Stripe URL. */
  checkout: (design: string) => call<{ url?: string; owned?: string }>("POST", "/checkout", { design }),
  redeem: (code: string) => call<{ credit: number }>("POST", "/redeem", { code }),
  transfer: (instance: string, to: string) => call<{ ok: true }>("POST", "/transfer", { instance, to }),
  submit: (seed: string, hard: boolean, actions: Action[]) =>
    call<{ cleared: number; total: number; won: boolean; ranked: boolean; granted: string[] }>("POST", "/runs", { seed, hard, actions }),
  board: (day: string, hard: boolean) =>
    call<{ rows: { handle: string; cleared: number; total: number; won: number }[] }>("GET", `/leaderboard?day=${day}&hard=${hard ? 1 : 0}`),
};

export const prefs = {
  get: (k: string, d: string) => store.get("eb." + k) ?? d,
  set: (k: string, v: string) => store.set("eb." + k, v),
};
