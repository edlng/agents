#!/usr/bin/env node
// Runs the second reviewer: Codex on the Terra model, read-only, against a prepared workspace.
//
// usage: node second-review.mjs <workspace-dir> <out.json> < prompt
//
// The prompt arrives on standard input. The reply is written to <out.json> and must be a JSON
// array. Exits 1 when codex is missing, fails, or does not reply with a JSON array, so the
// caller can continue without the second reviewer.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const MODEL = 'global.openai.gpt-6.1-terra';

const [workspace, outFile] = process.argv.slice(2);
if (!workspace || !outFile) {
  console.error('usage: second-review.mjs <workspace-dir> <out.json> < prompt');
  process.exit(2);
}

const run = spawnSync(
  'codex',
  ['exec', '-m', MODEL, '-c', 'model_reasoning_effort=high', '-s', 'read-only', '--skip-git-repo-check', '--ephemeral', '-C', workspace, '-o', outFile, '-'],
  { input: readFileSync(0), stdio: ['pipe', 'ignore', 'ignore'] },
);
if (run.error || run.status !== 0) {
  console.error(`second reviewer failed: ${run.error?.message ?? `codex exit ${run.status}`}`);
  process.exit(1);
}

try {
  if (!Array.isArray(JSON.parse(readFileSync(outFile, 'utf8')))) throw new Error('not an array');
} catch (error) {
  console.error(`second reviewer reply is not a JSON array: ${error.message}`);
  process.exit(1);
}
