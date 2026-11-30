# Legal firewall

ericbucks is a free skill game with cosmetic collectibles. Seven rules are its legal basis. This document maps each rule to the code that enforces it and the test that proves it, for review by a gaming attorney before Stripe goes live.

Three layers enforce every rule:

- **Code**: the line that makes the violation impossible or refused.
- **Tests**: `tests/firewall.test.ts` (static checks on the source) and `tests/engine.test.ts` (property tests), both run in CI on every push to `main`; `e2e/*.spec.ts` (the Worker against a local D1 database, and the site in a browser).
- **Model checking**: `spec/Collectibles.tla`, checked with TLC (`npm run tlc`), also run in CI on every push to `main`.

Payments stay in Stripe test mode until the review is done: `worker/src/index.ts:156` refuses a live key (`sk_live_`) unless the Worker variable `STRIPE_LIVE` equals `approved`. `worker/wrangler.toml` does not set it; Eric sets it after the review.

---

## 1. No money buys chance

Nobody pays to play, and nothing paid changes odds, scores, or in-run currency.

| Enforcement | Where |
|---|---|
| The game engine is a closed module. It imports nothing outside `src/engine/`, so no account, purchase or cosmetic can reach it. | `src/engine/*`; test: *the engine imports nothing outside itself* |
| A run is a pure function of `(seed, difficulty, player actions)`. | `newRun(seed, hard)` at `src/engine/run.ts:117`; `replay()` at `src/engine/run.ts:283`; test: *a run is a function of seed and difficulty only* |
| Everything for sale is a card back, a felt, or a scoring animation. The catalog has no other kind. | `src/collectibles.ts:11` `Kind`; test: *purchases are cosmetic designs only* |
| Playing requires no account and no payment. Accounts exist only to hold collectibles, promo credit and posted scores. | `src/main.ts` routes; `worker/src/index.ts:281-283` `submitRun` accepts runs without an account |

## 2. Ericbucks are in-run only

They reset every run. They can't be stored, transferred, sold, or redeemed.

| Enforcement | Where |
|---|---|
| Ericbucks exist only as `RunState.bucks`, created by `newRun` and discarded when the run ends. | `src/engine/run.ts:63` (`bucks`), `src/engine/run.ts:117` (`newRun`) |
| No database table or column stores them. | `worker/schema.sql`; test: *no table or column stores them* |
| The Worker never reads them. A submitted run is the seed plus the list of moves; the server replays it and stores the seed, the moves, blinds cleared, scores and the win, never the currency. | `worker/src/index.ts:288` (replay), `:301-302` (stored columns); test: *the Worker never reads or stores them* |
| The client never persists run state. Browser storage holds only the account token and display preferences (difficulty toggle, equipped cosmetics). | `src/api.ts`; test: *the client never persists them* |
| No API route accepts, returns or converts ericbucks. | `worker/src/index.ts:336-358` router |

## 3. Tradeable collectibles never come from chance

They come from exactly two sources: fixed-price purchases shown before buying, and skill milestones.

| Enforcement | Where |
|---|---|
| Every design declares exactly one source: `default` (everyone has it), `price` (fixed cents), or `milestone` (a named skill condition). The `Source` type has no random variant; adding one is a type change a reviewer will see. | `src/collectibles.ts:5`; tests: *every design has exactly one non-random source*, *the Source type has no random variant* |
| Instances are created by exactly two statements: `mintPaid`, which mints only for a checkout already marked paid (by the Stripe webhook or by a promo-credit purchase), and a verified milestone. | `worker/src/index.ts:146-150` (`mintPaid`, called at `:187` for credit and `:247` for Stripe), `:317` (milestone); test: *instances are minted in exactly two places: paid checkout and verified milestone* |
| The price charged is the catalog price, and the locker shows it on the buy button before checkout. | `worker/src/index.ts:197` (Stripe), `:183` (credit), `src/ui/screens.ts:131`; test: *prices are fixed in the catalog and shown before buying* |
| Only `price` designs can be bought. | `worker/src/index.ts:172`; e2e: *only fixed-price designs are for sale; milestones and defaults are not* |
| Milestones are checked against the server's own replay of the run, not anything the client claims. Conditions: win on hard (*Eighth* card back), score 10,000 in one hand (*Ink* animation). Both are skill outcomes on a seed anyone can replay. | `src/collectibles.ts:35`, `worker/src/index.ts:288,315`; e2e: *runs are scored by server replay; tampered runs are rejected; daily board counts first attempt* |
| A milestone is granted once per account per design: the instance id is `m:<account>:<design>`. Restricted accounts receive no milestones. | `worker/src/index.ts:313,318` |
| Nothing in the Worker or catalog decides a collectible by chance. Neither uses `Math.random`. The Worker's only random values are account tokens and record ids (`randomId`, from `crypto.getRandomValues`); they never decide which design is minted or who gets it. The only randomness in the product that touches play is the game deal, from a published seed. | `worker/src/index.ts:32`; test: *instances are minted in exactly two places: paid checkout and verified milestone* (asserts no `Math.random`) |

**About the deal.** Card order comes from a seeded PRNG (xoshiro128\*\*, `src/engine/rng.ts`). It decides cards in a game of skill; it never decides a collectible. The seed is shown at the end of every run, and the open-source engine replays it exactly (`tests/engine.test.ts` *seed determinism: same seed and actions give the same run*). The daily seed is the date (`dailySeed`, `src/engine/rng.ts:73`), so every player gets the same shuffle, and only a player's first daily attempt is ranked (`worker/schema.sql:62`).

## 4. Transfers allowed, no cash marketplace, 30-day lock

| Enforcement | Where |
|---|---|
| A transfer is one guarded SQL update: it succeeds only if the caller owns the item and the lock has expired. Restricted accounts can neither send nor receive. Ownership is one column, so an item always has exactly one owner. | `worker/src/index.ts:119` (update), `:115` (restriction); `worker/schema.sql:18` `instances.owner`; test: *the lock is 30 days and enforced in the single transfer UPDATE*; TLA+: `SingleOwner`, `NoDuplication` |
| Purchased items lock for 30 days (`lock_until = purchase + 30 days`), whether paid by card or promo credit. Milestone items carry no lock (no payment to reverse). | `src/collectibles.ts:40`, `worker/src/index.ts:16,150` (purchase), `:317` (milestone, `lock_until` 0) |
| Refunds inside the lock window remove the item, which the buyer still holds by construction. | `worker/src/index.ts:257-263`; e2e: *refund inside the lock revokes the item*; TLA+: `Refund`, `RefundRevokes` |
| A chargeback, or a refund after the lock, removes the item if the buyer still holds it. If the buyer already transferred it, the item stays with its new holder and the buyer is restricted from buying, transferring and earning milestones. TLC found this case: without it, a buyer could transfer after the lock, then charge back. | `worker/src/index.ts:265-271`, restriction enforced at `:115`, `:168`, `:313`; e2e: *purchase → webhook → owned; redelivery mints nothing; lock blocks transfer; chargeback after transfer flags buyer*; TLA+: `Chargeback`, `SourceOK`, `LockHolds` |
| No route lists, prices, bids on or sells items between players, and no route moves money between players. Stripe Checkout charges the buyer for a catalog item and pays the house only. | `worker/src/index.ts:336-358` router; test: *no route moves money between players or lists items for sale* |
| A redelivered Stripe webhook cannot mint a second item: the instance id is the Checkout session id (`ON CONFLICT(id) DO NOTHING`). | `worker/src/index.ts:149,247`; e2e: *purchase → webhook → owned; redelivery mints nothing; lock blocks transfer; chargeback after transfer flags buyer*; TLA+: `Webhook`, `NoFreeMint` |
| Webhooks are authenticated with Stripe's HMAC-SHA256 signature and a 5-minute timestamp tolerance. | `worker/src/index.ts:220-231` (`verifyStripe`), `:235`; e2e: *purchase → webhook → owned; redelivery mints nothing; lock blocks transfer; chargeback after transfer flags buyer* (forged signature rejected) |

**Model check.** `spec/Collectibles.tla` models checkout, webhook redelivery, refund, chargeback, promo-credit purchases, milestone grants, transfers and time. TLC explores every interleaving for 3 accounts, 1 design, 2 sessions and a 3-day horizon with a 2-day lock (496,384 distinct states). It checks `NoDuplication`, `SingleOwner`, `SourceOK`, `NoFreeMint` and `RefundRevokes`, plus the temporal property `LockHolds`: ownership changes only after the lock, only between unrestricted accounts.

## 5. No investment framing

| Enforcement | Where |
|---|---|
| No player-facing source file or page uses investment language (invest, appreciate, gain value, grow in value, worth more, resale, resell, profit, rare, limited edition, scarce). The legal page uses these words only to deny them. | test: *no player-facing copy frames collectibles as appreciating* |
| The Stripe line item says: "Cosmetic only. No cash value. Does not affect gameplay." | `worker/src/index.ts:199` |
| Terms item 8: "Collectibles are not investments and are not offered as things that gain value." | `legal.html:34` |

## 6. No covert trading

| Enforcement | Where |
|---|---|
| Ownership changes in exactly one place: the owner's own authenticated transfer. Items are removed only by a refund or chargeback of the purchase that created them. There is no admin route, no house account, and no way to act as another user. | `worker/src/index.ts:119,262,269`; test: *ownership changes only through the owner's own transfer or a payment reversal* |
| Accounts authenticate with a bearer token whose SHA-256 is the only thing stored; the server cannot act as a player without that player's token. | `worker/src/index.ts:43` `auth`, `worker/schema.sql:6` `token_hash` |
| Every item's provenance is public: `GET /api/items/:id` returns the current owner and every transfer. | `worker/src/index.ts:353` (route), `:132` (`history`); e2e: *purchase → webhook → owned; redelivery mints nothing; lock blocks transfer; chargeback after transfer flags buyer* (provenance check); test: *transfer history is public* |

## 7. Visible disclosures

| Enforcement | Where |
|---|---|
| A "Legal" link is fixed to the corner of every screen, outside the app's own rendering, so no screen can hide it. | `index.html:13`; e2e: *legal link is on every screen*; test: *every page carries the Legal link* |
| The legal page opens with the plain statement: "Collectibles have no cash value from us. We never buy them back, never pay out for them, and never sell or exchange them for money." It carries Terms and Privacy. | `legal.html:23`; test: *the legal page states terms, privacy, and no cash value* |
| The locker, where every price is shown, repeats: "Cosmetic only. No cash value from us. Never changes play." | `src/ui/screens.ts:61`; test: *the locker repeats the no-cash-value statement next to prices* |

---

## Promo credit

Eric gives friends promo codes worth $100 of store credit. Credit is not ericbucks and not cash.

| Enforcement | Where |
|---|---|
| Credit is a separate integer column of cents, never negative, on the account. It has nothing to do with in-run ericbucks. | `worker/schema.sql:9` `accounts.credit_cents`; test: *credit is cents of store credit, separate from ericbucks, and never negative* |
| Credit buys only fixed-price cosmetics, through the same paid-checkout mint as Stripe purchases, so rules 1, 3 and 4 apply unchanged (including the 30-day transfer lock). | `worker/src/index.ts:172` (price-only check), `:178-190` (credit purchase), `:187` (`mintPaid`); test: *credit is spent only on fixed-price designs, through the same paid-checkout mint*; e2e: *promo code: $100 credit once per account, buys cosmetics without Stripe, never cash* |
| Credit moves in exactly two ways: a redemption adds it, a cosmetic purchase spends it. No route transfers, withdraws, refunds or converts it. | `worker/src/index.ts:100` (add), `:183` (spend); test: *no route transfers, withdraws or converts credit* |
| Codes are created only by Eric with `scripts/promo.sh` against D1 directly. Each code has a use limit and an optional expiry; each account redeems a code once. | `worker/schema.sql:66` `promo_codes`, `:74` `promo_redemptions`; test: *no API route creates promo codes* |
| TLA+ models credit purchases as paid checkouts with no reversible payment. All invariants hold. | `spec/Collectibles.tla` `CreditBuy` |

## Questions for review

1. **Player-to-player transfers.** We allow gifts and never touch money between players. Players can still arrange payment off-platform. Is a ban on off-platform sale in the Terms, plus account restriction on evidence of it, sufficient? Or should purchased items be non-transferable?
2. **Chargeback after transfer.** The item stays with the innocent recipient and the buyer's account is restricted. Is that the right allocation?
3. **Refund window.** Refunds are offered for 30 days, matching the lock. Does the refund language in the Terms satisfy consumer-protection and app-store rules in the target markets?
4. **Daily leaderboard.** It awards no prizes, only rank. Confirm that no-prize ranking keeps the daily mode outside contest and sweepstakes rules.
5. **Age.** No age gate today. Is one needed for cosmetic purchases without any chance element?
6. **Promo credit.** It is denominated in dollars ("$100 credit") because that is how Eric gives it, but it has no cash value, cannot be transferred or withdrawn, and buys only cosmetics. Confirm that promotional, non-redeemable credit stays outside gift-card and stored-value rules, and whether it should expire.
