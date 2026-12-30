# Requirements (from the PR title and body)

Title: feat(node): Integrate auto refresh

## PR body (verbatim)

## Summary

- Integrate the toolkit’s cached, background-refreshed IAM authentication tokens.
- Reuse rotated AWS credentials and refreshed tokens across reconnects.
- Refresh cached credentials after explicit RESP AUTH rejection.
- Support configurable IAM refresh timing through `iamRefreshAfterSeconds`.
- Close Node-managed authentication resources during client teardown.

## Verification

- `npm run verify`
- 298 Node tests passed.
- Formatting, lint, TypeScript builds, coverage, and package smoke tests passed.
