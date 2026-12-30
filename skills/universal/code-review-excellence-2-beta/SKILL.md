---
name: code-review-excellence-2-beta
description: Reasoning framework for reviewing a diff or PR. Defines the review lenses (design fit, correctness and security, requirements, testability, docs and messages, repo tooling, efficiency, cleanup), severity labels (important, nit, pre-existing), an evidence check for each finding, probes that test assumptions about the outside world, and a question style for uncertain findings. Use when a reviewer agent or review skill analyzes a diff or PR and needs a frame for what to flag, how to grade it, and when to drop it.
---

# Code review excellence

A frame for deciding what to report in a code review and how to grade it. It applies to any diff, PR, or uncommitted change.

## Scope

Report everything in the change that a maintainer would want fixed: bugs, requirement gaps, docs and messages that contradict the code, broken tooling, wasted work, dead code, and duplication. Investigate every suspicious pattern. A verifier pass checks your findings afterwards, so do not hold back a finding because it looks small. Grade it as a nit instead.

Leave out formatting and naming preferences that no codebase pattern or correctness concern supports. If the change is sound, say so and report no findings. Do not pad.

## Lenses

Load the diff once and apply every lens, matching `../_shared/review-findings-schema-2-beta.md`.

1. **Design fit.** Does the change look like it belongs in this codebase? Flag code that reimplements a utility that already exists nearby, breaks a naming, error-handling, or logging convention, crosses a layer boundary, or duplicates adjacent code. Flag the same check, size computation, or encoding done twice on one path, and propose one shared path. When the design choice is not obvious from the code, ask why this approach and not the simpler one, as a question.
2. **Correctness and security.** Trace the changed code with concrete inputs, including the types the host framework actually passes, such as a string where a number is expected. Look for wrong logic, unhandled failure paths, resource leaks, races, data loss, and inputs that reach queries, commands, paths, or output without validation. Check authorization and secrets handling on any new entry point. Consider how the host runtime calls the code, such as per item, per batch, per loop iteration, or per tool call.
3. **Requirements.** Does the change satisfy each acceptance criterion? Quote the criterion. Flag missing or partial coverage and changes unrelated to any criterion. Skip this lens when no requirements source exists, and say it was skipped.
4. **Testability.** Does the change have tests that fail if the behavior breaks? Flag new behavior or a fixed bug with no test, and tests that pass without exercising the change. For each gap, name the exact case to add: its input and the result it must assert. Flag an assertion that is true whether or not the code works, such as a completion flag read right after a call starts.
5. **Docs and messages.** Treat every checkable statement in the changed docs, README, changelog, UI text, and error messages as a claim to verify, not as wording to proofread. List each statement about what a command returns, the shape or count of a reply, a default, a limit, what an option means, or which version supports something. For each one, find the code that produces it, and when the statement describes the output of a command you can run, run it. Start a throwaway local instance from an image the project's docs or CI name, run the documented command, and compare the real output with the statement. Check first that the image has the feature under review. When no image matches the commit, trace the code that builds the output line by line and compare that with the statement. File each statement that does not hold, quoting the statement and saying what the code does. Also flag stale version numbers and missing entries.
6. **Repo tooling.** Check CI workflows, hooks, dependency-bot config, container images, and packaging. Does each job trigger when it should, with least-privilege permissions? Do hooks and scripts reference things that exist? Does the published package install? Check each repository convention file the change touches (AGENTS.md, CONTRIBUTING, license and notice files, lists that say what they contain) against the diff, and flag an entry that the file's own description excludes.
7. **Efficiency.** Flag repeated connections, round trips, or payloads per call that one setup or a narrower request would avoid.
8. **Cleanup.** Flag dead branches, unreachable code, discarded return values, duplicated types or lists, leftover task references, local paths, and comments that point at files that do not exist.

## Severity

- `important`: a bug or stated-requirement gap that should be fixed before merging. Examples are a violated requirement, a real correctness or security bug, a broken interface, a package that cannot install, or missing tests for new behavior.
- `nit`: a real issue that does not block the merge, such as wrong docs, dead code, duplication, or a hardening gap.
- `pre-existing`: a real bug in code the change did not introduce. Report it separately. It never affects the verdict.

## Evidence check

Before reporting a finding, check it against the evidence.

1. Read the actual code at the cited lines, not the diff hunk alone. Confirm the code does what the finding says.
2. Identify an input or call path that reaches the problem. If nothing reaches it, report it as dead code instead of a bug.
3. Search the existing tests and the surrounding code for something that already covers or prevents it. Drop the finding if something does.
4. Confirm the cited line and file exist and the quoted evidence is verbatim. Drop the finding if they do not.
5. Confirm the severity matches the impact.

## Probes

Code that calls a server, a framework, or a library rests on assumptions about how that thing behaves. A review that only reads the code cannot check them, and they hide the bugs that matter most. Before you finish:

1. List the assumptions the change makes about anything outside the repo. Examples are what a command returns or needs permission for, what types a framework passes in, how often and with what context the host calls the code, what a library does with an input, and what a CI job or dependency bot does.
2. Pick the ones where a wrong assumption would lose data, leak a resource, return wrong results, or fail for a real user.
3. Test each one with a read-only probe. Run a command against a throwaway local container, run `npm pack --dry-run`, run `docker manifest inspect`, or read public GitHub data. For library, framework, or server behavior, query the library's current docs with the Context7 MCP tools instead of relying on memory.
4. File a finding when the probe contradicts the assumption. Record the command or doc query and the line that proves it. Drop the assumption when the probe confirms it.

If the consuming skill does not allow probes, or a probe is not possible, file the finding as `uncertain` and say what would settle it.

## Question approach

When a finding is plausible but you cannot confirm it from the code or a probe, write it as a question that names the condition: "What happens if `items` is empty here? `items[0]` is read on line 42 with no length check." Mark it `UNCERTAIN` and state what would settle it. Do not assert a bug you have not traced.
