// Test-only mounted CA02 screen; all School API responses are supplied by the browser fixture.
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CA02, CA08 } from "../../src/v8/zen/learn/SchoolScreens.jsx";
import "../../src/v8/zen/zen-kit.css";

const root = createRoot(document.getElementById("root"));
const ctx = {
  user: { public_username: "student", display_name: "Test Student" },
  sessionBoundary: "synthetic-school-account",
  authEpoch: 1,
  requireLogin: () => { window.__signInRequests = (window.__signInRequests || 0) + 1; },
  api: async (path, options = {}) => {
    const response = await fetch(path, {
      method: options.method || "GET",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.message || "Request failed"), { status: response.status, code: data.code });
    return data;
  },
};

const Screen = new URLSearchParams(window.location.search).get("screen") === "CA08" ? CA08 : CA02;
flushSync(() => root.render(<Screen ctx={ctx} back={() => {}} go={() => {}} />));
