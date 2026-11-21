const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const start = source.indexOf('if(req.method==="GET" && (pathname==="/api/teacher/classes"');
const end = source.indexOf('// HOWDI V19.2N — TEACHER COURSES WORKSPACE', start);
assert.notEqual(start, -1, 'teacher classes route should exist');
assert.notEqual(end, -1, 'teacher courses section should follow the classes route');
const route = source.slice(start, end);

test('teacher classes use session-derived teacher scope and omit internal learner identifiers', () => {
  assert.match(route, /getSessionUserFromRequest\(req\)/);
  assert.match(route, /WHERE lb\.teacher_profile_id=\$1::uuid/);
  assert.match(route, /\[teacher\.id\]/);
  assert.doesNotMatch(route, /learner_user_id|learner_howdi_id/);
  assert.doesNotMatch(route, /u\.id\s+AS\s+learner_|u\.howdi_id\s+AS\s+learner_/);
});
