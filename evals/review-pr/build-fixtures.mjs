#!/usr/bin/env node
// Builds the litmus fixtures for a review-pr eval case from the PR's head commit.
//
// usage: node evals/review-pr/build-fixtures.mjs <case-id> [--variant baseline|beta]
//
// The variant picks which skill files go into the reviewer's REVIEW/ folder. `baseline` is the
// repository's review-pr and its shared files. `beta` is review-pr-2-beta and its copies.
//
// Writes, under litmus/fixtures/ (git-ignored):
//   review-<case-id>-shard-<N>  what the reviewer sees: the PR head source and a REVIEW/ folder
//   review-<case-id>-key        what only the validator sees: the labels and the scorer
//   review-<case-id>-validate    what the finding validator sees: the source, findings.json, and the rubric
//   review-<case-id>-validate-key  the seeded answer key and its scorer
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const caseId = process.argv[2];
const variant = process.argv.includes('--variant') ? process.argv[process.argv.indexOf('--variant') + 1] : 'baseline';
if (!caseId || !['baseline', 'beta'].includes(variant)) {
  console.error('usage: build-fixtures.mjs <case-id> [--variant baseline|beta]');
  process.exit(2);
}
const suffix = variant === 'beta' ? '-2-beta' : '';
const skillFiles = {
  frame: `skills/universal/code-review-excellence${suffix}/SKILL.md`,
  schema: `skills/_shared/review-findings-schema${suffix}.md`,
  validator: `skills/_shared/validator-skeptic-pass${suffix}.md`,
};
const evalDir = path.join(root, 'evals', 'review-pr');
const testCase = JSON.parse(readFileSync(path.join(evalDir, 'cases', `${caseId}.json`), 'utf8'));
const { repo, number, headSha, baseRef, baseSha } = testCase.pr;
const exclude = testCase.fixture?.exclude ?? [];
const maxFileBytes = testCase.fixture?.maxFileBytes ?? Infinity;
const fixtures = path.join(root, 'litmus', 'fixtures');

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const skipped = (source) =>
  !/(^|\/)(\.git|node_modules)(\/|$)/.test(source) &&
  !source.endsWith('package-lock.json') &&
  !exclude.some((dir) => path.relative(srcRoot, source).split(path.sep)[0] === dir) &&
  (lstatSync(source).isDirectory() || lstatSync(source).size <= maxFileBytes);
let srcRoot = '';

const work = mkdtempSync(path.join(tmpdir(), 'review-eval-'));
try {
  const src = path.join(work, 'src');
  git(work, 'clone', '--quiet', '--filter=blob:none', `https://github.com/${repo}.git`, src);
  srcRoot = src;
  if (exclude.length) git(src, 'sparse-checkout', 'set', '--no-cone', '/*', ...exclude.map((dir) => `!/${dir}/`));
  git(src, 'fetch', '--quiet', 'origin', `pull/${number}/head`);
  if (baseSha) git(src, 'fetch', '--quiet', 'origin', baseSha);
  git(src, 'checkout', '--quiet', '--detach', headSha);
  if (git(src, 'rev-parse', 'HEAD').trim() !== headSha) throw new Error(`checkout is not ${headSha}`);

  const keyDir = path.join(fixtures, `review-${caseId}-key`);
  rmSync(keyDir, { recursive: true, force: true });
  mkdirSync(keyDir, { recursive: true });
  cpSync(path.join(evalDir, 'cases', `${caseId}.json`), path.join(keyDir, 'case.json'));
  cpSync(path.join(evalDir, 'score.mjs'), path.join(keyDir, 'score.mjs'));

  for (const [shard, files] of Object.entries(testCase.shards)) {
    const dir = path.join(fixtures, `review-${caseId}-shard-${shard}`);
    rmSync(dir, { recursive: true, force: true });
    cpSync(src, dir, { recursive: true, filter: (source) => !lstatSync(source).isSymbolicLink() && skipped(source) });
    const review = path.join(dir, 'REVIEW');
    mkdirSync(review);
    writeFileSync(path.join(review, 'diff.patch'), git(src, 'diff', `${baseSha ?? `origin/${baseRef}`}...${headSha}`, '--', ...files));
    writeFileSync(path.join(review, 'files.txt'), `${files.join('\n')}\n`);
    cpSync(path.join(evalDir, 'inputs', caseId, 'requirements.md'), path.join(review, 'requirements.md'));
    cpSync(path.join(evalDir, 'inputs', caseId, 'codebase_context.md'), path.join(review, 'codebase_context.md'));
    cpSync(path.join(root, skillFiles.frame), path.join(review, 'code-review-excellence.md'));
    cpSync(path.join(root, skillFiles.schema), path.join(review, 'review-findings-schema.md'));
    console.log(`wrote ${path.relative(root, dir)}`);
  }
  console.log(`wrote ${path.relative(root, keyDir)}`);

  const seededPath = path.join(evalDir, 'validator', `${caseId}-seeded.json`);
  if (existsSync(seededPath)) {
    const seeded = JSON.parse(readFileSync(seededPath, 'utf8'));
    const validateDir = path.join(fixtures, `review-${caseId}-validate`);
    rmSync(validateDir, { recursive: true, force: true });
    cpSync(src, validateDir, { recursive: true, filter: (source) => !lstatSync(source).isSymbolicLink() && skipped(source) });
    mkdirSync(path.join(validateDir, 'REVIEW'));
    writeFileSync(path.join(validateDir, 'REVIEW', 'findings.json'), `${JSON.stringify(seeded.items.map((item) => item.finding), null, 2)}\n`);
    cpSync(path.join(evalDir, 'inputs', caseId, 'codebase_context.md'), path.join(validateDir, 'REVIEW', 'codebase_context.md'));
    cpSync(path.join(root, skillFiles.validator), path.join(validateDir, 'REVIEW', 'validator-skeptic-pass.md'));
    const validateKey = path.join(fixtures, `review-${caseId}-validate-key`);
    rmSync(validateKey, { recursive: true, force: true });
    mkdirSync(validateKey, { recursive: true });
    cpSync(path.join(evalDir, 'validator', `${caseId}-seeded.json`), path.join(validateKey, 'seeded.json'));
    cpSync(path.join(evalDir, 'score-validation.mjs'), path.join(validateKey, 'score-validation.mjs'));
    cpSync(path.join(evalDir, 'score.mjs'), path.join(validateKey, 'score.mjs'));
    console.log(`wrote ${path.relative(root, validateDir)} and ${path.relative(root, validateKey)}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
