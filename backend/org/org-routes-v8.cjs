'use strict';
// Organisation OS — member-facing routes (Slice 0).
//
//   GET /api/v8/org/spaces    the signed-in account's active Spaces (organisations) and roles
//   GET /api/v8/org/members   members of the chosen Space; header X-HOWDI-Space: ORG-XXXXXX; needs members.view
//   POST /api/v8/org/members        invite a person by @handle into a role; needs members.manage; audited
//   POST /api/v8/org/members/status change a membership's status (active/suspended/ended...) by @handle + role; needs members.manage; audited
//   Structure / HR / employee workspace (all Space-scoped, capability-checked in org-hr.cjs, every change audited):
//     GET  /branches /departments (structure.view)    POST /branches /branches/close /departments (structure.manage)
//     GET  /employees (hr.view)                       POST /employees {handle,title,branch?,department?} (hr.manage; active members only)
//     GET  /employment /leave /attendance (self.work: your own)        POST /leave {kind,starts_on,ends_on,reason} /leave/cancel {code} /attendance/punch {direction}
//     GET  /leave/review /attendance/day?day= (hr.view)               POST /leave/decide {code,decision} (hr.manage; never your own)
//   GET /api/v8/org/roles     the roles of this kind of Space and what each may do; needs members.view
//   GET /api/v8/org/capabilities the authenticated member's effective capabilities for the selected Space
//   GET /api/v8/org/audit     newest-first audit activity (?before=<seq>&limit=); needs audit.view; no ids, no free-form detail
//
// Identity comes only from the customer session (deps.viewer). The Space header is a selector; membership, role and
// capability are re-checked on the server on every request. Organisation ids, roles or user ids sent in the query
// string or body are never read. Responses carry public codes and @handles only — never internal ids.
const { createOrgDb, createReadiness } = require('./org-db.cjs');
const { listSpaces, resolveSpace, listMembers, listRoles, listAudit, addMembership, setMembershipStatus } = require('./org-tenants.cjs');
const T = require('./org-tenants.cjs'); // organisation registration (applyForOrganisation, myApplications)
const V = require('./org-verification.cjs'); // organisation verification: evidence, resubmission
const { ok, fail, handleError, readJson } = require('./org-http.cjs');
const { OrgError } = require('./org-db.cjs');
const H = require('./org-hr.cjs');
const ST = require('./org-store.cjs');
const PS = require('./org-pos.cjs');
const CRM = require('./org-crm.cjs');
const GRO = require('./org-grocery.cjs');
const HOS = require('./org-hospitality.cjs');
const PHM = require('./org-pharmacy.cjs');
const WEB = require('./org-website.cjs');
const HR2 = require('./org-hr2.cjs');
const MB = require('./org-membership.cjs');
const CRM2 = require('./org-crm2.cjs');
const SHOP = require('./org-shop.cjs');
const GUEST = require('./org-guest.cjs');
const EVT = require('./org-events.cjs');
const COM = require('./org-community.cjs');
const OPS = require('./org-ops.cjs');
// Generic module table (CRM, grocery): GET arrays come back as { rows }, anything else as { item }; every `*_user_id` is turned into a `*_handle`.
const PEOPLE = require('./org-people.cjs');
const DOM = require('./org-domains.cjs');
const documentPdf = require('../commerce-document-pdf.cjs');
const globalDocuments = require('../global-document-service.cjs');
const MODS = {
  '/crm/': { mod: CRM, get: { leads: 'listLeads', lead: 'leadDetail', followups: 'listFollowups', customers: 'listCustomers', quotes: 'listQuotes', quote: 'quoteDetail', orders: 'listOrders', report: 'report' },
    post: { leads: 'createLead', 'leads/import': 'importLeads', 'leads/assign': 'assignLead', 'leads/stage': 'moveStage', 'leads/activity': 'logActivity', 'leads/convert': 'convertLead', followups: 'scheduleFollowup', 'followups/close': 'closeFollowup',
      customers: 'createCustomer', quotes: 'createQuote', 'quotes/status': 'setQuoteStatus', orders: 'confirmOrder', 'orders/cancel': 'cancelOrder' } },
  '/grocery/': { mod: GRO, get: GRO.GET, post: GRO.POST },
  '/hospitality/': { mod: HOS, get: HOS.GET, post: HOS.POST },
  '/pharmacy/': { mod: PHM, get: PHM.GET, post: PHM.POST },
  '/web/': { mod: WEB, get: WEB.GET, post: WEB.POST },
  '/hr2/': { mod: HR2, get: HR2.GET, post: HR2.POST },
  '/crm2/': { mod: CRM2, get: CRM2.GET, post: CRM2.POST },
  '/membership/': { mod: MB, get: MB.GET, post: MB.POST },
  '/events/': { mod: EVT, get: EVT.GET, post: EVT.POST },
  '/community/': { mod: COM, get: COM.GET, post: COM.POST },
  '/ops/': { mod: OPS, get: OPS.GET, post: OPS.POST },
  '/domains/': { mod: DOM, get: DOM.GET, post: DOM.POST },
  // People foundation (steps E–I): invitations, employees, bulk imports. Bound to deps in createOrgV8 (peopleMod).
  '/people/': { mod: null, get: { invitations: 'listInvitations', employees: 'listEmployees', import: 'importStatus' },
    post: { invitations: 'createInvitation', 'invitations/revoke': 'revokeInvitation', employees: 'addEmployee', 'employees/update': 'updateEmployee', imports: 'createImport', 'imports/validate': 'validateImport', 'imports/apply': 'applyImport' } },
};

function createOrgV8(deps) {
  const { pool, viewer, resolveHandles, resolveHandle } = deps;
  const resolveOrganizationSpace = deps.resolveSpace || resolveSpace;
  // People module deps: identity lookups (handle / phone / e-mail -> user id) and the signed-in account's own contacts are supplied by
  // the server (deps.findUser, deps.myContacts); invitation codes go out through deps.deliver (never in a response).
  if (deps.exposeHandleLookup && resolveHandle) deps.exposeHandleLookup(resolveHandle, resolveHandles); // the server's findUser reuses this module's @handle lookup
  const peopleDeps = { findUser: deps.findUser || (async ({ handle }) => (handle && resolveHandle ? resolveHandle(String(handle).replace(/^@/, '')) : null)), myContacts: deps.myContacts || (async () => ({})), contact: deps.contact || null, deliver: deps.deliver || null, notify: deps.notifyUser || null };
  const peopleMod = { listInvitations: (db, ctx, i) => PEOPLE.listInvitations(db, ctx, i.status), listEmployees: (db, ctx) => PEOPLE.listEmployees(db, ctx), importStatus: (db, ctx, i) => PEOPLE.importStatus(db, ctx, i),
    createInvitation: (db, ctx, i) => PEOPLE.createInvitation(db, ctx, peopleDeps, i), revokeInvitation: (db, ctx, i) => PEOPLE.revokeInvitation(db, ctx, i), addEmployee: (db, ctx, i) => PEOPLE.addEmployee(db, ctx, peopleDeps, i),
    updateEmployee: (db, ctx, i) => PEOPLE.updateEmployee(db, ctx, peopleDeps, i), createImport: (db, ctx, i) => PEOPLE.createImport(db, ctx, i), validateImport: (db, ctx, i) => PEOPLE.validateImport(db, ctx, peopleDeps, i), applyImport: (db, ctx, i) => PEOPLE.applyImport(db, ctx, peopleDeps, i) };
  MODS['/people/'].mod = peopleMod;
  const db = deps.db || createOrgDb(pool);
  const ready = deps.ready || createReadiness(pool);
  let kindsLoaded = false;

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith('/api/v8/org/')) return false;
    try {
      const r = await ready();
      if (!r.ok) { fail(res, 503, 'ORG_NOT_READY', 'Organisation features are not available yet.'); return true; }
      if (!kindsLoaded) { await T.refreshKinds(pool); kindsLoaded = true; }
      // The organisation-kind catalogue (public reference data; what can be applied for right now is in `available`).
      if (req.method === 'GET' && p === '/api/v8/org/kinds') {
        const rows = [...T.KINDS].map((k) => ({ kind: k, ...(T.kindInfo(k) || { label: k, unit_label: 'Branch', family: 'other', regulated: false }), available: T.ACTIVE_KINDS.has(k) }));
        return ok(res, { kinds: rows.map(({ template_kind, ...x }) => x) }), true;
      }
      const hrPath = p.slice('/api/v8/org'.length);
      const orgDocumentCenter = req.method === 'GET' && p === '/api/v8/org/documents/me';
      const hrDocumentPdfCode = req.method === 'GET' ? (p.match(/^\/api\/v8\/org\/hr2\/documents\/([A-Za-z0-9_-]{1,24})\.pdf$/) || [])[1] : null;
      const posBillPdf = req.method === 'GET' && p === '/api/v8/org/pos/bill-record.pdf';
      if (orgDocumentCenter || hrDocumentPdfCode || posBillPdf) res.setHeader('Cache-Control', 'private, no-store');
      const hrGet = { '/branches': 1, '/departments': 1, '/employees': 1, '/employment': 1, '/leave': 1, '/leave/review': 1, '/attendance': 1, '/attendance/day': 1 };
      const hrPost = { '/branches': 1, '/branches/close': 1, '/departments': 1, '/employees': 1, '/leave': 1, '/leave/cancel': 1, '/leave/decide': 1, '/attendance/punch': 1 };
      const stGet = { '/store/items': 'listItems', '/store/suppliers': 'listSuppliers', '/store/stock': 'stockByBranch', '/store/low': 'lowStock', '/store/ledger': 'ledger', '/store/batches': 'batches' };
      const stPost = { '/store/items': 'createItem', '/store/items/archive': 'archiveItem', '/store/suppliers': 'createSupplier', '/store/reorder': 'setReorderLevel', '/store/inward': 'stockInward', '/store/transfer': 'stockTransfer', '/store/adjust': 'stockAdjust' };
      const psGet = { '/pos/counters': 'listCounters', '/pos/assignments': 'listAssignments', '/pos/my-counters': 'myCounters', '/pos/shift': 'currentShift', '/pos/shifts': 'listShifts', '/pos/lookup': 'lookup', '/pos/bill': 'getBill', '/pos/bills': 'listBills', '/pos/discounts': 'pendingDiscounts', '/pos/summary': 'dailySummary', '/pos/batches': 'batches' };
      const psPost = { '/pos/counters': 'createCounter', '/pos/assignments': 'assignCashier', '/pos/shift/open': 'openShift', '/pos/shift/close': 'closeShift', '/pos/bill/new': 'newBill', '/pos/bill/line': 'addLine', '/pos/bill/line/remove': 'removeLine',
        '/pos/bill/hold': 'holdBill', '/pos/bill/discount': 'requestDiscount', '/pos/bill/discount/decide': 'decideDiscount', '/pos/bill/finalise': 'finalise', '/pos/bill/abandon': 'abandon', '/pos/bill/void': 'voidBill', '/pos/bill/return': 'recordReturn' };
      const psFn = req.method === 'GET' ? psGet[hrPath] : req.method === 'POST' ? psPost[hrPath] : null;
      let modHit = null;
      for (const pre of Object.keys(MODS)) if (hrPath.startsWith(pre)) { const m = MODS[pre], key = hrPath.slice(pre.length), fn = (req.method === 'GET' ? m.get : req.method === 'POST' ? m.post : {})[key]; if (fn) modHit = { m, fn }; }
      const stFn = req.method === 'GET' ? stGet[hrPath] : req.method === 'POST' ? stPost[hrPath] : null;
      const isHr = (req.method === 'GET' && hrGet[hrPath]) || (req.method === 'POST' && hrPost[hrPath]) || !!stFn || !!psFn || !!modHit || orgDocumentCenter || !!hrDocumentPdfCode || posBillPdf;
      const SHOPFN = { 'GET /api/v8/org/shop/store': 'storeInfo', 'GET /api/v8/org/shop/catalogue': 'catalogue', 'GET /api/v8/org/shop/slots': 'slots', 'GET /api/v8/org/shop/orders': 'myOrders', 'GET /api/v8/org/shop/order': 'myOrder', 'POST /api/v8/org/shop/orders': 'placeOrder', 'POST /api/v8/org/shop/orders/cancel': 'cancelMine', 'GET /api/v8/org/shop/returns': 'returnsMine', 'POST /api/v8/org/shop/returns': 'requestReturn', 'POST /api/v8/org/shop/returns/cancel': 'cancelReturnMine' };
      const shopFn = SHOPFN[req.method + ' ' + p];
      const GUESTFN = { 'GET /api/v8/org/guest/property': 'property', 'GET /api/v8/org/guest/rooms': 'rooms', 'GET /api/v8/org/guest/table-slots': 'tableSlots', 'GET /api/v8/org/guest/bookings': 'mine', 'POST /api/v8/org/guest/rooms/book': 'bookRoom',
        'POST /api/v8/org/guest/tables/book': 'bookTable', 'POST /api/v8/org/guest/rooms/cancel': 'cancelRoom', 'POST /api/v8/org/guest/tables/cancel': 'cancelTable' };
      const guestFn = GUESTFN[req.method + ' ' + p];
      const EVTFN = { 'GET /api/v8/org/events/mine': 'mine', 'GET /api/v8/org/events/lookup': 'lookup', 'POST /api/v8/org/events/join': 'registerByCode', 'POST /api/v8/org/events/leave': 'cancelByCode', 'POST /api/v8/org/events/respond': 'respondInvite' };
      const evtFn = EVTFN[req.method + ' ' + p];
      const USERFN = { 'GET /api/v8/org/contexts': 'contexts', 'POST /api/v8/org/contexts': 'setContext', 'GET /api/v8/org/invites': 'myInvites', 'POST /api/v8/org/invites/respond': 'respondInvite', 'POST /api/v8/org/invites/contact-code': 'contactCode',
        'GET /api/v8/org/guardians': 'myRelationships', 'POST /api/v8/org/guardians': 'proposeRelationship', 'POST /api/v8/org/guardians/respond': 'respondRelationship', 'POST /api/v8/org/guardians/end': 'endRelationship',
        'GET /api/v8/org/applications': 'myApplications', 'POST /api/v8/org/applications': 'apply', 'POST /api/v8/org/applications/contact-code': 'contactCode', 'POST /api/v8/org/applications/evidence': 'evidence', 'POST /api/v8/org/applications/resubmit': 'resubmit', 'GET /api/v8/org/invitations': 'myInvitations', 'GET /api/v8/org/join/mine': 'myJoinRequests', 'POST /api/v8/org/invitations/accept': 'accept', 'POST /api/v8/org/invitations/decline': 'decline', 'POST /api/v8/org/join': 'requestJoin', 'POST /api/v8/org/join/withdraw': 'withdrawJoin' };
      const userFn = USERFN[req.method + ' ' + p];
      const isWrite = req.method === 'POST' && (p === '/api/v8/org/members' || p === '/api/v8/org/members/status');
      if (req.method !== 'GET' && !isWrite && !isHr && !userFn && !shopFn && !guestFn && !evtFn) { fail(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET.'); return true; }
      const v = await viewer(req);
      if (!v || !v.id) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in first.'); return true; }
      const userId = String(v.id);

      if (evtFn) {
        const input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
        const out = await EVT[evtFn](db, userId, input);
        return ok(res, Array.isArray(out) ? { rows: out } : { item: out }, req.method === 'POST' ? 201 : 200), true;
      }
      if (guestFn) {
        const input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
        const out = await GUEST[guestFn](db, userId, input);
        return ok(res, Array.isArray(out) ? { rows: out } : guestFn === 'property' || guestFn === 'mine' ? out : { item: out }, req.method === 'POST' ? 201 : 200), true;
      }
      if (shopFn) {
        const input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
        const out = await SHOP[shopFn](db, userId, input);
        if (shopFn === 'storeInfo') return ok(res, out), true;
        return ok(res, Array.isArray(out) ? { rows: out } : { item: out }, req.method === 'POST' ? 201 : 200), true;
      }

      if (userFn) {
        const input = req.method === 'GET' ? {} : await readJson(req, userFn === 'evidence' ? 6 * 1024 * 1024 : undefined);
        // Organisation registration: the signed-in person applies for themselves; the body never names the applicant.
        if (userFn === 'contexts') return ok(res, await PEOPLE.listContexts(db, userId)), true;
        if (userFn === 'setContext') return ok(res, await PEOPLE.setContext(db, userId, { organisation: input.organisation || null, branch: input.branch || null })), true;
        if (userFn === 'myInvites') return ok(res, { invitations: await PEOPLE.myInvitations(db, userId) }), true;
        if (userFn === 'myRelationships') { const rows = await DOM.myRelationships(db, userId); const hs = await resolveHandles(rows.map((r) => String(r.other_user_id))); return ok(res, { relationships: rows.map(({ other_user_id, ...r }) => ({ ...r, other_handle: hs.get(String(other_user_id)) || null })) }), true; }
        if (userFn === 'proposeRelationship') { const hnd = String(input.handle || '').trim().replace(/^@/, ''); const other = /^[A-Za-z0-9_.]{2,40}$/.test(hnd) && resolveHandle ? await resolveHandle(hnd) : null; if (!other) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.'); return ok(res, await DOM.proposeRelationship(db, userId, { otherUserId: other, as: input.as, relation: input.relation, scopes: input.scopes }), 201), true; }
        if (userFn === 'respondRelationship') return ok(res, await DOM.respondRelationship(db, userId, { relationship: input.relationship, accept: input.accept !== false })), true;
        if (userFn === 'endRelationship') return ok(res, await DOM.endRelationship(db, userId, { relationship: input.relationship })), true;
        if (userFn === 'respondInvite') return ok(res, await PEOPLE.respondInvitation(db, userId, peopleDeps, { invitation: input.invitation, code: input.code, accept: input.accept !== false, contact_code: input.contact_code })), true;
        if (userFn === 'myApplications') return ok(res, { applications: await T.myApplications(db, userId), kinds: T.availableKinds(), catalogue: [...T.KINDS].map((k) => ({ kind: k, label: (T.kindInfo(k) || {}).label || k, available: T.ACTIVE_KINDS.has(k) })), max_open: T.MAX_OPEN_APPLICATIONS }), true;
        // Representative contact: a fresh code to the applicant's own phone (wired by the server; refused when unavailable).
        const contactOk = async () => {
          if (!deps.contact) throw new OrgError(503, 'CONTACT_VERIFICATION_UNAVAILABLE', 'Phone verification is not available right now.');
          const code = String(input.contact_code || '').replace(/\D/g, '');
          const r = await deps.contact.verify(userId, code);
          if (r !== true) throw new OrgError(r && r.status === 429 ? 429 : 401, r && r.status === 429 ? 'CONTACT_CODE_RETRY_LATER' : 'CONTACT_CODE_INVALID', r && r.status === 429 ? 'Too many attempts. Try again later.' : "That code didn't work. Check it, or request a new one.");
          return true;
        };
        if (userFn === 'contactCode') {
          if (!deps.contact) throw new OrgError(503, 'CONTACT_VERIFICATION_UNAVAILABLE', 'Phone verification is not available right now.');
          const r = await deps.contact.issue(userId);
          if (!r || r.ok !== true) throw new OrgError(429, 'CONTACT_CODE_COOLDOWN', 'Please wait a moment before requesting another code.');
          return ok(res, { sent: true, code_length: r.codeLength || 4 }), true;
        }
        if (userFn === 'apply') {
          const contactVerified = input.contact_code !== undefined ? await contactOk() : false;
          const out = await T.applyForOrganisation(db, { userId, kind: typeof input.kind === 'string' ? input.kind.trim().toLowerCase() : '',
            displayName: input.name, positionTitle: input.position_title, authorityDeclared: input.authority_declared === true,
            details: input.details, contactVerified });
          return ok(res, { application: out }, 201), true;
        }
        if (userFn === 'evidence') {
          return ok(res, { evidence: await V.addEvidence(db, { userId, code: input.code, evidenceType: input.evidence_type, description: input.description, file: input.file }) }, 201), true;
        }
        if (userFn === 'resubmit') {
          await contactOk();
          return ok(res, { application: await V.resubmit(db, { userId, code: input.code, details: input.details, positionTitle: input.position_title }) }), true;
        }
        if (userFn === 'myInvitations') return ok(res, { invitations: await MB.myInvitations(db, userId) }), true;
        if (userFn === 'myJoinRequests') return ok(res, { requests: await MB.myJoinRequests(db, userId) }), true;
        if (userFn === 'accept' || userFn === 'decline') return ok(res, { invitation: await MB.respondInvitation(db, userId, input, userFn === 'accept') }), true;
        if (userFn === 'requestJoin') return ok(res, { request: await MB.requestJoin(db, userId, input) }, 201), true;
        return ok(res, { request: await MB.withdrawJoin(db, userId, input) }), true;
      }

      if (isHr) {
        const space = (typeof req.headers['x-howdi-space'] === 'string' && req.headers['x-howdi-space']) || await PEOPLE.storedSpace(db, userId);
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveOrganizationSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        const names = async (rows) => { const hs = await resolveHandles(rows.map((r) => String(r.user_id))); return rows.map(({ user_id, ...r }) => ({ ...r, handle: hs.get(String(user_id)) || null })); };
        const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);
        const dayRows = (rows) => rows.map((r) => ({ ...r, ...(r.starts_on ? { starts_on: iso(r.starts_on), ends_on: iso(r.ends_on) } : {}), ...(r.joined_on ? { joined_on: iso(r.joined_on) } : {}), ...(r.day ? { day: iso(r.day) } : {}) }));
        if (orgDocumentCenter) {
          const documents = await globalDocuments.buildOrganizationDocumentCenterV1({ db, ctx, hr2: HR2, pos: PS });
          return ok(res, { version: 'GLOBAL-DOCS-1', space: ctx.code, documents }), true;
        }
        if (hrDocumentPdfCode) {
          const record = await HR2.viewDocument(db, ctx, { code: hrDocumentPdfCode });
          const pdf = await documentPdf.renderOrgHrTextDocumentPdf({ ...record, document_code: record.code, organization_ref: ctx.code });
          const disposition = url.searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment';
          globalDocuments.sendPrivatePdf(res, pdf, documentPdf.safePdfFilename(record.code, 'HOWDI-ORG-HR'), disposition);
          return true;
        }
        if (posBillPdf) {
          const number = url.searchParams.get('number');
          if (!number || number.length > 24) throw new OrgError(400, 'INVALID_INPUT', 'Check the bill number.');
          const record = await PS.getBill(db, ctx, { number });
          const pdf = await documentPdf.renderOrgPosBillRecordPdf({ ...record, organization_ref: ctx.code });
          const disposition = url.searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment';
          globalDocuments.sendPrivatePdf(res, pdf, documentPdf.safePdfFilename(record.number, 'HOWDI-ORG-POS'), disposition);
          return true;
        }
        if (modHit) {
          let input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
          // A person is named only by @handle (resolved here); an id sent by the client is never used.
          { const { userId: _u, user_id: _uu, ...rest } = input || {}; input = rest; }
          if (typeof input.handle === 'string') {
            const hnd = input.handle.trim().replace(/^@/, '');
            const id = /^[A-Za-z0-9_.]{2,40}$/.test(hnd) && resolveHandle ? await resolveHandle(hnd) : null;
            if (!id) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.');
            input = { ...input, userId: id };
          }
          const out = await modHit.m.mod[modHit.fn](db, ctx, input);
          const ids = new Set(); const scan = (o) => { if (Array.isArray(o)) o.forEach(scan); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (/_user_id$/.test(k) && v != null) ids.add(String(v)); else scan(v); } }; scan(out);
          const hs = ids.size ? await resolveHandles([...ids]) : new Map();
          const clean = (o) => { if (Array.isArray(o)) return o.map(clean); if (o instanceof Date) return o.toISOString(); if (o && typeof o === 'object') { const r = {}; for (const [k, v] of Object.entries(o)) { if (/_user_id$/.test(k)) r[k.replace(/_user_id$/, '_handle')] = v == null ? null : (hs.get(String(v)) || null); else r[k] = clean(v); } return r; } return o; };
          const body = Array.isArray(out) ? { rows: clean(out) } : { item: clean(out) };
          return ok(res, { space: ctx.code, ...body }, req.method === 'POST' ? 201 : 200), true;
        }
        if (psFn) {
          let input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
          { const { userId: _u, user_id: _uu, ...rest } = input || {}; input = rest; }
          if (psFn === 'assignCashier') {
            const hnd = typeof input.handle === 'string' ? input.handle.trim().replace(/^@/, '') : '';
            const id = /^[A-Za-z0-9_.]{2,40}$/.test(hnd) && resolveHandle ? await resolveHandle(hnd) : null;
            if (!id) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.');
            input = { ...input, userId: id };
          }
          const out = await PS[psFn](db, ctx, input);
          const key = hrPath.split('/')[2] === 'shift' ? 'shift' : hrPath.split('/').slice(2).join('_').replace(/-/g, '_');
          let body;
          if (Array.isArray(out)) {
            const rows = psFn === 'listShifts' || psFn === 'listAssignments' ? await names(out) : out;
            body = { [key]: rows.map((r) => ({ ...r, ...(r.opened_at ? { opened_at: new Date(r.opened_at).toISOString(), closed_at: r.closed_at ? new Date(r.closed_at).toISOString() : null } : {}) })) };
          } else body = { [key.startsWith('bill') || key === 'shift' || key === 'summary' ? key.split('_')[0] : 'result']: out };
          return ok(res, { space: ctx.code, ...body }, req.method === 'POST' ? 201 : 200), true;
        }
        if (stFn) {
          const input = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req);
          const out = await ST[stFn](db, ctx, input);
          const key = hrPath.split('/')[2];
          const rows = (out && out.constructor === Object) ? { item: out } : { [key]: (Array.isArray(out) ? out : []).map((r) => ({ ...r, ...(r.expiry_on ? { expiry_on: iso(r.expiry_on) } : {}) })) };
          return ok(res, { space: ctx.code, ...rows }, req.method === 'POST' ? 201 : 200), true;
        }
        if (req.method === 'GET') {
          if (hrPath === '/branches') return ok(res, { space: ctx.code, branches: await H.listBranches(db, ctx) }), true;
          if (hrPath === '/departments') return ok(res, { space: ctx.code, departments: await H.listDepartments(db, ctx) }), true;
          if (hrPath === '/employees') return ok(res, { space: ctx.code, employees: dayRows(await names(await H.listEmployees(db, ctx))) }), true;
          if (hrPath === '/employment') { const e = await H.myEmployment(db, ctx); return ok(res, { space: ctx.code, employment: e ? dayRows([e])[0] : null }), true; }
          if (hrPath === '/leave') return ok(res, { space: ctx.code, leave: dayRows(await H.listMyLeave(db, ctx)) }), true;
          if (hrPath === '/leave/review') return ok(res, { space: ctx.code, leave: dayRows(await names(await H.listLeaveForReview(db, ctx))) }), true;
          if (hrPath === '/attendance') return ok(res, { space: ctx.code, days: dayRows(await H.listMyAttendance(db, ctx)) }), true;
          const a = await H.listAttendanceDay(db, ctx, { day: url.searchParams.get('day') });
          return ok(res, { space: ctx.code, day: a.day, rows: await names(a.rows) }), true;
        }
        const b = await readJson(req);
        const person = async () => {
          const hnd = typeof b.handle === 'string' ? b.handle.trim().replace(/^@/, '') : '';
          const id = /^[A-Za-z0-9_.]{2,40}$/.test(hnd) && resolveHandle ? await resolveHandle(hnd) : null;
          if (!id) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.');
          return id;
        };
        if (hrPath === '/branches') return ok(res, { space: ctx.code, branch: await H.createBranch(db, ctx, b) }, 201), true;
        if (hrPath === '/branches/close') return ok(res, { space: ctx.code, branch: await H.closeBranch(db, ctx, b) }), true;
        if (hrPath === '/departments') return ok(res, { space: ctx.code, department: await H.createDepartment(db, ctx, b) }, 201), true;
        if (hrPath === '/employees') return ok(res, { space: ctx.code, employee: dayRows([await H.addEmployee(db, ctx, { ...b, userId: await person() })])[0] }, 201), true;
        if (hrPath === '/leave') return ok(res, { space: ctx.code, leave: dayRows([await H.requestLeave(db, ctx, b)])[0] }, 201), true;
        if (hrPath === '/leave/cancel') return ok(res, { space: ctx.code, leave: await H.cancelLeave(db, ctx, b) }), true;
        if (hrPath === '/leave/decide') return ok(res, { space: ctx.code, leave: await H.decideLeave(db, ctx, b) }), true;
        return ok(res, { space: ctx.code, punch: await H.punch(db, ctx, b) }), true;
      }

      if (isWrite) {
        const space = (typeof req.headers['x-howdi-space'] === 'string' && req.headers['x-howdi-space']) || await PEOPLE.storedSpace(db, userId);
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveOrganizationSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        const b = await readJson(req);
        const handle = typeof b.handle === 'string' ? b.handle.trim() : '';
        if (!/^@?[A-Za-z0-9_.]{2,40}$/.test(handle) || typeof b.role !== 'string') throw new OrgError(400, 'INVALID_INPUT', 'Give a person\u2019s @handle and a role.');
        const target = resolveHandle ? await resolveHandle(handle.replace(/^@/, '')) : null;
        if (!target) throw new OrgError(404, 'PERSON_NOT_FOUND', 'No HOWDI member has that @handle.');
        if (String(target) === String(userId)) throw new OrgError(422, 'SELF_CHANGE', 'You can\u2019t change your own membership here.');
        if (p === '/api/v8/org/members') { ok(res, { space: ctx.code, member: await addMembership(db, ctx, { userId: String(target), role: b.role }) }, 201); return true; }
        if (typeof b.to !== 'string') throw new OrgError(400, 'INVALID_INPUT', 'Say which status to move to.');
        ok(res, { space: ctx.code, member: await setMembershipStatus(db, ctx, { userId: String(target), role: b.role, to: b.to, noForcedAccept: true }) });
        return true;
      }

      if (p === '/api/v8/org/spaces') {
        const rows = await listSpaces(db, userId);
        ok(res, { spaces: rows.map((s) => ({ code: s.code, kind: s.kind, name: s.name, role: s.role, role_label: s.role_label })) });
        return true;
      }

      if (p === '/api/v8/org/members') {
        const space = (typeof req.headers['x-howdi-space'] === 'string' && req.headers['x-howdi-space']) || await PEOPLE.storedSpace(db, userId);
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveOrganizationSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        const rows = await listMembers(db, ctx);
        const handles = await resolveHandles(rows.map((m) => String(m.user_id)));
        ok(res, {
          space: ctx.code,
          members: rows.map((m) => ({ handle: handles.get(String(m.user_id)) || null, role: m.role, role_label: m.role_label, status: m.status })),
        });
        return true;
      }

      if (p === '/api/v8/org/capabilities' || p === '/api/v8/org/roles' || p === '/api/v8/org/audit') {
        const space = (typeof req.headers['x-howdi-space'] === 'string' && req.headers['x-howdi-space']) || await PEOPLE.storedSpace(db, userId);
        if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a Space first.'); return true; }
        const ctx = await resolveOrganizationSpace(db, userId, space);
        if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this Space.'); return true; }
        if (p === '/api/v8/org/capabilities') {
          ok(res, { space: ctx.code, bundles: ctx.bundles, effective_capabilities: ctx.effectiveCapabilities });
          return true;
        }
        if (p === '/api/v8/org/roles') {
          const r = await listRoles(db, ctx);
          ok(res, { space: ctx.code, you: ctx.bundles, effective_capabilities: ctx.effectiveCapabilities, capabilities: r.capabilities, roles: r.roles });
          return true;
        }
        const a = await listAudit(db, ctx, { before: url.searchParams.get('before'), limit: url.searchParams.get('limit') });
        const handles = await resolveHandles(a.rows.filter((e) => e.actor_kind === 'member' && e.actor_user_id != null).map((e) => String(e.actor_user_id)));
        ok(res, {
          space: ctx.code, chain: a.chain, more: a.more,
          events: a.rows.map((e) => ({
            seq: String(e.seq), at: new Date(e.created_at).toISOString(), action: e.action, subject_type: e.subject_type,
            by: e.actor_kind === 'member' ? (handles.get(String(e.actor_user_id)) || 'A member') : e.actor_kind === 'howdi_admin' ? 'HOWDI team' : 'System',
            role: e.subject_type === 'membership' ? e.subject_ref : null,
          })),
        });
        return true;
      }

      fail(res, 404, 'NOT_FOUND', 'Not found.');
      return true;
    } catch (e) { handleError(res, e); return true; }
  }

  return { handle };
}

// Production handle resolver: reads public @usernames from the existing Connect profiles table (read-only).
function createProfileHandleResolver(pool) {
  return async function resolveHandles(userIds) {
    const ids = [...new Set(userIds.filter((x) => /^[1-9]\d{0,18}$/.test(String(x))))];
    const out = new Map();
    if (!ids.length) return out;
    const rows = (await pool.query(
      `SELECT user_id::text AS id, public_username FROM howdi_connect_profiles WHERE user_id = ANY($1::bigint[])`, [ids])).rows;
    for (const r of rows) if (r.public_username) out.set(r.id, `@${r.public_username}`);
    return out;
  };
}

// Reverse lookup for invitations: public @username -> account id. Only used server-side; the id is never returned.
function createProfileHandleLookup(pool) {
  return async function resolveHandle(username) {
    if (!/^[A-Za-z0-9_.]{2,40}$/.test(String(username))) return null;
    const r = (await pool.query(`SELECT user_id::text AS id FROM howdi_connect_profiles WHERE lower(public_username) = lower($1) LIMIT 1`, [username])).rows[0];
    return r ? r.id : null;
  };
}

module.exports = { createOrgV8, createProfileHandleResolver, createProfileHandleLookup };
