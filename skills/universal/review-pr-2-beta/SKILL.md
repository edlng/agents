---
name: review-pr-2-beta
description: "Beta of review-pr, kept for evals. Reviews a pull request against its description and the existing codebase. Cheap parallel reviewers from two model families per shard, findings merged and checked by a free evidence check and tiered validators. Output is local only: printed in chat, rendered as a temporary self-contained HTML report, and saved as a findings JSON file. Nothing is posted to GitHub. Use when asked to review someone else's PR by URL or owner/repo#number."
---

# Review PR 2 (beta)

Review a pull request against its description and the existing codebase. Cheap reviewers from two model families flag every suspicious pattern they can quote evidence for. A free evidence check and tiered validators then remove false findings before the report. Recall comes from the reviewers and precision comes from the validators.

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
- `findings_v<n>.json`: findings, versioned per validator pass
- `evidence.json`: the model-free evidence check from Phase 3
- `second-<N>/` and `second_findings_<N>.json`: the second-family workspace and reply for shard N

---

## Phase 1: Context Gathering

Run this phase in the main session. Do not spawn agents for it.

### 1a. Fetch PR metadata via gh CLI
Run: `gh pr view <number> --repo <owner/repo> --json title,body,headRefName,headRefOid,baseRefName,author,additions,deletions,changedFiles,files,url`

Capture title, body, head ref, head SHA, base ref, author, additions, deletions, changed files. Count reviewable lines as `additions + deletions` minus lockfiles, vendored archives, and generated files. Write to `metadata.json`.

### 1b. Snapshot the diff
Run `gh pr diff <number> --repo <owner/repo>` and write the result to `diff.patch`.

### 1c. Build Requirements Document
Jira lookup is disabled for now. Do not search for or fetch a Jira ticket. Use the PR title and body as the only requirements source. Extract: (1) what must be built, (2) explicit acceptance criteria (infer if absent), (3) edge cases and constraints, (4) implicit constraints (security, performance, compatibility). Write to `requirements.md`.

### 1d. Build Codebase Context
Follow `../_shared/codebase-context-checklist.md`. Clone the repository into `/tmp/agent-runs/<RUNID>/src` and check out the PR head SHA there, so reviewers can read any file. Do not modify the user's working tree. Write to `codebase_context.md`, including the host framework and how it calls the changed code (per item, per batch, per loop iteration, per request).

### 1e. Build Client Alignment Context (only `awslabs/elasticache-integration-client`)
Normalize `<owner/repo>` to lowercase. Run this phase only when it equals `awslabs/elasticache-integration-client` or its former name `awslabs/photon`, which GitHub still redirects. Skip it for every downstream repository.

Alignment with the existing clients outranks local preference here. A change that is correct on its own terms but behaves differently from the reference is a defect. Look for the reference first, for every behavior. Python is the reference client by default. When Node and Java both implement the behavior, agree with each other, and fit this client better than Python's version does (for example, because the behavior suits this language's runtime, error model, or SDK hooks), their shared behavior is the reference instead. When Python is the only client that implements the behavior, Python is the reference. When Node and Java disagree with each other, Python is the reference. When you cannot tell which version fits better, there is no single reference: record `MIXED` and name which clients do what.

1. **List every behavior the diff changes.** Read `diff.patch` and write `client_behaviors.md` with one line for each externally observable behavior the diff adds or changes, with its file and lines. Cover public options and their defaults, request and response handling, what counts as retryable or ambiguous, error types and messages, timeouts and cancellation, limits and queuing, reconnect and fallback, logging and events, config validation, claims in docs, and names (options, log text, test names, README terms). Do not stop at the behaviors that look likely to differ.
2. **Resolve the reference commit.** Run `gh api repos/awslabs/elasticache-integration-client/commits/main --jq .sha`.
3. **Compare each other client in parallel.** Spawn one small-tier agent per other client directory (`python`, `node`, `java`, and `go` when it exists). Each reads `client_behaviors.md` and finds that client's counterpart for every line on the reference commit with `gh api` or a local checkout. It records the exact source snippet, path, line range, observed behavior, and an immutable link of the form `https://github.com/awslabs/elasticache-integration-client/blob/<main_sha>/<path>#L<start>-L<end>`.
4. **Check open PRs.** List open PR metadata with `gh pr list --repo awslabs/elasticache-integration-client --state open --json number,title,body,headRefName`. Shortlist only PRs whose stated purpose plausibly concerns the same behavior. For each plausible candidate, check its changed paths with `gh pr view <number> --repo awslabs/elasticache-integration-client --json files,headRefOid`, and fetch its diff only when the purpose and paths establish relevance. A shared keyword alone is not relevance.
5. **Record one verdict per compared client and behavior:** `ALIGNS`, `DIVERGES`, `MIXED`, or `INSUFFICIENT_EVIDENCE`. Each record has a stable evidence ID, the client, the behavior, the source type (`main` or relevant PR), the commit SHA or PR number and head SHA, path and lines, the exact snippet, the immutable link, the observed behavior, the verdict, and the reasoning. When the existing clients disagree with each other, record the PR's client against each of them and say which clients agree.
6. **Names.** When the changed client is not the reference for a behavior, compare each name the diff adds or changes for a shared behavior with the reference's name for the same behavior: log message text, option names, test names, and README terms. A name may differ only where the language's naming style requires it, such as camelCase or a check named for the bodies it declines instead of the ones it accepts. Record an unexplained mismatch as `DIVERGES` with both names in the reasoning.

Absence of an implementation is not divergence unless the shared contract requires that client to implement it. Unavailable files, ambiguous behavior, contradictory evidence, or a lack of relevant clients produce `INSUFFICIENT_EVIDENCE`, not a guess. Merge the records into `photon_client_consistency.json`.

---

## Phase 2: Initial Review

**Shards** (use reviewable lines from `metadata.json`):
- Up to 1,000 reviewable lines: spawn ONE reviewer agent.
- Above 1,000: split the changed files into shards of about 1,000 reviewable lines each, counting a source file's tests and docs with it. Review test-only files, such as integration and end-to-end suites, in their own shard, and put CI, hooks, packaging, and dependency config in one tooling shard. Spawn one general-purpose reviewer agent per shard, all in parallel. Every agent applies all eight lenses to its shard and may read any file in the checkout for context.

**Budget:** Estimate the cost before you spawn anything: about $0.40 per 1,000 reviewable lines with the plan below, from the recorded eval. If the estimate is over $2, tell the user the estimate and ask whether to proceed or scope the review down. Do not shrink the review silently.

**Models and passes.** Name three tiers on your platform: small (cheapest), mid (about a quarter of the large tier's price), and large. Run reviewers like this:
- Two independent passes per shard on the small tier. Spawn each as a general-purpose agent with shell access and the Context7 MCP tools. Do not use the `code-reviewer` agent: its prompt limits scope to correctness and security and tells it to omit findings it cannot quote from the diff, which is the opposite of this plan.
- One more pass per shard by the mid tier of a second model family, when you can reach one from a command line. Do not skip it for cost: on the recorded eval the two families found different issues, and the combination found more than either alone. Follow "Second-family pass" below.

Merge every pass by union and drop a finding that repeats another on the same file and line range. A mid-size model on its own found the fewest issues on the eval because it filed 3 to 5 findings per shard, so do not use it as the only finder. See `evals/review-pr/README.md` for the measurements.

**Second-family pass.** For each shard, build `/tmp/agent-runs/<RUNID>/second-<N>` as a copy of `src` plus a `REVIEW/` folder with the shard's hunks as `diff.patch`, `files.txt`, `requirements.md`, `codebase_context.md`, and copies of `code-review-excellence.md` and `review-findings-schema.md`. Run the other family's command-line tool non-interactively and read-only against that copy, with the reviewer prompt below on standard input and the reply saved to `second_findings_<N>.json`. From a Claude session the command is `codex exec -m <mid tier model> -c model_reasoning_effort=high -s read-only --skip-git-repo-check --ephemeral -C <workspace> -o <reply file> -`. That tool has no network or container access in read-only mode, so replace the probes sentence in the prompt with: "No network, Docker, or package installs are available, so do not use probes; mark a claim `uncertain` when it needs a runtime fact." Prefix each finding id with `second-<N>:`. If the tool is missing or fails, continue without it and say so in the report.

**Probes for every reviewer:** A reviewer may run read-only probes to prove a runtime claim: commands against a throwaway local container (for example `docker run --rm -d -p 127.0.0.1:<port>:<port> <image>`), `npm pack --dry-run` or the ecosystem equivalent in the checkout, `docker manifest inspect`, `gh run list`, and `gh api` reads. To check how a library, framework, or server behaves, such as how the host framework calls a node or which ACL category a command belongs to, it queries the Context7 MCP tools (`resolve-library-id`, then `query-docs`) for that library's current docs. It records the command or doc query and the line that proves the claim in the finding's `probe` field, and stops any container it started. It does not install the project's dependencies, run its scripts, or contact services other than local containers, GitHub, public registries, and Context7. Those queries name only the public library and the behavior, never the PR or repository.

**Alignment rules (every reviewer and validator, `awslabs/elasticache-integration-client` only).** Every agent that emits findings also reads `photon_client_consistency.json`. After each finding's normal evidence and reasoning, append a `client_consistency` object with `verdict`, `reasoning`, and the exact comparison-record evidence IDs. Use `INSUFFICIENT_EVIDENCE` when the records do not establish alignment or divergence. Then apply these rules:
- Pick the reference for the behavior by the rule in Phase 1e, then judge this client against it. A difference from the reference is a finding in its own right unless a README, a shared fixture, or the language's naming style documents it. File it as `important`, quote the reference's behavior as evidence, and propose a fix that matches it. Do not downgrade it because it is small. When there is no single reference, file one nit-level question for the maintainers that names which clients do what. A client that matches the reference is not a defect on alignment grounds, even when Python differs from it.
- A fix must not create a new divergence. Before you propose one, check what the other clients do and propose the behavior they share. When the existing clients disagree with each other, do not pick one: report `MIXED`, name which clients do what, and leave the choice to the maintainers.
- Behavior that matches every other client is not a defect on alignment grounds.
- Another client's behavior never proves a bug by itself. The finding still needs its own evidence.

**Blast radius:** When the diff changes a shared contract (for `awslabs/elasticache-integration-client`: `shared/`, RESP or wire encoding, auth, or the connection, session, or config-refresh lifecycle; elsewhere: a public API, serialized format, or schema), the agent whose shard holds that contract also follows steps 1-4 of the `blast-radius` skill against the PR head. Breakage it confirms goes into the findings JSON as normal findings. It writes `blast_radius.md` with the one fact the change is safe because of and the evidence level it reached, plus the risks it checked and cleared. Skip steps 5 and 6. Skip the whole check when no shared contract changed.

**Retry and shared state:** When the diff changes retry, reconnect, restart, or refresh logic, or state that more than one actor writes, the reviewer whose shard holds that logic also applies the `principle-make-operations-idempotent` and `principle-separate-before-serializing-shared-state` skills and reports violations as normal findings. When the PR claims a performance change, it checks the claimed numbers against the `benchmark-checklist` skill and reports missing run counts, spread, or limiter as a finding.

**Reviewer prompt (one per shard):**
> Review shard `<N>` of PR `<owner/repo>#<number>`: these files: `<file list>`. Read `/tmp/agent-runs/<RUNID>/diff.patch` for their hunks, plus `requirements.md`, `codebase_context.md`, and `photon_client_consistency.json` when present. The PR head checkout is at `/tmp/agent-runs/<RUNID>/src`; read any file there for context. Do not invent file contents.
>
> Use the `code-review-excellence-2-beta` skill as your frame and apply all eight lenses in `../_shared/review-findings-schema-2-beta.md` to your shard. Investigate every suspicious pattern and file each one you can quote evidence for. Grade small issues as nits; a validator checks your findings afterwards. Flag a cross-shard issue only when your shard's code causes it. When you check requirements, quote each criterion your shard touches and mark it MET or MISSING in `requirements_check_<N>.md`. You may run the read-only probes listed in the skill. Write the findings JSON to `findings_shard_<N>.json`.

After every reviewer completes, merge the arrays from all passes with `node ../_shared/merge-findings.mjs findings_v1.json <tag>=<findings file>...`, one `<tag>=<file>` pair per pass (the path is relative to this skill's directory). It treats two findings as one when they cite the same file, their line ranges overlap, and their claims share enough words. It keeps the highest severity (important, then nit, then pre-existing), keeps the longest claim, and lists the other ids in `also_found_by`. The same problem in a source file and in its test stays as two findings.

---

## Phase 3: Validators (skeptic pass)

Follow the rubric in `../_shared/validator-skeptic-pass-2-beta.md`. Each validator reads its findings, `codebase_context.md`, and the cited source in the checkout, and may run the same read-only probes as the reviewers. Run each step once. Do not loop or re-run a validator on its own output.

1. **Check evidence without a model.** Run `node ../_shared/check-evidence.mjs findings_v1.json src evidence.json` (the path is relative to this skill's directory). It sorts findings into `verified`, `unsupported`, `unchecked`, and `badline`. A finding in `unsupported` or `badline` may still be true with paraphrased evidence, so it gets a stronger validator in step 3.
2. **Small-tier validators on every finding.** One `validator` agent per 20 findings, grouped by file, in parallel. Each returns `CONFIRMED`, `DOWNGRADE`, or `REJECTED` for each finding.
3. **Mid-tier validators on the findings that matter.** Use the second family's mid tier when you reached one in Phase 2, otherwise your own mid tier. Send it every `important` finding and every `unsupported` or `badline` finding, in groups of 20. Run it the same way as the second-family reviewer pass.
4. **Large-tier validator on disagreements.** Send the large tier each finding where the step 2 and step 3 verdicts disagree on `REJECTED` against not rejected, and each finding still marked `uncertain`. Group them by 20. On the recorded eval this resolved every such disagreement correctly.

A finding's final verdict and severity come from the last step that saw it: step 4, then 3, then 2. Merge the results into `findings_v2.json`.

On the recorded eval, small-tier validators missed a few false findings and kept reviewers' severity too high, the mid tier of the second family caught most of them at about a fifth of the large tier's price, and the large tier was right on the disagreements.

For `awslabs/elasticache-integration-client`, the validator also reads `photon_client_consistency.json` and applies the alignment rules in Phase 2. It verifies that every client-consistency statement follows from its cited path, lines, and source snippet; that cited open PRs concern the same behavior; that links use the recorded immutable commit SHA; and that one client's behavior is not generalized to all clients. It replaces an unsupported consistency conclusion with `INSUFFICIENT_EVIDENCE`. It does not downgrade a verified difference from the reference on severity grounds, and it downgrades one only when a README, a shared fixture, or the language's naming style documents the difference. It checks that the reference was chosen by the Phase 1e rule, and changes a finding to `MIXED` at nit severity when there is no single reference. It rejects or revises a suggested fix that would diverge from the reference. The normal reject and downgrade rules apply to the underlying finding independently.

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

**Shape the report before you write it.** The findings JSON keeps every accepted finding. The reports show every valid finding, grouped and ranked so that a reviewer can act on it:
1. Group findings that share a root cause into one item. List the other locations on it, and keep a source defect and its test as one item with two locations.
2. Rank the items: `important` first, then by how many callers or users the defect reaches. Do not cap the number of items. Every finding that passed validation appears in the report.
3. Move any finding still marked `uncertain` into a short "Questions" section that states what would settle it. Do not present it as a defect.
4. Write each item as one sentence stating the problem and one sentence stating the fix, in a terse reviewer voice. Evidence and reasoning go in the collapsed section of the HTML report and in the JSON.
5. Start the report with the action and the single most important item.

### 4a. Chat report
Print the review directly in chat, with findings first and ordered by severity:

```markdown
# PR Review: <PR title>

**Action:** <Approve | Request changes>
**Author:** <author> | **Files:** <count> | **+<additions> / -<deletions>**

## Important (<N items, from <M> findings>)
For each important item:
- **`<file>:<line_range>`: <one sentence: the problem>** Fix: <one sentence: the fix>. Also at: <other locations>.
  - Evidence: <one or two exact lines>
  - Other clients: <ALIGNS | DIVERGES | MIXED | INSUFFICIENT_EVIDENCE>, <which clients do what, with one immutable link>

## Nits (<N items>)
<one line per nit item>

## Questions (<N>)
<one line per uncertain finding, with what would settle it>

## Pre-existing (<N>)
<one line each. These never affect the action.>

## What This PR Does
<concise explanation of the implementation and its structure>

## Blast radius
<only when `blast_radius.md` exists: the safety fact, its evidence level, and the cleared risks in one line each>

## Summary
<overall state, residual risk, and test coverage>

## Coverage
<the model tier and number of passes that reviewed each shard, whether the second-family pass and each validator step ran, and any step skipped or failed. Say how many findings only the small-tier validator saw>
```

For non-Photon repositories, omit the Photon consistency and client evidence lines. For Photon findings, state the normal evidence and reasoning before the consistency verdict. Do not use another client's behavior as the sole proof of a finding. If there are no accepted findings, say so explicitly and still summarize the PR and residual test risk.

Choose the action consistently:
- Any `important` finding: `Request changes`
- Otherwise: `Approve`. List the shown nits and pre-existing items.

Tone: direct, factual, and non-condescending. Avoid "simply", "just", and "obviously".

### 4b. Temporary HTML report
Create one complete HTML5 document at `/tmp/pr-review-<repo>-<number>-<timestamp>.html`, where `<repo>` is the lowercase repository basename with non-alphanumeric runs replaced by `-`, and `<timestamp>` is UTC `YYYYMMDD-HHMMSS`. The only companion file is the findings JSON in 4c.

The report is visual first. A reader should get the verdict, the risk, and the shape of the change from one screen without reading a paragraph. Show each fact as a color, a count, a bar, a chip, or a diagram, and put the supporting prose behind a `<details>` toggle. The chat report in 4a carries the full text, so the HTML does not repeat it in the open.

Lay the page out in this order:

1. **Verdict bar.** One full-width strip colored by the action (red for `Request changes`, green for `Approve`) with the PR title, author, and a link to the PR. Under it, a row of stat tiles: important, nits, pre-existing, files changed, `+additions`, and `-deletions`. Each tile is a large number with a one-word label.
2. **What this PR does.** At most three short bullets, 15 words each. When the change has a flow with three or more parts (a request path, a lifecycle, a pipeline), add a diagram. Write a JSON spec with at most six boxes, labels of two to four words, and labeled arrows. Color a box `red` when it holds an important finding, `yellow` for a nit, and `green` for a changed part with no finding. Run `node ../_shared/svg-diagram.mjs <spec.json> <out.svg>` (the path is relative to this skill's directory; the script header documents the spec), and inline the resulting `<svg>` element in the page. Do not hand-write SVG and do not use Mermaid. Skip the diagram for a change with no flow, such as a rename or a docs edit.
3. **Change map.** One horizontal bar per subsystem or directory, sized by lines changed, split green for additions and red for deletions, with the line counts and a dot per finding in that area, colored by severity. Add a role label of at most five words per bar. Draw the bars with CSS widths or inline SVG.
4. **Findings.** One card per important item and per `pre-existing` item, sorted by severity. A card shows a severity stripe on its left edge, a `file:line_range` chip, the problem in one sentence, and the evidence as a code block of one or two lines. The fix, the other locations, the reasoning, the validator disposition, and the reference's behavior sit in a `<details>` element under the card, closed by default. Show nits as a compact table with one row each: severity dot, `file:line`, claim. List uncertain findings under a "Questions" heading.
5. **Requirements and tests.** A checklist grid with one row per acceptance criterion from `requirements.md`: a check or cross icon for MET or MISSING, the criterion in at most ten words, and a test-coverage icon (covered, partial, none). Put residual risk in one sentence under the grid.
6. **Photon client matrix** when `photon_client_consistency.json` exists. Rows are behaviors, columns are clients, and each cell is a colored verdict badge (green `ALIGNS`, red `DIVERGES`, amber `MIXED`, gray `INSUFFICIENT_EVIDENCE`). Clicking a cell's `<details>` shows the source type, reasoning, exact source snippet, and immutable `main` or relevant-PR link. A link without path-and-line evidence is not sufficient.
7. **Blast radius** when `blast_radius.md` exists: the safety fact as one sentence and the evidence level as a 1-to-3 meter. Cleared risks go in a closed `<details>`.
8. **Methodology and sources** in one closed `<details>` at the bottom.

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

`findings` holds the final accepted findings: `REJECTED` dropped, post-downgrade severity, using the schema in `../_shared/review-findings-schema-2-beta.md` (`file`, `line_range`, `severity`, `claim`, `evidence`, `suggested_fix`, and `client_consistency` when present). Take `head_sha` from `headRefOid` in `metadata.json`. Verify the file parses with `python3 -m json.tool <file>` (or `jq empty <file>`). `write-pr-comments` reads this file.

### 4d. Failure behavior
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
