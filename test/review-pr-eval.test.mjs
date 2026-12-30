import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { checkFindings, readFindings, scoreFindings } from '../evals/review-pr/score.mjs';

const evalDir = path.resolve(import.meta.dirname, '../evals/review-pr');
const scorePath = path.join(evalDir, 'score.mjs');
const casePath = path.join(evalDir, 'cases/n8n-valkey-pr2.json');
const baselinePath = (name) => path.join(evalDir, 'baselines/n8n-valkey-pr2', name);
const testCase = JSON.parse(readFileSync(casePath, 'utf8'));
const readBaseline = (name) => JSON.parse(readFileSync(baselinePath(name), 'utf8'));

test('every label cites a PR file, belongs to one shard, and has valid match patterns', () => {
  assert.equal(testCase.labels.length, 42);
  const shardedFiles = Object.values(testCase.shards).flat();
  testCase.labels.forEach((label, index) => {
    assert.equal(label.id, index + 1);
    assert.ok(testCase.prFiles.includes(label.file), `label ${label.id}: ${label.file} is not in the PR`);
    assert.ok(label.files.includes(label.file), `label ${label.id}: files must include its own file`);
    assert.ok(shardedFiles.includes(label.file), `label ${label.id}: ${label.file} is in no shard`);
    assert.ok(label.match.length > 0, `label ${label.id}: needs a match pattern`);
    label.match.forEach((group) => new RegExp(group, 'i'));
  });
  assert.equal(new Set(shardedFiles).size, shardedFiles.length, 'a file is in two shards');
});

test('the matcher agrees with the model grading of the two recorded runs', () => {
  // Reference: a model graded the old run 10 of 42 and the new run 28 matched plus 3 partial.
  const oldRun = scoreFindings(readBaseline('old-process.json'), testCase);
  assert.deepEqual(oldRun.found, [1, 3, 4, 8, 10, 11, 12, 32, 34, 38]);
  assert.deepEqual(oldRun.importantFound, [1, 3, 4, 10, 11, 12]);

  const newRun = scoreFindings(readBaseline('new-process.json'), testCase);
  assert.equal(newRun.found.length, 29);
  assert.deepEqual(newRun.missed, [6, 7, 10, 13, 16, 18, 20, 26, 28, 31, 33, 37, 39]);
  assert.deepEqual(newRun.importantMissed, [6, 7, 10, 13, 16, 18, 28]);
});

test('scoring one shard counts only the labels on that shard', () => {
  const shard = scoreFindings(readBaseline('new-process-shard-3.json'), testCase, '3');
  assert.equal(shard.labels, 6);
  assert.equal(shard.found.length, 5);
});

test('important labels are real defects the case marks explicitly', () => {
  const important = testCase.labels.filter((label) => label.important).map((label) => label.id);
  assert.deepEqual(important, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 16, 18, 28]);
});

test('recorded baselines match the findings schema', () => {
  for (const name of ['old-process.json', 'new-process.json']) {
    assert.deepEqual(checkFindings(readBaseline(name), testCase), [], name);
  }
});

test('checkFindings reports each schema violation', () => {
  const good = readBaseline('old-process.json')[0];
  const bad = [
    { ...good, id: 'a', severity: 'critical' },
    { ...good, id: 'b', file: 'not/in/the/pr.ts' },
    { ...good, id: 'c', line_range: 'forty' },
    { ...good, id: 'd', claim: '' },
    { ...good, id: 'd' },
  ];
  const errors = checkFindings(bad, testCase).join('\n');
  assert.match(errors, /a: severity must be/);
  assert.match(errors, /b: not\/in\/the\/pr\.ts is not a file in the PR/);
  assert.match(errors, /c: line_range "forty"/);
  assert.match(errors, /d: claim must be a non-empty string/);
  assert.match(errors, /d: duplicate id/);
});

test('readFindings extracts the array from agent text', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'review-eval-'));
  const file = path.join(dir, 'output.txt');
  writeFileSync(file, 'Here you go:\n```json\n[{"id": "x"}]\n```\n');
  assert.deepEqual(readFindings(file), [{ id: 'x' }]);
  writeFileSync(file, 'no findings here');
  assert.throws(() => readFindings(file), /no JSON array/);
});

test('the CLI exits 1 when recall is below the floor and 0 when it is above', () => {
  const run = (minRecall) =>
    spawnSync('node', [scorePath, casePath, baselinePath('old-process.json'), '--min-recall', minRecall]).status;
  assert.equal(run('0.9'), 1);
  assert.equal(run('0.2'), 0);
  const importantRun = (floor) =>
    spawnSync('node', [scorePath, casePath, baselinePath('old-process.json'), '--min-important-recall', floor]).status;
  assert.equal(importantRun('0.9'), 1);
  assert.equal(importantRun('0.3'), 0);
});

test('every case file has the fields the tools need', () => {
  const names = readdirSync(path.join(evalDir, 'cases')).filter((name) => name.endsWith('.json'));
  assert.ok(names.length >= 6);
  for (const name of names) {
    const c = JSON.parse(readFileSync(path.join(evalDir, 'cases', name), 'utf8'));
    assert.equal(`${c.id}.json`, name);
    assert.match(c.pr.headSha, /^[0-9a-f]{40}$/, `${name}: headSha`);
    c.labels.forEach((label, index) => {
      assert.equal(label.id, index + 1, `${name}: label ids run from 1`);
      assert.ok(c.prFiles.includes(label.file), `${name} label ${label.id}: ${label.file} is not in the PR`);
      assert.ok(label.files.every((file) => c.prFiles.includes(file)), `${name} label ${label.id}: files outside the PR`);
      assert.ok(label.comment.length > 10, `${name} label ${label.id}: comment is empty`);
      label.match.forEach((group) => new RegExp(group, 'i'));
    });
    assert.deepEqual(new Set(Object.values(c.shards).flat()).size > 0, true);
  }
});

test('a label with no match patterns is never found by the regex scorer', () => {
  const c = JSON.parse(readFileSync(path.join(evalDir, 'cases/valkey-search-pr1746.json'), 'utf8'));
  const anything = c.prFiles.map((file, index) => ({ id: `f${index}`, file, line_range: '1', severity: 'nit', claim: 'anything', evidence: 'e', suggested_fix: 'f' }));
  assert.deepEqual(scoreFindings(anything, c).found, []);
});
