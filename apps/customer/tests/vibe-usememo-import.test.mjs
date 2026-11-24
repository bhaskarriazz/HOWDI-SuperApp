import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('Vibe comment controller imports the React useMemo hook it invokes', () => {
  assert.match(source, /import\s*\{[^}]*\buseMemo\b[^}]*\}\s*from\s*["']react["']/s);
  assert.match(source, /vibeCommentController\s*=\s*useMemo\(/);
});
