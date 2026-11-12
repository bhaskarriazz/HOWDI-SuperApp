'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const up = fs.readFileSync(path.join(root, 'schema/preview/q004-runtime-grants.up.sql'), 'utf8');
const executableUp = up.replace(/^\s*--.*$/gm, '');
const down = fs.readFileSync(path.join(root, 'schema/preview/q004-runtime-grants.down.sql'), 'utf8');
const runner = fs.readFileSync(path.join(root, 'scripts/q004-preview-acl.cjs'), 'utf8');

test('Q004 grant patch is ACL-only and pinned to the existing preview DBA', () => {
  assert.match(up, /current_database\(\) <> 'howdi_b0_preview'/);
  assert.match(up, /current_user <> 'howdi_b0_dba'/);
  assert.match(up, /NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole/);
  assert.doesNotMatch(executableUp, /\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|SCHEMA|DATABASE|ROLE|POLICY|FUNCTION|INDEX)\b/i);
  assert.match(runner, /who\.database !== 'howdi_b0_preview' \|\| who\.operator !== 'howdi_b0_dba'/);
});

test('Learn and onboarding/customer-profile ACLs remain read-only', () => {
  assert.match(up, /GRANT SELECT ON TABLE[\s\S]*?learning_courses[\s\S]*?TO howdi_b0_runtime/);
  assert.match(up, /GRANT SELECT ON TABLE user_onboarding, user_personas TO howdi_b0_runtime/);
  assert.doesNotMatch(up, /GRANT\s+(?:INSERT|UPDATE|DELETE)\b[^;]*\b(?:learning_courses|user_course_enrollments|learning_course_entitlements|user_onboarding|user_personas)\b/i);
});

test('Connect cursors are owner-scoped and Shop cart cannot activate checkout', () => {
  assert.match(up, /GRANT SELECT, INSERT, UPDATE ON TABLE howdi_connect_feed_sessions/);
  assert.match(up, /GRANT SELECT, INSERT ON TABLE howdi_public_refs/);
  assert.match(up, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE howdi_shop_cart_items/);
  assert.match(up, /USAGE ON SEQUENCE howdi_shop_cart_items_id_seq/);
  assert.match(up, /MONEY_DISABLED|checkout remains disabled/i);
});

test('Notification writes are column-limited and rollback is explicit', () => {
  assert.match(up, /GRANT UPDATE \(is_read,read_at\) ON TABLE customer_notifications/);
  assert.match(up, /GRANT INSERT \(user_id,notification_type,title,message,action_label,action_path,reference_type,reference_id\)/);
  assert.doesNotMatch(up, /GRANT UPDATE ON TABLE customer_notifications/);
  assert.match(down, /REVOKE UPDATE \(is_read,read_at\) ON TABLE customer_notifications/);
  assert.match(down, /REVOKE SELECT ON TABLE user_onboarding, user_personas/);
});

test('Patch does not run migration 0036 or alter the numbered migration ledger', () => {
  assert.match(up, /0036 remains HOLD/i);
  assert.match(runner, /\[action\]/);
  assert.doesNotMatch(runner, /require\(['"].*migrate\.cjs/);
});
