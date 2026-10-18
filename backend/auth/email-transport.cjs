'use strict';

function createHttpEmailTransport({ url, token, fetchImpl = fetch, testMode = false }) {
  return Object.freeze({
    async sendOtp({ to, code, purpose, expiresInSeconds }) {
      if (!url) throw new Error('EMAIL_TRANSPORT_NOT_CONFIGURED');
      const target = new URL(url);
      if (target.protocol !== 'https:' && !(testMode && ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname))) {
        throw new Error('EMAIL_TRANSPORT_HTTPS_REQUIRED');
      }
      if (!token && !testMode) throw new Error('EMAIL_TRANSPORT_AUTH_REQUIRED');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetchImpl(target, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ to, purpose, code, expiresInSeconds }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('EMAIL_TRANSPORT_DELIVERY_FAILED');
      } finally {
        clearTimeout(timer);
      }
    },
  });
}

module.exports = { createHttpEmailTransport };
