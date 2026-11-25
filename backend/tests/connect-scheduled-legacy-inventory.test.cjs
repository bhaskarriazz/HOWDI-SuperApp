'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, '../schema-proposals/connect-scheduled-legacy-inventory-v1.sql'), 'utf8');
const executable = source.replace(/^--.*$/gm, '');

test('legacy schedule inventory fails closed and never opens a writable transaction', () => {
  assert.match(executable, /\\set ON_ERROR_STOP on\s+BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);
  assert.match(executable, /SET LOCAL statement_timeout = '30s';/);
  assert.match(executable, /SET LOCAL row_security = off;/);
  assert.match(executable, /transaction_read_only'\) <> 'on'/);
  assert.match(executable, /current_database\(\) IS DISTINCT FROM current_setting\('howdi\.schedule_inventory_database', true\)/);
  assert.match(executable, /current_database\(\) IN \('howdi_b0_preview', 'howdi_org_q004_preview',\s+'cw2_q004_wave5_20261115_preview', 'cw2_q004_wave5_org_20261115_preview'\)/);
  assert.match(executable, /schedule_inventory_database_oid/);
  assert.match(executable, /pg_catalog\.pg_control_system\(\)[^\n]*'7707858779484052080'/);
  assert.match(executable, /host\(inet_server_addr\(\)\) IS DISTINCT FROM '127\.0\.0\.1'/);
  assert.match(executable, /inet_server_port\(\) IS DISTINCT FROM 55433/);
  assert.match(executable, /schedule_inventory_session_role[\s\S]*current_user <> session_user[\s\S]*rolbypassrls/);
  assert.match(executable, /ROLLBACK;\s*$/);
  assert.doesNotMatch(executable, /\b(?:COMMIT|UPDATE|INSERT|DELETE|TRUNCATE|ALTER|DROP|CREATE|GRANT|COPY)\b/i);
});

test('inventory resolves the optional managed flag from the catalog without reading whole post rows', () => {
  assert.match(executable, /attname = 'schedule_managed'[\s\S]*atttypid = 'pg_catalog\.bool'::regtype/);
  assert.match(executable, /\\if :inventory_has_schedule_managed\s+\\set inventory_managed 'p\.schedule_managed IS TRUE'\s+\\else\s+\\set inventory_managed 'FALSE'\s+\\endif/);
  assert.match(executable, /:inventory_managed AS managed/);
  assert.doesNotMatch(executable, /to_jsonb\(p\)|row_to_json\(p\)|p\.content|p\.media_data/);
});

test('inventory distinguishes old guest eligibility from restricted, managed and invalid timelines', () => {
  assert.match(executable, /CASE WHEN p\.post_type IN \('POST', 'ARTICLE'\) THEN p\.post_type ELSE 'OTHER_POST_TYPE' END AS post_type/);
  assert.match(executable, /WHERE p\.post_status = 'SCHEDULED'/);
  assert.match(executable, /p\.scheduled_for <= transaction_timestamp\(\) AS was_due_under_old_predicate/);
  assert.match(executable, /isfinite\(p\.scheduled_for\) IS NOT TRUE OR \(p\.scheduled_for < p\.created_at\) IS TRUE\) AS invalid_timeline/);
  assert.match(executable, /audience_scope = 'EVERYONE' AND subscribers_only IS FALSE\) AS legacy_feed_guest_candidate/);
  assert.match(executable, /active_author AND NOT private_profile AND discoverable[\s\S]*public_handle_eligible IS TRUE[\s\S]*coalesce\(subscriber_only, false\) IS FALSE\)\s+AS legacy_home_search_guest_candidate/);
  assert.match(executable, /post_type = 'ARTICLE' AND has_author AND NOT private_profile[\s\S]*coalesce\(audience_scope, 'EVERYONE'\) = 'EVERYONE'[\s\S]*AS legacy_article_read_guest_candidate/);
  for (const bucket of ['MANAGED_SEPARATE_REVIEW', 'LEGACY_INVALID_TIMELINE', 'LEGACY_FUTURE',
    'LEGACY_DUE_POSSIBLY_GUEST_VISIBLE', 'LEGACY_DUE_RESTRICTED_OR_UNAVAILABLE']) {
    assert.match(executable, new RegExp(bucket));
  }
  assert.match(executable, /has_parent OR has_collaborator OR has_poll/);
});

test('only grouped counts and the shared snapshot time leave the inventory query', () => {
  const final = executable.slice(executable.indexOf('SELECT transaction_timestamp() AS inventory_snapshot_utc'));
  assert.match(final, /^SELECT transaction_timestamp\(\) AS inventory_snapshot_utc, post_type, disposition_bucket, count\(\*\)/);
  assert.match(final, /FROM classified\s+GROUP BY post_type, disposition_bucket/);
  assert.doesNotMatch(final, /\b(?:id|user_id|public_username|content|scheduled_for)\b/);
  assert.match(source, /cannot prove a matching deployment, served request, or historic exposure/);
});
