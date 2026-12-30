# Testing

## Static Checks

```bash
npm test
node scripts/validate-catalog.mjs
```

## Go and Site Checks

```bash
go test ./...
cd site
npm test
npm run lint
npm run build
```

## Litmus

Run deterministic replays without model cost:

```bash
make litmus-replay AGENT=code-reviewer CASE=eval-exec-injection
```

## Review recall eval

`evals/review-pr` scores review output against the human comments on a real PR, and runs
live through litmus with a chosen model:

```bash
node --test test/review-pr-eval.test.mjs
node evals/review-pr/build-fixtures.mjs n8n-valkey-pr2
make litmus-batch MANIFEST=review-pr BUDGET=9 BATCH_ARGS="--model haiku"
```

See `evals/review-pr/README.md` for the case format and measurements.

## Runtime Smoke

Runtime smoke is opt-in and uses isolated temporary home/config directories:

```bash
node scripts/runtime-smoke.mjs claude
node scripts/runtime-smoke.mjs codex
```

It checks discovery, loading, and selected model metadata. It does not replace
the static validator or run the full evaluation suite.

Claude smoke uses the native `haiku`, `sonnet`, and `opus` family aliases and
checks the provider-resolved model family. An organization policy that blocks a
family can legitimately cause a smoke failure when Claude substitutes another
family; the smoke output identifies that substitution. The catalog cannot
override that account-level policy.
