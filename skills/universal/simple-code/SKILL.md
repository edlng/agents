---
name: simple-code
description: "Keeps code simple and easy to read: the smallest change that works, no abstractions or helpers without a second caller, and names that are short but specific. Use when writing, refactoring, or reviewing code, and before declaring a code change done."
---

# Simple code

Write the smallest, plainest code that solves the stated problem and fits the codebase. A reader should follow it top to bottom without jumping between files.

## Start from what exists

- When the user gives a reference implementation, file, pattern, pull request, or example, read it first and match it. Do not rebuild from scratch and drift from it without a concrete reason.
- Follow the repository's existing conventions, libraries, and helpers before writing new ones.

## Structure

- Make the smallest change that solves the problem. Do not refactor nearby code unless the task needs it.
- Create a function only when it has a second caller, names a step that a reader would otherwise have to decode, or isolates something you must test alone. A one-line wrapper with one caller gets inlined.
- Add no interface, base class, factory, config option, or parameter for a need that does not exist yet. Three similar lines beat a helper. Extract after the pattern repeats.
- Give each function and class one job. Pass data explicitly instead of relying on hidden state.
- Do not thread a value through several layers when only the last one uses it. Read it where it is used.
- Keep each decision in one place and pass the result as a plain value.
- Prefer early returns over nested conditionals.
- Fail fast with context. Never swallow an exception silently.

## Names

- Name things for what they hold or do in this domain: `retryDelayMs`, not `delay` or `theRetryDelayValueInMilliseconds`.
- Put the unit in the name when the type does not carry it: `timeoutMs`, `sizeBytes`.
- Name booleans as questions: `isConnected`, `hasPendingWrites`.
- Name functions with a verb and an object: `parseClusterSlots`, not `handle` or `process`.
- Short names are fine only in a small scope, such as a loop index or a lambda argument.
- Match the names the codebase already uses for the same concept.

## Tests and reviews

- Test the requested behavior, likely regressions, and important failure paths. Skip edge cases that cannot happen in normal use.
- Add a test only when it is required: it guards behavior that can break in normal use and no existing test or guard already covers it. Reproduce the failure first. If you cannot make the case fail, skip the test, even when the scenario sounds valid.
- In a code review, report defects and risks that can happen in practice. Do not invent unlikely scenarios to add findings.

## Before you finish

Read the diff as a reviewer and ask each question below. Fix every "yes".

1. Is there a function, type, or file that exists for only one caller and adds no clarity?
2. Is there an option, flag, or parameter that no caller sets to a different value?
3. Would a name confuse someone who has not read the surrounding code?
4. Could a block be deleted with no change in behavior?
5. Is the diff larger than the problem needs?
