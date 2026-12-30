#!/usr/bin/env node
// Checks review findings against the PR source without a model.
//
// usage: node check-evidence.mjs <findings.json> <checkout-dir> [out.json]
//
// Each finding lands in one group:
//   verified     a quoted snippet in the evidence field appears in the cited file
//   unsupported  the evidence quotes snippets, and none of them appears in the cited file
//   unchecked    the evidence has no quoted snippet to look for
//   badline      the cited line is past the end of the file, or the file does not exist
//
// A snippet is text in backticks or double quotes of at least 12 characters. A finding in
// `unsupported` or `badline` may still be true with paraphrased evidence, so send it to a
// validator. A finding in `verified` still needs a validator to judge its claim.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const normalize = (text) =>
  text.replace(/\\n/g, ' ').replace(/\\"/g, '"').replace(/\s+/g, ' ').trim();

export function snippetsOf(evidence) {
  return [...evidence.matchAll(/`([^`]{12,})`|"([^"]{14,})"/g)].map((match) => normalize(match[1] ?? match[2]));
}

export function checkEvidence(findings, readSource) {
  const groups = { verified: [], unsupported: [], unchecked: [], badline: [] };
  for (const finding of findings) {
    const source = readSource(finding.file);
    if (source === null || Number.parseInt(finding.line_range, 10) > source.split('\n').length) {
      groups.badline.push(finding.id);
      continue;
    }
    const snippets = snippetsOf(finding.evidence);
    if (snippets.length === 0) groups.unchecked.push(finding.id);
    else if (snippets.some((snippet) => normalize(source).includes(snippet))) groups.verified.push(finding.id);
    else groups.unsupported.push(finding.id);
  }
  return groups;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [findingsPath, checkout, outPath] = process.argv.slice(2);
  if (!findingsPath || !checkout) {
    console.error('usage: check-evidence.mjs <findings.json> <checkout-dir> [out.json]');
    process.exit(2);
  }
  const findings = JSON.parse(readFileSync(findingsPath, 'utf8'));
  const readSource = (file) => {
    try {
      return readFileSync(path.join(checkout, file), 'utf8');
    } catch {
      return null;
    }
  };
  const groups = checkEvidence(findings, readSource);
  for (const [name, ids] of Object.entries(groups)) console.log(`${name.padEnd(12)} ${ids.length}`);
  if (outPath) writeFileSync(outPath, `${JSON.stringify(groups, null, 2)}\n`);
}
