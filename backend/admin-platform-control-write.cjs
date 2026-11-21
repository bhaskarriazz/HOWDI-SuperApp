"use strict";

const PLATFORM_CONTROL_CHANGE_UNAVAILABLE = Object.freeze({
  ok: false,
  code: "PLATFORM_CONTROL_CHANGE_UNAVAILABLE",
  error: "Platform control changes are disabled until audited independent approval and verified runtime bindings are available.",
});

function refusePlatformControlChange(res) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(503).json(PLATFORM_CONTROL_CHANGE_UNAVAILABLE);
}

module.exports = { refusePlatformControlChange };
