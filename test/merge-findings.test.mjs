import assert from 'node:assert/strict';
import test from 'node:test';

import { lineRange, mergeFindings, similarity } from '../skills/_shared/merge-findings.mjs';

const finding = (id, file, line_range, severity, claim) => ({ id, file, line_range, severity, claim, evidence: 'e', suggested_fix: 'f' });

test('lineRange takes the lowest and highest line number in the text', () => {
  assert.deepEqual(lineRange('96-103'), [96, 103]);
  assert.deepEqual(lineRange('231-266 and 316-345'), [231, 345]);
  assert.deepEqual(lineRange('49'), [49, 49]);
});

test('similarity is the share of the shorter claim that the other claim repeats', () => {
  assert.ok(similarity('A predicate variable is dropped without a log line', 'The variable is skipped with no log line') > 0.35);
  assert.ok(similarity('The client leaks when the filter throws', 'Update rejects a numeric identifier') < 0.35);
});

test('findings on overlapping lines about the same point merge, keeping the highest severity', () => {
  const merged = mergeFindings([
    finding('a', 'x.cs', '96-103', 'nit', 'A predicate variable named like a request field is dropped without a log line.'),
    finding('b', 'x.cs', '99-102', 'important', 'The predicate variable named like a request field is skipped with no log line at all.'),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].severity, 'important');
  assert.deepEqual(merged[0].also_found_by, ['a']);
  assert.equal(merged[0].id, 'b');
});

test('two different problems on the same lines stay separate', () => {
  const merged = mergeFindings([
    finding('a', 'x.cs', '10-20', 'nit', 'The retry loop replays a write after an ambiguous disconnect.'),
    finding('b', 'x.cs', '12-18', 'nit', 'A buffer is allocated once per call instead of being reused.'),
  ]);
  assert.equal(merged.length, 2);
});

test('the same claim in different files, or on different lines, stays separate', () => {
  const claim = 'A predicate variable named like a request field is dropped without a log line.';
  assert.equal(mergeFindings([finding('a', 'x.cs', '10', 'nit', claim), finding('b', 'y.cs', '10', 'nit', claim)]).length, 2);
  assert.equal(mergeFindings([finding('a', 'x.cs', '10-12', 'nit', claim), finding('b', 'x.cs', '40-42', 'nit', claim)]).length, 2);
});
