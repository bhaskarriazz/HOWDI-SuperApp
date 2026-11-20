'use strict';

const PUBLIC_KEY = Object.freeze({ POST: /^PST-[A-Z0-9]{12}$/, ARTICLE: /^ART-[A-Z0-9]{12}$/ });

async function attachTypedPublicKeys(rows, issueRefs, typeForRow = (row) =>
  String(row?.post_type || '').toUpperCase() === 'ARTICLE' ? 'ARTICLE' : 'POST') {
  const source = Array.isArray(rows) ? rows : [];
  const groups = new Map();
  for (const row of source) {
    const type = typeForRow(row);
    if (!PUBLIC_KEY[type] || row?.id == null) continue;
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(String(row.id));
  }
  const references = new Map();
  await Promise.all([...groups].map(async ([type, keys]) => {
    try {
      const refs = await issueRefs(type, keys);
      references.set(type, refs instanceof Map ? refs : new Map());
    } catch {
      // A public-key store outage must not fabricate a reference from a row ID
      // or take an otherwise authorized feed/profile read offline.
      references.set(type, new Map());
    }
  }));
  return source.map((row) => {
    const type = typeForRow(row);
    const candidate = references.get(type)?.get(String(row.id));
    return { ...row, public_key: PUBLIC_KEY[type]?.test(candidate || '') ? candidate : null };
  });
}

module.exports = { attachTypedPublicKeys, PUBLIC_KEY };
