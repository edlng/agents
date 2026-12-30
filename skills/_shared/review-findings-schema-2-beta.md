# Shared: Review Findings Schema & Lenses

> Shared reference used by `review-pr` and `review-code`. Not a standalone skill. Single source of truth for the findings JSON schema, the review lenses, and the filing rules. Consuming skills may add skill-specific lenses on top of this base.

## Findings JSON schema

Output a flat JSON array of findings. Each finding has:

- `id`: short slug, e.g. `auth-missing-rate-limit`
- `lens`: see lenses below (consuming skill may add more)
- `file`: path
- `line_range`: e.g. `42-58`
- `severity`: `important` | `nit` | `pre-existing`
  - `important`: a bug or stated-requirement gap that should be fixed before merging.
  - `nit`: a minor issue worth fixing, not blocking.
  - `pre-existing`: a real bug in code the change did not introduce. Reported separately; never affects the verdict.
- `claim`: one sentence stating what is wrong
- `evidence`: one or two literal lines from the diff or codebase context that prove the claim. If you cannot quote evidence, do not file the finding.
- `suggested_fix`: concrete change
- `probe` (optional): the read-only command that proves a runtime claim, and the output line that proves it
- `also_found_by` (optional): ids of the findings merged into this one, written by `merge-findings.mjs`
- `uncertain` (optional): `true` when the claim needs a runtime fact you could not check, with `claim` naming what would settle it
- `client_consistency` (optional): `{verdict, reasoning, evidence_ids}`, present only when the consuming skill builds cross-client context (`review-pr` on `awslabs/elasticache-integration-client`)

## Lenses

Apply every lens. Load the diff once, not once per lens.

### Lens 1: Codebase Alignment & Design Fit
Does the code look like it belongs in this codebase? Flag: reimplemented utilities that already exist nearby, naming/casing that deviates from the project convention, error-handling or logging style that doesn't match, layering violations (e.g. data access bleeding into HTTP handlers), premature abstraction, duplication of adjacent code. Leave out formatting and naming preferences that no codebase pattern supports.

### Lens 2: Correctness & Security
Logic bugs, off-by-ones, race conditions, unhandled errors, dropped exceptions, broken invariants. Security: injection (SQL, command, template), authn/authz gaps, secrets in code, unsafe deserialization, SSRF, path traversal, weak crypto, missing input validation at trust boundaries. Be concrete about the threat model. Generic "add validation" findings are rejected by the validator.

### Lens 3: Requirements alignment
Does the implementation satisfy every acceptance criterion? Cite the requirement item by quoting it. Flag missing or partial coverage. Flag scope creep (changes unrelated to any requirement). Skip this lens if no requirements source exists.

### Lens 4: Testability
Do tests cover every acceptance criterion and the edge cases listed in requirements? Are tests asserting behavior or just exercising code paths? Mocked dependencies that should be real (e.g. mocked DB when an integration test would catch the bug)? Missing tests for new failure paths?

### Lens 5: Docs & messages
Every checkable statement in a README, CHANGELOG entry, UI description, doc page, error message, or comment in the diff is a claim to verify against the code or a running server. Cover what a command returns, the shape or count of a reply, defaults, limits, and what an option means. Flag contradictions, stale version numbers, and missing entries.

### Lens 6: Repo tooling
CI workflows trigger on the right events with least-privilege permissions. Hooks and scripts reference images, commands, and files that exist. Dependency-bot config cannot break pinned or peer dependencies. The published package installs.

### Lens 7: Efficiency
Repeated connections, round trips, or oversized payloads per call, per item, or per batch that one setup or a narrower request would avoid.

### Lens 8: Cleanup
Dead or unreachable branches, discarded return values, duplicated types or lists, leftover task references, local paths, and references to files that do not exist.

## Filing rules

- Only flag what is in the diff, except where context is essential to prove a diff issue (e.g. a caller breaks because of a signature change in the diff).
- Cite a real symbol, file, and line. Do not invent function names or files.
- Use `important` for a requirement violation, a real security or correctness bug, a broken interface, or a test failure the change causes. Use `nit` for a real issue that does not block merge, such as wrong docs, dead code, or duplication. Use `pre-existing` only for a real bug in code the diff did not touch or introduce.
- File every suspicious pattern you can quote evidence for. The validator checks evidence afterwards, so grade a small issue as a nit instead of omitting it. When a claim depends on a runtime fact you could not check, set `uncertain: true` and name what would settle it.
