import assert from 'node:assert/strict';
import test from 'node:test';

import { checkEvidence, snippetsOf } from '../skills/_shared/check-evidence.mjs';

const source = 'line one\nconst client = await openClient(this);\nreturn client;\n';
const finding = (id, file, line_range, evidence) => ({ id, file, line_range, evidence });
const read = (file) => (file === 'a.ts' ? source : null);

test('snippetsOf reads backticked and double-quoted text and skips short text', () => {
  assert.deepEqual(snippetsOf('see `const x = 1;` and "short" and "a longer quoted phrase"'), ['const x = 1;', 'a longer quoted phrase']);
});

test('a finding is verified when a quoted snippet is in the cited file', () => {
  const groups = checkEvidence([finding('f1', 'a.ts', '2', '`const client = await openClient(this);`')], read);
  assert.deepEqual(groups.verified, ['f1']);
});

test('whitespace and literal newline escapes do not break a match', () => {
  const groups = checkEvidence([finding('f1', 'a.ts', '2', '`line one\\nconst client =  await openClient(this);`')], read);
  assert.deepEqual(groups.verified, ['f1']);
});

test('quoted text that is not in the file is unsupported', () => {
  const groups = checkEvidence([finding('f1', 'a.ts', '2', '`await client.flushAll();`')], read);
  assert.deepEqual(groups.unsupported, ['f1']);
});

test('evidence with no quoted snippet is unchecked', () => {
  const groups = checkEvidence([finding('f1', 'a.ts', '2', 'The client is opened before the filter is read')], read);
  assert.deepEqual(groups.unchecked, ['f1']);
});

test('a line past the end of the file, or a missing file, is a bad line', () => {
  const groups = checkEvidence(
    [finding('past', 'a.ts', '900-904', '`const client = await openClient(this);`'), finding('gone', 'b.ts', '1', '`x`')],
    read,
  );
  assert.deepEqual(groups.badline, ['past', 'gone']);
});
