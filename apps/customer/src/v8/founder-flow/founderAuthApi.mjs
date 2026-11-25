// HOWDI Founder Flow — production API adapter. No demo authentication or invented endpoints.
export const PILLARS = Object.freeze(['Connect', 'Shop', 'Spark', 'Move', 'Work', 'Learn']);
export const OTP_LENGTH = 4;
const AUTH_TIMEOUT_MS = 20000;

export function authApiBase(location = globalThis.location, envBase = '') {
  if (envBase) return String(envBase).replace(/\/$/, '');
  const host = location?.hostname || '';
  if (host === 'localhost' || host === '127.0.0.1') return 'http://127.0.0.1:5000';
  // On HTTPS, use same-origin API reverse proxy. Configure VITE_API_BASE_URL
  // to https://api-preview.howdi.in only when CORS, cookies and OAuth redirect are verified.
  return location?.origin || '';
}

export class AuthApiError extends Error {
  constructor(message, status = 0, code = 'AUTH_UNAVAILABLE') {
    super(message); this.name = 'AuthApiError'; this.status = status; this.code = code;
  }
}

function encode64url(bytes) {
  const data = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let binary = ''; for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function decode64url(value) {
  const s = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new AuthApiError('Invalid passkey challenge.', 400, 'PASSKEY_FORMAT');
  const binary = atob(s + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export function publicKeyRequestOptions(options) {
  if (!options?.challenge) throw new AuthApiError('Passkey challenge missing.', 503, 'PASSKEY_OPTIONS_MISSING');
  return {
    ...options,
    challenge: decode64url(options.challenge),
    allowCredentials: (options.allowCredentials || []).map(c => ({ ...c, id: decode64url(c.id) })),
  };
}

export function publicKeyCreationOptions(options) {
  if (!options?.challenge || !options?.user?.id) throw new AuthApiError('Passkey registration options missing.', 503, 'PASSKEY_OPTIONS_MISSING');
  return {
    ...options,
    challenge: decode64url(options.challenge),
    user: { ...options.user, id: decode64url(options.user.id) },
    excludeCredentials: (options.excludeCredentials || []).map(c => ({ ...c, id: decode64url(c.id) })),
  };
}

export function registrationCredentialForBackend(credential) {
  if (typeof credential?.toJSON === 'function') return credential.toJSON();
  if (!credential?.response?.clientDataJSON || !credential?.response?.attestationObject) {
    throw new AuthApiError('Device did not return a complete passkey registration.', 400, 'PASSKEY_REGISTER_MISSING');
  }
  return {
    id: credential.id, type: credential.type, rawId: encode64url(credential.rawId),
    response: {
      clientDataJSON: encode64url(credential.response.clientDataJSON),
      attestationObject: encode64url(credential.response.attestationObject),
      transports: credential.response.getTransports?.() || [],
    },
    clientExtensionResults: credential.getClientExtensionResults?.() || {},
    authenticatorAttachment: credential.authenticatorAttachment || undefined,
  };
}

export function credentialForBackend(credential) {
  if (typeof credential?.toJSON === 'function') return credential.toJSON();
  if (!credential?.response?.clientDataJSON || !credential?.response?.authenticatorData || !credential?.response?.signature) {
    throw new AuthApiError('Device did not return a complete passkey assertion.', 400, 'PASSKEY_ASSERTION_MISSING');
  }
  return {
    id: credential.id, type: credential.type, rawId: encode64url(credential.rawId),
    response: {
      clientDataJSON: encode64url(credential.response.clientDataJSON),
      authenticatorData: encode64url(credential.response.authenticatorData),
      signature: encode64url(credential.response.signature),
      userHandle: credential.response.userHandle ? encode64url(credential.response.userHandle) : null,
    },
    clientExtensionResults: credential.getClientExtensionResults?.() || {},
    authenticatorAttachment: credential.authenticatorAttachment || undefined,
  };
}

export function normalizeIdentifier(input) {
  const v = String(input || '').trim();
  const digits = v.replace(/\D/g, '');
  if (/^[+\d][\d\s()-]{7,}$/.test(v) && (digits.length === 10 || (digits.length === 12 && digits.startsWith('91')))) {
    return { kind: 'phone', value: digits.slice(-10), loginBody: { phone: digits.slice(-10) } };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !v.startsWith('@')) {
    return { kind: 'email', value: v.toLowerCase(), loginBody: { email: v.toLowerCase() } };
  }
  if (/^@?[A-Za-z0-9._]{3,30}$/.test(v)) {
    return { kind: 'username', value: v.replace(/^@/, '').toLowerCase(), loginBody: { username: v.replace(/^@/, '').toLowerCase() } };
  }
  throw new AuthApiError('Enter a valid phone number, email or @username.', 400, 'INVALID_IDENTIFIER');
}

export function createFounderAuthClient({ baseUrl, fetchImpl = globalThis.fetch } = {}) {
  const base = (baseUrl ?? authApiBase()).replace(/\/$/, '');
  if (typeof fetchImpl !== 'function') throw new AuthApiError('Network API unavailable.');
  async function request(path, { method = 'POST', body, token, headers = {}, signal: externalSignal } = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
    try {
      const response = await fetchImpl(base + path, {
        method, cache: 'no-store', credentials: 'same-origin', signal: externalSignal || controller.signal,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.status === 'error') {
        throw new AuthApiError(data.message || 'HOWDI could not complete the request. Please try again.', response.status, data.code || 'API_ERROR');
      }
      return data;
    } catch (err) {
      if (err instanceof AuthApiError) throw err;
      throw new AuthApiError(err?.name === 'AbortError' ? 'Request timed out. Try again.' : 'Cannot reach the HOWDI authentication service.', 0, 'NETWORK_UNAVAILABLE');
    } finally { clearTimeout(timeout); }
  }
  const ensureFour = data => {
    if (data.code_length != null && Number(data.code_length) !== OTP_LENGTH) {
      throw new AuthApiError('This server has a different verification-code length.', 503, 'OTP_LENGTH_MISMATCH');
    }
    return data;
  };
  return {
    base,
    login: (identifier, password) => request('/api/auth/login', { body: { ...normalizeIdentifier(identifier).loginBody, password } }),
    phoneCode: phone => request('/api/auth/otp/request', { body: { phone: normalizeIdentifier(phone).value, channel: 'sms' } }).then(ensureFour),
    phoneCapabilities: () => request('/api/auth/phone-otp/capabilities', { method: 'GET' }),
    verifyPhone: (phone, code) => request('/api/auth/otp/verify', { body: { phone: normalizeIdentifier(phone).value, code } }),
    startSignup: phone => request('/api/auth/signup/start', { body: { phone: normalizeIdentifier(phone).value } }).then(ensureFour),
    resendSignup: signupToken => request('/api/auth/signup/resend', { body: { signup_token: signupToken } }).then(ensureFour),
    verifySignup: (signupToken, code) => request('/api/auth/signup/verify', { body: { signup_token: signupToken, code } }),
    completeSignup: (signupToken, name, password = '') => request('/api/auth/signup/complete', { body: { signup_token: signupToken, name, ...(password ? { password } : { passwordless: true }) } }),
    emailCode: email => request('/api/auth/email/verify-request', { body: { email: normalizeIdentifier(email).value } }).then(ensureFour),
    verifyEmail: (email, code, name = '') => request('/api/auth/email/verify', { body: { email: normalizeIdentifier(email).value, code, ...(name ? { name } : {}) } }),
    setUsername: (token, username) => request('/api/auth/username', { method: 'PUT', token, body: { username: String(username || '').replace(/^@/, '') } }),
    googleUrl: () => base + '/api/auth/google/start',
    signupStatus: signupToken => request('/api/auth/signup/status', { method: 'GET', headers: { 'x-signup-token': signupToken } }),
    logout: token => request('/api/auth/logout', { body: {}, token }),
    profileMe: (token, options = {}) => request('/api/profile/me', { method: 'GET', token, signal: options.signal }),
    getHomePreferences: (token, options = {}) => request('/api/customer/home-preferences', { method: 'GET', token, signal: options.signal }),
    saveHomePreferences: (token, preferences) => request('/api/customer/home-preferences', {
      method: 'PUT', token, body: {
        selectedPillars: preferences.selectedPillars,
        aura: preferences.aura,
        nickname: preferences.nickname,
      },
    }),
    passkeyCapabilities: () => request('/api/auth/passkeys/capabilities', { method: 'GET' }),
    async registerPasskey(token, { credentials = globalThis.navigator?.credentials, parseOptions = globalThis.PublicKeyCredential?.parseCreationOptionsFromJSON } = {}) {
      if (!globalThis.isSecureContext || typeof credentials?.create !== 'function') {
        throw new AuthApiError('Passkeys require a supported browser and secure HTTPS origin.', 0, 'PASSKEY_BROWSER_UNSUPPORTED');
      }
      const start = await request('/api/auth/passkeys/register/options', { body: {}, token });
      const publicKey = typeof parseOptions === 'function' ? parseOptions(start.options) : publicKeyCreationOptions(start.options);
      let credential;
      try { credential = await credentials.create({ publicKey }); }
      catch (e) { throw new AuthApiError(e?.name === 'NotAllowedError' ? 'Passkey enrollment cancelled.' : 'Cannot register a passkey on this device.', 0, 'PASSKEY_ENROLL_CANCELLED'); }
      if (!credential) throw new AuthApiError('Passkey enrollment cancelled.', 0, 'PASSKEY_ENROLL_CANCELLED');
      return request('/api/auth/passkeys/register/verify', { body: { ceremony: start.ceremony, credential: registrationCredentialForBackend(credential) }, token });
    },
    async passkeyLogin({ credentials = globalThis.navigator?.credentials, parseOptions = globalThis.PublicKeyCredential?.parseRequestOptionsFromJSON } = {}) {
      if (!globalThis.isSecureContext || typeof credentials?.get !== 'function') {
        throw new AuthApiError('Passkeys require a supported browser and secure HTTPS origin.', 0, 'PASSKEY_BROWSER_UNSUPPORTED');
      }
      const start = await request('/api/auth/passkeys/authenticate/options', { body: {} });
      const publicKey = typeof parseOptions === 'function' ? parseOptions(start.options) : publicKeyRequestOptions(start.options);
      let credential;
      try { credential = await credentials.get({ publicKey }); }
      catch (e) { throw new AuthApiError(e?.name === 'NotAllowedError' ? 'Passkey sign-in cancelled.' : 'Device passkey unavailable.', 0, 'PASSKEY_CANCELLED'); }
      if (!credential) throw new AuthApiError('Passkey sign-in cancelled.', 0, 'PASSKEY_CANCELLED');
      return request('/api/auth/passkeys/authenticate/verify', { body: { ceremony: start.ceremony, credential: credentialForBackend(credential) } });
    },
  };
}

export function sanitizePublicUser(user) {
  if (!user || typeof user !== 'object') return { name: 'HOWDI member', public_username: '' };
  const rawUsername = user.public_username || user.username || '';
  const cleanUsername = (rawUsername && rawUsername !== 'undefined' && rawUsername !== 'null')
    ? String(rawUsername).replace(/^@/, '').slice(0, 30)
    : '';
  return {
    name: String(user.full_name || user.name || 'HOWDI member').slice(0, 80),
    public_username: cleanUsername,
    email: String(user.email || '').slice(0, 254), phone: String(user.phone || '').slice(0, 18),
    ...(user.created_at ? { created_at: String(user.created_at).slice(0, 64) } : {}),
  };
}
export function orderPillars(selected = []) {
  const valid = new Set(selected.filter(x => PILLARS.includes(x)));
  return [...PILLARS.filter(x => valid.has(x)), ...PILLARS.filter(x => !valid.has(x))];
}
