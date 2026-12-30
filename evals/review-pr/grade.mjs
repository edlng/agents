#!/usr/bin/env node
// Scores findings like score.mjs, then asks a model about the labels the regexes missed.
//
// usage: node evals/review-pr/grade.mjs <case.json> <findings>... [--shard N] [--model NAME] [--votes N]
//
// The regexes in the case file miss findings that raise a label's issue in other words, such
// as a question. For each unmatched label, a small model sees the label's comment and the
// findings that cite the label's files, and says match, partial, or none. The model is asked
// --votes times (default 2). A label counts as found only when every vote says match, because
// one call can flip between match and partial on the same input. A partial is reported only.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { readFindings, scoreFindings } from './score.mjs';

const VERDICTS = new Set(['match', 'partial', 'none']);

const SYSTEM_PROMPT = `You grade code review findings against one human reviewer's comments.
For each comment, decide whether any listed finding raises the same underlying problem.
- match: a finding identifies the same defect or cause, even if worded differently or phrased as a question.
- partial: a finding is about the same code or topic but misses the core point.
- none: no finding is about it.
Be strict. Sharing a file or a general area is not a match. Reply with only a JSON array.`;

export function buildPrompt(labels, findings) {
  const sections = labels.map((label) => {
    const candidates = findings
      .filter((finding) => label.files.includes(finding.file))
      .map((finding) => `  - ${finding.id} [${finding.file}:${finding.line_range}] ${finding.claim} Fix: ${finding.suggested_fix}`.slice(0, 700));
    return `Comment ${label.id} on ${label.file}:${label.line}:\n${label.comment}\nFindings:\n${candidates.join('\n') || '  (none)'}`;
  });
  return `${sections.join('\n\n')}\n\nReply with a JSON array with one entry per comment: {"label": <number>, "finding": "<finding id or null>", "verdict": "match|partial|none", "reason": "<one sentence>"}.`;
}

export function parseVerdicts(text, labelIds) {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end < start) throw new Error('grader reply contains no JSON array');
  const entries = JSON.parse(text.slice(start, end + 1));
  const byLabel = new Map();
  for (const entry of entries) {
    if (!labelIds.includes(entry.label)) throw new Error(`grader returned unknown label ${entry.label}`);
    if (!VERDICTS.has(entry.verdict)) throw new Error(`grader returned verdict "${entry.verdict}" for label ${entry.label}`);
    byLabel.set(entry.label, entry);
  }
  return byLabel;
}

function askModel(prompt, model) {
  const reply = execFileSync(
    'claude',
    ['-p', '--model', model, '--tools', '', '--output-format', 'json', '--max-budget-usd', '0.50', '--system-prompt', SYSTEM_PROMPT],
    { input: prompt, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = JSON.parse(reply);
  return { text: parsed.result, costUsd: parsed.total_cost_usd ?? 0 };
}

export function gradeFindings(findings, testCase, shard, ask = askModel, votes = 2) {
  const regex = scoreFindings(findings, testCase, shard);
  const unmatched = testCase.labels.filter((label) => regex.missed.includes(label.id));
  if (unmatched.length === 0) return { ...regex, regexFound: regex.found, graded: [], costUsd: 0 };
  const prompt = buildPrompt(unmatched, findings);
  const ids = unmatched.map((label) => label.id);
  const replies = Array.from({ length: votes }, () => ask(prompt));
  const rounds = replies.map((reply) => parseVerdicts(reply.text, ids));
  const graded = unmatched.map((label) => {
    const entries = rounds.map((round) => round.get(label.id) ?? { verdict: 'none', finding: null, reason: 'no verdict returned' });
    const unanimousMatch = entries.every((entry) => entry.verdict === 'match');
    const verdict = unanimousMatch ? 'match' : entries.some((entry) => entry.verdict !== 'none') ? 'partial' : 'none';
    const shown = entries.find((entry) => entry.verdict !== 'none') ?? entries[0];
    return { label: label.id, finding: shown.finding, reason: shown.reason, verdict, votes: entries.map((entry) => entry.verdict) };
  });
  const gradedFound = graded.filter((entry) => entry.verdict === 'match').map((entry) => entry.label);
  const found = [...regex.found, ...gradedFound].sort((a, b) => a - b);
  const importantIds = [...regex.importantFound, ...regex.importantMissed];
  return {
    ...regex,
    regexFound: regex.found,
    found,
    missed: regex.missed.filter((id) => !gradedFound.includes(id)),
    recall: found.length / regex.labels,
    importantFound: importantIds.filter((id) => found.includes(id)),
    importantMissed: importantIds.filter((id) => !found.includes(id)),
    graded,
    costUsd: replies.reduce((total, reply) => total + reply.costUsd, 0),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const option = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
  const files = argv.filter((arg, i) => !arg.startsWith('--') && !argv[i - 1]?.startsWith('--'));
  const [casePath, ...findingPaths] = files;
  if (!casePath || findingPaths.length === 0) {
    console.error('usage: grade.mjs <case.json> <findings>... [--shard N] [--model NAME]');
    process.exit(2);
  }
  const testCase = JSON.parse(readFileSync(casePath, 'utf8'));
  const findings = findingPaths.flatMap((file) => readFindings(file));
  const model = option('--model', 'haiku');
  const result = gradeFindings(findings, testCase, option('--shard', null), (prompt) => askModel(prompt, model), Number(option('--votes', 2)));
  console.log(`recall ${result.found.length}/${result.labels} (regex ${result.regexFound.length}, model-graded match ${result.found.length - result.regexFound.length})  grader cost $${result.costUsd.toFixed(3)}`);
  console.log(`important: ${result.importantFound.length}/${result.importantFound.length + result.importantMissed.length}`);
  for (const entry of result.graded.filter((item) => item.verdict !== 'none')) {
    console.log(`  ${entry.verdict.padEnd(7)} label ${entry.label} <- ${entry.finding} (votes ${entry.votes.join(',')}): ${entry.reason}`);
  }
}
