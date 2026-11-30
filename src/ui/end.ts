// Run end: the number, the seed (provably fair), and what's next.
import { ANTES, BLINDS_PER_ANTE } from "../engine";
import { DESIGN } from "../collectibles";
import { DUR, KICK, SPRING } from "../design/motion";
import { api, token } from "../api";
import { count, kick, move, set } from "./fx";
import { fmt } from "./format";
import type { RunView } from "./runView";

export function openEnd(v: RunView, host: HTMLElement, go: (to: "home" | "replay") => void) {
  const s = v.state;
  const won = s.phase === "won";
  const p = document.createElement("section");
  p.className = "panel end" + (won ? " won" : "");
  const blinds = Array.from({ length: ANTES * BLINDS_PER_ANTE }, (_, i) => `<i class="${i < s.stats.cleared ? "done" : ""}"></i>`).join("");
  p.innerHTML = `
    <div class="track">${blinds}</div>
    <div class="score"><b class="n">0</b></div>
    <div class="seed"><span>${s.seed}${s.hard ? " · hard" : ""}</span><button class="copy" aria-label="Copy replay link">⧉</button></div>
    <div class="post"></div>
    <div class="row">
      <button class="btn ghost home">Home</button>
      <button class="btn again">Replay seed</button>
    </div>`;
  host.appendChild(p);
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => p.querySelector(sel) as T;
  q(".home").onclick = () => go("home");
  q(".again").onclick = () => go("replay");
  q(".copy").onclick = () => {
    const u = new URL(location.href);
    u.search = `?seed=${encodeURIComponent(s.seed)}${s.hard ? "&hard" : ""}`;
    navigator.clipboard?.writeText(u.toString()).then(() => kick(q(".copy")));
  };

  set(p, { y: host.clientHeight });
  move(p, { y: 0 }, SPRING.panel).then(async () => {
    await count(0, s.stats.total, (x) => (q(".score .n").textContent = fmt(x)), DUR.count);
    kick(q(".score .n"), KICK.end);
  });

  const post = q(".post");
  const submit = async () => {
    try {
      const r = await api.submit(s.seed, s.hard, v.log);
      post.innerHTML = r.granted.map((id) => `<div class="granted"><img src="${import.meta.env.BASE_URL}${DESIGN.get(id)?.asset ?? "coin.png"}" alt=""><b>${DESIGN.get(id)?.name}</b></div>`).join("");
      for (const el of post.querySelectorAll<HTMLElement>(".granted")) {
        set(el, { y: 60, scale: 0.6 });
        move(el, { y: 0, scale: 1 }, SPRING.deal);
      }
    } catch {
      /* offline: the run still happened; nothing to show */
    }
  };
  if (token()) submit();
  else if (s.seed.startsWith("daily-")) {
    post.innerHTML = `<form class="join"><input name="h" placeholder="handle" autocomplete="nickname" maxlength="20" required><button class="btn">Post</button></form>`;
    post.querySelector("form")!.onsubmit = async (e) => {
      e.preventDefault();
      const input = post.querySelector("input") as HTMLInputElement;
      input.setCustomValidity("");
      const h = input.value.trim();
      try {
        await api.join(h);
        post.innerHTML = "";
        submit();
      } catch (err) {
        kick(post.querySelector("input")!);
        (post.querySelector("input") as HTMLInputElement).setCustomValidity((err as Error).message);
        (post.querySelector("input") as HTMLInputElement).reportValidity();
        setTimeout(() => (post.querySelector("input") as HTMLInputElement)?.setCustomValidity(""), 0); // shown once; never blocks a retry
      }
    };
    (post.querySelector("input") as HTMLInputElement).oninput = (e) => {
      (e.target as HTMLInputElement).setCustomValidity(""); // a failed Post never blocks the next one
    };
  }
}
