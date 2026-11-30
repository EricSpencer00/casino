--------------------------- MODULE Collectibles ---------------------------
(* Ownership and transfer protocol of worker/src (D1 tables `instances`,
   `checkouts`, `transfers`).
   - Purchase: a Stripe Checkout session is created; its webhook may be
     delivered any number of times; the first delivery mints one instance.
   - Milestone: a verified skill milestone mints one instance, once per
     (account, design).
   - Transfer: owner-initiated only, after the 30-day lock on purchased items.
   - Refund/chargeback: revokes a purchased instance still in the buyer's hands.
   Checks: no duplication, single owner, lock holds, transfers only by owner. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Accounts, Designs, Sessions, Lock, MaxTime, NONE

VARIABLES
  now,        \* days
  checkout,   \* Sessions -> [acct, design, state \in {"none","open","paid","refunded"}]
  inst,       \* set of instance records minted
  milestone,  \* set of <<acct, design>> already granted
  flagged     \* accounts that charged back an item they had already transferred

vars == <<now, checkout, inst, milestone, flagged>>

Ids == Sessions \cup (Accounts \X Designs)   \* instance id = session id or milestone key

Init ==
  /\ now = 0
  /\ checkout = [s \in Sessions |-> [acct |-> NONE, design |-> NONE, state |-> "none", via |-> "stripe"]]
  /\ inst = {}
  /\ milestone = {}
  /\ flagged = {}

Instance(id) == CHOOSE r \in inst : r.id = id
Minted(id) == \E r \in inst : r.id = id

Tick == now < MaxTime /\ now' = now + 1 /\ UNCHANGED <<checkout, inst, milestone, flagged>>

OpenCheckout(s, a, d) ==
  /\ a \notin flagged
  /\ checkout[s].state = "none"
  /\ checkout' = [checkout EXCEPT ![s] = [acct |-> a, design |-> d, state |-> "open", via |-> "stripe"]]
  /\ UNCHANGED <<now, inst, milestone, flagged>>

\* Stripe webhook "checkout.session.completed", possibly redelivered.
\* worker: INSERT ... ON CONFLICT(id) DO NOTHING, keyed by session id.
Webhook(s) ==
  /\ checkout[s].state \in {"open", "paid"} /\ checkout[s].via = "stripe"
  /\ checkout' = [checkout EXCEPT ![s].state = "paid"]
  /\ inst' = IF Minted(s) THEN inst
             ELSE inst \cup {[id |-> s, design |-> checkout[s].design, owner |-> checkout[s].acct,
                              buyer |-> checkout[s].acct, lockUntil |-> now + Lock, paid |-> TRUE]}
  /\ UNCHANGED <<now, milestone, flagged>>

\* Promo credit purchase: debit, paid checkout and mint in one transaction. No payment exists,
\* so no refund or chargeback can follow. Credit balances are abstracted away.
CreditBuy(s, a, d) ==
  /\ a \notin flagged
  /\ checkout[s].state = "none"
  /\ checkout' = [checkout EXCEPT ![s] = [acct |-> a, design |-> d, state |-> "paid", via |-> "credit"]]
  /\ inst' = inst \cup {[id |-> s, design |-> d, owner |-> a, buyer |-> a, lockUntil |-> now + Lock, paid |-> TRUE]}
  /\ UNCHANGED <<now, milestone, flagged>>

\* Refund: only inside the lock window, so the buyer still holds the item; it is revoked.
Refund(s) ==
  /\ checkout[s].state = "paid" /\ checkout[s].via = "stripe"
  /\ \E r \in inst : r.id = s /\ now < r.lockUntil
  /\ checkout' = [checkout EXCEPT ![s].state = "refunded"]
  /\ inst' = {r \in inst : r.id /= s}
  /\ UNCHANGED <<now, milestone, flagged>>

\* Chargeback: any time. Revoke if the buyer still holds the item; otherwise the item stays
\* with its innocent holder and the buyer is flagged (no more purchases or transfers).
Chargeback(s) ==
  /\ checkout[s].state = "paid" /\ checkout[s].via = "stripe"
  /\ checkout' = [checkout EXCEPT ![s].state = "disputed"]
  /\ LET held == {r \in inst : r.id = s /\ r.owner = r.buyer} IN
       /\ inst' = inst \ held
       /\ flagged' = IF held = {} THEN flagged \cup {checkout[s].acct} ELSE flagged
  /\ UNCHANGED <<now, milestone>>

GrantMilestone(a, d) ==
  /\ <<a, d>> \notin milestone
  /\ milestone' = milestone \cup {<<a, d>>}
  /\ inst' = inst \cup {[id |-> <<a, d>>, design |-> d, owner |-> a, buyer |-> NONE, lockUntil |-> 0, paid |-> FALSE]}
  /\ UNCHANGED <<now, checkout, flagged>>

\* worker: UPDATE instances SET owner = :to WHERE id = :id AND owner = :caller AND lock_until <= :now
Transfer(id, from, to) ==
  /\ \E r \in inst :
       /\ r.id = id /\ r.owner = from /\ from /= to /\ now >= r.lockUntil /\ from \notin flagged /\ to \notin flagged
       /\ inst' = (inst \ {r}) \cup {[r EXCEPT !.owner = to]}
  /\ UNCHANGED <<now, checkout, milestone, flagged>>

Next ==
  \/ Tick
  \/ \E s \in Sessions, a \in Accounts, d \in Designs : OpenCheckout(s, a, d) \/ CreditBuy(s, a, d)
  \/ \E s \in Sessions : Webhook(s) \/ Refund(s) \/ Chargeback(s)
  \/ \E a \in Accounts, d \in Designs : GrantMilestone(a, d)
  \/ \E r \in inst, to \in Accounts : Transfer(r.id, r.owner, to)

Spec == Init /\ [][Next]_vars

------------------------------------------------------------------------------
\* No item duplicated: each id appears at most once.
NoDuplication == \A r1, r2 \in inst : r1.id = r2.id => r1 = r2

\* Ownership always single and real.
SingleOwner == \A r \in inst : r.owner \in Accounts

\* Every instance has exactly one legitimate source.
SourceOK == \A r \in inst :
  \/ (r.paid /\ r.id \in Sessions /\ checkout[r.id].state = "paid")
  \/ (r.paid /\ r.id \in Sessions /\ checkout[r.id].state = "disputed" /\ r.owner /= r.buyer /\ r.buyer \in flagged)
  \/ (~r.paid /\ r.id \in milestone)

NoFreeMint == Cardinality({r \in inst : r.paid}) <= Cardinality({s \in Sessions : checkout[s].state \in {"paid", "disputed"}})

\* A refunded purchase is never in circulation.
RefundRevokes == \A r \in inst : r.paid => checkout[r.id].state /= "refunded"

\* Ownership changes only by a transfer: after the lock, between unflagged accounts,
\* from the owner of record. Checked on every step.
LockHolds == [][\A r \in inst : \A r2 \in inst' :
                 (r.id = r2.id /\ r.owner /= r2.owner) =>
                   (now >= r.lockUntil /\ r.owner \notin flagged /\ r2.owner \notin flagged)]_vars
=============================================================================
