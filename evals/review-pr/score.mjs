#!/usr/bin/env node
// Scores review-pr findings against a labeled case.
//
// usage: node evals/review-pr/score.mjs <case.json> <findings>... [--shard N] [--checkout DIR] [--json]
//                                       [--min-recall FRACTION] [--min-important-recall FRACTION] [--max-schema-errors COUNT]
//
// Labels marked `important` are real runtime defects. They are reported on their own line
// because missing one matters more than missing a doc comment.
//
// A findings file is a JSON array, or agent output text that contains one. The exit
// code is 1 when recall is below --min-recall or schema errors exceed --max-schema-errors.
//
// A label counts as found when a finding cites one of the label's files and its
// claim, evidence, and fix text match every regex group in the label's `match` list.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SEVERITIES = new Set(['important', 'nit', 'pre-existing']);
const LINE_RANGE = /^\d+(\s*[-,]\s*\d+)*$/;

export function checkFindings(findings, testCase, checkoutDir) {
  const prFiles = new Set(testCase.prFiles);
  const errors = [];
  findings.forEach((finding, index) => {
    const name = finding?.id ?? `#${index}`;
    for (const field of ['id', 'file', 'line_range', 'severity', 'claim', 'evidence', 'suggested_fix']) {
      if (typeof finding?.[field] !== 'string' || finding[field] === '') {
        errors.push(`${name}: ${field} must be a non-empty string`);
      }
    }
    if (!SEVERITIES.has(finding?.severity)) errors.push(`${name}: severity must be important, nit, or pre-existing`);
    if (typeof finding?.line_range === 'string' && !LINE_RANGE.test(finding.line_range.trim())) {
      errors.push(`${name}: line_range "${finding.line_range}" is not a line number or range`);
    }
    if (typeof finding?.file === 'string' && !prFiles.has(finding.file)) {
      errors.push(`${name}: ${finding.file} is not a file in the PR`);
    }
    if (checkoutDir && prFiles.has(finding?.file) && LINE_RANGE.test(String(finding.line_range).trim())) {
      const file = path.join(checkoutDir, finding.file);
      const firstLine = Number.parseInt(finding.line_range, 10);
      if (existsSync(file) && firstLine > readFileSync(file, 'utf8').split('\n').length) {
        errors.push(`${name}: line ${firstLine} is past the end of ${finding.file}`);
      }
    }
  });
  const ids = findings.map((finding) => finding?.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) errors.push(`${id}: duplicate id`);
  return errors;
}

function findingMatchesLabel(finding, label) {
  if (label.match.length === 0) return false; // graded by a model only, see grade.mjs
  if (!label.files.includes(finding.file)) return false;
  const text = `${finding.claim} ${finding.evidence} ${finding.suggested_fix}`;
  return label.match.every((group) => new RegExp(group, 'i').test(text));
}

export function scoreFindings(findings, testCase, shard) {
  const shardFiles = shard ? new Set(testCase.shards[shard]) : null;
  const labels = testCase.labels.filter((label) => !shardFiles || shardFiles.has(label.file));
  const matchedFindings = new Set();
  const found = [];
  const missed = [];
  for (const label of labels) {
    const hits = findings.filter((finding) => findingMatchesLabel(finding, label));
    hits.forEach((finding) => matchedFindings.add(finding.id));
    (hits.length ? found : missed).push(label.id);
  }
  const extras = findings.filter((finding) => !matchedFindings.has(finding.id));
  const importantIds = labels.filter((label) => label.important).map((label) => label.id);
  const importantFound = importantIds.filter((id) => found.includes(id));
  return {
    importantFound,
    importantMissed: importantIds.filter((id) => !found.includes(id)),
    importantRecall: importantIds.length ? importantFound.length / importantIds.length : 1,
    labels: labels.length,
    found,
    missed,
    recall: labels.length ? found.length / labels.length : 0,
    findings: findings.length,
    extras: extras.length,
    importantExtras: extras.filter((finding) => finding.severity === 'important').map((finding) => finding.id),
  };
}

export function readFindings(file) {
  const text = readFileSync(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start === -1 || end < start) throw new Error(`${file} contains no JSON array`);
    return JSON.parse(text.slice(start, end + 1));
  }
}

function parseArgs(argv) {
  const args = { files: [], shard: null, checkout: null, json: false, minRecall: 0, minImportantRecall: 0, maxSchemaErrors: Infinity };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--shard') args.shard = argv[++i];
    else if (argv[i] === '--checkout') args.checkout = argv[++i];
    else if (argv[i] === '--json') args.json = true;
    else if (argv[i] === '--min-recall') args.minRecall = Number(argv[++i]);
    else if (argv[i] === '--min-important-recall') args.minImportantRecall = Number(argv[++i]);
    else if (argv[i] === '--max-schema-errors') args.maxSchemaErrors = Number(argv[++i]);
    else args.files.push(argv[i]);
  }
  return args;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  const [casePath, ...findingPaths] = args.files;
  if (!casePath || findingPaths.length === 0) {
    console.error('usage: score.mjs <case.json> <findings>... [--shard N] [--checkout DIR] [--json] [--min-recall F] [--min-important-recall F] [--max-schema-errors N]');
    process.exit(2);
  }
  const testCase = JSON.parse(readFileSync(casePath, 'utf8'));
  const findings = findingPaths.flatMap((file) => readFindings(file));
  const schemaErrors = checkFindings(findings, testCase, args.checkout);
  const score = { ...scoreFindings(findings, testCase, args.shard), schemaErrors };
  if (args.json) {
    console.log(JSON.stringify(score, null, 2));
  } else {
    console.log(`recall ${score.found.length}/${score.labels} (${(score.recall * 100).toFixed(0)}%)  findings ${score.findings}  extras ${score.extras}  schema errors ${schemaErrors.length}`);
    console.log(`found:  ${score.found.join(' ')}`);
    console.log(`missed: ${score.missed.join(' ')}`);
    const importantTotal = score.importantFound.length + score.importantMissed.length;
    if (importantTotal) console.log(`important: ${score.importantFound.length}/${importantTotal}  missed: ${score.importantMissed.join(' ')}`);
    for (const error of schemaErrors.slice(0, 10)) console.log(`schema: ${error}`);
  }
  if (score.recall < args.minRecall || score.importantRecall < args.minImportantRecall || schemaErrors.length > args.maxSchemaErrors) process.exitCode = 1;
}
