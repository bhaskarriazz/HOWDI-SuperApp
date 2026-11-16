#!/usr/bin/env node
'use strict';

// Source evidence only. This program never imports the server, connects to a
// database, executes SQL, or converts a conflicting contract into a migration.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const output = path.join(root, 'backend/schema/preview/customer-public-v1');
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const implementationCommit = '0851030d493928cc58865c7d464a4463f13caf17';
const git = (args) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const blob = (file) => git(['show', implementationCommit + ':' + file]);
const trackedFiles = git(['ls-tree', '-r', '--name-only', implementationCommit]).toString('utf8').split('\n');
const sourcePath = 'backend/server.js';
const source = blob(sourcePath).toString('utf8');
const line = (offset) => source.slice(0, offset).split('\n').length;

// Extract the existing literal CREATE statement without evaluating JavaScript.
// This inventory is deliberately limited to the named conflicting definitions;
// it is not an SQL parser or a complete executable schema baseline.
function definitions(table) {
  const result = [];
  const expression = new RegExp('CREATE TABLE IF NOT EXISTS\\s+' + table + '\\s*\\(', 'g');
  for (const match of source.matchAll(expression)) {
    let cursor = match.index + match[0].length, depth = 1, quoted = false;
    for (; cursor < source.length; cursor++) {
      const character = source[cursor];
      if (character === "'") {
        if (quoted && source[cursor + 1] === "'") { cursor++; continue; }
        quoted = !quoted;
      }
      if (quoted) continue;
      if (character === '(') depth++;
      if (character === ')' && --depth === 0) break;
    }
    if (depth !== 0) throw new Error('Unbalanced source SQL for ' + table);
    const sql = source.slice(match.index, cursor + 1) + ';';
    if (sql.includes('${')) throw new Error('Dynamic SQL is not accepted as literal evidence');
    result.push({ source: sourcePath, line: line(match.index), sourceSqlSha256: hash(sql), sql });
  }
  return result;
}

const conflicts = [
  { table: 'user_notifications', issue: 'UUID and BIGSERIAL identity contracts; first-created table lacks action_url, action_label and action_target used by later notification writers.' },
  { table: 'user_messages', issue: 'BIGSERIAL support-conversation contract requires subject; communications writer inserts title/message without subject. Later UUID CREATE IF NOT EXISTS cannot change the first table.' },
  { table: 'support_tickets', issue: 'BIGSERIAL ticket_number/category_id/description versus UUID ticket_code/category/message; live support writers use both incompatible contracts.' },
  { table: 'user_subscriptions', issue: 'BIGSERIAL plan_id/ends_at versus UUID plan_code/billing_cycle/payment_method_id; live subscription readers/writers use both contracts.' },
  { table: 'subscription_billing_history', issue: 'BIGSERIAL identity and BIGINT subscription FK versus UUID identity and UUID subscription FK.' },
].map((entry) => ({ ...entry, definitions: definitions(entry.table) }));
if (conflicts.some((entry) => entry.definitions.length < 2)) throw new Error('Expected conflict evidence changed; review required');

const start = source.indexOf('async function startHowdiServer()');
const finish = source.indexOf('howdiBootstrapDone = true;', start);
if (start < 0 || finish < 0) throw new Error('Bootstrap boundary changed; review required');
const sequentialCalls = [...source.slice(start, finish).matchAll(/await ((?:ensure|initialize|backfill)[\w.]*|[\w]+\.ensureSchema)\(\);/g)]
  .map((match, index) => ({ order: index + 1, call: match[1], source: sourcePath, line: line(start + match.index) }));
const concurrentCalls = [...source.matchAll(/runPreviewSchemaBootstrap\(\(\) => ([\w]+)\(\)\)/g)]
  .map((match) => ({ call: match[1], source: sourcePath, line: line(match.index) }));

const grantFiles = trackedFiles
  .filter((name) => /^backend\/schema\/preview\/[^/]+\.up\.sql$/.test(name)).sort()
  .map((file) => {
    const bytes = blob(file);
    return { source: file, sha256: hash(bytes), execution: 'EXCLUDED_PENDING_BASELINE_RECONCILIATION', referralDependency: /\b(?:user_referrals|user_referral_profiles|howdi_referral_codes|howdi_referrals|howdi_referral_events)\b/i.test(bytes.toString('utf8')) };
  });
const sourceFiles = [sourcePath, 'backend/preview-referrals.cjs', 'backend/scripts/run-q004-preview.ps1', 'apps/customer/src/previewReferrals.js', 'apps/customer/src/App.jsx', 'App.jsx', 'backend/tests/preview-referral-isolation.test.cjs', 'apps/customer/tests/preview-referral-isolation.test.mjs', 'backend/referral-schema-attestation.cjs', 'backend/package-lock.json', 'backend/migrations/0036_referral_schema_bootstrap.up.sql']
  .filter((file) => trackedFiles.includes(file))
  .map((file) => ({ source: file, sha256: hash(blob(file)) }));
const gateSource = blob('backend/preview-referrals.cjs').toString('utf8');
const excludedArray = gateSource.match(/const EXCLUDED_TABLES = Object\.freeze\(\[([\s\S]*?)\]\)/);
if (!excludedArray) throw new Error('Preview referral exclusion inventory changed; review required');
const referralTables = [...excludedArray[1].matchAll(/"([a-z_][a-z0-9_]*)"/g)].map((match) => match[1]);
if (!referralTables.length) throw new Error('Empty referral exclusion inventory');

const evidence = conflicts.flatMap((entry) => entry.definitions.map((definition) =>
  '-- SOURCE EVIDENCE ONLY; DO NOT EXECUTE.\n-- ' + definition.source + ':' + definition.line + '\n-- sha256 ' + definition.sourceSqlSha256 + '\n' + definition.sql + '\n')).join('\n');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'conflicting-definitions.sql.txt'), evidence);
const manifest = {
  manifestVersion: 'HOWDI-Q004-CUSTOMER-PUBLIC-01',
  status: 'BLOCKED_SCHEMA_CONTRACT_CONFLICTS',
  canonicalStartingCommit: 'cf8416984cfbe52e252239980477416311fc71a8',
  implementationCommit,
  sourceByteContract: 'Exact Git blob UTF-8 bytes at implementationCommit; no worktree CRLF conversion',
  sourceSnapshot: sourceFiles,
  schemaScope: 'public customer/backend definitions only; howdi_org ledger is not a customer baseline',
  ownership: { setupOwner: 'howdi_b0_dba', runtime: 'howdi_b0_runtime', runtimeAttributes: 'LOGIN; NOSUPERUSER; NOCREATEDB; NOCREATEROLE; NOREPLICATION; NOBYPASSRLS; no schema CREATE or ownership' },
  previewFlags: { HOWDI_PREVIEW_REFERRALS_DISABLED: '1 only for postgres/postgresql://127.0.0.1:55433/howdi_b0_preview with MONEY_DISABLED=true; unset/other values preserve existing behavior; explicit 1 with another target throws', VITE_HOWDI_PREVIEW_REFERRALS_DISABLED: '1 (Customer build only; server gate remains authoritative)', MONEY_DISABLED: 'true', HOWDI_SCHEMA_BOOTSTRAP_ONLY: 'DO NOT RUN while manifest BLOCKED; explicit isolation rejects bootstrap before Pool construction', HOWDI_PREVIEW_SCHEMA_READY: '1 only after accepted owner setup and validation; otherwise explicit isolation throws PREVIEW_CUSTOMER_SCHEMA_BASELINE_REQUIRED before Pool construction' },
  exclusions: { migration: ['0036'], numberedOrgMigrations: 'Not used as public baseline', referralPersistence: referralTables, referralRelatedObjects: 'No referral table, attribution, reward or redemption initialization permitted' },
  executedSql: [],
  executedSqlChecksums: [],
  acceptedInitializationOrder: [],
  reasonNoAcceptedSql: 'Existing mandatory non-referral contracts conflict. No SQL has been executed. A source listing is not permission to select or merge table contracts.',
  sourceBootstrapSequence: sequentialCalls,
  sourceBootstrapConcurrency: concurrentCalls,
  bootstrapHazard: 'Module-load runPreviewSchemaBootstrap calls run outside the awaited main chain. Bootstrap-only process.exit can terminate them. Missing-relation retries retain committed partial DDL. This is not a reproducible all-or-nothing initializer.',
  conflicts,
  grantRequirements: { baseline: 'CONNECT on howdi_b0_preview and USAGE on accepted schemas; no blanket table/sequence or default privileges', objects: 'After accepted schema, derive an explicit table/column/sequence inventory from authorized runtime operations, preserve ownership and RLS, and validate denied cross-account/tenant cases. Existing ACL bundles below are historical evidence and not complete fresh-cluster grants.', historicalSources: grantFiles },
  validation: 'validation.sql (read-only; no data rows or secrets)',
  nextDecision: 'Reconcile only listed mandatory customer contracts using authoritative owner evidence, then serialize the full owner bootstrap and pin every executed SQL statement before initializing an empty preview database.'
};
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const checksumNames = ['manifest.json', 'conflicting-definitions.sql.txt', 'validation.sql', 'README.md', '.gitattributes'];
// Generated artifact byte contract is UTF-8 with LF, including when the checkout
// uses core.autocrlf. Preserve text; normalize only line endings before hashing.
for (const name of ['validation.sql', 'README.md']) {
  const file = path.join(output, name);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
}
const sums = checksumNames.filter((name) => fs.existsSync(path.join(output, name))).map((name) => hash(fs.readFileSync(path.join(output, name))) + '  ' + name).join('\n') + '\n';
fs.writeFileSync(path.join(output, 'SHA256SUMS'), sums);
process.stdout.write(JSON.stringify({ status: manifest.status, manifest: path.relative(root, path.join(output, 'manifest.json')).replaceAll('\\', '/'), sha256: hash(fs.readFileSync(path.join(output, 'manifest.json'))), conflicts: conflicts.map((entry) => entry.table), executedSqlCount: 0 }) + '\n');
