'use strict';
// Capability disclosure only. These entries never authorize quotes, bookings or dispatch.
const MOVE_CAPABILITIES = Object.freeze([
  ['ride', 'existing_preview_api'],
  ['metro', 'frontend_preview'],
  ['parcel', 'frontend_preview'],
  ['goods', 'frontend_preview'],
  ['crops', 'frontend_preview'],
  ['machinery', 'frontend_preview'],
  ['machinery_hire', 'work_handoff'],
  ['medical', 'unavailable_call_108'],
  ['scheduled_transport', 'frontend_preview'],
  ['tracking', 'frontend_simulation'],
].map(([service, support]) => Object.freeze({ service, support, live_dispatch: false, financial_operations: false })));
module.exports = { MOVE_CAPABILITIES };
