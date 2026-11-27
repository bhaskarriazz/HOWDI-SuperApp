// Mounted Admin React interaction coverage using synthetic API fixtures only.
// This proves UI requests and handling, not staff authentication or live backend acceptance.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const playwrightModule = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const chromium = playwrightModule.chromium || playwrightModule.default?.chromium;
if (!chromium) throw new Error('The configured Playwright module did not export chromium.');
const base = process.env.ADMIN_FIXTURE_BASE || 'http://127.0.0.1:5213';
const out = process.env.EVIDENCE_DIR || '/workspace/shared/HOWDI-W28-03-04-role-queues';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
const results = [];
const statusRows = {
  submitted: [
    { public_key: 'RAP-AAAAAAAAAAAA', role: 'teacher', label: 'Teacher', status: 'submitted', submitted_at: '2026-11-20T10:00:00Z', applicant: { display_name: 'Asha Rao' }, fields: { skill: 'Mathematics' }, missing: [], history: [], reject_templates: ['Teaching sample is incomplete', 'Experience details need clarification'] },
    { public_key: 'RAP-BBBBBBBBBBBB', role: 'institute', label: 'Institute / College', status: 'submitted', submitted_at: '2026-11-22T10:00:00Z', applicant: { legal_name: 'Northwind Academy' }, fields: { org_name: 'Northwind Academy' }, missing: ['pin_code'], history: [], reject_templates: ['Registration details need clarification'] },
    { public_key: 'RAP-CCCCCCCCCCCC', role: 'startup', label: 'Startup', status: 'submitted', submitted_at: '2026-11-24T10:00:00Z', applicant: { display_name: 'Ravi Menon' }, fields: { startup_name: 'Sample Works' }, missing: [], history: [], reject_templates: ['Startup details need clarification'] },
  ],
  info_requested: [{ public_key: 'RAP-DDDDDDDDDDDD', role: 'teacher', label: 'Teacher', status: 'info_requested', submitted_at: '2026-11-19T10:00:00Z', applicant: { display_name: 'Mina Teacher' }, fields: { skill: 'Science' }, missing: [], history: [{ actor: 'reviewer', action: 'info_requested', reason: 'Please clarify the experience details.', at: '2026-11-21T10:00:00Z' }] }],
  approved: [{ public_key: 'RAP-EEEEEEEEEEEE', role: 'startup', label: 'Startup', status: 'approved', submitted_at: '2026-11-18T10:00:00Z', applicant: { display_name: 'Neel Founder' }, fields: { startup_name: 'Sample venture' }, missing: [], history: [{ actor: 'reviewer', action: 'approved', at: '2026-11-20T10:00:00Z' }] }],
  rejected: [{ public_key: 'RAP-FFFFFFFFFFFF', role: 'institute', label: 'Institute / College', status: 'rejected', submitted_at: '2026-11-17T10:00:00Z', applicant: { display_name: 'Rejected Institute' }, fields: { org_name: 'Rejected Institute' }, missing: [], history: [{ actor: 'reviewer', action: 'rejected', reason: 'Registration details did not match.', at: '2026-11-19T10:00:00Z' }] }],
};
const initialSubmittedRows = JSON.parse(JSON.stringify(statusRows.submitted));
const writeLog = [];
let mode = 'ok';
let delayedOldRead = false;
try {
  for (const width of [390, 768, 1280, 1440]) {
    for (const theme of ['light', 'dark']) {
      statusRows.submitted = JSON.parse(JSON.stringify(initialSubmittedRows));
      const page = await browser.newPage({ viewport: { width, height: 960 }, colorScheme: theme });
      page.setDefaultTimeout(5000);
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const token = request.headers()['x-howdi-admin-token'];
        if (path === '/api/admin/staff/me') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ identity: { type: 'staff', display_name: token === 'SYNTHETIC-B' ? 'Reviewer B' : 'Reviewer A', staff_code: 'STF-SYNTHETIC', role: 'reviewer' } }) });
        if (path === '/api/admin/authz/whoami') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ grants: [{ action: 'roles.review', scope: 'global' }] }) });
        if (path === '/api/admin/v8/roles/applications' && request.method() === 'GET') {
          if (mode === 'offline') return route.abort('failed');
          if (mode === 'denied') return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: 'Role queue denied.' }) });
          if (delayedOldRead && token === 'SYNTHETIC-A') await new Promise((resolve) => setTimeout(resolve, 250));
          const status = url.searchParams.get('status') || 'submitted';
          const role = url.searchParams.get('role') || '';
          const items = (statusRows[status] || []).filter((item) => !role || item.role === role).map((item) => token === 'SYNTHETIC-B'
            ? { ...item, applicant: { ...item.applicant, display_name: `B · ${item.applicant?.display_name || item.applicant?.legal_name || 'Applicant'}` } }
            : item);
          return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status, role: role || null, counts: { submitted: 3, info_requested: 1, approved: 1, rejected: 1 }, items }) });
        }
        if (/^\/api\/admin\/v8\/roles\/applications\/RAP-[0-9A-F]{12}\/decide$/.test(path) && request.method() === 'POST') {
          const body = request.postDataJSON();
          writeLog.push({ token, path, body });
          if (mode === 'conflict') return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: 'INVALID_STATE', message: 'This application has already been reviewed.' }) });
          const status = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : 'info_requested';
          statusRows.submitted = statusRows.submitted.filter((item) => path !== `/api/admin/v8/roles/applications/${item.public_key}/decide`);
          return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ application: { status } }) });
        }
        return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: `Unexpected synthetic route: ${path}` }) });
      });

      await page.goto(`${base}/tests/browser/#/roles?theme=${theme}&status=submitted`);
      await page.getByRole('heading', { name: 'Role applications', exact: true }).waitFor();
      await page.getByRole('link', { name: /Pending review/ }).waitFor();
      assert.equal(await page.getByRole('link', { name: /Needs information/ }).count(), 1);
      assert.equal(await page.getByLabel('Search loaded role applications').count(), 1);
      assert.equal(await page.getByLabel('Filter by application role').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `horizontal overflow at ${width}px ${theme}`);
      assert.equal(await page.locator('.role-status-tabs .tab').evaluateAll((tabs) => tabs.every((tab) => tab.getBoundingClientRect().height >= 44)), true, `status target too small at ${width}px ${theme}`);
      assert.equal(await page.getByRole('button', { name: 'Refresh queue', exact: true }).evaluate((button) => button.getBoundingClientRect().height >= 44), true, `refresh target too small at ${width}px ${theme}`);
      await page.screenshot({ path: `${out}/role-queue-${width}-${theme}.png`, fullPage: true });
      results.push({ width, theme, test: 'mounted queue layout and all accessible controls', pass: true, apiAcceptance: false });

      if (width === 390 && theme === 'light') {
        await page.getByRole('link', { name: /Needs information/ }).focus();
        await page.keyboard.press('Enter');
        await page.getByRole('heading', { name: 'Mina Teacher · Teacher' }).waitFor();
        await page.getByRole('link', { name: /Pending review/ }).focus();
        await page.keyboard.press('Enter');
        await page.getByRole('heading', { name: 'Asha Rao · Teacher' }).waitFor();
        const order = await page.locator('.role-queue-layout .casecard .ct').allTextContents();
        assert.deepEqual(order, ['Asha Rao', 'Northwind Academy', 'Ravi Menon']);
        await page.getByLabel('Sort loaded role applications').selectOption('newest');
        assert.deepEqual(await page.locator('.role-queue-layout .casecard .ct').allTextContents(), ['Ravi Menon', 'Northwind Academy', 'Asha Rao']);
        await page.getByLabel('Filter by application role').selectOption('teacher');
        await page.getByRole('button', { name: 'Review application RAP-AAAAAAAAAAAA' }).waitFor();
        assert.equal(await page.locator('.role-queue-layout .casecard').count(), 1);
        await page.getByLabel('Search loaded role applications').fill('missing-name');
        await page.getByText('No matching applications right now').waitFor();
        await page.getByLabel('Search loaded role applications').fill('');
        await page.getByLabel('Filter by application role').selectOption('');
        await page.getByRole('button', { name: 'Review application RAP-AAAAAAAAAAAA' }).click();
        const beforeNoReason = writeLog.length;
        await page.getByRole('button', { name: 'Reject', exact: true }).click();
        await page.getByRole('alert').filter({ hasText: 'at least five characters' }).waitFor();
        assert.equal(writeLog.length, beforeNoReason);
        await page.getByLabel('Suggested reason from the server').selectOption('Teaching sample is incomplete');
        await page.getByRole('button', { name: 'Reject', exact: true }).click();
        await page.getByRole('group', { name: 'Confirm application decision' }).waitFor();
        await page.screenshot({ path: `${out}/role-queue-confirm-390-light.png`, fullPage: true });
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.equal(writeLog.length, beforeNoReason);
        await page.getByLabel('Reason text (required for corrections or rejection)').fill('Please provide a clearer teaching sample.');
        await page.getByRole('button', { name: 'Request corrections', exact: true }).click();
        await page.getByRole('button', { name: 'Confirm request corrections', exact: true }).click();
        await page.getByRole('status').filter({ hasText: 'server confirmed this application is Needs information' }).waitFor();
        assert.equal(writeLog.length, beforeNoReason + 1);
        assert.equal(writeLog.at(-1).body.decision, 'request_info');
        assert.equal(writeLog.at(-1).body.reason, 'Please provide a clearer teaching sample.');
        results.push({ width, theme, test: 'role filtering, local search/sort, suggested reason, cancel and confirmed correction request', pass: true, apiAcceptance: false });

        await page.getByRole('link', { name: /Needs information/ }).click();
        await page.getByRole('heading', { name: 'Mina Teacher · Teacher' }).waitFor();
        assert.equal(await page.getByRole('button', { name: 'Approve', exact: true }).count(), 0);
        await page.getByRole('link', { name: /Approved/ }).click();
        await page.getByRole('heading', { name: 'Neel Founder · Startup' }).waitFor();
        await page.getByRole('link', { name: /Rejected/ }).click();
        await page.getByRole('heading', { name: 'Rejected Institute · Institute / College' }).waitFor();
        results.push({ width, theme, test: 'all API-supported status queues and read-only closed states', pass: true, apiAcceptance: false });

        mode = 'conflict';
        await page.goto(`${base}/tests/browser/#/roles?theme=light&status=submitted`);
        await page.getByRole('heading', { name: 'Role applications', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Review application RAP-BBBBBBBBBBBB' }).waitFor();
        await page.getByRole('button', { name: 'Approve', exact: true }).click();
        await page.getByRole('button', { name: 'Confirm approve', exact: true }).click();
        await page.getByRole('alert').filter({ hasText: 'already been reviewed' }).waitFor();
        assert.equal(writeLog.at(-1).body.decision, 'approve');
        mode = 'offline';
        await page.reload();
        await page.getByText("Role application queue isn't available right now").waitFor();
        mode = 'ok';
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await page.getByRole('button', { name: 'Review application RAP-BBBBBBBBBBBB' }).waitFor();
        mode = 'denied';
        await page.reload();
        await page.getByText("You don't have access to this").waitFor();
        mode = 'ok';
        results.push({ width, theme, test: '409 conflict, offline retry and server denial are explicit', pass: true, apiAcceptance: false });
      }
      assert.deepEqual(pageErrors, [], `page errors at ${width}px ${theme}`);
      await page.close();
    }
  }

  const page = await browser.newPage({ viewport: { width: 768, height: 960 } });
  page.setDefaultTimeout(5000);
  statusRows.submitted = [
    { public_key: 'RAP-AAAAAAAAAAAA', role: 'teacher', label: 'Teacher', status: 'submitted', submitted_at: '2026-11-20T10:00:00Z', applicant: { display_name: 'Asha Rao' }, fields: { skill: 'Mathematics' }, missing: [], history: [], reject_templates: ['Teaching sample is incomplete'] },
    { public_key: 'RAP-BBBBBBBBBBBB', role: 'institute', label: 'Institute / College', status: 'submitted', submitted_at: '2026-11-22T10:00:00Z', applicant: { legal_name: 'Northwind Academy' }, fields: { org_name: 'Northwind Academy' }, missing: ['pin_code'], history: [], reject_templates: ['Registration details need clarification'] },
  ];
  delayedOldRead = true;
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const token = request.headers()['x-howdi-admin-token'];
    if (url.pathname === '/api/admin/staff/me') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ identity: { type: 'staff', display_name: token === 'SYNTHETIC-B' ? 'Reviewer B' : 'Reviewer A', staff_code: 'STF-SYNTHETIC', role: 'reviewer' } }) });
    if (url.pathname === '/api/admin/authz/whoami') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ grants: [{ action: 'roles.review', scope: 'global' }] }) });
    if (url.pathname === '/api/admin/v8/roles/applications' && request.method() === 'GET') {
      if (delayedOldRead && token === 'SYNTHETIC-A') await new Promise((resolve) => setTimeout(resolve, 250));
      const status = url.searchParams.get('status') || 'submitted';
      const role = url.searchParams.get('role') || '';
      const items = (statusRows[status] || []).filter((item) => !role || item.role === role).map((item) => token === 'SYNTHETIC-B'
        ? { ...item, applicant: { ...item.applicant, display_name: `B · ${item.applicant?.display_name || item.applicant?.legal_name || 'Applicant'}` } }
        : item);
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status, role: role || null, counts: { submitted: 2, info_requested: 1, approved: 1, rejected: 1 }, items }) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: `Unexpected synthetic route: ${url.pathname}` }) });
  });
  const oldRead = page.waitForRequest((request) => request.url().includes('/api/admin/v8/roles/applications?status=submitted') && request.headers()['x-howdi-admin-token'] === 'SYNTHETIC-A');
  await page.goto(`${base}/tests/browser/#/roles?theme=light&status=submitted`);
  await page.getByRole('heading', { name: 'Role applications', exact: true }).waitFor();
  await oldRead;
  await page.evaluate(() => window.adminFixture.switch('SYNTHETIC-B'));
  await page.getByRole('button', { name: 'Review application RAP-AAAAAAAAAAAA' }).waitFor();
  await page.getByRole('heading', { name: 'B · Asha Rao · Teacher' }).waitFor();
  assert.equal(await page.getByText('Asha Rao', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Review application RAP-AAAAAAAAAAAA' }).count(), 1);
  results.push({ width: 768, theme: 'light', test: 'account switch replaces old queue client and returns only current-session results', pass: true, apiAcceptance: false });
  await page.close();
} finally {
  await browser.close();
  await fs.writeFile(`${out}/role-queue-results.json`, JSON.stringify(results, null, 2));
}
console.log(JSON.stringify({ pass: results.filter((result) => result.pass).length, fail: results.filter((result) => !result.pass).length, apiAcceptance: false, evidence: out }));
