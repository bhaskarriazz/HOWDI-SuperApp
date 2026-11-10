// Q-012 Organisation: whose answer is on screen, and whose working state a screen is holding.
// This lineage's Zen host has no account boundary of its own, so the Organisation screens carry their own: a loaded answer is kept
// during a reload only for the same account, path and organisation, and a card's unsent input starts clean for a different account.
// The names live in memory only (component state and React keys); nothing here is written to storage.

// Sign-in answers carry no internal id and a new account has no public handle yet, so this falls back through the fields the server
// does send. Two different accounts never share a name unless every field is absent.
export function accountOf(user) {
  if (!user || typeof user !== "object") return "";
  for (const f of ["id", "public_username", "username", "email", "phone"]) {
    const v = user[f];
    if (v !== null && v !== undefined && String(v).trim()) return `${f}:${String(v).trim().toLowerCase()}`;
  }
  return "signed-in";
}

// What a loaded answer belongs to: one account, one path, one organisation.
export const readKeyOf = (who, path, space) => `${who || ""}|${path || ""}|${space || ""}`;

// Keeps an answer visible during a reload of the same read, and never shows one account's answer to another.
export const retain = (prev, key) => (prev && prev.key === key ? prev.data : null);
