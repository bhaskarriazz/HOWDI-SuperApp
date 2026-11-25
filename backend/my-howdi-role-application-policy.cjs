'use strict';

// The legacy Role Center endpoint is a selector, not an application workflow.
// Every role with a real approval lifecycle has a domain-owned application route.
const APPLICATION_PATHS = Object.freeze({
  VENDOR: '/api/onboarding/vendor/submit',
  WORKER: '/api/v8/works/application',
  TEACHER: '/api/v8/roles/teacher/application',
});

function resolveApplicationRequest(roleCode, roleConfig) {
  const code = String(roleCode || '').trim().toUpperCase();
  const config = roleConfig && roleConfig[code];

  if (!config) {
    return { status: 404, body: { status: 'error', code: 'UNKNOWN_ROLE', message: 'Unknown HOWDI role.' } };
  }

  if (config.mode === 'BASE') {
    return { status: 409, body: { status: 'error', code: 'BASE_ROLE_NOT_APPLICABLE', message: 'Customer is your permanent base HOWDI role.' } };
  }

  if (config.mode === 'INSTANT') {
    return {
      status: 409,
      body: {
        status: 'error',
        code: 'ROLE_ACTIVATION_REQUIRED',
        message: `${config.label} does not use an application. Use the supported role activation flow.`,
        role: code,
        next: `/api/my-howdi/roles/${encodeURIComponent(code)}/activate`,
      },
    };
  }

  const applicationPath = APPLICATION_PATHS[code];
  if (config.mode === 'ONBOARDING' && applicationPath) {
    return {
      status: 409,
      body: {
        status: 'error',
        code: 'ROLE_APPLICATION_FLOW_REQUIRED',
        message: `Continue through the approved ${config.label} application flow.`,
        role: code,
        application_path: applicationPath,
      },
    };
  }

  return {
    status: 409,
    body: { status: 'error', code: 'ROLE_FLOW_UNAVAILABLE', message: 'There is no approved application flow for this role.' },
  };
}

module.exports = { APPLICATION_PATHS, resolveApplicationRequest };
