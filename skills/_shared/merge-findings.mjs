#!/usr/bin/env node
// Merges the findings from several review passes into one list.
//
// usage: node merge-findings.mjs <out.json> <tag>=<findings.json>...
//
// Two findings are one finding when they cite the same file, their line ranges overlap, and
// their claims share enough words to be about the same problem. Overlapping lines alone are
// not enough, because two different problems can sit on the same lines. The merged finding
// keeps the highest severity (important, then nit, then pre-existing) and the longest claim,
// lists the other ids in `also_found_by`, and gets the id `<tag>:<id>` of the finding it keeps.
import { readFileSync, writeFileSync } from 'node:fs';

const SEVERITY_RANK = { important: 0, nit: 1, 'pre-existing': 2 };
const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'it', 'that', 'this', 'for', 'on', 'with', 'as', 'by', 'at', 'be', 'not', 'no', 'does', 'do', 'can', 'if', 'so', 'from', 'are', 'was', 'when', 'but', 'than', 'its', 'has', 'have']);
export const SIMILARITY_THRESHOLD = 0.35;

export function lineRange(text) {
  const numbers = String(text).match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0) return [0, 0];
  return [Math.min(...numbers), Math.max(...numbers)];
}

export function wordsOf(text) {
  return new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, ' ')
      .split(' ')
      .filter((word) => word.length > 2 && !STOP.has(word)),
  );
}

export function similarity(first, second) {
  const a = wordsOf(first);
  const b = wordsOf(second);
  if (a.size === 0 || b.size === 0) return 0;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / Math.min(a.size, b.size);
}

export function samePoint(first, second) {
  if (first.file !== second.file) return false;
  const [aStart, aEnd] = lineRange(first.line_range);
  const [bStart, bEnd] = lineRange(second.line_range);
  if (aStart > bEnd || bStart > aEnd) return false;
  return similarity(first.claim, second.claim) >= SIMILARITY_THRESHOLD;
}

export function mergeFindings(findings) {
  const groups = [];
  for (const finding of findings) {
    const group = groups.find((existing) => samePoint(existing.keep, finding));
    if (group) group.others.push(finding);
    else groups.push({ keep: finding, others: [] });
  }
  return groups.map(({ keep, others }) => {
    const all = [keep, ...others];
    const top = all.reduce((best, f) => (SEVERITY_RANK[f.severity] < SEVERITY_RANK[best.severity] ? f : best));
    const longest = all.reduce((best, f) => (f.claim.length > best.claim.length ? f : best));
    const merged = { ...longest, severity: top.severity };
    if (others.length > 0) merged.also_found_by = all.filter((f) => f !== longest).map((f) => f.id);
    return merged;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [outPath, ...inputs] = process.argv.slice(2);
  if (!outPath || inputs.length === 0) {
    console.error('usage: merge-findings.mjs <out.json> <tag>=<findings.json>...');
    process.exit(2);
  }
  const all = inputs.flatMap((input) => {
    const [tag, file] = input.split('=');
    return JSON.parse(readFileSync(file, 'utf8')).map((f) => ({ ...f, id: `${tag}:${f.id}` }));
  });
  const merged = mergeFindings(all);
  writeFileSync(outPath, `${JSON.stringify(merged, null, 2)}\n`);
  console.log(`${all.length} findings -> ${merged.length}`);
}
