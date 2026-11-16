// Real HTTP + PostgreSQL acceptance for Connect Article draft ownership.
// Run only through backend/tests/k5e-pg/run.cjs with K5E_PG_URL pointing to a
// disposable HOWDI database. The suite creates two synthetic members and one
// draft; it never prints session tokens, account identifiers, or article text.
"use strict";
const crypto = require("node:crypto");
const { pool, api, mkUser } = require("./lib.cjs");

let pass = 0;
let fail = 0;
function check(condition, label) {
  if (condition) pass++;
  else { fail++; console.log("FAIL", label); }
}

(async () => {
  const tag = crypto.randomBytes(6).toString("hex");
  const accountA = await mkUser("Article Test A", `article_a_${tag}`, `HWD-AA${tag}`);
  const accountB = await mkUser("Article Test B", `article_b_${tag}`, `HWD-AB${tag}`);
  const auth = (user) => ({ token: user.token });

  let response = await api("POST", "/api/connect/articles", {
    body: { title: "Unauthenticated draft", content: "This draft must not be written without a session." },
  });
  check(response.status === 401, "unauthenticated article write rejected");

  response = await api("POST", "/api/connect/articles", {
    ...auth(accountA),
    body: { title: "Account A private draft", content: `Synthetic draft body ${tag} with enough words for validation.`, status: "DRAFT" },
  });
  check(response.status === 201 && response.json?.article?.id, "Account A draft created through authenticated API");
  if (response.status !== 201 || !response.json?.article?.id) throw new Error("ARTICLE_CREATE_FAILED");
  const draftId = response.json.article.id;

  const listA = await api("GET", `/api/connect/articles/mine?userId=${accountB.id}`, auth(accountA));
  check(listA.status === 200 && listA.json?.articles?.some((item) => String(item.id) === String(draftId)), "Account A reads its own draft; query identity is ignored");

  const listB = await api("GET", `/api/connect/articles/mine?userId=${accountA.id}`, auth(accountB));
  check(listB.status === 200 && !listB.json?.articles?.some((item) => String(item.id) === String(draftId)), "Account B cannot read Account A draft despite forged query identity");

  const foreignEdit = await api("PATCH", `/api/connect/articles/${encodeURIComponent(draftId)}`, {
    ...auth(accountB), body: { title: "Attempted foreign edit", userId: accountA.id },
  });
  check(foreignEdit.status === 404, "Account B cannot edit Account A draft with body identity spoofing");

  const ownEdit = await api("PATCH", `/api/connect/articles/${encodeURIComponent(draftId)}`, {
    ...auth(accountA), body: { title: "Account A updated draft" },
  });
  check(ownEdit.status === 200 && ownEdit.json?.article?.article_title === "Account A updated draft", "Account A can update its own draft");

  const persistedA = await api("GET", "/api/connect/articles/mine", auth(accountA));
  check(persistedA.status === 200 && persistedA.json?.articles?.some((item) => String(item.id) === String(draftId) && item.article_title === "Account A updated draft"), "Account A update persists in PostgreSQL");

  console.log(`connect-article-draft-ownership: ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail ? 1 : 0);
})().catch(async (error) => {
  console.error("connect-article-draft-ownership: ERROR", String(error?.code || error?.name || "unexpected"));
  try { await pool.end(); } catch {}
  process.exit(2);
});
