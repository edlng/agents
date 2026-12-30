# Requirements (from the PR title and body)

Title: feat(node): Background re-auth

## PR body (verbatim)

## Summary

- Adds periodic background re-AUTH using the toolkit-managed token provider.
- Preserves the live connection after explicit AUTH rejection and retries using reconnect backoff.
- Drops connections after AUTH timeout or malformed replies for FIFO safety.
- Validates jittered authentication intervals before connection setup.
- Documents that reconnect policy jitter also controls config and authentication refresh schedules.

## Verification

- Focused session suite: 78 tests passed.
- `npm run verify`: 393 tests passed.
- Formatting, linting, typechecking, coverage, build, and package smoke passed.
