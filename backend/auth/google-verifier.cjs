'use strict';
const { createRemoteJWKSet, jwtVerify } = require('jose');

function createGoogleOidcVerifier({ jwksUrl, audience, issuer = 'https://accounts.google.com' }) {
  if (!jwksUrl || !audience) return { async verify() { throw new Error('GOOGLE_OIDC_CONFIGURATION_REQUIRED'); } };
  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  return {
    async verify(token) {
      if (typeof token !== 'string' || token.split('.').length !== 3) throw new Error('GOOGLE_TOKEN_INVALID');
      const { payload } = await jwtVerify(token, jwks, { issuer: [issuer, 'accounts.google.com'], audience });
      if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('GOOGLE_SUB_REQUIRED');
      if (typeof payload.email !== 'string' || !payload.email) throw new Error('GOOGLE_EMAIL_REQUIRED');
      if (payload.email_verified !== true) throw new Error('GOOGLE_EMAIL_UNVERIFIED');
      return Object.freeze({ provider: 'google', subject: payload.sub, email: payload.email, emailVerified: true, claims: payload });
    }
  };
}
module.exports = { createGoogleOidcVerifier };
