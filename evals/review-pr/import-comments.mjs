#!/usr/bin/env node
// Turns one reviewer's inline comments on a pull request into an eval case.
//
// usage: node evals/review-pr/import-comments.mjs <owner/repo> <pr-number> <reviewer-login> [--litmus]
//
// The case holds the reviewer's top-level comments on the commit where they left the most.
// Labels have no match patterns, so only grade.mjs scores them. The reviewer's comments are
// a reference for what that person would say, not proof that each comment is right.
// With --litmus the script also writes a litmus case, a replay, and prints the case id.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [repo, number, reviewer] = process.argv.slice(2);
if (!repo || !number || !reviewer) {
  console.error('usage: import-comments.mjs <owner/repo> <pr-number> <reviewer-login> [--litmus]');
  process.exit(2);
}
const root = path.resolve(import.meta.dirname, '../..');
const gh = (apiPath) => JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', apiPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const flat = (pages) => pages.flat();
const LOCKFILE = /(^|\/)(package-lock\.json|packages\.lock\.json|Cargo\.lock|yarn\.lock|pnpm-lock\.yaml|gradle\.lockfile)$/;

const pr = gh(`repos/${repo}/pulls/${number}`)[0];
const mine = flat(gh(`repos/${repo}/pulls/${number}/comments`)).filter((c) => c.user.login === reviewer && !c.in_reply_to_id);
const perCommit = new Map();
for (const comment of mine) perCommit.set(comment.original_commit_id, (perCommit.get(comment.original_commit_id) ?? 0) + 1);
const [headSha] = [...perCommit.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
if (!headSha) throw new Error(`${reviewer} has no inline comments on ${repo}#${number}`);

const compare = gh(`repos/${repo}/compare/${pr.base.sha}...${headSha}`);
const files = [...new Set(compare.flatMap((page) => page.files ?? []).map((file) => file.filename))].filter((file) => !LOCKFILE.test(file));
const comments = mine.filter((comment) => comment.original_commit_id === headSha && files.includes(comment.path));

const short = repo.split('/')[1].split('-')[0];
const caseId = `${short}-pr${number}`;
const testCase = {
  id: caseId,
  description: `Inline comments by ${reviewer} on ${repo}#${number} (${pr.title}), written on the commit below. A reference for what this reviewer says, not proof that each comment is right.`,
  pr: { repo, number: Number(number), headSha, baseSha: pr.base.sha, baseRef: pr.base.ref },
  fixture: { exclude: [], maxFileBytes: 204800 },
  shards: { 1: files },
  labels: comments.map((comment, index) => ({
    id: index + 1,
    file: comment.path,
    line: comment.original_line ?? comment.line,
    comment: comment.body.trim(),
    files,
    match: [],
  })),
  prFiles: files,
};
writeFileSync(path.join(root, 'evals/review-pr/cases', `${caseId}.json`), `${JSON.stringify(testCase, null, 2)}\n`);

const inputs = path.join(root, 'evals/review-pr/inputs', caseId);
mkdirSync(inputs, { recursive: true });
writeFileSync(path.join(inputs, 'requirements.md'), `# Requirements (from the PR title and body)\n\nTitle: ${pr.title}\n\n## PR body (verbatim)\n\n${pr.body || '(empty)'}\n`);
writeFileSync(
  path.join(inputs, 'codebase_context.md'),
  `# Codebase context\n\nThe repository holds ElastiCache Integrations clients for Python (the reference), Node, Java, and .NET. \`shared/\` holds language-neutral fixtures that every client's tests run. The checkout in this workspace is the whole repository at the commit under review; read any file there for context. The repository's AGENTS.md files and READMEs say what each directory holds and what its conventions are. Check the change against them, and against how the other clients implement the same behavior.\n`,
);

if (process.argv.includes('--litmus')) {
  const task = `Review pull request ${repo}#${number} (shard 1 of 1). This workspace holds the source at the commit under review. Read REVIEW/code-review-excellence.md and REVIEW/review-findings-schema.md first and follow them: apply every lens and file every suspicious pattern you can quote evidence for, grading small issues as nits. Your files are listed in REVIEW/files.txt and their diff is REVIEW/diff.patch. Read REVIEW/requirements.md and REVIEW/codebase_context.md for context, and read any other file in the workspace when a finding needs it. Cite lines as they appear in the files in this workspace. No network, Docker, or package installs are available, so do not use probes; mark a claim \`uncertain\` when it needs a runtime fact. Do not modify files. Your whole reply must be one JSON array of findings in the schema, with no other text. Each finding needs id, lens, file, line_range, severity, claim, evidence, and suggested_fix as strings.`;
  const litmusCase = {
    id: `review-${caseId}`,
    agent: 'code-reviewer',
    live: true,
    allow_tools: true,
    generated_fixture: true,
    fixture: `review-${caseId}-shard-1`,
    validator_fixture: `review-${caseId}-key`,
    task,
    max_budget_usd: 2,
    assertions: [{ type: 'regex', value: '\\[\\s*\\{' }],
    validators: [{ type: 'workspace_command', command: 'node score.mjs case.json litmus-output.txt --shard 1 --max-schema-errors 0' }],
  };
  writeFileSync(path.join(root, 'litmus/cases/code-reviewer', `review-${caseId}.json`), `${JSON.stringify(litmusCase, null, 2)}\n`);
  const replay = [{ id: 'replay', lens: 'design', file: files[0], line_range: '1', severity: 'nit', claim: 'Replay output used to check the plumbing.', evidence: 'x', suggested_fix: 'none' }];
  writeFileSync(path.join(root, 'litmus/replays/code-reviewer', `review-${caseId}.json`), `${JSON.stringify({ output: JSON.stringify(replay) }, null, 2)}\n`);
}
console.log(`${caseId}: ${comments.length} labels on ${headSha.slice(0, 8)}, ${files.length} files, ${pr.additions + pr.deletions} lines`);
