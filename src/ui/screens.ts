// Home, locker, leaderboard.
import { CATALOG, Design, DESIGN, price, TRANSFER_LOCK_DAYS } from "../collectibles";
import { api, Item, Me, prefs, token } from "../api";
import { KICK, SPRING } from "../design/motion";
import { kick, move, set } from "./fx";
import { fmt } from "./format";

const base = import.meta.env.BASE_URL;

function panel(host: HTMLElement, cls: string, html: string) {
  const p = document.createElement("section");
  p.className = "panel " + cls;
  p.innerHTML = html;
  host.appendChild(p);
  set(p, { y: 40 });
  move(p, { y: 0 }, SPRING.panel);
  return p;
}

export function home(host: HTMLElement, go: (to: string, opts?: { hard: boolean }) => void) {
  const hard = prefs.get("hard", "0") === "1";
  const p = panel(
    host,
    "home",
    `<h1 class="mark">ericbucks</h1>
     <div class="stack">
       <button class="btn daily">Daily</button>
       <button class="btn ghost free">Free play</button>
       <button class="toggle ${hard ? "on" : ""}" aria-pressed="${hard}"><i></i>Hard</button>
     </div>
     <nav class="links"><button class="to-locker">Locker</button><button class="to-board">Board</button></nav>`,
  );
  const t = p.querySelector<HTMLElement>(".toggle")!;
  t.onclick = () => {
    const on = !t.classList.contains("on");
    t.classList.toggle("on", on);
    t.setAttribute("aria-pressed", String(on));
    prefs.set("hard", on ? "1" : "0");
    kick(t.querySelector("i")!, KICK.toggle);
  };
  const isHard = () => t.classList.contains("on");
  p.querySelector<HTMLElement>(".daily")!.onclick = () => go("daily", { hard: isHard() });
  p.querySelector<HTMLElement>(".free")!.onclick = () => go("free", { hard: isHard() });
  p.querySelector<HTMLElement>(".to-locker")!.onclick = () => go("locker");
  p.querySelector<HTMLElement>(".to-board")!.onclick = () => go("board");
}

// ---------------------------------------------------------------- locker

export const equipped = (kind: "back" | "felt" | "anim") => prefs.get("equip." + kind, kind === "back" ? "back.house" : kind === "felt" ? "felt.white" : "anim.heat");

const MILESTONE_TEXT: Record<string, string> = { "hard-win": "Win on hard", "hand-10k": "10,000 hand" };

function swatch(d: Design) {
  if (d.kind === "back") return `<img src="${base}${d.asset}" alt="">`;
  if (d.kind === "felt") return d.asset ? `<span class="felt" style="background-image:url(${base}${d.asset})"></span>` : `<span class="felt"></span>`;
  return `<span class="anim anim-${d.id.slice(5)}"><i></i><i></i><i></i></span>`;
}

export async function locker(host: HTMLElement, back: () => void) {
  const p = panel(host, "locker", `<button class="x" aria-label="Close">←</button><div class="who"></div><p class="note">Cosmetic only. No cash value from us. Never changes play. Purchases transfer after ${TRANSFER_LOCK_DAYS} days.</p><div class="grid"></div>`);
  p.querySelector<HTMLElement>(".x")!.onclick = () => {
    p.remove();
    back();
  };
  let me: Me | null = null;
  if (token()) me = await api.me().catch(() => null);
  const who = p.querySelector<HTMLElement>(".who")!;
  if (me) {
    who.innerHTML = `<b>${me.handle}</b><span class="credit"></span><form class="promo"><input name="c" placeholder="Promo code" maxlength="32" autocomplete="off" autocapitalize="characters" required><button class="btn ghost">Redeem</button></form>`;
    const showCredit = () => {
      const c = who.querySelector<HTMLElement>(".credit")!;
      c.textContent = me!.credit > 0 ? price(me!.credit) + " credit" : "";
    };
    showCredit();
    const form = who.querySelector<HTMLFormElement>(".promo")!;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const input = form.querySelector("input")!;
      try {
        me!.credit = (await api.redeem(input.value)).credit;
        input.value = "";
        showCredit();
        kick(who.querySelector(".credit")!, KICK.toggle);
        render();
      } catch (err) {
        input.setCustomValidity((err as Error).message);
        input.reportValidity();
        input.setCustomValidity("");
      }
    };
  }
  else {
    who.innerHTML = `<form class="join"><input name="h" placeholder="handle" maxlength="20" required><button class="btn">Join</button></form>`;
    who.querySelector("form")!.onsubmit = async (e) => {
      e.preventDefault();
      const input = who.querySelector("input")!;
      try {
        await api.join(input.value.trim());
        p.remove();
        locker(host, back);
      } catch (err) {
        input.setCustomValidity((err as Error).message);
        input.reportValidity();
        input.setCustomValidity("");
      }
    };
  }
  const owned = new Map<string, Item>((me?.items ?? []).map((i) => [i.design, i]));
  const grid = p.querySelector<HTMLElement>(".grid")!;
  const render = () => {
    grid.innerHTML = "";
    for (const kind of ["back", "felt", "anim"] as const) {
      const row = document.createElement("div");
      row.className = "kind";
      for (const d of CATALOG.filter((x) => x.kind === kind)) {
        const have = d.source.type === "default" || owned.has(d.id);
        const on = equipped(kind) === d.id;
        const t = document.createElement("div");
        // Unowned milestone designs show as an empty frame: their look (red, for Eighth) is earned.
        t.className = "item" + (on ? " on" : "") + (!have && d.source.type === "milestone" ? " earn" : "");
        t.dataset.design = d.id;
        const item = owned.get(d.id);
        const lockLeft = item && item.lock_until > Date.now();
        t.innerHTML = `<button class="pick">${!have && d.source.type === "milestone" ? "" : swatch(d)}</button><b>${d.name}</b>${
          have
            ? item
              ? `<button class="give" ${lockLeft ? "disabled" : ""}>${lockLeft ? new Date(item.lock_until).toISOString().slice(5, 10) : "Give"}</button>`
              : ""
            : d.source.type === "price"
              ? `<button class="buy">${price(d.source.cents)}</button>`
              : d.source.type === "milestone"
                ? `<span class="how">${MILESTONE_TEXT[d.source.key]}</span>`
                : ""
        }`;
        t.querySelector<HTMLElement>(".pick")!.onclick = () => {
          if (!have) return void kick(t);
          prefs.set("equip." + kind, d.id);
          applyCosmetics();
          render();
        };
        t.querySelector<HTMLElement>(".buy")?.addEventListener("click", async () => {
          if (!me) return void kick(who);
          try {
            const r = await api.checkout(d.id);
            if (r.url) location.href = r.url;
            else if (me && d.source.type === "price") {
              // Paid from promo credit: refresh ownership and balance from the server.
              const fresh = await api.me();
              me.credit = fresh.credit;
              for (const i of fresh.items) owned.set(i.design, i);
              who.querySelector<HTMLElement>(".credit")!.textContent = me.credit > 0 ? price(me.credit) + " credit" : "";
              render();
            }
          } catch (err) {
            alert((err as Error).message);
          }
        });
        t.querySelector<HTMLElement>(".give")?.addEventListener("click", async () => {
          const to = prompt("Give " + d.name + " to handle");
          if (!to || !item) return;
          try {
            await api.transfer(item.id, to.trim());
            owned.delete(d.id);
            if (equipped(kind) === d.id) prefs.set("equip." + kind, kind === "back" ? "back.house" : kind === "felt" ? "felt.white" : "anim.heat");
            applyCosmetics();
            render();
          } catch (err) {
            alert((err as Error).message);
          }
        });
        row.appendChild(t);
      }
      grid.appendChild(row);
    }
  };
  render();
}

/** Apply equipped cosmetics, falling back to defaults for anything not owned on this device's last sync. */
export function applyCosmetics() {
  const felt = DESIGN.get(equipped("felt"));
  document.body.classList.toggle("felt", !!felt?.asset);
  if (felt?.asset) document.body.style.setProperty("--felt", `url(${base}${felt.asset})`);
  document.body.dataset.anim = equipped("anim").slice(5);
}

export const backUrl = () => base + (DESIGN.get(equipped("back"))?.asset ?? "backs/house.webp");

// ---------------------------------------------------------------- board

export async function board(host: HTMLElement, back: () => void) {
  const day = new Date().toISOString().slice(0, 10);
  let hard = prefs.get("hard", "0") === "1";
  const p = panel(host, "leaders", `<button class="x" aria-label="Close">←</button><div class="head"><b>${day}</b><button class="toggle ${hard ? "on" : ""}" aria-pressed="${hard}"><i></i>Hard</button></div><ol class="rows"></ol>`);
  p.querySelector<HTMLElement>(".x")!.onclick = () => {
    p.remove();
    back();
  };
  const load = async () => {
    const ol = p.querySelector<HTMLElement>(".rows")!;
    try {
      const { rows } = await api.board(day, hard);
      ol.innerHTML = rows
        .map((r) => `<li class="${r.won ? "won" : ""}"><b>${r.handle}</b><span class="c">${r.cleared}</span><span class="t">${fmt(r.total)}</span></li>`)
        .join("");
    } catch {
      ol.innerHTML = "";
    }
  };
  const t = p.querySelector<HTMLElement>(".toggle")!;
  t.onclick = () => {
    hard = !hard;
    t.classList.toggle("on", hard);
    t.setAttribute("aria-pressed", String(hard));
    load();
  };
  load();
}
