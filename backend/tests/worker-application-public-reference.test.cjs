'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const routeStart = source.indexOf('if(req.method==="POST"&&(pathname==="/api/works/applications"');
const routeEnd = source.indexOf('if(req.method==="POST"&&pathname==="/api/works/whatsapp-assist")', routeStart);
assert.ok(routeStart >= 0 && routeEnd > routeStart, 'cannot locate legacy Worker applicant route');

const projectorStart = source.indexOf('function workerApplicationRow(r)');
const projectorEnd = source.indexOf('function whatsappLeadRow(r)', projectorStart);
assert.ok(projectorStart >= 0 && projectorEnd > projectorStart, 'cannot locate Worker response projector');
const ackLine = source.split('\n').find((line) => line.trimStart().startsWith('function onboardingApplicationAckRow('));
assert.ok(ackLine, 'cannot locate the public application acknowledgement');

const route = source.slice(routeStart, routeEnd);
const routeBody = route.slice(route.indexOf('{') + 1, route.lastIndexOf('}'));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction('req', 'res', 'pool', 'sendJSON', 'getBody', 'getSessionUserFromRequest',
  'clean', 'number', 'savePrivateDataFile', 'console', 'pathname', 'onboardingSubmissionError',
  'removePrivateApplicationFiles', `${source.slice(projectorStart, projectorEnd)}\n${ackLine}\n${routeBody}`);

test('legacy Worker applicant response exposes its public reference, not internal row identifiers', async () => {
  const created = {
    id: '910001', application_code: 'HOWDI-WA-1234567890', status: 'new', created_at: '2026-11-28T10:00:00.000Z',
    converted_worker_id: '810001', full_name: 'Synthetic Worker', phone: '9000000000', email: 'worker@example.test',
    profile_photo_file: 'private-photo-fixture', live_selfie_file: 'private-selfie-fixture',
    kyc_document_file: 'private-document-fixture',
  };
  const calls = [];
  const pool = { async query(sql) {
    calls.push(String(sql));
    return /INSERT INTO works_worker_applications/.test(sql) ? { rowCount: 1, rows: [created] } : { rowCount: 1, rows: [] };
  } };
  const response = {};
  const image = { dataUrl: 'data:image/png;base64,AA==' };
  const body = {
    fullName: 'Synthetic Worker', phone: '9000000000', city: 'Fixture City', claimedSkill: 'Plumber',
    gender: 'unspecified', age: 30, consent: true, declaration: true, kycDocumentType: 'fixture-id',
    kycIdLast4: '1234', profilePhoto: image, liveSelfie: image, kycDocument: image,
  };
  await run({ method: 'POST' }, response, pool,
    (res, status, payload) => Object.assign(res, { status, payload }),
    async () => body, async () => ({ id: '41' }),
    (value) => String(value ?? '').trim(), (value, fallback) => Number(value ?? fallback),
    (_code, kind) => `private-${kind}-fixture`, { warn() {}, error() {} }, '/api/worker/applications',
    () => '', () => {});

  assert.equal(response.status, 201);
  assert.deepEqual(response.payload.application, {
    applicationCode: 'HOWDI-WA-1234567890', status: 'new', submittedAt: '2026-11-28T10:00:00.000Z',
  });
  assert.equal(Object.hasOwn(response.payload.application, 'id'), false);
  assert.equal(Object.hasOwn(response.payload.application, 'convertedWorkerId'), false);
  assert.equal(Object.hasOwn(response.payload.application, 'phone'), false);
  assert.ok(calls.some((sql) => /INSERT INTO user_roles/.test(sql)), 'the applicant role request remains pending through the existing route');
});
