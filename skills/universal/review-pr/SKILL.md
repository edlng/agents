---
name: review-pr
description: "Reviews a pull request against its description and the existing codebase. Parallel reviewers per discipline plus a second reviewer from another model family, findings merged and checked by a skeptic validator pass. Output is local only: printed in chat, rendered as a temporary self-contained HTML report, and saved as a findings JSON file. Nothing is posted to GitHub. Use when asked to review someone else's PR by URL or owner/repo#number."
---

# Review PR (senior-dev grade)

Review a pull request against its description and the existing codebase. The review favors signal over volume. A skeptic pass validates every finding that reaches the final report, so false positives are rare.

`$ARGUMENTS` is a PR URL or `owner/repo#number`. If empty, run `gh pr list --search "review-requested:@me" --json number,title,headRepository` (or `gh search prs`) and ask the user which PR to review.

GitHub reads use the `gh` CLI. The review is read-only on GitHub; follow `../_shared/no-github-writes.md`.

---

## Run directory

All phases share files in `/tmp/agent-runs/<RUNID>/`, where `RUNID` is `<owner>-<repo>-<pr-number>`. Create it with `mkdir -p`. Subagents read these files with their file-reading tool. If a file is missing, regenerate it.

- `diff.patch`: full unified diff
- `metadata.json`: PR title, body, branches, author, file list, additions and deletions
- `requirements.md`: Requirements Document (from the PR description)
- `codebase_context.md`: patterns and conventions of the touched files
- `photon_client_consistency.json`: evidence-backed comparisons with other clients, written only for `awslabs/elasticache-integration-client`
- `findings_v1_main.json`: findings from the discipline reviewers
- `second/`: workspace for the second reviewer, and `second_findings.json`, its reply
- `findings_v<n>.json`: findings, versioned per validator pass. `findings_v1.json` merges `findings_v1_main.json` with `second_findings.json`

---

## Phase 1: Context Gathering

Run this phase in the main session. Do not spawn agents for it.

### 1a. Fetch PR metadata via gh CLI
Run: `gh pr view <number> --repo <owner/repo> --json title,body,headRefName,headRefOid,baseRefName,author,additions,deletions,changedFiles,files,url`

Capture title, body, head ref, head SHA, base ref, author, additions, deletions, changed files. If `additions + deletions > 1500`, warn the user that the review will be lossy and ask whether to proceed or scope it down. Write to `metadata.json`.

### 1b. Snapshot the diff
Run `gh pr diff <number> --repo <owner/repo>` and write the result to `diff.patch`.

### 1c. Build Requirements Document
Jira lookup is disabled for now. Do not search for or fetch a Jira ticket. Use the PR title and body as the only requirements source. Extract: (1) what must be built, (2) explicit acceptance criteria (infer if absent), (3) edge cases and constraints, (4) implicit constraints (security, performance, compatibility). Write to `requirements.md`.

### 1d. Build Codebase Context
Follow `../_shared/codebase-context-checklist.md`. For each touched file, fetch its current state from the PR's head ref with `gh api repos/<owner>/<repo>/contents/<path>?ref=<head_ref> --jq .content | base64 -d`. For bulk reads, use `gh pr checkout <number> --detach` in a temp worktree. Do not modify the user's working tree. Write to `codebase_context.md`.

### 1e. Build Photon Cross-Client Context (only `awslabs/elasticache-integration-client`)
Normalize `<owner/repo>` to lowercase. Run this phase only when it equals `awslabs/elasticache-integration-client` or its former name `awslabs/photon`, which GitHub still redirects. Skip it for every downstream repository.

Identify the changed client and each externally observable behavior affected by the diff. For every behavior:

1. Resolve the current `main` commit with `gh api repos/awslabs/elasticache-integration-client/commits/main --jq .sha`. Inspect other client implementations on that commit with `gh api`. Record an exact source snippet, path, line or line range, observed behavior, and an immutable link of the form `https://github.com/awslabs/elasticache-integration-client/blob/<main_sha>/<path>#L<start>-L<end>`.
2. List open PR metadata with `gh pr list --repo awslabs/elasticache-integration-client --state open --json number,title,body,headRefName`. Shortlist only PRs whose stated purpose plausibly concerns the same behavior. For each plausible candidate, use `gh pr view <number> --repo awslabs/elasticache-integration-client --json files,headRefOid` to check its changed paths. Fetch its diff only when the purpose and changed paths establish relevance. Do not inspect unrelated PR diffs, and do not treat a shared keyword alone as relevance.
3. Record one verdict per compared client and behavior: `ALIGNS`, `DIVERGES`, `MIXED`, or `INSUFFICIENT_EVIDENCE`.
4. Include a stable evidence ID, compared client, behavior or contract, source type (`main` or relevant PR), commit SHA or PR number and head SHA, path and lines, exact source snippet, immutable GitHub URL, observed behavior, verdict, and reasoning.
5. When the changed client is not Python, compare each name the diff adds or changes for a shared behavior with Python's name for the same behavior: log message text, option names, test names, and README terms. Python is the reference client. A name may differ only where the language's naming style requires it, such as camelCase or a check named for the bodies it declines instead of the ones it accepts. Record an unexplained mismatch as `DIVERGES` with both names in the reasoning.

Absence of an implementation is not divergence unless the shared contract requires that client to implement it. Unavailable files, ambiguous behavior, contradictory evidence, or a lack of relevant clients produce `INSUFFICIENT_EVIDENCE`, not a guess. Write the records to `photon_client_consistency.json`.

---

## Phase 2: Initial Review

**Size gate** (use `additions + deletions` from `metadata.json`):
- `<= 500`: spawn ONE `code-reviewer` agent, all lenses in one pass.
- `> 500`: spawn 4 agents in parallel, one per lens (see below). Each reads the same run-directory files. Use this tier only when a single agent would lose the thread across 500+ lines.

**Photon context for both size paths:** For an `awslabs/elasticache-integration-client` review, every agent that emits findings also reads `photon_client_consistency.json`. After each finding's normal evidence and reasoning, append a `client_consistency` object with `verdict`, `reasoning`, and the exact comparison-record evidence IDs. Cross-client behavior is supporting context and does not prove the underlying finding. Use `INSUFFICIENT_EVIDENCE` when the records do not establish alignment or divergence.

**Blast radius for both size paths:** When the diff changes a shared contract (for `awslabs/elasticache-integration-client`: `shared/`, RESP or wire encoding, auth, or the connection, session, or config-refresh lifecycle; elsewhere: a public API, serialized format, or schema), the agent that reviews correctness (the single agent, or Agent B) also follows steps 1-4 of the `blast-radius` skill against the PR head. Breakage it confirms goes into the findings JSON as normal findings. It writes `blast_radius.md` with the one fact the change is safe because of and the evidence level it reached (1 to 3; this review runs no code), plus the risks it checked and cleared. Skip steps 5 and 6. Skip the whole check when no shared contract changed.

**Retry and shared state for both size paths:** When the diff changes retry, reconnect, restart, or refresh logic, or state that more than one actor writes, the correctness reviewer also applies the `principle-make-operations-idempotent` and `principle-separate-before-serializing-shared-state` skills and reports violations as normal findings. When the PR claims a performance change, it checks the claimed numbers against the `benchmark-checklist` skill and reports missing run counts, spread, or limiter as a finding.

**Prompt for the single-agent path (`<= 500`):**
> Read `/tmp/agent-runs/<RUNID>/diff.patch`, `requirements.md`, `codebase_context.md`, and `photon_client_consistency.json` when present. If you need a file beyond the codebase context, use `gh api repos/<owner>/<repo>/contents/<path>?ref=<head_ref> --jq .content | base64 -d`. Do not invent file contents.
>
> Use the `code-review-excellence` skill as your reasoning frame. Apply the four lenses in `../_shared/review-findings-schema.md` in order: Codebase Alignment first (primary lens), then Correctness & Security, then Requirements, then Testability. Only flag codebase-alignment issues that conflict with patterns visible in `codebase_context.md`. Write the findings JSON to `findings_v1_main.json`.

**For `> 500` line diffs, spawn 4 parallel agents:**

- **Agent A, `code-reviewer`, Codebase Alignment & Software Principles (primary):** Does the code fit this codebase? Flag reimplemented utilities, naming/casing/error-handling deviations, layering violations, premature abstraction, duplication of adjacent code, and violations of SOLID/DRY/YAGNI where the codebase visibly follows them. Compare each name, constant, accepted value, error class, and the place a type has in the error hierarchy with the same item in the other clients. A difference with no language-style reason is a finding. Only flag what conflicts with patterns visible in `codebase_context.md`, not general preferences.
- **Agent B, `code-reviewer`, Correctness & Requirements:** Logic bugs, off-by-ones, race conditions, unhandled errors, broken invariants, boundary and edge cases. Also check whether the implementation satisfies every acceptance criterion in `requirements.md`. Quote each criterion and mark MET or MISSING. Skip requirements if `requirements.md` is absent.
- **Agent C, `code-reviewer`, Security:** CWE-anchored threat model covering injection, broken access control, secrets and credential logging, crypto misuse, SSRF, path traversal, unsafe deserialization, and trust-boundary violations. Receives `diff.patch` and `codebase_context.md` only, not requirements.
- **Agent D, `tester`, Testability:** New behavior without tests, untested error paths, tests that do not assert behavior, mocks hiding real bugs, flaky patterns, missing edge cases. Also flag randomness with no fixed seed, tests of compiler-generated code, assertions on a buffer's capacity or a prefix instead of the full output, and paths or limits that no test input reaches. Name the exact input to add and the result it must assert. Only flag code that is new in this diff.

After all 4 agents complete, merge their JSON arrays, deduplicate findings on the same file and line (keep the highest severity: important, then nit, then pre-existing), and write to `findings_v1_main.json`.

### Second reviewer

Run a second reviewer from another model family next to the discipline reviewers. It reads the whole diff once, with all lenses. On the recorded eval the two families found different issues, so the second reviewer adds findings the first set misses. Start it at the same time as the discipline reviewers.

1. Build the workspace. Clone the repository without checking out files, fetch the PR head, and check it out detached: `gh repo clone <owner>/<repo> /tmp/agent-runs/<RUNID>/second -- --filter=blob:none --no-checkout`, then `git -C /tmp/agent-runs/<RUNID>/second fetch origin pull/<number>/head`, then `git -C /tmp/agent-runs/<RUNID>/second checkout --detach FETCH_HEAD`. Create `second/REVIEW/` and copy `diff.patch`, `requirements.md`, `codebase_context.md`, `../_shared/review-findings-schema.md`, and, for `awslabs/elasticache-integration-client`, `photon_client_consistency.json` into it.
2. Run it with the prompt below on standard input: `node ../_shared/second-review.mjs /tmp/agent-runs/<RUNID>/second /tmp/agent-runs/<RUNID>/second_findings.json`. The script runs Codex read-only on the Terra model, which has no network, so the prompt tells it not to probe. It exits 1 when Codex is missing, fails, or does not reply with a JSON array.
3. Merge. Run `node ../_shared/merge-findings.mjs /tmp/agent-runs/<RUNID>/findings_v1.json main=/tmp/agent-runs/<RUNID>/findings_v1_main.json second=/tmp/agent-runs/<RUNID>/second_findings.json`. The script merges findings that cite the same file, overlap in lines, and describe the same problem, and records the dropped ids in `also_found_by`.
4. If the script exits 1, copy `findings_v1_main.json` to `findings_v1.json`, continue, and say in the Summary that the second reviewer did not run.

**Prompt for the second reviewer:**
> Review the pull request in this workspace. Read `REVIEW/diff.patch`, `REVIEW/requirements.md`, and `REVIEW/codebase_context.md`, plus `REVIEW/photon_client_consistency.json` when present. Read any other file in the workspace when a finding needs it. Cite lines as they appear in the workspace files.
>
> Apply every lens and file every suspicious pattern you can quote evidence for. A validator checks your findings afterwards, so grade a small issue as a nit instead of leaving it out. Lenses: design fit with the existing code, correctness and security (trace concrete inputs, failure paths, races, leaks), requirements, tests that fail when the behavior breaks, docs and messages that contradict the code (treat each checkable statement as a claim to verify), CI and packaging, repeated work, and dead code or duplication. Leave out formatting and naming preferences that no codebase pattern supports. `important` means the defect happens in normal use with realistic inputs. Anything else is a `nit`.
>
> No network, Docker, or package installs are available, so do not use probes. Mark a claim `uncertain` when it needs a runtime fact. Do not modify files. Your whole reply must be one JSON array of findings in the schema in `REVIEW/review-findings-schema.md`, with no other text. Each finding needs id, lens, file, line_range, severity, claim, evidence, and suggested_fix as strings.

---

## Phase 3: Validator (skeptic pass)

Spawn ONE `validator` agent. Pass it the path to `findings_v1.json` and do not have it re-read the diff. This is a single pass. Do not loop or re-run the validator on its own output.

Follow the self-challenge rubric in `../_shared/validator-skeptic-pass.md`. The validator reads only the findings list and `codebase_context.md` to verify claims. It does not re-read the full diff. Write the validated findings to `findings_v2.json`.

Findings with a `second:` id come from the second reviewer. Its severity labels run high: on the recorded eval, a large-model judge confirmed 3 of the 11 findings it marked important, and called 4 of 15 invalid. The validator sets severity for these findings itself and gives `important` only when the defect happens in normal use with realistic inputs. A finding whose `also_found_by` lists the other reviewer was found twice, which supports it but does not replace the checks above.

For `awslabs/elasticache-integration-client`, the validator also reads `photon_client_consistency.json`. It verifies that every client-consistency statement follows from its cited path, lines, and source snippet; that cited open PRs concern the same behavior; that links use the recorded immutable commit SHA; and that one client's behavior is not generalized to all clients. It replaces an unsupported consistency conclusion with `INSUFFICIENT_EVIDENCE`. The normal reject and downgrade rules apply to the underlying finding independently.

When `blast_radius.md` exists, the validator also checks that its cited lines support the safety fact and lowers the stated evidence level when they don't.

---

## Phase 4: Final Report (local only)

Write the report yourself in the main session. Do not spawn an agent for it. Read these run-directory files:
- `metadata.json`
- `requirements.md`
- `codebase_context.md`
- the final `findings_v<n>.json`
- `photon_client_consistency.json` when present
- `blast_radius.md` when present

Drop every `verdict: REJECTED` finding. Use the post-downgrade severity for `DOWNGRADE` findings.

### 4a. Chat report
Print the review directly in chat, with findings first and ordered by severity:

```markdown
# PR Review: <PR title>

**Action:** <Approve | Request changes>
**Author:** <author> | **Files:** <count> | **+<additions> / -<deletions>**

## Important (<N>)
For each important finding:
- **`<file>:<line_range>`: <claim>**
  - Evidence: <exact evidence>
  - Reasoning: <why the evidence proves the claim>
  - Suggested fix: <specific fix>
  - Photon consistency: <ALIGNS | DIVERGES | MIXED | INSUFFICIENT_EVIDENCE>, <reasoning after the finding reasoning>
  - Client evidence: <immutable main or relevant-PR links with client, path, and lines>

## Nits (<N>)
<one line per severity=nit finding; include Photon verdict and evidence link when applicable>

## Pre-existing (<N>)
<same complete format for severity=pre-existing. These never affect the action.>

## What This PR Does
<concise explanation of the implementation and its structure>

## Blast radius
<only when `blast_radius.md` exists: the safety fact, its evidence level, and the cleared risks in one line each>

## Summary
<overall state, residual risk, and test coverage>
```

For non-Photon repositories, omit the Photon consistency and client evidence lines. For Photon findings, state the normal evidence and reasoning before the consistency verdict. Do not use another client's behavior as the sole proof of a finding. If there are no accepted findings, say so explicitly and still summarize the PR and residual test risk.

Add `(second reviewer only)` after the claim of any finding whose id starts with `second:` and has no `also_found_by`, so the reader can see which findings only the second family produced.

Choose the action consistently:
- Any `important` finding: `Request changes`
- Otherwise: `Approve`. List the nits and pre-existing items in the report.

Tone: direct, factual, and non-condescending. Avoid "simply", "just", and "obviously".

### 4b. Temporary HTML report
Create one complete HTML5 document at `/tmp/pr-review-<repo>-<number>-<timestamp>.html`, where `<repo>` is the lowercase repository basename with non-alphanumeric runs replaced by `-`, and `<timestamp>` is UTC `YYYYMMDD-HHMMSS`. The only companion file is the findings JSON in 4c.

The report is visual first. A reader should get the verdict, the risk, and the shape of the change from one screen without reading a paragraph. Show each fact as a color, a count, a bar, a chip, or a diagram, and put the supporting prose behind a `<details>` toggle. The chat report in 4a carries the full text, so the HTML does not repeat it in the open.

Lay the page out in this order:

1. **Verdict bar.** One full-width strip colored by the action (red for `Request changes`, green for `Approve`) with the PR title, author, and a link to the PR. Under it, a row of stat tiles: important, nits, pre-existing, files changed, `+additions`, and `-deletions`. Each tile is a large number with a one-word label.
2. **What this PR does.** At most three short bullets, 15 words each. When the change has a flow with three or more parts (a request path, a lifecycle, a pipeline), add a diagram. Write a JSON spec with at most six boxes, labels of two to four words, and labeled arrows. Color a box `red` when it holds an important finding, `yellow` for a nit, and `green` for a changed part with no finding. Run `node ../_shared/svg-diagram.mjs <spec.json> <out.svg>` (the path is relative to this skill's directory; the script header documents the spec), and inline the resulting `<svg>` element in the page. Do not hand-write SVG and do not use Mermaid. Skip the diagram for a change with no flow, such as a rename or a docs edit.
3. **Change map.** One horizontal bar per subsystem or directory, sized by lines changed, split green for additions and red for deletions, with the line counts and a dot per finding in that area, colored by severity. Add a role label of at most five words per bar. Draw the bars with CSS widths or inline SVG.
4. **Findings.** One card per `important` and `pre-existing` finding, sorted by severity. A card shows a severity stripe on its left edge, a `file:line_range` chip, the claim in one sentence, and the evidence as a code block of one or two lines. Reasoning, suggested fix, validator disposition, and the Photon verdict and evidence sit in a `<details>` element under the card, closed by default. Show nits as a compact table with one row each: severity dot, `file:line`, claim.
5. **Requirements and tests.** A checklist grid with one row per acceptance criterion from `requirements.md`: a check or cross icon for MET or MISSING, the criterion in at most ten words, and a test-coverage icon (covered, partial, none). Put residual risk in one sentence under the grid.
6. **Photon client matrix** when `photon_client_consistency.json` exists. Rows are behaviors, columns are clients, and each cell is a colored verdict badge (green `ALIGNS`, red `DIVERGES`, amber `MIXED`, gray `INSUFFICIENT_EVIDENCE`). Clicking a cell's `<details>` shows the source type, reasoning, exact source snippet, and immutable `main` or relevant-PR link. A link without path-and-line evidence is not sufficient.
7. **Blast radius** when `blast_radius.md` exists: the safety fact as one sentence and the evidence level as a 1-to-3 meter. Cleared risks go in a closed `<details>`.
8. **Methodology and sources** in one closed `<details>` at the bottom. State which reviewers ran, including whether the second reviewer ran, and how many findings only it produced.

Condense each finding for the page. Do not paste the findings JSON fields verbatim. The JSON and the chat report keep the full text.
- Claim: one sentence, at most 25 words.
- Evidence: at most two quoted lines of 160 characters each. Cut a longer quote at a word boundary and end it with `…`. Show a measurement as the number pair it proves, such as `p50 22.7 → 26.3 ms at pool 32`, not the paragraph around it.
- Reasoning: at most two sentences.
- Suggested fix: one imperative sentence.
- Validator: a badge (`ACCEPTED`, `DOWNGRADE`, and so on) plus at most one sentence that says what changed. Leave out the validator's restatement of the evidence.
- Photon consistency: a verdict badge plus at most one sentence.

Keep the visible text short:
- No paragraph longer than two sentences outside a `<details>` element.
- Write claims, criteria, and labels as plain phrases. Cut words the chip, color, or icon already says.
- Use the same color for the same meaning everywhere on the page: red for important, missing, and diverges; amber for nit and mixed; green for met, aligns, and additions; gray for pre-existing and insufficient evidence; blue for links and neutral info. Pair every color with a text label or icon so the page reads without color.

Use a clean dashboard design:
- System font stack, compact type, and zero letter spacing. Stat-tile numbers are the only large text.
- Neutral page background with white content surfaces.
- Maximum content width around 1280px. Stat tiles wrap into a grid, and the layout goes to one column below 760px.
- Borders and spacing for hierarchy; card radius no greater than 8px.
- Data graphics (bars, badges, meters, the flow diagram) are encouraged. Do not add gradients, decorative blobs, nested cards, external fonts, or decorative images.
- Long paths, snippets, titles, and URLs wrap without overlapping adjacent content.
- Print styles remove sticky positioning and keep evidence text and links. An inline `beforeprint` handler opens every `<details>` element.

The file must be portable and safe:
- Put all CSS and any optional enhancement JavaScript inline. Use no remote fonts, scripts, stylesheets, images, or other runtime assets.
- The complete report stays readable with JavaScript disabled and when opened directly from disk.
- HTML-escape `&`, `<`, `>`, `"`, and `'` in every value from GitHub, source code, run-directory records, or findings before interpolation.
- Allow only `https://` source-link destinations. Attribute-escape URLs and add `rel="noreferrer noopener"` to links opened in a new tab.
- Do not interpolate untrusted values into `<style>`, `<script>`, event-handler attributes, or raw HTML.

After writing, verify that the file is non-empty, starts with `<!doctype html>`, contains the PR title and all accepted finding IDs, and has no external asset tags. Also verify that it has the verdict bar, stat tiles, change map, findings, and requirements grid, and that the visible text outside `<details>` elements is under 400 words. If a check fails, rewrite the page. Do not ship a page that is missing a section or that only dumps text. Open it in the default browser when the environment supports that operation. If browser launch is unavailable or fails, keep the file and provide its absolute path.

### 4c. Findings JSON
Write the findings file next to the HTML report, with the same basename: `/tmp/pr-review-<repo>-<number>-<timestamp>.json`. It contains:

```json
{"pr": {"owner": "", "repo": "", "number": 0, "head_sha": "", "url": ""}, "generated_at": "<UTC ISO 8601>", "findings": []}
```

`findings` holds the final accepted findings: `REJECTED` dropped, post-downgrade severity, using the schema in `../_shared/review-findings-schema.md` (`file`, `line_range`, `severity`, `claim`, `evidence`, `suggested_fix`, and `client_consistency` when present). Take `head_sha` from `headRefOid` in `metadata.json`. Verify the file parses with `python3 -m json.tool <file>` (or `jq empty <file>`). `write-pr-comments` reads this file.

### 4d. Failure behavior
- Second reviewer failure: continue with the discipline reviewers' findings and say so in the Summary.
- Photon evidence fetch failure: continue the review and use `INSUFFICIENT_EVIDENCE`.
- Relevant PR read failure: identify that PR and state that its behavior could not be verified.
- Browser launch failure: keep the generated HTML file and report its path.
- HTML generation or validation failure: still print the complete chat report and state the local-output failure.
- Findings JSON write or parse failure: fix and rewrite it; if that fails, state the failure.
- Do not fall back to another note system and do not write to GitHub.

Finish by giving the user the HTML path, the findings JSON path, and the recommended action.

---

## No GitHub writes

This skill is read-only on GitHub. Follow `../_shared/no-github-writes.md` in full. The `gh` CLI is used for reads only. The user reads the output in chat and posts manually if desired.
