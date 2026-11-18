'use strict';
// Separate preview services never open against an existing database merely because a feature flag exists.
function environmentAllowed(env, flag) {
  return env[flag] === '1' && env.HOWDI_PREVIEW_SANDBOX === '1' &&
    ['development', 'test'].includes(env.NODE_ENV) && env.MONEY_DISABLED === 'true';
}
function databaseAllowed(name) {
  if (typeof name !== 'string' || name === 'howdi_b0_preview' || name === 'howdi_b0_runtime') return false;
  return name === 'howdi_disposable_preview' || name === 'howdi_sandbox_preview' ||
    /^howdi_disposable_[a-z0-9_]+$(?![\s\S])/.test(name);
}
module.exports = { environmentAllowed, databaseAllowed };
