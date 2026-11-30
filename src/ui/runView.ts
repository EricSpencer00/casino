// The run screen. Renders engine state; every change goes through engine.step().
import { Action, ANTES, BASE, CardId, evaluate, HAND_NAME, MAX_PLAY, modDef, rank, RunState, step, suit } from "../engine";
import { DUR, KICK, OFFSET, reduced, SPRING, stepDuration } from "../design/motion";
import { cardEl, suitSvg } from "./card";
import { burst, cool, count, dockEdge, fall, fly, glyphBox, heat, kick, LANE, move, moveAll, moveThen, set, turn, tween, wait } from "./fx";
import { fmt } from "./format";

export interface RunHooks {
  back: string;
  onShop: (v: RunView) => void;
  onEnd: (v: RunView) => void;
}

type Pos = { x: number; y: number; rotate: number };
type Box = { x: number; y: number; w: number; h: number };
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export class RunView {
  root: HTMLElement;
  state: RunState;
  log: Action[] = [];
  private cards = new Map<CardId, HTMLElement>();
  private selected: CardId[] = [];
  private busy = false;
  private sortBy: "rank" | "suit" = "rank";
  private layer!: HTMLElement;
  private geo!: { root: Box; hand: Box; table: Box; shoe: Box; chips: Box; mult: Box; score: Box; mods: Box[]; cw: number; ch: number };
  private el: Record<string, HTMLElement> = {};

  constructor(host: HTMLElement, state: RunState, private hooks: RunHooks) {
    this.state = state;
    this.root = document.createElement("main");
    this.root.className = "run";
    this.root.innerHTML = `
      <header class="hud">
        <div class="progress"><div class="antes"></div><div class="blinds"></div></div>
        <div class="bucks"><span class="coin"></span><b class="n">0</b></div>
      </header>
      <section class="board">
        <div class="boss"></div>
        <div class="score"><b class="n">0</b></div>
        <div class="goal"><div class="bar"><i></i></div><span class="t">0</span></div>
      </section>
      <div class="calc"><span class="name"></span><span class="cm"><b class="chips"></b><i class="times">×</i><b class="mult"></b></span></div>
      <div class="table"></div>
      <div class="rack"></div>
      <div class="hand"></div>
      <footer class="controls">
        <button class="act play" disabled><span>Play</span><span class="pips hands"></span></button>
        <button class="sort" aria-label="Sort"></button>
        <button class="act discard" disabled><span>Discard</span><span class="pips discards"></span></button>
      </footer>
      <div class="shoe"></div>
      <div class="layer"></div>`;
    host.appendChild(this.root);
    for (const [k, sel] of Object.entries({
      score: ".score .n", bar: ".goal .bar i", goal: ".goal", calc: ".calc", cm: ".calc .cm", name: ".calc .name", chips: ".calc .chips",
      mult: ".calc .mult", x: ".calc .times", bucks: ".bucks .n", rack: ".rack", play: ".play", discard: ".discard", sort: ".sort",
    })) this.el[k] = this.root.querySelector(sel) as HTMLElement;
    this.layer = this.root.querySelector(".layer")!;
    this.el.play.onclick = () => this.play();
    this.el.discard.onclick = () => this.discard();
    this.el.sort.onclick = () => {
      if (this.busy) return; // never re-lay out cards that are still in the air
      this.sortBy = this.sortBy === "rank" ? "suit" : "rank";
      this.renderSort();
      this.layoutHand();
    };
    this.renderSort();
    window.addEventListener("resize", this.onResize);
    // A tap anywhere but a tile closes an open tile.
    this.root.addEventListener("pointerdown", (e) => {
      if (!(e.target as HTMLElement).closest(".rack .mod")) this.closeTiles();
    });
  }

  get idle() {
    return !this.busy;
  }

  destroy() {
    window.removeEventListener("resize", this.onResize);
    this.root.remove();
  }
  private onResize = () => {
    this.measure();
    this.layoutHand(true);
    // Cards on the table and a resting preview follow the new geometry too.
    const onTable = [...this.tablePos.keys()].filter((c) => this.cards.has(c) && !this.state.hand.includes(c));
    if (onTable.length) {
      this.tablePos = this.tablePositions(onTable);
      for (const c of onTable) set(this.cards.get(c)!, { ...this.tablePos.get(c)!, scale: 1 });
    }
    if (this.el.calc.classList.contains("on") && !this.el.calc.classList.contains("live")) set(this.el.calc, { y: this.geo.table.h / 2 });
  };

  // ---------- geometry, measured once per layout change ----------

  private measure() {
    const r = this.root.getBoundingClientRect();
    const box = (sel: string | HTMLElement): Box => {
      const z = (typeof sel === "string" ? this.root.querySelector(sel)! : sel).getBoundingClientRect();
      return { x: z.left - r.left, y: z.top - r.top, w: z.width, h: z.height };
    };
    const probe = document.createElement("div");
    probe.className = "card";
    probe.style.visibility = "hidden";
    this.layer.appendChild(probe);
    const cw = probe.offsetWidth;
    const ch = probe.offsetHeight;
    probe.remove();
    this.geo = {
      root: { x: 0, y: 0, w: r.width, h: r.height },
      hand: box(".hand"), table: box(".table"), shoe: box(".shoe"),
      chips: box(this.el.chips), mult: box(this.el.mult), score: box(this.el.score), cw, ch,
      mods: [...this.el.rack.querySelectorAll<HTMLElement>(".mod")].map((m) => box(m)),
    };
  }

  // ---------- static HUD ----------

  renderHud() {
    const s = this.state;
    this.root.querySelector(".antes")!.innerHTML = Array.from({ length: ANTES }, (_, i) =>
      `<i class="${i + 1 < s.ante ? "done" : i + 1 === s.ante ? "now" : ""}"></i>`).join("");
    this.root.querySelector(".blinds")!.innerHTML = [0, 1, 2]
      .map((b) => `<i class="${b < s.blind ? "done" : b === s.blind ? "now" : ""}${b === 2 ? " boss" : ""}"></i>`)
      .join("");
    this.el.bucks.textContent = String(s.bucks);
    this.root.querySelector(".goal .t")!.textContent = fmt(s.target);
    this.el.score.textContent = fmt(s.score);
    this.setBar(s.score / s.target);
    this.el.goal.classList.remove("met");
    this.root.querySelector(".board .boss")!.innerHTML = bossGlyph(s.boss);
    this.renderPips();
    this.renderRack();
  }

  private renderPips() {
    const s = this.state;
    const pips = (n: number) => "<i></i>".repeat(n);
    this.root.querySelector(".pips.hands")!.innerHTML = pips(s.handsLeft);
    this.root.querySelector(".pips.discards")!.innerHTML = pips(s.discardsLeft);
    this.updateButtons();
  }

  private renderSort() {
    this.el.sort.innerHTML =
      this.sortBy === "rank" ? `<span class="glyphs"><b>A</b><b>K</b></span>` : `<span class="glyphs">${suitSvg(0)}${suitSvg(1)}</span>`;
  }

  renderRack() {
    const rack = this.el.rack;
    rack.innerHTML = "";
    this.state.mods.forEach((m, i) => {
      const d = modDef(m.id);
      const t = document.createElement("button");
      t.className = "mod";
      t.dataset.i = String(i);
      t.innerHTML = `<b>${d.name}</b><span class="rule">${d.rule}${d.onDiscard || d.onBlindCleared ? ` <em>${m.n}</em>` : ""}</span>`;
      t.onclick = () => {
        // One open tile at a time.
        const open = !t.classList.contains("open");
        this.closeTiles();
        t.classList.toggle("open", open);
      };
      rack.appendChild(t);
    });
  }

  closeTiles() {
    this.el.rack.querySelectorAll(".mod.open").forEach((m) => m.classList.remove("open"));
  }

  private setBar(f: number) {
    this.el.bar.style.transform = `scaleX(${Math.min(1, f)})`;
  }

  // ---------- layout ----------

  private sortedHand(): CardId[] {
    const h = this.state.hand.slice();
    if (this.sortBy === "rank") h.sort((a, b) => rank(b) - rank(a) || suit(a) - suit(b));
    else h.sort((a, b) => suit(a) - suit(b) || rank(b) - rank(a));
    return h;
  }

  private handPositions(): Map<CardId, Pos> {
    const { hand: z, cw: w, ch: h } = this.geo;
    const ids = this.sortedHand();
    const n = ids.length;
    // The end cards are rotated: keep their outer corners inside the gutter.
    const tilt = (h * Math.sin((((n - 1) / 2) * FAN_DEG * Math.PI) / 180)) / 2;
    const gap = n > 1 ? Math.min(w * 1.04, (z.w - w - 2 * tilt) / (n - 1)) : 0;
    const x0 = z.x + (z.w - (gap * (n - 1) + w)) / 2;
    const base = z.y + z.h - h - ((n - 1) / 2) ** 2 * h * FAN_ARC; // flat baseline, with room for the arc's sag
    const out = new Map<CardId, Pos>();
    ids.forEach((c, i) => {
      const o = i - (n - 1) / 2;
      const lifted = this.selected.includes(c);
      out.set(c, {
        x: x0 + i * gap,
        y: base + o * o * h * FAN_ARC - (lifted ? h * 0.32 : 0), // lift is a pure translate: the fan stays one fan
        rotate: o * FAN_DEG,
      });
      const el = this.cards.get(c);
      // Stacking stays by position: every rank corner stays visible and tappable. Lift alone says "selected".
      if (el) el.style.zIndex = String(10 + i);
    });
    return out;
  }

  layoutHand(instant = false) {
    const pos = [...this.handPositions()].filter(([c]) => this.cards.has(c));
    if (instant) for (const [c, p] of pos) set(this.cards.get(c)!, { ...p, scale: 1 });
    else moveAll(pos.map(([c, p]) => [this.cards.get(c)!, { ...p, scale: 1 }, this.selected.includes(c) ? SPRING.lift : SPRING.settle]));
  }

  private tablePos = new Map<CardId, Pos>();
  private tablePositions(ids: CardId[]): Map<CardId, Pos> {
    const { table: z, cw: w, ch: h } = this.geo;
    const gap = Math.min(w * 1.08, (z.w - w) / Math.max(1, ids.length - 1));
    const span = gap * (ids.length - 1) + w;
    const out = new Map<CardId, Pos>();
    ids.forEach((c, i) => out.set(c, { x: z.x + (z.w - span) / 2 + i * gap, y: z.y + (z.h - h) / 2, rotate: 0 }));
    return out;
  }

  // ---------- dealing ----------

  private shoePos(): Pos {
    // Off the right edge at hand height: deals come in sideways and never cross the rack.
    return { x: this.geo.shoe.x, y: this.geo.hand.y + this.geo.hand.h - this.geo.ch, rotate: -8 };
  }

  private makeCard(c: CardId): HTMLElement {
    const el = cardEl(c, this.hooks.back);
    if (!reduced()) el.classList.add("down"); // under reduced motion a back carries no meaning: deal face up
    el.onclick = () => this.toggle(c);
    this.layer.appendChild(el);
    this.cards.set(c, el);
    set(el, { ...this.shoePos(), scale: 0.9 });
    return el;
  }

  /** Deal whatever is in state.hand but not yet on screen. */
  async deal() {
    const fresh = this.state.hand.filter((c) => !this.cards.has(c));
    fresh.forEach((c) => this.makeCard(c));
    const pos = this.handPositions();
    moveAll(this.state.hand.filter((c) => !fresh.includes(c)).map((c) => [this.cards.get(c)!, { ...pos.get(c)!, scale: 1 }, SPRING.settle]));
    const order = this.sortedHand().filter((c) => fresh.includes(c));
    await Promise.all(
      order.map(async (c, i) => {
        const el = this.cards.get(c)!;
        await wait(i * DUR.stagger);
        setTimeout(() => turn(el, false), DUR.flip * 1000);
        await move(el, { ...pos.get(c)!, scale: 1 }, SPRING.deal);
      }),
    );
  }

  // ---------- selection ----------

  private toggle(c: CardId) {
    if (this.busy || this.state.phase !== "blind" || !this.state.hand.includes(c)) return;
    const i = this.selected.indexOf(c);
    if (i >= 0) this.selected.splice(i, 1);
    else if (this.selected.length < MAX_PLAY) this.selected.push(c);
    else return void kick(this.cards.get(c)!, KICK.nudge);
    this.cards.get(c)!.classList.toggle("sel", this.selected.includes(c));
    this.layoutHand();
    this.preview();
    this.updateButtons();
  }

  private previewType: string | null = null;
  private preview() {
    const calc = this.el.calc;
    if (!this.selected.length) {
      calc.classList.remove("on");
      this.previewType = null;
      return;
    }
    const ev = evaluate(this.selected);
    const b = BASE[ev.type];
    this.el.name.textContent = HAND_NAME[ev.type];
    const changed = this.el.chips.textContent !== String(b.chips);
    this.el.chips.textContent = String(b.chips);
    this.el.mult.textContent = String(b.mult);
    const arriving = !calc.classList.contains("on");
    calc.classList.remove("live", "total");
    calc.classList.add("on");
    if (arriving) {
      // While the table is empty the preview rests over it, next to the hand being built.
      const rest = this.geo.table.h / 2;
      set(calc, { y: rest + OFFSET.calc });
      move(calc, { y: rest }, SPRING.kick);
    } else if (this.previewType !== ev.type) {
      kick(this.el.name, KICK.name);
      if (changed) {
        kick(this.el.chips); // numbers land with a kick (a pulse under reduced motion)
        kick(this.el.mult);
      }
    }
    this.previewType = ev.type;
  }

  private updateButtons() {
    const s = this.state;
    const n = this.selected.length;
    const okPlay = !this.busy && s.phase === "blind" && n > 0 && (s.boss !== "five-only" || n === Math.min(5, s.hand.length));
    (this.el.play as HTMLButtonElement).disabled = !okPlay;
    (this.el.discard as HTMLButtonElement).disabled = this.busy || s.phase !== "blind" || n === 0 || s.discardsLeft === 0;
  }

  // ---------- actions ----------

  dispatch(a: Action): RunState {
    const next = step(this.state, a);
    this.log.push(a);
    this.state = next;
    return next;
  }

  private async play() {
    if (this.busy || !this.selected.length) return;
    const prev = this.state;
    const cards = this.sortedHand().filter((c) => this.selected.includes(c));
    this.busy = true;
    this.selected = [];
    this.updateButtons();
    this.closeTiles();
    const next = this.dispatch({ t: "play", cards });
    const res = next.last!;
    this.renderPips();
    this.measure();

    // 1. Throw. Scoring starts at the first overshoot, not at rest.
    this.tablePos = this.tablePositions(cards);
    cards.forEach((c) => this.cards.get(c)!.classList.remove("sel"));
    this.state = { ...next, hand: prev.hand.filter((c) => !cards.includes(c)) };
    this.layoutHand();
    cards.forEach((c, i) => {
      const el = this.cards.get(c)!;
      el.dataset.z = String(10 + i); // on the table, stacking is by table position
      el.style.zIndex = el.dataset.z;
      move(el, { ...this.tablePos.get(c)!, scale: 1 }, SPRING.throw, i * DUR.stagger);
    });
    move(this.el.calc, { y: 0 }, SPRING.kick); // up out of the table's way while the cards are in the air
    await wait(DUR.land + cards.length * DUR.stagger);
    for (const c of res.muted) this.cards.get(c)!.classList.add("muted");

    // 2. Steps. One card and one modifier hot at a time; every number travels into the calc.
    const calc = this.el.calc;
    calc.classList.add("on", "live");
    calc.classList.remove("total");
    this.el.name.textContent = HAND_NAME[res.type];
    const dur = stepDuration(res.steps.length);
    const flights: Promise<void>[] = [];
    const landed = { chips: -1, mult: -1 };
    let hot: Element | null = null;
    let hotMod: Element | null = null;
    if (!res.steps.length) {
      this.el.chips.textContent = "0";
      this.el.mult.textContent = "0";
      kick(this.el.chips);
    }
    // Floats dock beside their number (chips on its left, mult on its right), clear of the hand
    // name above and the × between. The dock is the edge the number will have AFTER this float
    // lands, kick included: digits are tabular, so the growth is (new − old length) × 1ch.
    const edge = (el: HTMLElement, side: -1 | 1, next: string) => dockEdge(el, this.root, side, next);
    // Floats wait above the hand name, never on its line.
    // Floats wait above the hand name (and below the goal), measured per float: a resize mid-hand moves it.
    const ceilingNow = () => Math.max(glyphBox(this.el.name, this.root).y - LANE.gap, this.el.goal.getBoundingClientRect().bottom - this.root.getBoundingClientRect().top + LANE.gap * 3);
    for (const [i, st] of res.steps.entries()) {
      if (st.kind === "base") {
        this.el.chips.textContent = String(st.chips);
        this.el.mult.textContent = fmtMult(st.mult);
        kick(this.el.name, KICK.name);
        kick(this.el.chips);
        kick(this.el.mult);
        await wait(dur);
        continue;
      }
      const multStep = !!st.dMult || st.xMult !== 1;
      // Heat belongs to the step's own source. A card stays hot only for modifiers it triggered.
      if (hot && (hot as HTMLElement).dataset.card !== String(st.card)) {
        coolCard(hot as HTMLElement);
        hot = null;
      }
      if (st.kind === "card" && hotMod) {
        cool(hotMod);
        hotMod = null;
      }
      // Mult is red while a mult is being applied: this step launches one, or the previous step's
      // is landing and kicking. Decided per step, no timers.
      const prevMult = i > 0 && res.steps[i - 1].kind !== "base" && (!!res.steps[i - 1].dMult || res.steps[i - 1].xMult !== 1);
      if (multStep || prevMult) heat(this.el.mult);
      else cool(this.el.mult);
      const tile = st.kind === "mod" ? (this.el.rack.querySelector(`.mod[data-i="${st.mod}"]`) as HTMLElement | null) : null;
      if (st.kind === "card" && st.card !== undefined) {
        const el = this.cards.get(st.card)!;
        if (hot && hot !== el) coolCard(hot as HTMLElement);
        heat(el);
        // The scoring card rises above the other table cards (still under floats) so its whole frame shows.
        el.style.zIndex = String(Z_HOT);
        hot = el;
        if (document.body.dataset.anim) {
          const c = this.cardBox(st.card);
          burst(this.layer, document.body.dataset.anim, { x: c.x + c.w / 2, y: c.y });
        }
        const p = this.tablePos.get(st.card)!;
        moveThen(el, { ...p, y: p.y - this.geo.ch * 0.1, scale: 1.06 }, SPRING.kick, { ...p, scale: 1 }, SPRING.settle);
      }
      if (tile) {
        if (hotMod && hotMod !== tile) cool(hotMod);
        if (multStep) heat(tile); // red is for mult only
        hotMod = tile;
        kick(tile, KICK.name);
      }
      // Each number has a lane: chips floats arrive from the left, mult floats from the right,
      // both over the top of the calc, so no float crosses the other number or the ×.
      const from0 = tile ? this.geo.mods[st.mod!] ?? this.cardBox(st.card!) : this.cardBox(st.card!);
      const from = { ...from0, y: from0.y - LANE.clear }; // launch fully clear of the source
      if (st.dChips) {
        flights.push(
          fly(this.layer, "chips", { x: from.x + from.w / 2, y: from.y }, edge(this.el.chips, -1, String(st.chips)), ceilingNow(), "+" + st.dChips, false, -1, dur).then(() => {
            if (i < landed.chips) return;
            landed.chips = i;
            this.el.chips.textContent = String(st.chips);
            kick(this.el.chips);
          }),
        );
      }
      if (multStep) {
        const label = st.xMult !== 1 ? "×" + st.xMult : "+" + st.dMult;
        flights.push(
          fly(this.layer, "mult", { x: from.x + from.w / 2, y: from.y }, edge(this.el.mult, 1, fmtMult(st.mult)), ceilingNow(), label, true, 1, dur).then(() => {
            if (i < landed.mult) return;
            landed.mult = i;
            this.el.mult.textContent = fmtMult(st.mult);

            kick(this.el.mult, st.xMult !== 1 ? KICK.xmult : KICK.mult);
          }),
        );
      }
      if (st.bucks) {
        // Ericbucks earned mid-hand travel from their source into the purse, like every other number.
        const bucksEl = this.el.bucks;
        const next = String(Number(bucksEl.textContent) + st.bucks);
        flights.push(
          fly(this.layer, "bucks", { x: from.x + from.w / 2, y: from.y }, dockEdge(bucksEl, this.root, -1, next), glyphBox(bucksEl, this.root).y + glyphBox(bucksEl, this.root).h + LANE.gap * 4, "+" + st.bucks, false, -1, dur).then(() => {
            bucksEl.textContent = next;
            kick(bucksEl);
          }),
        );
      }
      await wait(dur);
    }
    await Promise.all(flights);
    if (res.steps.length) {
      this.el.chips.textContent = String(res.chips);
      this.el.mult.textContent = fmtMult(res.mult);
    }
    if (hot) {
      cool(hot);
      coolCard(hot as HTMLElement);
    }
    if (hotMod) cool(hotMod);
    await wait(DUR.scoreStepMin);

    // 3. Collapse: × and mult shrink into the chips on a spring; on the frame they vanish the chips
    // become the total, centred in a single column, and kick.
    cool(this.el.mult);
    // No overshoot: a spring would flip × and mult through negative scale.
    const c0 = glyphBox(this.el.chips, this.root);
    tween(this.el.x, { scale: 0 }, DUR.collapse / 2);
    tween(this.el.mult, { scale: 0 }, DUR.collapse / 2);
    // Swap at ~0.3 scale so the chips never stand alone; under reduced motion, in the same task.
    if (!reduced()) await wait((DUR.collapse / 2) * 0.35);
    this.el.chips.textContent = fmt(res.total);
    calc.classList.add("total");
    // FLIP: the chips spring from where they were to the centre, never re-flow in one frame.
    const c1 = glyphBox(this.el.chips, this.root);
    // FLIP on the row, kick on the number: two transforms, two elements, nothing overwritten.
    set(this.el.cm, { x: c0.x + c0.w - (c1.x + c1.w) });
    move(this.el.cm, { x: 0 }, SPRING.settle);
    kick(this.el.chips, KICK.total);
    await wait(DUR.handoff);

    // 4. The calc counts down while the score counts up; the table falls away meanwhile.
    const sweep = this.sweep(cards);
    const target = next.target;
    const scoreEl = this.el.score;
    let shown = "";
    const won = next.phase === "shop" || next.phase === "won";
    let crossed = false;
    await count(
      0,
      res.total,
      (v) => {
        const s = fmt(prev.score + v);
        const rest = fmt(res.total - v);
        if (s === shown && rest === this.el.chips.textContent) return;
        shown = s;
        scoreEl.textContent = s;
        this.el.chips.textContent = rest;
        if (rest === "0") calc.classList.remove("on"); // never hold a "0"
        this.setBar((prev.score + v) / target);
        if (won && !crossed && prev.score + v >= target) {
          // The blind is won on the frame the score crosses the target: heat now, keep counting in red.
          crossed = true;
          scoreEl.parentElement!.classList.add("won");
          this.el.goal.classList.add("met");
          kick(scoreEl, KICK.won);
        }
      },
      DUR.count,
      scoreEl,
    );
    calc.classList.remove("on");
    set(this.el.x, { scale: 1 });
    set(this.el.mult, { scale: 1 });
    calc.classList.remove("live", "total");
    if (!won) kick(scoreEl, KICK.land); // a won blind already kicked on the crossing frame
    this.el.bucks.textContent = String(next.bucks - (next.payout?.total ?? 0));
    await sweep;
    this.state = next;

    if (won) {
      // Dwell on the win with the hand in place, then the hand leaves and the shop rises under it.
      await wait(DUR.won);
      this.toShoe();
      if (!reduced()) await wait(DUR.land); // the panel rises under the leaving hand; with no rise, one cut
      this.busy = false;
      if (next.phase === "won") this.hooks.onEnd(this);
      else this.hooks.onShop(this);
      return;
    }
    if (next.phase === "lost") {
      this.busy = false;
      this.hooks.onEnd(this);
      return;
    }
    await this.deal();
    this.busy = false;
    this.updateButtons();
  }

  private cardBox(c: CardId): Box {
    const p = this.tablePos.get(c)!;
    return { x: p.x, y: p.y, w: this.geo.cw, h: this.geo.ch };
  }

  /** Played cards leave off the side at table height (clear of the rack and hand) and leave the DOM. */
  private sweep(cards: CardId[]) {
    const { cw, ch } = this.geo;
    return Promise.all(
      cards.map((c, i) => {
        const el = this.cards.get(c)!;
        el.style.zIndex = "1";
        const p = this.tablePos.get(c) ?? { x: 0, y: 0, rotate: 0 };
        return fall(el, { x: -cw * 1.6, y: p.y + ch * 0.2, rotate: -24 }, i * DUR.stagger).then(() => {
          el.remove();
          this.cards.delete(c);
        });
      }),
    );
  }

  private async discard() {
    if (this.busy || !this.selected.length || this.state.discardsLeft < 1) return;
    this.busy = true;
    const cards = this.selected.slice();
    this.selected = [];
    this.updateButtons();
    const next = this.dispatch({ t: "discard", cards });
    this.renderPips();
    this.renderRack();
    if (next.bucks !== Number(this.el.bucks.textContent)) {
      this.el.bucks.textContent = String(next.bucks);
      kick(this.el.bucks);
    }
    this.el.calc.classList.remove("on");
    const H = this.geo.root.h;
    await Promise.all(
      cards.map((c, i) => {
        const el = this.cards.get(c)!;
        el.classList.remove("sel");
        turn(el, true);
        return fall(el, { y: H + 60, rotate: 14 + i * 6 }, i * DUR.stagger).then(() => {
          el.remove();
          this.cards.delete(c);
        });
      }),
    );
    await this.deal();
    this.busy = false;
    this.updateButtons();
  }

  /** Blind won: cards left in hand go back to the shoe. */
  private async toShoe() {
    const shoe = this.shoePos();
    // Detach exactly these cards now: a later deal for the next blind must never be cleared by this.
    const leaving = this.state.hand.filter((c) => this.cards.has(c)).map((c) => {
      const el = this.cards.get(c)!;
      this.cards.delete(c);
      return el;
    });
    this.selected = [];
    await Promise.all(
      leaving.map((el, i) => {
        turn(el, true);
        return move(el, { ...shoe, scale: 0.9 }, SPRING.settle, i * DUR.stagger).then(() => el.remove());
      }),
    );
  }

  clearCards() {
    for (const el of this.cards.values()) el.remove();
    this.cards.clear();
    this.selected = [];
  }

  /** The next blind at rest, drawn under whatever covers the screen (the shop panel). */
  prepareBlind() {
    this.busy = true; // no selection while cards are still in the air
    this.root.querySelector(".score")!.classList.remove("won");
    this.el.calc.classList.remove("on", "live", "total");
    this.clearCards();
    this.renderHud();
    this.measure();
  }

  /** Enter a fresh blind from state. */
  async enterBlind() {
    this.prepareBlind();
    await this.deal();
    this.busy = false;
    this.updateButtons();
  }
}

/** z-index of the scoring table card: above other table cards (10 + position), under floats. */
const Z_HOT = 60;

/** Fan arc: how far each card sags per position² from the centre, as a fraction of card height. */
const FAN_ARC = 0.011;

/** Degrees of rotation between neighbouring cards in the hand fan. */
const FAN_DEG = 1.8;

/** A scored card cools and drops back to its table position. */
function coolCard(el: HTMLElement) {
  cool(el);
  el.style.zIndex = el.dataset.z ?? "";
}

export const fmtMult = (m: number) => (Number.isInteger(m) ? String(m) : m.toFixed(2).replace(/0$/, ""));

function bossGlyph(b: string | null): string {
  if (!b) return "";
  if (b.startsWith("mute-") && b !== "mute-faces") return `<span class="struck">${suitSvg(Number(b.slice(5)))}</span>`;
  const word: Record<string, string> = {
    "mute-faces": `<span class="struck">J Q K</span>`,
    "one-discard": "1 discard",
    "short-hand": "−1 card",
    "five-only": "5 cards",
    "no-repeat": "No repeats",
    "half-base": "½ base",
  };
  return `<span>${word[b]}</span>`;
}
