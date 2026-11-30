// Balance check: how far the greedy reference bot gets over many seeds.
import { botAction, newRun, step } from "../src/engine";
for (const hard of [false, true]) {
  const dist: Record<string, number> = {};
  for (let i = 0; i < 200; i++) {
    let s = newRun("bal-" + i, hard);
    while (s.phase !== "won" && s.phase !== "lost") s = step(s, botAction(s));
    const k = s.phase === "won" ? "won" : "ante " + s.ante;
    dist[k] = (dist[k] ?? 0) + 1;
  }
  console.log(hard ? "hard" : "normal", dist);
}
