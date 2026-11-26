'use strict';

const path = require('node:path');
const PDFDocument = require('pdfkit');

const FONT_DIR = path.join(__dirname, 'node_modules', '@fontsource', 'noto-sans-devanagari', 'files');
const FONT_REGULAR = path.join(FONT_DIR, 'noto-sans-devanagari-latin-400-normal.woff');
const FONT_BOLD = path.join(FONT_DIR, 'noto-sans-devanagari-latin-700-normal.woff');
const FONT_DEVANAGARI_REGULAR = path.join(FONT_DIR, 'noto-sans-devanagari-devanagari-400-normal.woff');
const FONT_DEVANAGARI_BOLD = path.join(FONT_DIR, 'noto-sans-devanagari-devanagari-700-normal.woff');
const MAX_LINES = 500;
const MAX_TEXT = 500;

function text(value, fallback = 'Not recorded') {
  const valueText = String(value ?? '').trim();
  return valueText ? valueText.slice(0, MAX_TEXT) : fallback;
}

function amount(value, currency = 'INR') {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Not recorded';
  const code = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: code, currencyDisplay: 'code', minimumFractionDigits: 2, maximumFractionDigits: 2 })
      .format(n).replace(/\u00a0/g, ' ');
  } catch {
    return `${n.toFixed(2)} ${code}`;
  }
}

function date(value) {
  if (!value) return 'Not recorded';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Not recorded' : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

function validateDocument(doc) {
  if (!doc || !['TAX_INVOICE', 'CREDIT_NOTE'].includes(String(doc.document_type || '').toUpperCase())) {
    throw Object.assign(new Error('Unsupported commerce document'), { statusCode: 409, code: 'DOCUMENT_TYPE_UNAVAILABLE' });
  }
  if (!String(doc.document_number || '').trim() || String(doc.status || '').toUpperCase() === 'VOID') {
    throw Object.assign(new Error('Commerce document is unavailable'), { statusCode: 404, code: 'DOCUMENT_UNAVAILABLE' });
  }
  const lines = Array.isArray(doc.lines) ? doc.lines : [];
  if (lines.length > MAX_LINES) throw Object.assign(new Error('Commerce document has too many lines'), { statusCode: 409, code: 'DOCUMENT_TOO_LARGE' });
  return lines;
}

function collectPdf(render) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const pdf = new PDFDocument({ size: 'A4', margins: { top: 46, bottom: 52, left: 48, right: 48 }, compress: true,
      info: { Author: 'HOWDI', Creator: 'HOWDI Global Documents' } });
    pdf.registerFont('Howdi', FONT_REGULAR).registerFont('HowdiBold', FONT_BOLD)
      .registerFont('HowdiDevanagari', FONT_DEVANAGARI_REGULAR).registerFont('HowdiDevanagariBold', FONT_DEVANAGARI_BOLD);
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    try {
      render(pdf);
      pdf.end();
    } catch (error) {
      pdf.destroy(error);
      reject(error);
    }
  });
}

function textWithFallbackFont(pdf, value, options = {}, baseFont = 'Howdi') {
  const parts = String(value ?? '').match(/[\u0900-\u097F\uA8E0-\uA8FF\u20B9][\u0900-\u097F\uA8E0-\uA8FF\u20B9 ]*|[^\u0900-\u097F\uA8E0-\uA8FF\u20B9]+/gu) || [''];
  const bold = /Bold$/.test(baseFont);
  const { x, y, ...textOptions } = options;
  parts.forEach((part, index) => {
    const devanagari = /[\u0900-\u097F\uA8E0-\uA8FF\u20B9]/u.test(part);
    pdf.font(devanagari ? (bold ? 'HowdiDevanagariBold' : 'HowdiDevanagari') : baseFont);
    const runOptions = { ...textOptions, continued: index < parts.length - 1 };
    if (index === 0 && (x !== undefined || y !== undefined)) pdf.text(part, x, y, runOptions);
    else pdf.text(part, runOptions);
  });
}

function startPage(pdf, title, reference, createdAt) {
  pdf.fillColor('#133a6b').font('HowdiBold').fontSize(22).text('HOWDI', { continued: false });
  pdf.fillColor('#1f2937').fontSize(15).text(title);
  pdf.fillColor('#475569').font('Howdi').fontSize(9)
    .text(reference, { continued: true })
    .text(`   ·   ${date(createdAt)}`);
  pdf.moveDown(0.8).strokeColor('#cbd5e1').moveTo(pdf.page.margins.left, pdf.y)
    .lineTo(pdf.page.width - pdf.page.margins.right, pdf.y).stroke().moveDown(0.8);
}

function ensureSpace(pdf, height = 48) {
  if (pdf.y + height <= pdf.page.height - pdf.page.margins.bottom) return;
  pdf.addPage();
  pdf.font('HowdiBold').fontSize(10).fillColor('#475569').text('HOWDI · continued');
  pdf.moveDown(0.5);
}

function heading(pdf, label) {
  ensureSpace(pdf, 28);
  pdf.x = pdf.page.margins.left;
  pdf.moveDown(0.25).font('HowdiBold').fontSize(10).fillColor('#133a6b').text(label.toUpperCase());
  pdf.moveDown(0.25);
}

function row(pdf, label, value, { strong = false, currency = 'INR' } = {}) {
  const font = strong ? 'HowdiBold' : 'Howdi';
  const fontSize = strong ? 11 : 9;
  const shown = typeof value === 'number' ? amount(value, currency) : text(value);
  const contentWidth = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;
  const gap = 12;
  const labelWidth = Math.floor((contentWidth - gap) * 0.56);
  const valueWidth = contentWidth - gap - labelWidth;
  pdf.font(font).fontSize(fontSize);
  const labelHeight = pdf.heightOfString(text(label), { width: labelWidth });
  const valueHeight = pdf.heightOfString(shown, { width: valueWidth, align: 'right' });
  const lineHeight = Math.max(labelHeight, valueHeight);
  const spacing = strong ? 7 : 5;
  ensureSpace(pdf, lineHeight + spacing);
  const y = pdf.y;
  pdf.font(font).fontSize(fontSize).fillColor('#1f2937');
  textWithFallbackFont(pdf, text(label), { x: pdf.page.margins.left, y, width: labelWidth }, font);
  textWithFallbackFont(pdf, shown, { x: pdf.page.margins.left + labelWidth + gap, y, width: valueWidth, align: 'right' }, font);
  pdf.y = y + lineHeight + spacing;
  pdf.x = pdf.page.margins.left;
}

function itemBlock(pdf, item, index, currency, includeTax) {
  const name = text(item.description ?? item.product_name ?? item.name, 'Item');
  const qty = Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 0;
  const width = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right;
  const title = `${index + 1}. ${name}`;
  const metaParts = [`Qty ${qty}`, `Unit ${amount(item.unit_price, currency)}`];
  const discount = Number(item.discount_amount);
  if (Number.isFinite(discount) && discount !== 0) metaParts.push(`Discount ${amount(discount, currency)}`);
  if (item.hsn_sac_code) metaParts.push(`HSN/SAC ${text(item.hsn_sac_code)}`);
  const rates = item.tax_rates && typeof item.tax_rates === 'object' ? item.tax_rates : {};
  if (includeTax) {
    const labels = [['CGST', rates.cgst_rate], ['SGST', rates.sgst_rate], ['IGST', rates.igst_rate], ['Cess', rates.cess_rate]]
      .filter(([, rate]) => Number.isFinite(Number(rate)) && Number(rate) > 0)
      .map(([label, rate]) => `${label} ${Number(rate)}%`);
    if (labels.length) metaParts.push(`GST ${labels.join(' / ')}`);
  }
  const meta = metaParts.join('   ·   ');
  const height = pdf.heightOfString(title, { width, font: 'HowdiBold', fontSize: 9 }) +
    pdf.heightOfString(meta, { width, font: 'Howdi', fontSize: 8 }) + 30;
  ensureSpace(pdf, height);
  pdf.x = pdf.page.margins.left;
  pdf.font('HowdiBold').fontSize(9).fillColor('#1f2937');textWithFallbackFont(pdf,title,{width},'HowdiBold');
  pdf.font('Howdi').fontSize(8).fillColor('#475569');textWithFallbackFont(pdf,meta,{width},'Howdi');
  if (includeTax) {
    const values = [['Taxable', item.taxable_value], ['CGST', item.cgst], ['SGST', item.sgst], ['IGST', item.igst], ['Cess', item.cess]]
      .filter(([, value]) => Number.isFinite(Number(value)) && Number(value) !== 0)
      .map(([label, value]) => `${label} ${amount(Number(value), currency)}`);
    if (values.length) textWithFallbackFont(pdf,values.join('   ·   '),{width},'Howdi');
  }
  row(pdf, 'Line total', Number(item.line_total), { currency });
}

async function renderOrderSummaryPdf(order) {
  if (!order || !String(order.order_number || '').trim() || !Array.isArray(order.items) || order.items.length > MAX_LINES) {
    throw Object.assign(new Error('Order summary is unavailable'), { statusCode: 409, code: 'ORDER_SUMMARY_UNAVAILABLE' });
  }
  const currency = String(order.currency || 'INR').toUpperCase();
  return collectPdf((pdf) => {
    startPage(pdf, 'ORDER SUMMARY', `Order ${text(order.order_number)}`, order.created_at);
    heading(pdf, 'Order status');
    row(pdf, 'Order', text(order.order_number));
    row(pdf, 'Order status', text(order.status));
    row(pdf, 'Payment status', text(order.payment_status));
    row(pdf, 'Payment method', text(order.payment_method));
    heading(pdf, 'Deliver to');
    row(pdf, 'Name', text(order.delivery_name));
    row(pdf, 'Address', [order.delivery_address_line1, order.delivery_address_line2, order.delivery_city, order.delivery_state, order.delivery_pincode, order.delivery_country]
      .filter(Boolean).map((x) => text(x)).join(', ') || 'Not recorded');
    heading(pdf, 'Items');
    order.items.forEach((item, index) => itemBlock(pdf, item, index, currency, false));
    heading(pdf, 'Order total');
    row(pdf, 'Subtotal', Number(order.subtotal), { currency });
    const couponDiscount = Number(order.coupon_discount_total);
    if (Number.isFinite(couponDiscount) && couponDiscount > 0) {
      const itemDiscount = Math.max(0, Number(order.discount_total || 0) - couponDiscount);
      row(pdf, 'Item discounts', itemDiscount, { currency });
      row(pdf, 'Coupon discount', couponDiscount, { currency });
    } else {
      row(pdf, 'Discounts', Number(order.discount_total), { currency });
    }
    row(pdf, 'Delivery', Number(order.shipping_total), { currency });
    row(pdf, 'Tax', Number(order.tax_total), { currency });
    row(pdf, 'Total', Number(order.grand_total), { strong: true, currency });
    pdf.moveDown(0.6).font('Howdi').fontSize(8).fillColor('#475569')
      .text('Order summary only. It is not a tax invoice, payment receipt, or proof that payment was received.');
  });
}

async function renderCommerceTaxDocumentPdf(document) {
  const lines = validateDocument(document);
  const currency = String(document.currency || 'INR').toUpperCase();
  const title = String(document.document_type).toUpperCase() === 'CREDIT_NOTE' ? 'CREDIT NOTE' : 'TAX INVOICE';
  return collectPdf((pdf) => {
    startPage(pdf, title, text(document.document_number), document.issued_at);
    heading(pdf, 'Seller');
    row(pdf, 'Supplier / business name', text(document.seller?.business_name));
    row(pdf, 'GSTIN', text(document.seller?.gstin, 'GSTIN not recorded'));
    row(pdf, 'Address', text(document.seller?.address));
    row(pdf, 'State', text(document.seller?.state));
    heading(pdf, 'Bill to');
    row(pdf, 'Name', text(document.buyer?.name));
    row(pdf, 'Address', [document.buyer?.address_line1, document.buyer?.address_line2, document.buyer?.city, document.buyer?.state, document.buyer?.pincode, document.buyer?.country]
      .filter(Boolean).map((x) => text(x)).join(', ') || 'Not recorded');
    if (title === 'CREDIT NOTE') {
      row(pdf, 'Source invoice', text(document.source_document_number));
      row(pdf, 'Reason', text(document.reason));
    }
    heading(pdf, lines.length ? 'Items' : 'Document amounts');
    if (!lines.length) {
      pdf.font('Howdi').fontSize(8).fillColor('#475569').text('No line-level adjustment data is recorded on this document. Amounts below are the recorded document totals.');
      pdf.moveDown(0.4);
    } else {
      lines.forEach((item, index) => itemBlock(pdf, item, index, currency, true));
    }
    heading(pdf, 'Totals');
    row(pdf, 'Subtotal', Number(document.subtotal), { currency });
    row(pdf, 'Discounts', Number(document.discount_total), { currency });
    row(pdf, 'Taxable total', Number(document.taxable_total), { currency });
    row(pdf, 'CGST', Number(document.cgst_total), { currency });
    row(pdf, 'SGST', Number(document.sgst_total), { currency });
    row(pdf, 'IGST', Number(document.igst_total), { currency });
    row(pdf, 'Cess', Number(document.cess_total), { currency });
    row(pdf, 'Tax total', Number(document.tax_total), { currency });
    row(pdf, 'Shipping', Number(document.shipping_total), { currency });
    row(pdf, title === 'CREDIT NOTE' ? 'Credit total' : 'Invoice total', Number(document.grand_total), { strong: true, currency });
    if (document.compliance_note) pdf.moveDown(0.6).font('Howdi').fontSize(7).fillColor('#475569').text(text(document.compliance_note));
  });
}

async function renderPaymentReceiptPdf(receipt) {
  if (!receipt || String(receipt.payment_status || '').toUpperCase() !== 'PAID' || !receipt.order_number ||
      !receipt.transaction_code || !receipt.provider_payment_id || !receipt.paid_at || !Number.isFinite(Number(receipt.amount)) || Number(receipt.amount) <= 0) {
    throw Object.assign(new Error('Payment receipt is unavailable'), { statusCode: 409, code: 'PAYMENT_RECEIPT_UNAVAILABLE' });
  }
  const currency = String(receipt.currency || 'INR').toUpperCase();
  return collectPdf((pdf) => {
    startPage(pdf, 'PAYMENT RECEIPT', `Order ${text(receipt.order_number)}`, receipt.paid_at);
    heading(pdf, 'Payment confirmation');
    row(pdf, 'Payment status', 'PAID');
    if (receipt.current_transaction_status && String(receipt.current_transaction_status).toUpperCase() !== 'PAID') row(pdf, 'Current transaction status', text(receipt.current_transaction_status));
    row(pdf, 'Payment reference', text(receipt.transaction_code));
    row(pdf, 'Provider', text(receipt.provider));
    row(pdf, 'Payment method', text(receipt.method));
    row(pdf, 'Provider reference', text(receipt.provider_payment_id));
    row(pdf, 'Amount received', Number(receipt.amount), { strong: true, currency });
    pdf.moveDown(0.6).font('Howdi').fontSize(8).fillColor('#475569')
      .text('Payment receipt only. This is not a tax invoice or GST document. It represents the recorded payment transaction; refunds are shown separately in the order documents.');
  });
}

async function renderLearnCertificatePdf(certificate) {
  const learner = text(certificate?.learner?.display_name || certificate?.learner?.name ||
    (certificate?.learner?.public_username ? `@${String(certificate.learner.public_username).replace(/^@/, '')}` : ''), '');
  if (!certificate || String(certificate.status || '').toUpperCase() !== 'ACTIVE' || certificate.revoked_at ||
      !String(certificate.certificate_number || '').trim() || !String(certificate.course_title || '').trim() || !learner ||
      !String(certificate.issuer || '').trim() || !certificate.issued_at || date(certificate.issued_at) === 'Not recorded') {
    throw Object.assign(new Error('Active owner certificate record is unavailable'), { statusCode: 409, code: 'CERTIFICATE_UNAVAILABLE' });
  }
  return collectPdf((pdf) => {
    startPage(pdf, 'LEARN & EARN CERTIFICATE COPY', text(certificate.certificate_number), certificate.issued_at);
    heading(pdf, 'Recorded certificate');
    row(pdf, 'Course', text(certificate.course_title));
    row(pdf, 'Learner', learner);
    row(pdf, 'Certificate number', text(certificate.certificate_number));
    row(pdf, 'Issued by', text(certificate.issuer));
    row(pdf, 'Issue date', date(certificate.issued_at));
    row(pdf, 'Recorded status', 'ACTIVE');
    pdf.moveDown(0.8).font('Howdi').fontSize(8).fillColor('#475569')
      .text('Private owner copy of the current HOWDI Learn certificate record. The existing source does not preserve an issue-time learner-name/course-title snapshot, so those labels reflect current source records. This is not a grade transcript, external accreditation, government recognition, or public verification result.');
  });
}

async function renderLearnEnrollmentConfirmationPdf(enrollment) {
  const learner = text(enrollment?.learner?.display_name || enrollment?.learner?.name ||
    (enrollment?.learner?.public_username ? `@${String(enrollment.learner.public_username).replace(/^@/, '')}` : ''), '');
  const allowedAccess = new Set(['FREE', 'PURCHASE', 'OTHER']);
  const allowedStatus = new Set(['ENROLLED', 'IN_PROGRESS', 'COMPLETED']);
  if (!enrollment || !String(enrollment.course_code || '').trim() || !String(enrollment.course_title || '').trim() || !learner ||
      !String(enrollment.provider_name || '').trim() || !enrollment.enrolled_at || date(enrollment.enrolled_at) === 'Not recorded' ||
      !allowedAccess.has(String(enrollment.access_type || '').toUpperCase()) || !allowedStatus.has(String(enrollment.status || '').toUpperCase())) {
    throw Object.assign(new Error('Active owner enrollment record is unavailable'), { statusCode: 409, code: 'ENROLLMENT_UNAVAILABLE' });
  }
  const accessType = String(enrollment.access_type).toUpperCase();
  const accessLabel = accessType === 'FREE' ? 'FREE COURSE ACCESS' : accessType === 'PURCHASE' ? 'PURCHASE-TYPE ACCESS RECORDED' : 'OTHER COURSE ACCESS';
  return collectPdf((pdf) => {
    startPage(pdf, 'COURSE ENROLLMENT CONFIRMATION', text(enrollment.course_code), enrollment.enrolled_at);
    heading(pdf, 'Enrollment record');
    row(pdf, 'Learner', learner);
    row(pdf, 'Course', text(enrollment.course_title));
    row(pdf, 'Course reference', text(enrollment.course_code));
    row(pdf, 'Course provider', text(enrollment.provider_name));
    row(pdf, 'Enrollment date', date(enrollment.enrolled_at));
    row(pdf, 'Enrollment status', text(enrollment.status).toUpperCase());
    row(pdf, 'Access classification', accessLabel);
    pdf.moveDown(0.8).font('Howdi').fontSize(8).fillColor('#475569')
      .text('Enrollment confirmation only. It is not proof of fee payment, course completion, a certificate, or an external qualification.');
  });
}

async function renderSkillPassportPdf(passport) {
  const learner = text(passport?.learner?.display_name || passport?.learner?.name ||
    (passport?.learner?.public_username ? `@${String(passport.learner.public_username).replace(/^@/, '')}` : ''), '');
  const skills = Array.isArray(passport?.verified_skills) ? passport.verified_skills : [];
  const progress = Array.isArray(passport?.course_progress) ? passport.course_progress : [];
  if (!passport || !learner || skills.length > 200 || progress.length > 100) {
    throw Object.assign(new Error('Owner skill passport is unavailable'), { statusCode: 409, code: 'SKILL_PASSPORT_UNAVAILABLE' });
  }
  return collectPdf((pdf) => {
    startPage(pdf, 'PRIVATE SKILL PASSPORT', 'Owner record snapshot', passport.generated_at || new Date().toISOString());
    heading(pdf, 'Learner');
    row(pdf, 'Name', learner);
    if (passport.learner?.public_username) row(pdf, 'Public username', `@${String(passport.learner.public_username).replace(/^@/, '')}`);
    heading(pdf, 'Verified skills and credentials');
    if (!skills.length) pdf.font('Howdi').fontSize(8).fillColor('#475569').text('No active verified credentials or teacher-approved skills are recorded.');
    for (const skill of skills) {
      row(pdf, 'Skill / course', text(skill.skill));
      row(pdf, 'Evidence basis', text(skill.basis));
      if (skill.issued_by) row(pdf, 'Issuer / reviewer', text(skill.issued_by));
      if (skill.verified_at) row(pdf, 'Verified on', date(skill.verified_at));
      if (skill.level) row(pdf, 'Reviewed level', text(skill.level));
      pdf.moveDown(0.3);
    }
    heading(pdf, 'Learning progress (not a credential)');
    if (!progress.length) pdf.font('Howdi').fontSize(8).fillColor('#475569').text('No active course progress is recorded.');
    for (const course of progress) {
      row(pdf, 'Course', text(course.title));
      row(pdf, 'Recorded progress', `${Math.max(0, Math.min(100, Number(course.progress) || 0))}%`);
      row(pdf, 'Enrollment status', text(course.status));
      pdf.moveDown(0.3);
    }
    pdf.moveDown(0.8).font('Howdi').fontSize(8).fillColor('#475569')
      .text('Private owner copy. Verified skills are limited to active HOWDI certificates and teacher-reviewed evidence. Course progress is not a credential. Self-reported or unverified skills are excluded. No public verification link is created.');
  });
}

async function renderOrgHrTextDocumentPdf(document) {
  const allowedScopes = new Set(['company', 'personal', 'hr_only']);
  const body = String(document?.body || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 5000);
  if (!document || !String(document.document_code || '').trim() || !String(document.title || '').trim() || !body ||
      !String(document.organization_ref || '').trim() || !allowedScopes.has(String(document.scope || '').toLowerCase()) || !document.created_at) {
    throw Object.assign(new Error('Authorized organisation document record is unavailable'), { statusCode: 409, code: 'ORG_DOCUMENT_UNAVAILABLE' });
  }
  return collectPdf((pdf) => {
    startPage(pdf, 'ORGANISATION DOCUMENT COPY', text(document.document_code), document.created_at);
    heading(pdf, 'Record');
    row(pdf, 'Organisation reference', text(document.organization_ref));
    row(pdf, 'Title', text(document.title, 'Not recorded'));
    row(pdf, 'Category', text(document.category || 'general'));
    row(pdf, 'Visibility scope', String(document.scope).toUpperCase());
    heading(pdf, 'Document text');
    ensureSpace(pdf, 60);
    pdf.font('Howdi').fontSize(9).fillColor('#1f2937');
    textWithFallbackFont(pdf, body, { width: pdf.page.width - pdf.page.margins.left - pdf.page.margins.right, lineGap: 3 }, 'Howdi');
    pdf.moveDown(1).font('Howdi').fontSize(8).fillColor('#475569')
      .text('Private copy of an existing organisation HR text record. This is not a payslip, salary statement, tax invoice, payment receipt, or proof of payment. Access was checked against the selected active organisation membership and document visibility scope.');
  });
}

async function renderOrgPosBillRecordPdf(bill) {
  const lines = Array.isArray(bill?.lines) ? bill.lines : [];
  const totalPaise = Number(bill?.total_paise);
  const discountPaise = Number(bill?.discount_paise || 0);
  if (!bill || String(bill.status || '').toLowerCase() !== 'finalised' || !String(bill.number || '').trim() ||
      !String(bill.organization_ref || '').trim() || !bill.finalised_at || !Number.isSafeInteger(totalPaise) || totalPaise < 0 ||
      !Number.isSafeInteger(discountPaise) || discountPaise < 0 || lines.length > MAX_LINES || !lines.length) {
    throw Object.assign(new Error('Finalised organisation POS bill record is unavailable'), { statusCode: 409, code: 'ORG_POS_BILL_UNAVAILABLE' });
  }
  for (const item of lines) if (!String(item.name || '').trim() || !Number.isSafeInteger(Number(item.qty)) || Number(item.qty) < 1 ||
      !Number.isSafeInteger(Number(item.price_paise)) || Number(item.price_paise) < 0 ||
      !Number.isSafeInteger(Number(item.line_paise)) || Number(item.line_paise) < 0) {
    throw Object.assign(new Error('POS bill lines are incomplete'), { statusCode: 409, code: 'ORG_POS_BILL_UNAVAILABLE' });
  }
  return collectPdf((pdf) => {
    startPage(pdf, 'ORGANISATION POS BILL RECORD', text(bill.number), bill.finalised_at);
    heading(pdf, 'Record');
    row(pdf, 'Organisation reference', text(bill.organization_ref));
    row(pdf, 'Bill number', text(bill.number));
    row(pdf, 'Finalised at', date(bill.finalised_at));
    row(pdf, 'Tender label', text(bill.tender));
    row(pdf, 'Items', lines.length);
    heading(pdf, 'Recorded bill lines');
    for (const item of lines) {
      row(pdf, text(item.name), `${Number(item.qty)} × ${amount(Number(item.price_paise) / 100, 'INR')}`);
      row(pdf, 'Recorded line total', Number(item.line_paise) / 100);
    }
    if (discountPaise) row(pdf, 'Recorded discount', discountPaise / 100);
    row(pdf, 'Recorded bill total', totalPaise / 100, { strong: true });
    pdf.moveDown(0.8).font('Howdi').fontSize(8).fillColor('#475569')
      .text('POS bill record only. The organisation POS source records a tender label and explicitly does not collect or settle payment. This document is not proof of payment, a tax invoice/GST document, a refund, or settlement confirmation.');
  });
}

function safePdfFilename(value, prefix = 'HOWDI') {
  const slug = String(value || '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
  return `${prefix}-${slug || 'document'}.pdf`;
}

module.exports = { renderOrderSummaryPdf, renderCommerceTaxDocumentPdf, renderPaymentReceiptPdf,
  renderLearnCertificatePdf, renderLearnEnrollmentConfirmationPdf, renderSkillPassportPdf,
  renderOrgHrTextDocumentPdf, renderOrgPosBillRecordPdf, safePdfFilename };
