'use strict';

// Shared projection and private PDF delivery primitives. Domain adapters must
// authorize their records before calling projectGlobalDocuments; this module
// deliberately has no database, identity, or tenant-membership authority.
const MAX_DOCUMENTS = 500;
const clean = (value, max = 240) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const validRef = value => /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,159}$/.test(String(value || ''));
const validPath = value => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !/[\r\n]/.test(value);

function projectDocument(item, authorizedOrganizationRefs) {
  if (!item || !validRef(item.document_ref) || !validRef(item.source) || !validRef(item.document_type)) return null;
  const rawScope = String(item.scope_type || 'PERSONAL').toUpperCase();
  let scope;
  if (rawScope === 'PERSONAL') scope = { type: 'PERSONAL' };
  else if (rawScope === 'ORGANIZATION') {
    const organizationRef = clean(item.organization_ref, 160);
    if (!validRef(organizationRef) || !authorizedOrganizationRefs.has(organizationRef)) return null;
    scope = { type: 'ORGANIZATION', organization_ref: organizationRef };
  } else return null;

  const issuedAt = item.issued_at == null ? null : new Date(item.issued_at);
  const timestamp = issuedAt && Number.isFinite(issuedAt.getTime()) ? issuedAt.toISOString() : null;
  const recordedAt = item.recorded_at == null ? null : new Date(item.recorded_at);
  const recordedTimestamp = recordedAt && Number.isFinite(recordedAt.getTime()) ? recordedAt.toISOString() : null;
  const downloadUrl = validPath(item.download_url) ? item.download_url : null;
  const amount = item.amount == null || item.amount === '' ? null : Number(item.amount);
  return {
    document_ref: clean(item.document_ref, 160),
    source: clean(item.source, 40).toUpperCase(),
    document_type: clean(item.document_type, 60).toUpperCase(),
    title: clean(item.title, 180),
    status: clean(item.status || (downloadUrl ? 'AVAILABLE' : 'UNAVAILABLE'), 32).toUpperCase(),
    availability_reason: clean(item.availability_reason, 80) || null,
    issued_at: timestamp,
    recorded_at: recordedTimestamp,
    issuer_display: clean(item.issuer_display, 180) || null,
    recipient_display: clean(item.recipient_display, 180) || null,
    scope,
    currency: clean(item.currency, 8).toUpperCase() || null,
    amount: Number.isFinite(amount) ? amount : null,
    source_document_ref: validRef(item.source_document_ref) ? clean(item.source_document_ref, 160) : null,
    download: downloadUrl ? { href: downloadUrl, format: 'PDF' } : null,
  };
}

function projectGlobalDocuments({ personalDocuments = [], organizationDocuments = [], authorizedOrganizationRefs = [], limit = MAX_DOCUMENTS } = {}) {
  const allowedScopes = new Set((Array.isArray(authorizedOrganizationRefs) ? authorizedOrganizationRefs : []).filter(validRef).map(String));
  const limitValue = Number.isSafeInteger(Number(limit)) ? Math.max(1, Math.min(MAX_DOCUMENTS, Number(limit))) : MAX_DOCUMENTS;
  const source = [
    ...(Array.isArray(personalDocuments) ? personalDocuments : []).map(item => ({ ...item, scope_type: 'PERSONAL' })),
    ...(Array.isArray(organizationDocuments) ? organizationDocuments : []),
  ];
  const unique = new Map();
  for (const raw of source) {
    const item = projectDocument(raw, allowedScopes); if (!item) continue;
    const key = `${item.scope.type}:${item.scope.organization_ref || ''}:${item.source}:${item.document_type}:${item.document_ref}`;
    const prior = unique.get(key);
    if (!prior || (!prior.download && item.download)) unique.set(key, item);
  }
  return [...unique.values()]
    .sort((a, b) => (Date.parse(b.issued_at || b.recorded_at || '') || 0) - (Date.parse(a.issued_at || a.recorded_at || '') || 0))
    .slice(0, limitValue);
}

function sendPrivatePdf(res, pdf, filename, disposition = 'attachment') {
  if (!Buffer.isBuffer(pdf) || pdf.length < 8 || pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw Object.assign(new Error('PDF output is invalid'), { statusCode: 500, code: 'PDF_RENDER_INVALID' });
  }
  if (!['attachment', 'inline'].includes(disposition)) throw new TypeError('Unsupported PDF disposition');
  const safeName = clean(filename, 120).replace(/[^A-Za-z0-9._-]/g, '-') || 'HOWDI-document.pdf';
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${disposition}; filename="${safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`}"`,
    'Content-Length': String(pdf.length),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Access-Control-Expose-Headers': 'Content-Disposition',
  });
  return res.end(pdf);
}

async function buildPersonalDocumentCenterV1({ client, userId, shopDocuments = [], includeLearn = false } = {}) {
  if (!client || typeof client.query !== 'function' || userId == null) throw new TypeError('An authenticated document source is required');
  const orders = (await client.query(`SELECT id,order_number,status,created_at,currency,grand_total FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 200`, [userId])).rows;
  const paidReceipts = (await client.query(`SELECT o.id AS order_id,o.order_number,p.transaction_code,p.status,p.amount,p.currency,p.paid_at
    FROM orders o JOIN payment_transactions p ON p.order_id=o.id AND p.customer_user_id=o.user_id
    WHERE o.user_id=$1 AND p.source='CHECKOUT' AND p.provider<>'HOWDI' AND p.status IN ('PAID','REFUND_PENDING','REFUNDED')
      AND p.paid_at IS NOT NULL AND NULLIF(p.provider_payment_id,'') IS NOT NULL
      AND (SELECT COUNT(*) FROM payment_transactions p2 WHERE p2.order_id=o.id AND p2.customer_user_id=o.user_id AND p2.source='CHECKOUT'
        AND p2.provider<>'HOWDI' AND p2.status IN ('PAID','REFUND_PENDING','REFUNDED') AND p2.paid_at IS NOT NULL AND NULLIF(p2.provider_payment_id,'') IS NOT NULL)=1
    ORDER BY p.paid_at DESC,p.id DESC LIMIT 200`, [userId])).rows;
  const certificates = includeLearn === true ? (await client.query(`SELECT cert.certificate_code,cert.status,cert.revoked_at,cert.issued_at,cert.issued_by,c.title
    FROM user_learning_certificates cert JOIN learning_courses c ON c.id=cert.course_id WHERE cert.user_id=$1
    ORDER BY cert.issued_at DESC,cert.id DESC LIMIT 100`, [userId])).rows : [];
  const enrollments = includeLearn === true ? (await client.query(`SELECT refs.public_code AS course_code,c.title,e.status,e.started_at AS enrolled_at,ent.source AS access_type,
      CASE WHEN c.v8_teacher_user_id IS NULL THEN 'HOWDI Learn'
        WHEN NULLIF(provider.public_username,'') IS NOT NULL THEN '@'||provider.public_username
        ELSE COALESCE(NULLIF(provider_user.full_name,''),'HOWDI Learn') END AS provider_name
    FROM user_course_enrollments e JOIN learning_course_entitlements ent ON ent.user_id=e.user_id AND ent.course_id=e.course_id
      JOIN learning_courses c ON c.id=e.course_id JOIN howdi_v8_refs2 refs ON refs.entity_key=c.id::text AND refs.entity_type='LCRS'
      LEFT JOIN users provider_user ON provider_user.id=c.v8_teacher_user_id LEFT JOIN howdi_connect_profiles provider ON provider.user_id=c.v8_teacher_user_id
    WHERE e.user_id=$1 AND ent.entitlement_status='ACTIVE' ORDER BY e.started_at DESC,e.updated_at DESC LIMIT 100`, [userId])).rows : [];
  const personalDocuments = [
    ...(Array.isArray(shopDocuments) ? shopDocuments : []).map(d => ({ document_ref: d.document_number, source: 'SHOP', document_type: d.document_type,
      title: d.document_type === 'CREDIT_NOTE' ? 'Shop credit note' : 'Shop tax invoice', status: d.can_export === false ? 'DOWNLOAD_BLOCKED' : d.status,
      availability_reason: d.can_export === false ? d.download_block_reason : null, issued_at: d.issued_at,
      issuer_display: d.seller?.business_name || null, currency: d.currency, amount: d.grand_total, source_document_ref: d.source_document_number,
      download_url: d.can_export === false ? null : `/api/global-documents/shop/tax-documents/${encodeURIComponent(d.document_number)}.pdf` })),
    ...orders.map(o => ({ document_ref: o.order_number, source: 'SHOP', document_type: 'ORDER_SUMMARY', title: 'Shop order summary',
      status: 'GENERATED_ON_DEMAND', recorded_at: o.created_at, currency: o.currency, amount: o.grand_total,
      download_url: `/api/global-documents/shop/orders/${encodeURIComponent(o.order_number)}/summary.pdf` })),
    ...paidReceipts.map(p => ({ document_ref: p.transaction_code, source: 'SHOP', document_type: 'PAYMENT_RECEIPT', title: 'External payment receipt',
      status: p.status, issued_at: p.paid_at, currency: p.currency, amount: p.amount,
      download_url: `/api/global-documents/shop/payment-receipts/${encodeURIComponent(p.transaction_code)}.pdf` })),
    ...certificates.map(c => {
      const active = String(c.status || '').toUpperCase() === 'ACTIVE' && !c.revoked_at;
      return { document_ref: c.certificate_code, source: 'LEARN', document_type: 'LEARN_CERTIFICATE_COPY', title: `Learn certificate — ${c.title}`,
        status: active ? 'AVAILABLE' : 'REVOKED', issued_at: c.issued_at, issuer_display: c.issued_by,
        download_url: active ? `/api/v8/learn/certificates/${encodeURIComponent(c.certificate_code)}/pdf` : null };
    }),
    ...enrollments.map(e => ({ document_ref: e.course_code, source: 'LEARN', document_type: 'ENROLLMENT_CONFIRMATION', title: `Course enrollment — ${e.title}`,
      status: 'AVAILABLE', recorded_at: e.enrolled_at, issuer_display: e.provider_name,
      download_url: `/api/v8/learn/courses/${encodeURIComponent(e.course_code)}/enrollment-confirmation.pdf` })),
  ];
  return projectGlobalDocuments({ personalDocuments, organizationDocuments: [], authorizedOrganizationRefs: [] });
}

// Uses existing tenant-scoped domain adapters. The caller must supply a ctx
// freshly produced by resolveSpace for the authenticated member and selected
// Space; this module never resolves identities or membership itself.
async function buildOrganizationDocumentCenterV1({ db, ctx, hr2, pos, limit = 100 } = {}) {
  if (!db || !ctx || typeof ctx.can !== 'function' || !validRef(ctx.code)) throw new TypeError('An authorized organization context is required');
  const organizationDocuments = [];
  if ((ctx.can('self.work') || ctx.can('hr.docs')) && hr2 && typeof hr2.listDocuments === 'function') {
    const rows = await hr2.listDocuments(db, ctx);
    for (const item of (Array.isArray(rows) ? rows : []).slice(0, 200)) {
      organizationDocuments.push({ document_ref: item.code, source: 'ORG_HR', document_type: 'HR_DOCUMENT_COPY',
        title: item.title || 'Organisation HR document', status: 'AVAILABLE', recorded_at: item.created_at,
        scope_type: 'ORGANIZATION', organization_ref: ctx.code,
        download_url: `/api/v8/org/hr2/documents/${encodeURIComponent(item.code)}.pdf` });
    }
  }
  if ((ctx.can('pos.view') || ctx.can('pos.sell')) && pos && typeof pos.listBills === 'function') {
    const rows = await pos.listBills(db, ctx, { status: 'finalised' });
    for (const item of (Array.isArray(rows) ? rows : []).filter(row => String(row.status).toLowerCase() === 'finalised').slice(0, 100)) {
      if (!validRef(item.number)) continue;
      organizationDocuments.push({ document_ref: item.number, source: 'ORG_POS', document_type: 'POS_BILL_RECORD',
        title: 'Organisation POS bill record', status: 'AVAILABLE', issued_at: item.finalised_at, recorded_at: item.created_at,
        scope_type: 'ORGANIZATION', organization_ref: ctx.code, currency: 'INR',
        amount: Number(item.total_paise) / 100,
        download_url: `/api/v8/org/pos/bill-record.pdf?number=${encodeURIComponent(item.number)}` });
    }
  }
  return projectGlobalDocuments({ organizationDocuments, authorizedOrganizationRefs: [ctx.code], limit });
}

module.exports = { projectGlobalDocuments, buildPersonalDocumentCenterV1, buildOrganizationDocumentCenterV1, sendPrivatePdf, MAX_DOCUMENTS };
