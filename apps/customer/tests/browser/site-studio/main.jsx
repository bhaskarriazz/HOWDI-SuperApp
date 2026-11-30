// Test-only host fixture. It mounts the production ZenHost and supplies synthetic
// identities and API responses; it never contacts an authenticated HOWDI service.
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "../../../src/v8/v8.css";
import "../../../src/v8/connect/connect.css";
import ZenHost from "../../../src/v8/zen/ZenHost.jsx";

const root = createRoot(document.getElementById("root"));
let account = "a";
let boundary = "account-a-session-1";
let epoch = 1;
let phase = "signed_in";
let area = "shop";
let entry = "BZ02";
let entryParams = {};
let mounted = true;
let pendingLogout = false;
const routeStack = [];
const navigation = [];
const publicHandle = "shared_seller_handle";
const accountIds = { a: "synthetic-account-001", b: "synthetic-account-002" };

function accountUser() {
  return account ? { id: accountIds[account], public_username: publicHandle, full_name: `Synthetic Seller ${account.toUpperCase()}`, role: "VENDOR" } : null;
}
function storage() {
  if (account) {
    localStorage.setItem("howdiUser", JSON.stringify(accountUser()));
    localStorage.setItem("howdiSessionToken", `SYNTHETIC-${account.toUpperCase()}`);
  } else {
    localStorage.removeItem("howdiUser");
    localStorage.removeItem("howdiSessionToken");
  }
}
function render() {
  flushSync(() => root.render(<ZenHost key={`${area}:${entry}`} name={area} entry={entry} entryParams={entryParams}
    user={accountUser()} authPhase={phase} sessionBoundary={account ? boundary : null} authEpoch={epoch}
    authReason={account ? "" : "logout"} isCurrentBoundary={value => mounted && !pendingLogout && value === boundary}
    isGuestRevoked={() => Boolean(account) || pendingLogout} apiBase={location.origin}
    getAuthHeaders={() => account ? { Authorization: `Bearer SYNTHETIC-${account.toUpperCase()}` } : {}}
    requireLogin={() => {}} openArea={() => {}} openThemeStudio={() => {}}
    openZen={(nextArea, nextEntry, params = {}) => {
      navigation.push({ from: { area, entry }, to: { area: nextArea, entry: nextEntry }, params });
      routeStack.push({ area, entry, entryParams });
      area = nextArea; entry = nextEntry; entryParams = params || {};
      render();
    }}
    exit={() => {
      const previous = routeStack.pop();
      if (!previous) return;
      area = previous.area; entry = previous.entry; entryParams = previous.entryParams || {};
      render();
    }}
    signOut={() => { pendingLogout = true; return new Promise(() => {}); }}
  />));
}

window.fixture = {
  show(nextArea, nextEntry, params = {}) { area = nextArea; entry = nextEntry; entryParams = params; render(); },
  switch(nextAccount) {
    account = nextAccount;
    phase = nextAccount ? "signed_in" : "signed_out";
    pendingLogout = false;
    storage();
    boundary = nextAccount ? `account-${nextAccount}-session-${++epoch}` : null;
    routeStack.length = 0;
    navigation.length = 0;
    render();
  },
  getNavigation() { return [...navigation]; },
  getAccountId() { return account ? accountIds[account] : null; },
  clearNavigation() { navigation.length = 0; },
  unmount() { mounted = false; root.unmount(); },
};

storage();
render();
