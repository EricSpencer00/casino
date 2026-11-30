# ericbucks

A roguelike poker game. Play up to five cards as a poker hand; score is chips × mult. Beat three blinds per ante, eight antes per run, with a shop of modifiers between blinds paid for in ericbucks that exist only inside the run.

Free to play. Provably fair: every run comes from a seed shown at the end, and this engine replays it exactly.

## Layout

| Path | What |
|---|---|
| `src/engine/` | Pure TypeScript game engine, no DOM. `step(state, action)` is the whole game. |
| `src/ui/`, `src/design/` | Renderer. Motion spec in `src/design/motion.ts`, tokens in `src/design/tokens.css`. |
| `src/collectibles.ts` | Cosmetic catalog shared by the site and the Worker. |
| `worker/` | Cloudflare Worker + D1: accounts, collectibles, transfers, verified runs, Stripe Checkout. |
| `spec/` | TLA+ specs: run state machine, collectible ownership and transfer protocol. |
| `tests/`, `e2e/` | Property tests (fast-check), legal-firewall checks, Playwright. |
| `art/` | Generation log, prompts and every rejected variant. |

`DESIGN_PRINCIPLES.md`, `design/critique.md` and `LEGAL_FIREWALL.md` explain the decisions.

## Run

```bash
npm install
npm run dev            # http://localhost:5177/casino/
npm test               # engine property tests + legal-firewall checks
npm run tlc            # TLC on both TLA+ specs (needs Java and tla2tools.jar)
npm run e2e            # Playwright: full run, purchase (Stripe stub), API
```

Replay any run: open `/casino/?seed=<seed>` (add `&hard` for hard mode).

## Worker

```bash
cd worker
npx wrangler d1 create ericbucks            # put the id in wrangler.toml
npx wrangler d1 execute ericbucks --remote --file schema.sql
npx wrangler secret put STRIPE_SECRET_KEY   # test key (sk_test_…)
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler deploy
```

Stripe webhook endpoint: `https://<worker>/api/stripe/webhook`, events `checkout.session.completed`, `charge.refunded`, `charge.dispute.created`. The Worker refuses live keys until `STRIPE_LIVE=approved`.

The site reads the Worker URL from the `ERICBUCKS_API` repository variable at build time. Production: `https://ericbucks-api.stockgenie.workers.dev/api`.

## Promo codes

`scripts/promo.sh CODE DOLLARS MAX_USES ["note"]` adds a code to production D1 (`--local` for dev). Each account redeems a code once in the Locker; credit buys cosmetics only.
