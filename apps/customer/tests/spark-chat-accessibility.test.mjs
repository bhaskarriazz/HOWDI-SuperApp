import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const chat = await readFile(new URL("../src/v8/zen/spark/SparkChat.jsx", import.meta.url), "utf8");
const screens = await readFile(new URL("../src/v8/zen/spark/SparkScreens.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/v8/zen/spark/spark.css", import.meta.url), "utf8");
const fallback = await readFile(new URL("../src/v8/zen/spark/SparkFallbackCard.jsx", import.meta.url), "utf8");

test("chat exposes a named composer, live conversation log, and keyboard send behavior", () => {
  assert.match(chat, /aria-label="Spark conversation"/);
  assert.match(chat, /aria-live="polite"/);
  assert.match(chat, /htmlFor="spark-composer-input"/);
  assert.match(chat, /Enter to send · Shift\+Enter for a new line/);
  assert.match(chat, /event\.key === "Enter" && !event\.shiftKey/);
  assert.match(chat, /aria-label="Send message to Spark"/);
});

test("conversation history is labeled and stays out of persistent browser storage", () => {
  assert.match(chat, /aria-label="Spark conversations"/);
  assert.match(chat, /History stays in this tab/);
  assert.doesNotMatch(chat, /localStorage|sessionStorage|indexedDB/);
});

test("voice requests microphone permission only through the explicit control and stops tracks", () => {
  assert.match(screens, /onClick=\{checkMicrophone\}/);
  assert.match(screens, /getUserMedia\(\{ audio: true \}\)/);
  assert.match(screens, /stream\.getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/);
  assert.match(screens, /No recording is active/);
});

test("Spark layouts use fluid sizing and an explicit narrow-screen adaptation", () => {
  assert.match(css, /max-width:100%/);
  assert.match(css, /flex-wrap:wrap/);
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(css, /grid-template-columns:minmax\(0,1fr\) auto auto/);
});

test("chat distinguishes pending, completed, failed, Shop and cancelled requests", () => {
  assert.match(chat, /status: "pending"/);
  assert.match(chat, /status: "complete"/);
  assert.match(chat, /status: "failed"/);
  assert.match(chat, /status: "shop_results"/);
  assert.match(chat, /Cancel request/);
  assert.match(chat, /SparkFallbackCard/);
  assert.match(chat, /ShopSearchFailure/);
});

test("student and teacher doubt entries preserve the chosen mode and require explicit submit", () => {
  assert.match(screens, /mode: "student_doubt"/);
  assert.match(screens, /mode: "teacher_doubt"/);
  assert.match(chat, /initialMode === "student_doubt"/);
  assert.match(chat, /initialMode === "teacher_doubt"/);
  assert.match(chat, /onSubmit=\{submit\}/);
  assert.match(chat, /No learner data is sent until you submit it/);
});

test("retry is a new prompt submission and is limited by backend-classified eligibility", () => {
  assert.match(chat, /retry: true/);
  assert.match(chat, /message\.prompt/);
  assert.match(chat, /Boolean\(gateway && message\.failure\?\.retryEligible\)/);
});

test("failure card announces its heading and retry pending state accessibly", () => {
  assert.match(fallback, /role="alert"/);
  assert.match(fallback, /aria-labelledby="zsp-fallback-title"/);
  assert.match(fallback, /role="status" aria-live="polite"/);
  assert.match(fallback, /disabled=\{pending\}/);
  assert.match(fallback, /Your prompt/);
});
