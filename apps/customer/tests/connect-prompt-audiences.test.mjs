import test from "node:test";
import assert from "node:assert/strict";
import { installDom, findAll, dispatch } from "./lib/mini-dom.mjs";

const { document } = installDom();
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { PromptCreate } = await loadModule("./src/v8/connect/PromptsV2.jsx");

test("PromptCreate enables only the contract-backed audience options and selects them distinctly", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);

  await React.act(async () => {
    root.render(React.createElement(PromptCreate, { onClose() {}, onNext() {} }));
  });

  const choices = findAll(document.body, (node) => node.getAttribute?.("role") === "radio")
    .filter((node) => ["Everyone", "People I follow", "Close friends"].includes(node.textContent.trim()));
  assert.equal(choices.length, 3);
  for (const choice of choices) assert.equal(choice.hasAttribute("disabled"), false);

  const following = choices.find((node) => node.textContent.trim() === "People I follow");
  await React.act(async () => dispatch(document.body, following, "click"));
  assert.equal(following.getAttribute("aria-checked"), "true");
  assert.equal(choices.find((node) => node.textContent.trim() === "Everyone").getAttribute("aria-checked"), "false");

  await React.act(async () => root.unmount());
  document.body.removeChild(host);
});
