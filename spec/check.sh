#!/bin/sh
# Model-checks both specs with TLC. Collectibles runs with -deadlock: its clock is bounded, so the last tick is a terminal state by construction.
# Reach* probes must be violated (proves reachability).
set -e
cd "$(dirname "$0")"
JAR=${TLA2TOOLS:-/opt/tla/tla2tools.jar}
tlc() { java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -cleanup "$@"; }
tlc -config RunState.cfg RunState.tla | tail -6
tlc -deadlock -config Collectibles.cfg Collectibles.tla | tail -6
for p in ReachWon ReachLost ReachShop ReachBoss; do
  sed "s/^INVARIANTS.*/INVARIANTS $p/; /^PROPERTIES/d" RunState.cfg > Reach.cfg
  if tlc -deadlock -config Reach.cfg RunState.tla > reach.out 2>&1; then echo "FAIL: $p unreachable"; exit 1; fi
  grep -q "is violated" reach.out && echo "ok: $p reachable"
done
rm -f Reach.cfg reach.out
