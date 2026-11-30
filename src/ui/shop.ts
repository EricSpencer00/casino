// The shop between blinds. Renders engine state; every change is an engine action.
import { MAX_MODS, modDef, modPrice, rerollCost, sellPrice } from "../engine";
import { DUR, KICK, OFFSET, reduced, SPRING } from "../design/motion";
import { count, dockEdge, fly, glyphBox, kick, move, pulse, set, tween, wait } from "./fx";
import type { RunView } from "./runView";

export function openShop(v: RunView, host: HTMLElement, beforeLeave: () => void): Promise<void> {
  return new Promise((done) => {
    const p = document.createElement("section");
    p.className = "panel shop";
    p.innerHTML = `
      <div class="purse"><span class="coin big"></span><b class="n"></b><div class="payout"></div></div>
      <div class="offers"></div>
      <div class="owned"></div>
      <div class="row actions">
        <button class="btn next">Next</button>
        <i></i>
        <button class="btn ghost reroll" aria-label="Reroll"><svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M20 3v6h-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="coin"></span><b></b></button>
      </div>`;
    host.appendChild(p);
    p.dataset.paying = "1";
    const q = <T extends HTMLElement = HTMLElement>(s: string) => p.querySelector(s) as T;
    // One rack: the shop's rack sits exactly where the run's rack is; purse and offers centre above it.
    const place = () => {
      const rr = v.root.querySelector(".rack")!.getBoundingClientRect();
      const hr0 = host.getBoundingClientRect();
      const top = rr.top - hr0.top;
      const owned = q(".owned");
      owned.style.position = "absolute";
      owned.style.top = top + "px";
      p.style.paddingBottom = hr0.height - top + "px";
      // Next and reroll take the run controls' exact geometry, at every viewport.
      const cr = v.root.querySelector(".controls")!.getBoundingClientRect();
      const pr0 = v.root.querySelector(".act.play")!.getBoundingClientRect();
      const act = q(".actions");
      act.style.top = pr0.top - hr0.top + "px";
      act.style.bottom = "auto";
      act.style.height = pr0.height + "px";
      act.style.left = cr.left - hr0.left + "px";
      act.style.right = hr0.right - cr.right + "px";
    };
    place();
    window.addEventListener("resize", place);
    let selling: number | null = null;

    // `purse` is what the player has been shown so far: offers light up as payouts land.
    let purseShown: number | null = null;
    const render = () => {
      const s = v.state;
      const have = purseShown ?? s.bucks;
      q(".offers").innerHTML = "";
      s.shop.offers.forEach((id, slot) => {
        const t = document.createElement("button");
        t.className = "offer";
        if (!id) {
          t.classList.add("empty");
          t.disabled = true;
        } else {
          const d = modDef(id);
          const afford = have >= modPrice(id) && s.mods.length < MAX_MODS;
          t.classList.toggle("dim", !afford);
          t.innerHTML = `<b>${d.name}</b><span class="rule">${d.rule}</span><span class="cost"><span class="coin"></span>${modPrice(id)}</span>`;
          t.onclick = () => buy(slot, t);
        }
        q(".offers").appendChild(t);
      });
      q(".owned").innerHTML = "";
      s.mods.forEach((m, i) => {
        const d = modDef(m.id);
        const t = document.createElement("button");
        t.className = "mod" + (selling === i ? " open selling" : "");
        t.innerHTML = `<b>${d.name}</b><span class="rule">${d.rule}</span>${selling === i ? `<span class="sell"><span class="coin"></span>+${sellPrice(m.id)}</span>` : ""}`;
        t.onclick = () => {
          if (busyPaying()) return;
          if (selling === i) {
            const from = v.state.bucks;
            v.dispatch({ t: "sell", index: i });
            selling = null;
            // The sold tile shrinks away, the rack closes the gap, the purse counts up.
            tween(t, { scale: 0 }, DUR.collapse).then(() => rerack(() => render()));
            countPurse(from, v.state.bucks);
          } else {
            selling = i;
            render();
          }
        };
        q(".owned").appendChild(t);
      });
      const rc = rerollCost(s);
      q(".reroll b").textContent = String(rc);
      q<HTMLButtonElement>(".reroll").disabled = have < rc;
      q(".purse .n").textContent = String(have);
    };
    /** On a payout landing only affordability changes: toggle, don't rebuild. */
    const dims = (have: number) => {
      const s = v.state;
      p.querySelectorAll<HTMLElement>(".offer").forEach((t, slot) => {
        const id = s.shop.offers[slot];
        if (id) t.classList.toggle("dim", !(have >= modPrice(id) && s.mods.length < MAX_MODS));
      });
      q<HTMLButtonElement>(".reroll").disabled = have < rerollCost(s);
    };
    const bump = () => kick(q(".purse .n"));

    // While payouts are landing, a tap lands the rest at once; the next tap acts.
    let leaving = false;
    let paying = true; // from the moment the panel opens until the last payout lands
    let skip = false;
    const busyPaying = () => {
      if (!paying) return false;
      skip = true;
      return true;
    };
    /** Re-render with the rack's tiles FLIPped from where they were to where they now are. */
    const rerack = (doRender: () => void, hideLast = false) => {
      const before = new Map([...q(".owned").children].map((t) => [t.textContent?.slice(0, 24), (t as HTMLElement).getBoundingClientRect()]));
      doRender();
      const tiles = [...q(".owned").children] as HTMLElement[];
      for (const t of tiles) {
        const b = before.get(t.textContent?.slice(0, 24));
        if (!b) continue;
        const a = t.getBoundingClientRect();
        set(t, { x: b.left - a.left, y: b.top - a.top });
        move(t, { x: 0, y: 0 }, SPRING.settle);
      }
      const last = tiles[tiles.length - 1];
      if (hideLast && last) last.style.visibility = "hidden";
      return last;
    };
    const countPurse = (from: number, to: number) => {
      const n = q(".purse .n");
      purseShown = from; // render() writes the count's value, never the engine's, while it runs
      count(from, to, (x) => {
        purseShown = Math.round(x);
        n.textContent = String(purseShown);
      }, DUR.collapse).then(() => {
        purseShown = null;
        kick(n);
      });
    };

    let flight: Promise<void> = Promise.resolve();
    const buy = (slot: number, tile: HTMLElement) => {
      // A second quick buy waits for the first tile to land, so a rack re-render never shows a
      // tile twice.
      flight = flight.then(() => buyNow(slot, tile));
    };
    const buyNow = async (slot: number, tile: HTMLElement) => {
      if (!tile.isConnected) tile = p.querySelectorAll<HTMLElement>(".offers .offer")[slot] ?? tile;
      if (busyPaying()) return;
      const id = v.state.shop.offers[slot];
      if (!id) return;
      if (v.state.bucks < modPrice(id) || v.state.mods.length >= MAX_MODS) {
        kick(tile, KICK.refuse);
        return;
      }
      const from = v.state.bucks;
      v.dispatch({ t: "buy", slot });
      // The offer flies into its own slot in the rack (measured after re-render), shrinking to the
      // tile's width; the rack's other tiles slide to make room; the purse counts down.
      const r = tile.getBoundingClientRect();
      const pr0 = p.getBoundingClientRect();
      const ghost = tile.cloneNode(true) as HTMLElement;
      ghost.classList.add("flying");
      ghost.querySelectorAll(".rule, .cost").forEach((e) => e.remove()); // only the name flies into the rack
      ghost.style.minHeight = "0";
      ghost.style.cssText += `position:absolute;left:${r.left - pr0.left}px;top:${r.top - pr0.top}px;width:${r.width}px;margin:0;z-index:20;transform-origin:0 0`;
      p.appendChild(ghost);
      const slotEl = rerack(() => render(), true);
      countPurse(from, v.state.bucks);
      if (slotEl) {
        const a = slotEl.getBoundingClientRect();
        await move(ghost, { x: a.left - r.left, y: a.top - r.top, scale: a.width / r.width }, SPRING.throw);
        slotEl.style.visibility = "";
        kick(slotEl, KICK.name);
      }
      ghost.remove();
    };

    q(".reroll").onclick = async () => {
      if (busyPaying()) return;
      if (v.state.bucks < rerollCost(v.state)) return;
      v.dispatch({ t: "reroll" });
      render();
      bump();
      const tiles = [...p.querySelectorAll<HTMLElement>(".offer")];
      tiles.forEach((t) => set(t, { y: -OFFSET.reroll, scale: OFFSET.rerollScale }));
      await Promise.all(tiles.map((t, i) => move(t, { y: 0, scale: 1 }, SPRING.deal, i * DUR.stagger)));
    };
    q(".next").onclick = async () => {
      if (busyPaying() || leaving) return;
      leaving = true;
      // Exit mirrors arrival: the run's rack is already in place above the leaving panel, and the
      // shop's purse travels back into the HUD slot. One rack, one wallet.
      const purseEl = q(".purse");
      const from = purseEl.getBoundingClientRect();
      beforeLeave();
      const runRack = v.root.querySelector<HTMLElement>(".rack")!;
      runRack.style.position = "relative";
      runRack.style.zIndex = "201";
      q(".owned").style.visibility = "hidden";
      const hudB = v.root.querySelector<HTMLElement>(".bucks")!;
      const to = hudB.getBoundingClientRect();
      const hostR = host.getBoundingClientRect();
      const back = purseEl.cloneNode(true) as HTMLElement;
      back.classList.add("wallet");
      back.querySelector(".payout")?.remove();
      host.appendChild(back);
      set(back, { x: from.left - hostR.left, y: from.top - hostR.top });
      purseEl.style.visibility = "hidden";
      hudB.style.visibility = "hidden";
      const k = parseFloat(getComputedStyle(hudB).fontSize) / parseFloat(getComputedStyle(purseEl).fontSize);
      move(back, { x: to.left - hostR.left, y: to.top - hostR.top, scale: k }, SPRING.panel).then(() => {
        hudB.style.visibility = "";
        back.remove();
      });
      move(p, { y: p.clientHeight }, SPRING.panel).then(() => {
        window.removeEventListener("resize", place);
        p.remove();
        runRack.style.zIndex = "";
        runRack.style.position = "";
      });
      await wait(DUR.land); // the panel has cleared the hand: deal now, don't wait for its spring to rest
      done();
    };

    // Arrival. One wallet: the HUD purse travels into the shop's purse as the panel rises.
    // Then each payout leaves its source glyph (the blind's marker, the unplayed hands, the
    // interest coin, the paying modifier) and is absorbed by the purse. Nothing stays at rest.
    const pay = v.state.payout!;
    const before = v.state.bucks - pay.total;
    purseShown = before;
    render();
    const purseN = q(".purse .n");
    // The blind's source is the HUD's own blind track, this blind filled: it reads as "this blind".
    const blindGlyph = `<span class="blinds">${[0, 1, 2].map((b) => `<i class="${b < v.state.blind ? "done" : b === v.state.blind ? "now" : ""}${b === 2 ? " boss" : ""}"></i>`).join("")}</span>`;
    const sources: [number, string][] = [
      [pay.blind, blindGlyph],
      [pay.hands, `<span class="pips">${"<i></i>".repeat(pay.hands)}</span>`],
      [pay.interest, `<span class="coin"></span>`],
      [pay.mods, `<span class="pips"><i></i></span>`],
    ];
    q(".payout").innerHTML = sources
      .filter(([n]) => n > 0)
      .map(([n, g]) => `<span class="src">${g}<b>+${n}</b></span>`)
      .join("");

    const hud = v.root.querySelector<HTMLElement>(".bucks")!;
    const purse = q(".purse");
    const pr = purse.getBoundingClientRect();
    const hr = hud.getBoundingClientRect();
    const hostR = host.getBoundingClientRect();
    set(p, { y: host.clientHeight });
    // The traveller is the HUD purse itself, lifted above both layers.
    const ghost = hud.cloneNode(true) as HTMLElement;
    ghost.classList.add("wallet");
    host.appendChild(ghost);
    set(ghost, { x: hr.left - hostR.left, y: hr.top - hostR.top });
    hud.style.visibility = "hidden";
    purse.style.visibility = "hidden";
    // Scale by type size, not box size; the copy's gap is set so that, scaled, it equals the purse's.
    const scale = parseFloat(getComputedStyle(purseN).fontSize) / parseFloat(getComputedStyle(hud).fontSize);
    ghost.style.gap = parseFloat(getComputedStyle(purse).columnGap || "8") / scale + "px";
    (async () => {
      const owned = q(".owned");
      const payout = q(".payout");
      // One rack: the run's rack stays painted above the rising panel; on arrival the shop's rack,
      // at the same y, takes over in the same frame. Nothing blinks.
      const runRack = v.root.querySelector<HTMLElement>(".rack")!;
      runRack.style.position = "relative";
      runRack.style.zIndex = "201";
      owned.style.visibility = "hidden";
      payout.style.visibility = "hidden";
      p.classList.add("rising"); // the top edge carries an ink shadow only while it moves
      move(p, { y: 0 }, SPRING.panel).then(() => p.classList.remove("rising"));
      if (!reduced()) await wait(DUR.land); // the panel's top edge clears the score before the wallet travels
      const prNow = purse.getBoundingClientRect(); // measured when the travel starts: a rotation since opening is honoured
      const travel = move(ghost, { x: prNow.left - hostR.left, y: prNow.top - p.getBoundingClientRect().top, scale } /* the purse in the panel at rest */, SPRING.panel);
      const arrived = travel.then(() => {
        purse.style.visibility = "";
        hud.style.visibility = "";
        ghost.remove();
        owned.style.visibility = "";
        runRack.style.zIndex = "";
        runRack.style.position = "";
        payout.style.visibility = "";
        if (reduced()) pulse(purseN);
        for (const [i, t] of [...payout.children].entries()) {
          set(t as HTMLElement, { y: OFFSET.arrive });
          move(t as HTMLElement, { y: 0 }, SPRING.deal, i * DUR.stagger);
        }
      });
      await wait(DUR.land); // the wallet's first overshoot: start paying out, don't wait for rest
      await arrived;
      await wait(DUR.absorb); // the full payout row reads for a beat before anything leaves it
      let shown = before;
      const layer = p;
      const pb = () => p.getBoundingClientRect();
      // Nearest the purse pays first: a level run never crosses a source still waiting.
      p.dataset.paying = "1";
      const srcs = [...q(".payout").querySelectorAll<HTMLElement>(".src")].reverse();
      let remaining = pay.total;
      for (const src of srcs) {
        const n = Number(src.querySelector("b")!.textContent);
        const sb = src.getBoundingClientRect();
        const o = pb();
        if (skip) {
          // landed at once by a tap
        } else if (reduced()) {
          // The source stays put and pulses; it goes on the same tick the purse changes.
          pulse(src);
          await wait(DUR.scoreStep);
        } else {
          (src.querySelector("b") as HTMLElement).style.visibility = "hidden"; // the number leaves; its source glyph stays until it lands
          const dock = dockEdge(purseN, layer, 1, String(shown + n));
          await fly(layer, "purse", { x: sb.left - o.left + sb.width / 2, y: sb.top - o.top + sb.height / 2 }, dock, glyphBox(purseN, layer).y, "+" + n, false, 1, DUR.scoreStep, true);
        }
        src.style.visibility = "hidden";
        remaining -= n;
        shown = v.state.bucks - remaining; // the engine is the truth; the purse shows what has landed
        purseN.textContent = String(shown);
        purseShown = shown;
        dims(shown);
        bump();
        if (!skip) await wait(DUR.absorb); // the last float is absorbed before the next one rises
      }
      purseShown = null;
      paying = false;
      delete p.dataset.paying;
      render();
      q(".payout").remove(); // positioned out of flow: removing it moves nothing
    })();
  });
}
