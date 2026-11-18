'use strict';
// Explicitly gated live-provider smoke only. Does not create keys, change app configuration,
// access a database, bypass HOWDI login, or claim native UI/PostgreSQL acceptance.
const { createGeminiProvider } = require('../spark-gemini-provider.cjs');

async function verifyLiveGemini({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  if (env.SPARK_RUN_LIVE_VERIFICATION !== '1' || env.SPARK_LIVE_PREVIEW_APPROVED !== 'true' ||
      !['test', 'development'].includes(env.NODE_ENV) || env.MONEY_DISABLED !== 'true' ||
      env.HOWDI_PREVIEW_SANDBOX !== '1' || !/^[A-Za-z0-9_-]{3,100}$/.test(env.SPARK_LIVE_PREVIEW_LABEL || '')) {
    throw Object.assign(new Error('Live verification is gated: an approved disposable preview and explicit verification flags are required.'), { code: 'LIVE_VERIFICATION_GATED' });
  }
  if (!env.GEMINI_API_KEY || !env.SPARK_GEMINI_MODEL) {
    throw Object.assign(new Error('Server-side Gemini key and exact model must be configured through the approved secret binding.'), { code: 'LIVE_CONFIGURATION_MISSING' });
  }
  const provider = createGeminiProvider({ env: { ...env, SPARK_GEMINI_MAX_OUTPUT_TOKENS: '256', SPARK_GEMINI_IMAGES: 'false' }, fetchImpl });
  if (!provider) throw Object.assign(new Error('Gemini provider is not explicitly enabled or its model configuration is invalid.'), { code: 'LIVE_CONFIGURATION_MISSING' });
  let response = '';
  for await (const chunk of provider.stream({ history: [{ role: 'user', content: 'Reply with exactly HOWDI_PREVIEW_OK.' }], focus: 'a disposable preview connectivity check' })) response += chunk;
  // Redact even an unexpected provider echo of credential material. Never print env or request headers.
  const redacted = response.split(String(env.GEMINI_API_KEY)).join('[REDACTED]').slice(0, 2048);
  return { model: env.SPARK_GEMINI_MODEL, preview: env.SPARK_LIVE_PREVIEW_LABEL, response: redacted,
    passed: response.trim() === 'HOWDI_PREVIEW_OK', native_auth_or_db_acceptance: false };
}
if (require.main === module) {
  verifyLiveGemini().then(result => { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); process.exitCode = result.passed ? 0 : 1; })
    .catch(error => { process.stderr.write(JSON.stringify({ code: error.code || 'LIVE_VERIFICATION_FAILED', message: error.code === 'PROVIDER_FAILED' ? 'Gemini did not complete the live preview check.' : error.message }) + '\n'); process.exitCode = 2; });
}
module.exports = { verifyLiveGemini };
