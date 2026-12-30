import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { buildPrompt, gradeFindings, parseVerdicts } from '../evals/review-pr/grade.mjs';

const casePath = path.resolve(import.meta.dirname, '../evals/review-pr/cases/n8n-valkey-pr2.json');
const testCase = JSON.parse(readFileSync(casePath, 'utf8'));
const label4 = testCase.labels[3];
const finding = (id, file, claim) => ({ id, lens: 'x', file, line_range: '1-2', severity: 'nit', claim, evidence: 'e', suggested_fix: 'f' });
const askWith = (...verdicts) => {
  let call = 0;
  return () => ({ text: JSON.stringify(verdicts[call++ % verdicts.length]), costUsd: 0.01 });
};
const only4 = (verdict) => [{ label: 4, finding: 'q', verdict, reason: 'r' }];

test('the prompt lists only findings that cite the label files', () => {
  const prompt = buildPrompt([label4], [finding('here', label4.file, 'Does n8n reuse context?'), finding('elsewhere', 'README.md', 'Unrelated')]);
  assert.match(prompt, /Comment 4 on /);
  assert.match(prompt, /here \[/);
  assert.doesNotMatch(prompt, /elsewhere/);
});

test('parseVerdicts rejects unknown labels and verdicts', () => {
  assert.throws(() => parseVerdicts('[{"label": 99, "verdict": "match"}]', [4]), /unknown label 99/);
  assert.throws(() => parseVerdicts('[{"label": 4, "verdict": "yes"}]', [4]), /verdict "yes"/);
  assert.throws(() => parseVerdicts('no array', [4]), /no JSON array/);
  assert.equal(parseVerdicts('Sure: [{"label": 4, "verdict": "match", "finding": "q"}]', [4]).get(4).finding, 'q');
});

test('a label counts as found only when every vote says match', () => {
  const findings = [finding('q', label4.file, 'Does n8n reuse one context for every batch?')];
  const both = gradeFindings(findings, testCase, '3', askWith(only4('match'), only4('match')));
  assert.ok(both.found.includes(4));

  const split = gradeFindings(findings, testCase, '3', askWith(only4('match'), only4('partial')));
  assert.ok(!split.found.includes(4));
  assert.equal(split.graded.find((entry) => entry.label === 4).verdict, 'partial');
  assert.equal(split.costUsd, 0.02);
});

test('a label the regexes already found is not sent to the model', () => {
  const ci = finding('ci', '.github/workflows/ci.yml', 'ci.yml has no permissions block, so jobs get a write token.');
  let prompt = '';
  gradeFindings([ci], testCase, '1', (text) => {
    prompt = text;
    return { text: '[]', costUsd: 0 };
  }, 1);
  assert.match(prompt, /Comment 33 on /);
  assert.doesNotMatch(prompt, /Comment 8 on /);
});
