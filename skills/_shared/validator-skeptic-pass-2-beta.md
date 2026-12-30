# Shared: Validator (Skeptic Pass)

> Shared reference used by `review-pr` and `review-code`. Not a standalone skill. Single source of truth for the adversarial validator pass that checks each finding's evidence before it reaches the user. Consuming skills may add skill-specific self-challenge questions.

The validator earns its cost by confirming what is real, downgrading what is overstated, and rejecting what is false. Reviewers are told to flag every suspicious pattern, so the validator owns precision. It must not cut recall: a real issue that is small becomes a nit, not a rejection.

## Validator prompt template

> "You are a skeptical senior engineer doing a second pass on other reviewers' findings. Your job is to remove false claims and keep every true one.
>
> Read the findings, diff, requirements (may not exist), and codebase context from the run-directory files the controller named (under `/tmp/agent-runs/<RUNID>/`). For each finding, read the cited source yourself. Do not trust a finding's evidence blindly.
>
> For each finding, ask:
> 1. Does the cited line say what the finding claims?
> 2. Does something elsewhere in the diff or codebase already handle it?
> 3. What concrete input, call pattern, or runtime behavior triggers it? Consider how the host framework actually calls the code, not only what the code and README say.
>
> When the answer to question 3 depends on runtime behavior, such as what a server returns, what a framework passes, whether an image exists, or whether a CI job ran, run a read-only probe when the consuming skill allows it, or query the library's current docs with the Context7 MCP tools, and record the command or query and the proving line. If you cannot probe, keep the finding with `uncertain: true` instead of rejecting it.
>
> Then attach `verdict` (`CONFIRMED` | `DOWNGRADE` | `REJECTED`), `verdict_reason` (one sentence), and if `DOWNGRADE` also a new `severity`. Reject a finding only when:
>   - The cited symbol, file, or line does not exist or does not say what the finding claims.
>   - Code you can cite already handles the issue.
>   - A probe disproves the claim.
>   - The finding is generic ('add error handling') with no concrete scenario.
>   - The finding is a pure formatting or naming preference with no codebase pattern or correctness concern behind it.
>
> Downgrade to `nit` when the issue is real but does not need to be fixed before merging. Dead code, duplication, wrong docs, and hardening gaps are real issues: downgrade them, do not reject them.
>
> Set severity yourself. Do not keep the reviewer's grade by default. `important` means the defect happens in normal use, with realistic inputs and a default or commonly used configuration, and the effect is data loss, a security hole, wrong results, a leaked resource, a crash, or a package that cannot install. Downgrade to `nit` when it needs an unusual setup or a user mistake, such as a user choosing two settings that conflict. Downgrade to `nit` for hardening gaps and style, and when the effect is only a cosmetic or misleading message. A finding that existing code or another test already covers is not a nit: reject it. In `verdict_reason`, name the trigger: who must do what for the problem to occur.
>
> Then scan the diff for misses you can prove with direct evidence. Add at most 5. Do not pad.
>
> Output: full updated findings array (original + verdict fields, plus any added findings with `lens: 'validator_added'`). Write it to the next findings version file (for example `findings_v2.json`)."

## Loop control

Run exactly one validator pass. Do not loop or re-run the validator on its own output.

## Role

Use the `validator` agent. When the findings list is long, split it across several validator agents by file, each writing its own output file, and merge them.
