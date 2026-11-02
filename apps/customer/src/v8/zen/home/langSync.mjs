// X22 account sync: the "You read in / You write in" choices <-> the account's preferred_languages list
// (GET/PUT /api/preferences/me, session-derived). Read language goes first, write language second; any other
// languages already on the account (for example set from Shop) are kept after them, never dropped.
export function fromAccount(list, langs) {
  if (!Array.isArray(list)) return {};
  const code = (name) => { const hit = langs.find((l) => String(l[1]).toLowerCase() === String(name).toLowerCase()); return hit ? hit[0] : null; };
  const known = list.map(code).filter(Boolean);
  if (!known.length) return {};
  const out = { read: known[0] }; if (known[1]) out.write = known[1];
  return out;
}
export function toAccount(patch, current, existingList, langs) {
  if (!patch || (patch.read === undefined && patch.write === undefined)) return null;
  const name = (c) => (langs.find((l) => l[0] === c) || [])[1];
  const read = name(patch.read !== undefined ? patch.read : current.read), write = name(patch.write !== undefined ? patch.write : current.write);
  if (!read || !write) return null;
  const rest = (Array.isArray(existingList) ? existingList : []).map(String).filter((x) => x && ![read, write].some((n) => n.toLowerCase() === x.toLowerCase()));
  const list = [...new Set([read, write])].concat(rest).slice(0, 12);
  return { preferred_languages: list };
}
