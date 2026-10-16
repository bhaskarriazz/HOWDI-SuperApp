'use strict';
// V8 customer preview — shared support (founder authorization 2026-10-13: backend implementation, preview only).
//
// The V8 customer modules (learn-v8.cjs, reused byte-for-byte from the frozen checkpoint c967dd1) expect the helper /
// message / notify / wallet contracts that Connect V8 provides upstream. Instead of importing Connect, Rooms, Community,
// Messages or Access V8, this builds its own instance of ./works-v8-support.cjs (verbatim copies of those contracts,
// already on this baseline for Works V8) and closes every money path:
//   * wallet() always resolves to null, so every paid action answers 503 PAYMENT_PROVIDER_REQUIRED before any PIN
//     check, debit, credit or transfer is attempted;
//   * transfer() refuses (defence in depth — unreachable while wallet() is null);
//   * the sandbox switch handed to the copied helpers is always false, so no sandbox balance is ever seeded.
// No HPay module is imported. Schema is created only when the server calls ensureSchema() (preview mode only).

const { createWorksV8Support } = require('./works-v8-support.cjs');

const PAYMENTS_OFF = Object.freeze([503, 'PAYMENT_PROVIDER_REQUIRED', 'HPay isn’t available here, so paid actions are switched off.']);

function createV8CustomerSupport({ pool, sendJSON, getBody, getSessionUserFromRequest, rateLimit, mediaDir }) {
  const base = createWorksV8Support({
    pool, sendJSON, getBody, getSessionUserFromRequest, rateLimit, mediaDir,
    sandboxEnabled: () => false,
  });

  const wallet = async () => null;
  const transfer = async () => ({ error: PAYMENTS_OFF });
  const messages = Object.freeze({ ...base.messages, transfer });

  async function ensureSchema() {
    await base.ensureSchema();
  }

  return Object.freeze({ ensureSchema, helpers: base.helpers, messages, notify: base.notify, wallet, PAYMENTS_OFF });
}

module.exports = { createV8CustomerSupport, PAYMENTS_OFF };
