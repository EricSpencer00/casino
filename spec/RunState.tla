---------------------------- MODULE RunState ----------------------------
(* The run state machine of src/engine/run.ts, abstracted.
   Cards are counted, not named; score progress is nondeterministic.
   TLC checks: no stuck state (deadlock off for terminal phases only),
   the hand never empties while hands remain, and every phase is reachable
   (see Reach* invariants, which check.sh expects TLC to violate). *)
EXTENDS Naturals

CONSTANTS Antes,        \* 8 in the game; small values keep TLC fast
          BaseHands, BaseDiscards, BaseHandSize, MaxPlay, Deck,
          MaxExtraHands, MaxExtraDiscards, MaxExtraHandSize

VARIABLES phase, ante, blind, hands, discards, handSize, hand, draw, progress, fiveOnly

vars == <<phase, ante, blind, hands, discards, handSize, hand, draw, progress, fiveOnly>>

Phases == {"blind", "shop", "won", "lost"}
Min(a, b) == IF a < b THEN a ELSE b

TypeOK ==
  /\ phase \in Phases
  /\ ante \in 1..Antes
  /\ blind \in 0..2
  /\ hands \in 0..(BaseHands + MaxExtraHands)
  /\ discards \in 0..(BaseDiscards + MaxExtraDiscards)
  /\ hand \in 0..(BaseHandSize + MaxExtraHandSize)
  /\ draw \in 0..Deck
  /\ progress \in BOOLEAN

\* Entering a blind: modifiers bought in the shop may add hands, discards, hand size.
\* The boss blind (blind = 2) may carry the "play exactly five" rule.
StartBlind(a, b) ==
  \E eh \in 0..MaxExtraHands, ed \in 0..MaxExtraDiscards, es \in 0..MaxExtraHandSize, fo \in BOOLEAN :
    /\ phase' = "blind" /\ ante' = a /\ blind' = b
    /\ hands' = BaseHands + eh
    /\ discards' = BaseDiscards + ed
    /\ handSize' = BaseHandSize + es
    /\ hand' = BaseHandSize + es
    /\ draw' = Deck - (BaseHandSize + es)
    /\ progress' = FALSE
    /\ fiveOnly' = (fo /\ b = 2)

Init ==
  \E eh \in 0..MaxExtraHands, ed \in 0..MaxExtraDiscards, es \in 0..MaxExtraHandSize :
    /\ phase = "blind" /\ ante = 1 /\ blind = 0
    /\ hands = BaseHands + eh /\ discards = BaseDiscards + ed
    /\ handSize = BaseHandSize + es /\ hand = BaseHandSize + es
    /\ draw = Deck - (BaseHandSize + es)
    /\ progress = FALSE /\ fiveOnly = FALSE

\* Mirrors run.ts: a play must use 1..MaxPlay cards; under the five-only boss it must
\* use min(5, hand) cards.
PlaySizes == IF fiveOnly THEN {Min(MaxPlay, hand)} ELSE 1..Min(MaxPlay, hand)

Refill(k) == /\ hand' = hand - k + Min(handSize - (hand - k), draw)
             /\ draw' = draw - Min(handSize - (hand - k), draw)

Play ==
  /\ phase = "blind" /\ hands > 0
  /\ \E k \in PlaySizes : k >= 1 /\
     \E met \in BOOLEAN :          \* did this hand reach the target?
       /\ hands' = hands - 1
       /\ progress' = met
       /\ IF met
            THEN /\ phase' = IF ante = Antes /\ blind = 2 THEN "won" ELSE "shop"
                 /\ hand' = hand - k /\ draw' = draw
            ELSE IF hands = 1
              THEN /\ phase' = "lost" /\ hand' = hand - k /\ draw' = draw
              ELSE /\ phase' = "blind" /\ Refill(k)
  /\ UNCHANGED <<ante, blind, discards, handSize, fiveOnly>>

Discard ==
  /\ phase = "blind" /\ discards > 0
  /\ \E k \in 1..Min(MaxPlay, hand) :
       /\ discards' = discards - 1
       /\ Refill(k)
  /\ UNCHANGED <<phase, ante, blind, hands, handSize, progress, fiveOnly>>

\* Buy, sell, reroll, move change only modifiers and ericbucks: stutter here.
ShopNext ==
  /\ phase = "shop"
  /\ IF blind = 2 THEN StartBlind(ante + 1, 0) ELSE StartBlind(ante, blind + 1)

Done == phase \in {"won", "lost"} /\ UNCHANGED vars

Next == Play \/ Discard \/ ShopNext \/ Done

Spec == Init /\ [][Next]_vars /\ WF_vars(Play) /\ WF_vars(ShopNext)

------------------------------------------------------------------------------
\* Safety

\* Never in a blind with hands to play and nothing playable.
NoStuckBlind == phase = "blind" => (hands > 0 /\ hand >= 1 /\ PlaySizes /= {})

\* A live blind always has a legal play available.
LiveHasMove == phase \in {"blind", "shop"} => ENABLED (Play \/ Discard \/ ShopNext)

\* Liveness: every run ends.
Terminates == <>(phase \in {"won", "lost"})

\* Reachability probes: check.sh asserts TLC finds a counterexample to each.
ReachWon == phase /= "won"
ReachLost == phase /= "lost"
ReachShop == phase /= "shop"
ReachBoss == ~(phase = "blind" /\ blind = 2 /\ ante = Antes)
=============================================================================
