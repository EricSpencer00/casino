import "./ui/style.css";
import { Action, botAction, bestPlay, dailySeed, newRun, RunState } from "./engine";
import { motionCss, reduced } from "./design/motion";
import { RunView } from "./ui/runView";
import { openShop } from "./ui/shop";
import { openEnd } from "./ui/end";
import { applyCosmetics, backUrl, board, home, locker } from "./ui/screens";

const base = import.meta.env.BASE_URL;
document.documentElement.style.setProperty("--coin", `url(${base}coin.png)`);
motionCss();
if (reduced()) document.documentElement.classList.add("reduced"); // read flags before routing rewrites the URL
applyCosmetics();
const app = document.getElementById("app")!;
let view: RunView | null = null;

function clear() {
  view?.destroy();
  view = null;
  app.innerHTML = "";
}

function freeSeed() {
  const a = crypto.getRandomValues(new Uint32Array(2));
  return "free-" + a[0].toString(36) + a[1].toString(36);
}

function startRun(seed: string, hard: boolean, start?: RunState) {
  clear();
  history.replaceState(null, "", `?seed=${encodeURIComponent(seed)}${hard ? "&hard" : ""}`);
  const v = new RunView(app, start ?? newRun(seed, hard), {
    back: backUrl(),
    onShop: async (v) => {
      // The screen the leaving panel reveals is already the next blind at rest.
      await openShop(v, app, () => {
        v.dispatch({ t: "next" });
        v.prepareBlind();
      });
      await v.enterBlind();
    },
    onEnd: (v) =>
      openEnd(v, app, (to) => {
        if (to === "replay") startRun(seed, hard);
        else goHome();
      }),
  });
  view = v;
  v.enterBlind();
}

function goHome() {
  clear();
  history.replaceState(null, "", location.pathname);
  home(app, (to, o) => {
    if (to === "daily") startRun(dailySeed(), !!o?.hard);
    else if (to === "free") startRun(freeSeed(), !!o?.hard);
    else if (to === "locker") (clear(), locker(app, goHome));
    else if (to === "board") (clear(), board(app, goHome));
  });
}

const params = new URLSearchParams(location.search);
if (params.get("seed")) {
  let start: RunState | undefined;
  if (import.meta.env.DEV && params.get("mods")) {
    const s = newRun(params.get("seed")!, params.has("hard"));
    start = { ...s, mods: params.get("mods")!.split(",").map((id) => ({ id, n: 0 })) };
  }
  startRun(params.get("seed")!, params.has("hard"), start);
} else if (params.has("locker")) locker(app, goHome);
else goHome();

// Test hooks: the engine is open source; these expose nothing the engine doesn't.
(window as any).__eb = {
  state: () => view?.state,
  idle: () => (!view || view.idle || !!document.querySelector(".panel")) && !document.querySelector("[data-paying]"),
  best: () => (view ? bestPlay(view.state).cards : []),
  bot: (): Action | null => (view ? botAction(view.state) : null),
};
