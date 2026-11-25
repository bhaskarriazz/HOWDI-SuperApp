import React from "react";
import { createRoot } from "react-dom/client";
import { PostBar } from "../../../src/v8/connect/PostActions.jsx";
import { SH03 } from "../../../src/v8/zen/shop/ShopBrowse.jsx";
import { W03 } from "../../../src/v8/zen/work/ZenWorkBook.jsx";
import { SP03 } from "../../../src/v8/zen/spark/SparkScreens.jsx";
import { L04 } from "../../../src/v8/zen/learn/LearnScreens.jsx";
import ZenMove from "../../../src/v8/zen/move/ZenMove.jsx";
import "../../../src/v8/connect/report-v2.css";
import "../../../src/v8/connect/connect-home-v2.css";

const query = new URLSearchParams(location.search);
document.documentElement.dataset.theme = query.get("theme") || "light";
document.body.style.cssText = "margin:0;background:var(--z-page);color:var(--z-ink);";
const root = document.getElementById("root");
root.className = "zk";
root.style.cssText = "max-width:720px;margin:auto;padding:8px";
window.fixtureCalls = [];
window.fixtureRoutes = [];

const ctx = {
  user: { public_username: "fixture_viewer" },
  apiBase: "",
  headers: () => ({}),
  api: async (path, options = {}) => {
    window.fixtureCalls.push({ path, method: options.method ?? "GET", body: options.body });
    if (path === "/api/shop/catalogue/products/123") return {
      product: {
        id: 123, name: "Synthetic jacket", images: [], price: { current: 200 },
        variants: [
          { id: 101, colour: "Blue", size: "M", price: { current: 240 }, availability: { state: "in_stock" } },
          { id: 102, colour: "Red", size: null, price: { current: 180 }, availability: { state: "in_stock" } },
        ],
      },
    };
    if (path === "/api/shop/cart/validate") return { lines: [{ status: "out_of_stock", message: "Fixture out of stock" }] };
    if (path === "/api/v8/works/workers/WORKER-MISSING") throw Object.assign(new Error("Fixture unavailable"), { status: 404 });
    if (path.startsWith("/api/v8/works/workers?")) return { items: [{ ref: "WORKER-OTHER", name: "Fixture Alternative", price_from: 300 }] };
    if (path === "/api/v8/learn/courses/CRS-000000000001") return { course:
      { public_key: "CRS-000000000001", title: "Fixture course", learners: 1, free: true, enrolled: true, lessons: 3,
        done_count: 2, next_lesson: "LSN-000000000002", modules: [{ lessons: [1, 2, 3].map((n) => ({
          public_key: `LSN-00000000000${n}`, title: `Lesson ${n}`, minutes: 10, done: n !== 2, locked: false,
        })) }] },
    };
    if (path.includes("/config")) return { modes: [], zone: "Fixture" };
    return { items: [], rides: [], deliveries: [] };
  },
};
const go = (...args) => window.fixtureRoutes.push(args);
const post = { id: 1, content: "Synthetic post", is_mine: true, allow_repost: true };
const screens = {
  connect: <><button type="button">Background action</button><PostBar p={post} user={ctx.user} api={ctx.api} /></>,
  shop: <SH03 ctx={ctx} go={go} say={() => {}} back={() => {}} params={{ id: "123" }} />,
  move: <ZenMove ctx={ctx} />,
  spark: <SP03 back={() => go("Back")} replace={go} prevId="SP01" />,
  learn: <L04 go={go} back={() => {}} ctx={ctx} say={() => {}} params={{ code: "CRS-000000000001" }} />,
  work: <W03 go={go} back={() => {}} ctx={ctx} params={{ ref: "WORKER-MISSING" }} />,
};
createRoot(root).render(screens[query.get("surface")] ?? screens.connect);
