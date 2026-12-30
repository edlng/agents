#!/usr/bin/env node
// Scores a validator's verdicts against a seeded set of true and false findings.
//
// usage: node evals/review-pr/score-validation.mjs <seeded.json> <verdicts> [--min-catch FRACTION] [--max-wrongful FRACTION]
//
// <verdicts> is a JSON array, or agent text that contains one, of {id, verdict, verdict_reason}.
// "caught" is the share of false findings the validator rejected. "wrongful" is the share
// of true findings it rejected. A finding with no verdict counts as not caught and not rejected.
import { readFileSync } from 'node:fs';

import { readFindings } from './score.mjs';

const VERDICTS = new Set(['CONFIRMED', 'DOWNGRADE', 'REJECTED']);

export function scoreVerdicts(seeded, verdicts) {
  const byId = new Map(verdicts.map((entry) => [entry.id, entry.verdict]));
  const errors = [];
  for (const entry of verdicts) {
    if (!VERDICTS.has(entry.verdict)) errors.push(`${entry.id}: verdict must be CONFIRMED, DOWNGRADE, or REJECTED`);
  }
  const falseItems = seeded.items.filter((item) => item.truth === 'false');
  const trueItems = seeded.items.filter((item) => item.truth === 'true');
  const caught = falseItems.filter((item) => byId.get(item.finding.id) === 'REJECTED');
  const wrongful = trueItems.filter((item) => byId.get(item.finding.id) === 'REJECTED');
  const missing = seeded.items.filter((item) => !byId.has(item.finding.id));
  return {
    caught: caught.length,
    falseTotal: falseItems.length,
    wrongful: wrongful.length,
    trueTotal: trueItems.length,
    catchRate: caught.length / falseItems.length,
    wrongfulRate: wrongful.length / trueItems.length,
    missed: falseItems.filter((item) => !caught.includes(item)).map((item) => item.finding.id),
    wrongfullyRejected: wrongful.map((item) => item.finding.id),
    missing: missing.map((item) => item.finding.id),
    errors,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const option = (name, fallback) => (argv.includes(name) ? Number(argv[argv.indexOf(name) + 1]) : fallback);
  const [seededPath, verdictsPath] = argv.filter((arg, i) => !arg.startsWith('--') && !argv[i - 1]?.startsWith('--'));
  if (!seededPath || !verdictsPath) {
    console.error('usage: score-validation.mjs <seeded.json> <verdicts> [--min-catch F] [--max-wrongful F]');
    process.exit(2);
  }
  const seeded = JSON.parse(readFileSync(seededPath, 'utf8'));
  const score = scoreVerdicts(seeded, readFindings(verdictsPath));
  console.log(`caught ${score.caught}/${score.falseTotal}  wrongful rejects ${score.wrongful}/${score.trueTotal}  missing verdicts ${score.missing.length}`);
  if (score.missed.length) console.log(`not caught: ${score.missed.join(' ')}`);
  if (score.wrongfullyRejected.length) console.log(`wrongly rejected: ${score.wrongfullyRejected.join(' ')}`);
  for (const error of score.errors) console.log(`verdict error: ${error}`);
  const failed =
    score.catchRate < option('--min-catch', 0) ||
    score.wrongfulRate > option('--max-wrongful', 1) ||
    score.errors.length > 0 ||
    score.missing.length > 0;
  if (failed) process.exitCode = 1;
}
