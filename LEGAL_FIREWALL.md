# Legal firewall

ericbucks is a free skill game with cosmetic collectibles. Seven rules are its legal basis. This document maps each rule to the code that enforces it and the test that proves it, for review by a gaming attorney before Stripe goes live.

Three layers enforce every rule:

- **Code**: the line that makes the violation impossible or refused.
- **Tests**: `tests/firewall.test.ts` (static checks on the source, run in CI on every push), `tests/engine.test.ts` (property tests), `e2e/api.spec.ts` (the Worker against a local D1 database).
- **Model checking**: `spec/Collectibles.tla`, checked with TLC (`npm run tlc`).

Payments stay in Stripe test mode until the review is done: `worker/src/index.ts:127` refuses a live key unless the Worker variable `STRIPE_LIVE` equals `approved`, which only Eric sets.

---

## 1. No money buys chance

Nobody pays to play, and nothing paid changes odds, scores, or in-run currency.

| Enforcement | Where |
|---|---|
| The game engine is a closed module. It imports nothing outside `src/engine/`, so no account, purchase or cosmetic can reach it. | `src/engine/*`; test: *rule 1 › the engine imports nothing outside itself* |
| A run is a pure function of `(seed, difficulty, player actions)`. | `newRun(seed, hard)` at `src/engine/run.ts:117`; `replay()` at `:283`; test: *a run is a function of seed and difficulty only* |
| Everything for sale is a card back, a felt, or a scoring animation. The catalog has no other kind. | `src/collectibles.ts` `Kind`; test: *purchases are cosmetic designs only* |
| Playing requires no account and no payment. Accounts exist only to hold collectibles and post scores. | `src/main.ts` routes; `worker/src/index.ts` `submitRun` accepts anonymous runs |

## 2. Ericbucks are in-run only

They reset every run. They can't be stored, transferred, sold, or redeemed.

| Enforcement | Where |
|---|---|
| Ericbucks exist only as `RunState.bucks`, created by `newRun` and discarded when the run ends. | `src/engine/run.ts:2`, `newRun` |
| No database table or column stores them. | `worker/schema.sql`; test: *no table or column stores them* |
| The Worker never reads them. A submitted run is the seed plus the list of moves; the server replays it and stores the blinds cleared and the score, never the currency. | `worker/src/index.ts:244`; test: *the Worker never reads or stores them* |
| The client never persists run state. Browser storage holds only the account token and display preferences. | `src/api.ts`; test: *the client never persists them* |
| No API route accepts, returns or converts ericbucks. | `worker/src/index.ts` router |

## 3. Tradeable collectibles never come from chance

They come from exactly two sources: fixed-price purchases shown before buying, and skill milestones.

| Enforcement | Where |
|---|---|
| Every design declares exactly one source: `default` (everyone has it), `price` (fixed cents), or `milestone` (a named skill condition). The `Source` type has no random variant; adding one is a type change a reviewer will see. | `src/collectibles.ts:5`; tests: *every design has exactly one non-random source*, *the Source type has no random variant* |
| Instances are created in exactly two places: a paid Stripe Checkout session, and a verified milestone. | `worker/src/index.ts:201` (purchase), `:273` (milestone); test: *instances are minted in exactly two places* |
| The price charged is the catalog price, and the locker shows it on the buy button before checkout. | `worker/src/index.ts:150`, `src/ui/screens.ts:107`; test: *prices are fixed in the catalog and shown before buying* |
| Only `price` designs can be bought. | `worker/src/index.ts:143`; e2e: *only fixed-price designs are for sale* |
| Milestones are checked against the server's own replay of the run, not anything the client claims. Conditions: win on hard (*Eighth* card back), score 10,000 in one hand (*Ink* animation). Both are skill outcomes on a seed anyone can replay. | `src/collectibles.ts:35`, `worker/src/index.ts:244,270`; e2e: *runs are scored by server replay; tampered runs are rejected* |
| A milestone is granted once per account per design: the instance id is `m:<account>:<design>`. | `worker/src/index.ts:273` |
| No randomness exists anywhere in the Worker or catalog. The only randomness in the product is the game deal, from a published seed. | test: *instances are minted in exactly two places* (asserts no `Math.random`) |

**About the deal.** Card order comes from a seeded PRNG (xoshiro128\*\*, `src/engine/rng.ts`). It decides cards in a game of skill; it never decides a collectible. The seed is shown at the end of every run, and the open-source engine replays it exactly (`tests/engine.test.ts` *seed determinism*). The daily seed is the date (`dailySeed`, `src/engine/rng.ts:73`), so every player gets the same shuffle, and only a player's first daily attempt is ranked (`worker/schema.sql:60`).

## 4. Transfers allowed, no cash marketplace, 30-day lock

| Enforcement | Where |
|---|---|
| A transfer is one guarded SQL update: it succeeds only if the caller owns the item and the lock has expired. Ownership is one column, so an item always has exactly one owner. | `worker/src/index.ts:97`; `worker/schema.sql` `instances.owner`; test: *the lock is 30 days and enforced in the single transfer UPDATE* |
| Purchased items lock for 30 days (`lock_until = purchase + 30 days`). Milestone items carry no lock (no payment to reverse). | `src/collectibles.ts:40`, `worker/src/index.ts:201` |
| Refunds are honored inside the lock window and remove the item, which the buyer still holds by construction. | `worker/src/index.ts:218`; e2e: *refund inside the lock revokes the item*; TLA+: `RefundRevokes` |
| A chargeback after a legitimate transfer leaves the item with its new holder and restricts the buyer from buying or transferring. TLC found this case: without it, a buyer could transfer after the lock, then charge back. | `worker/src/index.ts:225-226`, `:93`; e2e: *chargeback after transfer flags buyer*; TLA+: `SourceOK`, `LockHolds` |
| No route lists, prices, bids on or sells items between players, and no route moves money between players. Stripe Checkout charges the buyer for a catalog item and pays the house only. | `worker/src/index.ts` router; test: *no route moves money between players or lists items for sale* |
| A redelivered Stripe webhook cannot mint a second item: the instance id is the Checkout session id (`ON CONFLICT DO NOTHING`). | `worker/src/index.ts:202`; e2e: *redelivery mints nothing*; TLA+: `NoFreeMint` |
| Webhooks are authenticated with Stripe's HMAC signature and a 5-minute timestamp tolerance. | `worker/src/index.ts:173`; e2e: *forged signature is rejected* |

**Model check.** `spec/Collectibles.tla` models checkout, webhook redelivery, refund, chargeback, milestone grants, transfers and time. TLC explores every interleaving for 3 accounts, 2 sessions and a 3-day horizon with a 2-day lock (496,384 distinct states, including promo-credit purchases). It checks `NoDuplication`, `SingleOwner`, `SourceOK`, `NoFreeMint` and `RefundRevokes`, plus the temporal property `LockHolds`: ownership changes only after the lock, only between unrestricted accounts.

## 5. No investment framing

| Enforcement | Where |
|---|---|
| No player-facing source file or page uses investment language (invest, appreciate, gain value, worth more, resale, profit, rare, limited edition, scarce). The legal page may use these words only to deny them. | test: *no player-facing copy frames collectibles as appreciating* |
| The Stripe line item says: "Cosmetic only. No cash value. Does not affect gameplay." | `worker/src/index.ts` `checkout` |
| Terms item 7: "Collectibles are not investments and are not offered as things that gain value." | `legal.html` |

## 6. No covert trading

| Enforcement | Where |
|---|---|
| Ownership changes in exactly one place: the owner's own authenticated transfer. Items are removed only by a refund or chargeback of the purchase that created them. There is no admin route, no house account, and no way to act as another user. | `worker/src/index.ts:97,218,225`; test: *ownership changes only through the owner's own transfer or a payment reversal* |
| Accounts authenticate with a bearer token whose SHA-256 is the only thing stored; the server cannot act as a player without that player's token. | `worker/src/index.ts` `auth`, `worker/schema.sql` `token_hash` |
| Every item's provenance is public: `GET /api/items/:id` returns the current owner and every transfer. | `worker/src/index.ts:308`; e2e: *provenance is public*; test: *transfer history is public* |

## 7. Visible disclosures

| Enforcement | Where |
|---|---|
| A "Legal" link is fixed to the corner of every screen, outside the app's own rendering, so no screen can hide it. | `index.html:13`; e2e: *legal link is on every screen*; test: *every page carries the Legal link* |
| The legal page opens with the plain statement: "Collectibles have no cash value from us. We never buy them back, never pay out for them, and never sell or exchange them for money." It carries Terms and Privacy. | `legal.html`; test: *the legal page states terms, privacy, and no cash value* |
| The locker, where every price is shown, repeats: "Cosmetic only. No cash value from us. Never changes play." | `src/ui/screens.ts:61`; test: *the locker repeats the no-cash-value statement* |

---

## Promo credit

Eric gives friends promo codes worth $100 of store credit. Credit is not ericbucks and not cash.

| Enforcement | Where |
|---|---|
| Credit is a separate integer column of cents, never negative, on the account. It has nothing to do with in-run ericbucks. | `worker/schema.sql` `accounts.credit_cents`; test: *credit is cents of store credit, separate from ericbucks* |
| Credit buys only fixed-price cosmetics, through the same paid-checkout mint as Stripe purchases, so rules 1, 3 and 4 apply unchanged (including the 30-day transfer lock). | `worker/src/index.ts` `checkout`, `mintPaid`; test: *credit is spent only on fixed-price designs*; e2e: *promo code* |
| Credit moves in exactly two ways: a redemption adds it, a cosmetic purchase spends it. No route transfers, withdraws, refunds or converts it. | test: *no route transfers, withdraws or converts credit* |
| Codes are created only by Eric with `scripts/promo.sh` against D1 directly. Each code has a use limit; each account redeems a code once. | `worker/schema.sql` `promo_codes`, `promo_redemptions`; test: *no API route creates promo codes* |
| TLA+ models credit purchases as paid checkouts with no reversible payment. All invariants hold. | `spec/Collectibles.tla` `CreditBuy` |

## Questions for review

1. **Player-to-player transfers.** We allow gifts and never touch money between players. Players can still arrange payment off-platform. Is a ban on off-platform sale in the Terms, plus account restriction on evidence of it, sufficient? Or should purchased items be non-transferable?
2. **Chargeback after transfer.** The item stays with the innocent recipient and the buyer's account is restricted. Is that the right allocation?
3. **Refund window.** Refunds are offered for 30 days, matching the lock. Does the refund language in the Terms satisfy consumer-protection and app-store rules in the target markets?
4. **Daily leaderboard.** It awards no prizes, only rank. Confirm that no-prize ranking keeps the daily mode outside contest and sweepstakes rules.
5. **Age.** No age gate today. Is one needed for cosmetic purchases without any chance element?
6. **Promo credit.** It is denominated in dollars ("$100 credit") because that is how Eric gives it, but it has no cash value, cannot be transferred or withdrawn, and buys only cosmetics. Confirm that promotional, non-redeemable credit stays outside gift-card and stored-value rules, and whether it should expire.
