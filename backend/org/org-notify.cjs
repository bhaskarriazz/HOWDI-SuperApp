'use strict';
// Organisation OS -> customer notifications. Reuses the existing V8 in-app notification service (howdi_v8_notifications, with its own de-duplication of unread notices) through
// notify-gate.cjs, which also honours each person's notification preferences. Rules kept here:
//  * the recipient is always a specific user id taken from the organisation's own records (a registrant, a volunteer, the shopper who placed the order, a join requester);
//  * messages carry only what that person already sees (event title, order number, status) — never other people's names, addresses, reasons or notes;
//  * a notice is sent AFTER the database change has committed, and a failed notice never fails or rolls back the action.
let sender = null;
const setNotifier = (fn) => { sender = typeof fn === 'function' ? fn : null; };
async function emit(list) {
  if (!sender) return;
  const seen = new Set();
  for (const n of list || []) {
    if (!n || !n.userId) continue; const k = `${n.userId}|${n.kind}|${n.route}`; if (seen.has(k)) continue; seen.add(k);
    try { await sender(Number(n.userId), n.kind, n.title, n.body || null, n.route || null, null); } catch { /* best effort */ }
  }
}
module.exports = { setNotifier, emit };
