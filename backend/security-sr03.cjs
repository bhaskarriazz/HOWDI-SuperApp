'use strict';
// SR-03 remediation (founder-authorised 22 Oct 2026, local only). Shared by server.js; never reads process.env for policy.
//
// F-1/F-2  Paid entitlements are never activated without a verified payment. While payments are held no verified payment can
//          exist, so a paid creator subscription is recorded as PAYMENT_PENDING (no creator earnings, no ledger, no payout
//          eligibility) and paid HOWDI membership activation is refused. Free plans keep working. An authorised grant is a
//          separate, audited path (creator self-grant already exists); this module never fabricates a payment.
// F-3/F-4  Client address: X-Forwarded-For is honoured only when the immediate peer is an explicitly configured trusted
//          proxy (CIDR list, default empty = trust nobody). Used for rate limits, sessions, audit records and throttling.

const net = require('node:net');

const PAYMENT_REQUIRED = Object.freeze({
  status: 'error',
  code: 'PAYMENT_REQUIRED',
  message: 'This plan needs a verified payment before it can be activated. Payments are not available yet; nothing was charged or activated.',
});

// A plan is free only when every price it could charge is exactly zero. Missing or invalid prices count as paid (fail closed).
function isFreePrice(...prices) {
  if (!prices.length) return false;
  return prices.every((p) => {
    // null, '', booleans, arrays and objects are not prices: they count as paid
    if (!(typeof p === 'number' || (typeof p === 'string' && p.trim() !== ''))) return false;
    const n = Number(p);
    return Number.isFinite(n) && n === 0;
  });
}

// ---------------------------------------------------------------- client address
function normaliseIp(raw) {
  let s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (s.startsWith('[')) { const e = s.indexOf(']'); if (e < 0) return ''; s = s.slice(1, e); }       // [v6]:port
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(':'));               // v4:port
  if (s.toLowerCase().startsWith('::ffff:') && net.isIPv4(s.slice(7))) s = s.slice(7);               // v4-mapped v6
  const z = s.indexOf('%'); if (z > 0) s = s.slice(0, z);                                            // zone id
  return net.isIP(s) ? s.toLowerCase() : '';
}

// Parses "10.0.0.0/8, 127.0.0.1/32, ::1" into a BlockList. Invalid entries are reported, never trusted.
function parseTrustedProxies(spec) {
  const list = new net.BlockList(); const accepted = []; const rejected = [];
  for (const part of String(spec || '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const [addr, bitsRaw] = part.split('/');
    const ip = normaliseIp(addr); const fam = net.isIPv4(ip) ? 'ipv4' : net.isIPv6(ip) ? 'ipv6' : null;
    if (!fam) { rejected.push(part); continue; }
    const max = fam === 'ipv4' ? 32 : 128; const bits = bitsRaw === undefined ? max : Number(bitsRaw);
    if (!Number.isInteger(bits) || bits < 0 || bits > max || (bitsRaw !== undefined && !/^\d+$/.test(bitsRaw))) { rejected.push(part); continue; }
    list.addSubnet(ip, bits, fam); accepted.push(`${ip}/${bits}`);
  }
  return { list, accepted, rejected };
}

function isTrusted(trust, ip) {
  if (!trust || !trust.accepted.length || !ip) return false;
  try { return trust.list.check(ip, net.isIPv4(ip) ? 'ipv4' : 'ipv6'); } catch { return false; }
}

// Client address of a request. If the socket peer is not a trusted proxy the forwarding header is ignored entirely.
// Otherwise X-Forwarded-For is walked from the right, skipping trusted proxies; the first untrusted, well-formed address is
// the client. Malformed entries stop the walk (nothing left of them can be trusted) and the last good hop is used.
function clientAddress(req, trust) {
  const peer = normaliseIp(req && req.socket && req.socket.remoteAddress) || 'unknown';
  if (!isTrusted(trust, peer)) return peer;
  const h = req && req.headers ? req.headers['x-forwarded-for'] : undefined;
  const hops = (Array.isArray(h) ? h.join(',') : String(h || '')).split(',').map((x) => x.trim()).filter(Boolean);
  let client = peer;
  for (let i = hops.length - 1; i >= 0; i--) {
    const ip = normaliseIp(hops[i]);
    if (!ip) break;
    client = ip;
    if (!isTrusted(trust, ip)) return ip;
  }
  return client;
}

module.exports = { PAYMENT_REQUIRED, isFreePrice, normaliseIp, parseTrustedProxies, isTrusted, clientAddress };
