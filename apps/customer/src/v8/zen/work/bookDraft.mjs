// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Work R4 (2026-11-08): Account-isolated draft persistence & shared-device boundary protection.
// 1. Account Scoping: Drafts are saved under a scoped key `howdi.work.bookdraft.v3:<account_scope>`
//    where <account_scope> is `account:<user_id>` for authenticated sessions, or `guest` for unauthenticated sessions.
// 2. Safe Guest-to-Login Transition: A guest draft transitions into the newly authenticated session upon first load,
//    and the guest draft is purged immediately to prevent cross-account pollution.
// 3. Shared-Device Isolation: User B cannot read User A's draft. Explicit sign-out clears ALL drafts.
// 4. Strict Allow-List: Keeps ONLY `service`, `slot`, and `area` (capped at 600 chars).
//    Addresses, landmarks, pincodes, coordinates, tokens, keys and problem summaries are NEVER stored or returned.
// 5. 30-minute expiry (DRAFT_TTL_MS).

export const DRAFT_KEY_PREFIX = "howdi.work.bookdraft.v3";
export const DRAFT_KEY = "howdi.work.bookdraft.v2"; // legacy alias preserved for compatibility
const LEGACY_V1_KEY = "howdi.work.bookdraft.v1";
const LEGACY_V2_KEY = "howdi.work.bookdraft.v2";
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written

const store = () => {
  try {
    if (typeof sessionStorage === "undefined") return null;
    return sessionStorage;
  } catch {
    return null;
  }
};

export function normalizeScope(scope) {
  if (!scope) return "guest";
  if (typeof scope === "object") {
    const id = scope.id || scope.userId || scope.public_username;
    return id ? `account:${String(id).trim()}` : "guest";
  }
  const s = String(scope).trim();
  if (!s || s === "guest") return "guest";
  return s.startsWith("account:") ? s : `account:${s}`;
}

export function getDraftKey(scope = "guest") {
  return `${DRAFT_KEY_PREFIX}:${normalizeScope(scope)}`;
}

export function purgeLegacy(s = store()) {
  if (!s) return;
  try {
    s.removeItem(LEGACY_V1_KEY);
    s.removeItem("howdi.work.bookdraft");
  } catch {
    /* storage blocked */
  }
}

export function purgeAllWorkDrafts() {
  try {
    const s = store();
    if (!s) return;
    purgeLegacy(s);
    try { s.removeItem(LEGACY_V2_KEY); } catch {}
    try { s.removeItem(DRAFT_KEY_PREFIX); } catch {}
    try { s.removeItem("howdiPostLogout"); } catch {}
    const keysToRemove = [];
    try {
      const len = s.length;
      for (let i = 0; i < len; i++) {
        const k = s.key(i);
        if (k && (k.startsWith("howdi.work.bookdraft.") || k === "howdi.work.bookdraft" || k.startsWith(DRAFT_KEY_PREFIX))) {
          keysToRemove.push(k);
        }
      }
    } catch {
      /* storage enumeration blocked */
    }
    for (const k of keysToRemove) {
      try { s.removeItem(k); } catch {}
    }
  } catch {
    /* storage blocked */
  }
}

export function clearDraft(scope = "guest") {
  try {
    const s = store();
    if (!s) return;
    purgeLegacy(s);
    try {
      if (s.getItem("howdiPostLogout") === "1") {
        purgeAllWorkDrafts();
        return;
      }
    } catch {}
    const sc = normalizeScope(scope);
    try {
      s.removeItem(getDraftKey(sc));
      if (sc === "guest") {
        s.removeItem(LEGACY_V2_KEY);
        s.removeItem(DRAFT_KEY_PREFIX);
      }
    } catch {}
  } catch {
    /* storage blocked */
  }
}

export function saveDraft(ref, data, scopeOrNow = "guest", maybeNow = Date.now()) {
  try {
    const s = store();
    if (!s || !ref) return false;
    purgeLegacy(s);
    try {
      if (s.getItem("howdiPostLogout") === "1") {
        purgeAllWorkDrafts();
        return false;
      }
    } catch {}
    const isLegacy = typeof scopeOrNow === "number";
    const scope = isLegacy ? "guest" : scopeOrNow;
    const now = isLegacy ? scopeOrNow : maybeNow;
    const sc = normalizeScope(scope);
    const d = {
      ref: String(ref),
      account: sc,
      ts: now,
    };
    for (const k of DRAFT_FIELDS) {
      d[k] = String(data?.[k] ?? "").slice(0, 600);
    }
    try {
      s.setItem(getDraftKey(sc), JSON.stringify(d));
      if (sc === "guest") {
        // Mirror to legacy v2 for backward compatibility with external test harnesses
        s.setItem(LEGACY_V2_KEY, JSON.stringify(d));
      }
      return true;
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

// ref optional: when given, only a draft for that worker is returned. Only allow-listed fields are ever returned.
export function loadDraft(ref, scopeOrNow = "guest", maybeNow = Date.now()) {
  try {
    const s = store();
    if (!s) return null;
    purgeLegacy(s);
    try {
      if (s.getItem("howdiPostLogout") === "1") {
        purgeAllWorkDrafts();
        return null;
      }
    } catch {}

    const isLegacy = typeof scopeOrNow === "number";
    const scope = isLegacy ? "guest" : scopeOrNow;
    const now = isLegacy ? scopeOrNow : maybeNow;
    const sc = normalizeScope(scope);
    const key = getDraftKey(sc);

    const readItem = (k) => {
      try {
        const raw = JSON.parse(s.getItem(k) || "null");
        if (!raw || typeof raw !== "object" || !raw.ref) return null;
        const ts = Number(raw.ts || 0);
        if (now - ts > DRAFT_TTL_MS || now < ts - 60000) {
          try { s.removeItem(k); } catch {}
          return null;
        }
        return raw;
      } catch {
        try { s.removeItem(k); } catch {}
        return null;
      }
    };

    let raw = readItem(key);

    // Safe guest -> authenticated user transition:
    // If authenticated user has no draft, check if an unexpired guest draft exists for this worker.
    if (!raw && sc !== "guest") {
      const guestKey = getDraftKey("guest");
      const candidateKeys = [guestKey, LEGACY_V2_KEY, DRAFT_KEY_PREFIX];
      let guestDraft = null;
      for (const ck of candidateKeys) {
        const cand = readItem(ck);
        if (cand) {
          // Defect 5: If candidate does not belong strictly to "guest", never adopt or relabel it!
          if (cand.account !== "guest") {
            try { s.removeItem(ck); } catch {}
          } else {
            if (!guestDraft) guestDraft = cand;
          }
        }
      }

      if (guestDraft && (!ref || String(ref) === guestDraft.ref)) {
        // Defect 3: Preserve original creation timestamp; do NOT reset to now!
        const origTs = Number(guestDraft.ts || 0);
        if (now - origTs > DRAFT_TTL_MS || now < origTs - 60000) {
          try {
            s.removeItem(guestKey);
            s.removeItem(LEGACY_V2_KEY);
            s.removeItem(DRAFT_KEY_PREFIX);
          } catch {}
          guestDraft = null;
        } else {
          // Defect 2: Strict allow-list construction; NEVER spread guestDraft!
          const sanitizedMigrated = {
            ref: String(guestDraft.ref),
            account: sc,
            ts: origTs,
          };
          for (const k of DRAFT_FIELDS) {
            sanitizedMigrated[k] = String(guestDraft[k] ?? "").slice(0, 600);
          }

          // Defect 4 & W4-R1 fix: Fail closed on storage or migration errors.
          // Consumption must be confirmed by successful deletion and readback confirmation
          // of ALL guest keys. If removeItem throws or readback indicates any guest key still exists,
          // FAIL CLOSED: do not migrate into the authenticated account!
          let cleanupConfirmed = false;
          try {
            s.removeItem(guestKey);
            s.removeItem(LEGACY_V2_KEY);
            s.removeItem(DRAFT_KEY_PREFIX);

            // Readback verification: ensure guest keys are actually gone
            const remainingGuest = s.getItem(guestKey);
            const remainingLegacy = s.getItem(LEGACY_V2_KEY);
            const remainingPrefix = s.getItem(DRAFT_KEY_PREFIX);
            if (remainingGuest === null && remainingLegacy === null && remainingPrefix === null) {
              cleanupConfirmed = true;
            }
          } catch {
            cleanupConfirmed = false;
          }

          if (!cleanupConfirmed) {
            // Storage denied removeItem or readback failed:
            // Fail closed immediately! Never migrate unconsumed guest draft into account!
            return null;
          }

          try {
            s.setItem(key, JSON.stringify(sanitizedMigrated));
            // Readback confirmation on target key
            const written = s.getItem(key);
            if (!written) {
              try { s.removeItem(key); } catch {}
              raw = null;
            } else {
              raw = sanitizedMigrated;
            }
          } catch {
            // Write failed: clean up, fail-closed, do not replay
            try { s.removeItem(key); } catch {}
            raw = null;
          }
        }
      }
    }

    if (!raw && sc === "guest") {
      const leg = readItem(LEGACY_V2_KEY);
      if (leg) {
        if (leg.account === "guest") {
          raw = leg;
        } else {
          try { s.removeItem(LEGACY_V2_KEY); } catch {}
        }
      }
    }

    if (!raw) return null;
    if (ref && String(ref) !== raw.ref) return null;

    // Account identity verification: draft must strictly match requested sc!
    if (raw.account !== sc) {
      return null;
    }

    const d = {
      ref: String(raw.ref),
      account: sc,
      ts: Number(raw.ts) || 0,
    };
    for (const k of DRAFT_FIELDS) {
      d[k] = String(raw[k] ?? "").slice(0, 600);
    }
    return d;
  } catch {
    // Defect 6: Storage denial fails closed safely
    return null;
  }
}
