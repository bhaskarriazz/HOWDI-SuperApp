'use strict';
// Separate preview services never open against an existing database merely because a feature flag exists.
function environmentAllowed(env, flag) {
  return env[flag] === '1' && env.HOWDI_PREVIEW_SANDBOX === '1' &&
    ['development', 'test'].includes(env.NODE_ENV) && env.MONEY_DISABLED === 'true';
}
function databaseAllowed(name) { return /^howdi_[a-z0-9_]+_preview$/.test(String(name || '')); }
module.exports = { environmentAllowed, databaseAllowed };
