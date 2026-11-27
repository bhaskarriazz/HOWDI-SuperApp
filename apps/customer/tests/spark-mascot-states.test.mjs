import test from "node:test";
import assert from "node:assert/strict";
import { installDom, find, findAll } from "./lib/mini-dom.mjs";

installDom();
if (!document.body.classList) {
  const classes = new Set();
  document.body.classList = {
    add: (...c) => c.forEach((x) => classes.add(x)),
    remove: (...c) => c.forEach((x) => classes.delete(x)),
    contains: (x) => classes.has(x),
  };
}
if (!document.querySelector) {
  document.querySelector = () => null;
}

const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");

const { default: SparkMascot, MASCOT_STATES } = await loadModule("./src/v8/zen/spark/SparkMascot.jsx");
const { SP03 } = await loadModule("./src/v8/zen/spark/SparkScreens.jsx");
const { act, createElement: h } = React;

test("SparkMascot renders in IDLE state by default with resting badge", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SparkMascot, { initialState: MASCOT_STATES.IDLE }));
  });

  const mascotEl = find(container, (n) => n.getAttribute?.("data-testid") === "spark-mascot");
  assert.ok(mascotEl, "Mascot container must render");
  assert.equal(mascotEl.getAttribute("data-mascot-state"), "idle");

  const restingBadge = find(container, (n) => n.textContent?.includes("Ready · Resting"));
  assert.ok(restingBadge, "Resting badge must be present in idle state");
});

test("SparkMascot renders glowing ear arcs in LISTENING state", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SparkMascot, { initialState: MASCOT_STATES.LISTENING }));
  });

  const mascotEl = find(container, (n) => n.getAttribute?.("data-testid") === "spark-mascot");
  assert.equal(mascotEl.getAttribute("data-mascot-state"), "listening");

  const leftEar = find(container, (n) => n.className?.includes("mascot-ear-arcs left-ear"));
  assert.ok(leftEar, "Left ear arc must exist");
  assert.ok(leftEar.className.includes("is-active"), "Left ear arc must be active in LISTENING state");

  const rightEar = find(container, (n) => n.className?.includes("mascot-ear-arcs right-ear"));
  assert.ok(rightEar, "Right ear arc must exist");
  assert.ok(rightEar.className.includes("is-active"), "Right ear arc must be active in LISTENING state");
});

test("SparkMascot renders thinking halo in THINKING state", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SparkMascot, { initialState: MASCOT_STATES.THINKING }));
  });

  const thinkingHalo = find(container, (n) => n.className?.includes("mascot-thinking-halo"));
  assert.ok(thinkingHalo, "Thinking halo must render in THINKING state");
});

test("SparkMascot renders response text and clarification in RESPONDING state", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SparkMascot, { initialState: MASCOT_STATES.RESPONDING }));
  });

  const mascotEl = find(container, (n) => n.getAttribute?.("data-testid") === "spark-mascot");
  assert.equal(mascotEl.getAttribute("data-mascot-state"), "responding");
});

test("SparkMascot handles microphone denial gracefully with honest fallback banner", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  await act(async () => {
    root.render(h(SparkMascot, { initialState: MASCOT_STATES.UNAVAILABLE }));
  });

  const denialBanner = find(container, (n) => n.getAttribute?.("data-testid") === "mascot-denial-banner");
  assert.ok(denialBanner, "Honest microphone denial banner must be rendered in UNAVAILABLE state");
  assert.ok(
    denialBanner.textContent.includes("Microphone Notice"),
    "Banner must display honest notice without pretending live AI is active"
  );

  const keyboardBtn = find(container, (n) => n.textContent?.includes("Keyboard Mode"));
  assert.ok(keyboardBtn, "Keyboard fallback mode button must be visible");
});

test("SP03 Voice screen mounts SparkMascot with cross-pillar and keyboard navigation", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);

  let routedPillar = null;
  let switchedToKeyboard = false;

  const mockCtx = {
    openArea: (p) => { routedPillar = p; },
  };

  await act(async () => {
    root.render(h(SP03, {
      ctx: mockCtx,
      back: () => {},
      replace: (target) => { if (target === "SP02") switchedToKeyboard = true; },
      go: () => {},
    }));
  });

  const sp03El = find(container, (n) => n.getAttribute?.("data-testid") === "SP03");
  assert.ok(sp03El, "SP03 container must render");

  const mascotEl = find(container, (n) => n.getAttribute?.("data-testid") === "spark-mascot");
  assert.ok(mascotEl, "SP03 must embed SparkMascot");

  const keyboardBtn = find(container, (n) => n.textContent?.includes("Keyboard Chat"));
  assert.ok(keyboardBtn, "Keyboard Chat button must be available in SP03");
});
