# Requirements (from the PR title and body)

Title: Support Java clients using AWS SDK 2.25.70+

## PR body (verbatim)

## Summary

- Establish AWS SDK for Java v2 2.21.0, as the documented minimum supported runtime.
- Invoke newer sync and async request-body inspection APIs reflectively so the client remains binary-compatible with the minimum SDK.
- Detect legacy file, buffering, input-stream, input-stream-supplier, and unknown-length providers without consuming one-shot bodies before the origin request.
- Run the full Java test suite in compatibility CI against AWS SDK 2.21.0
- Add regression coverage for direct input-stream providers and correct content-length modeling in interceptor tests.
- Merge the latest `main`, including the integration-test timeout correction that resolves the prior credential-provider CI failure.
- Make the new connection-timeout test assert the retry contract without assuming a machine-dependent number of attempts fit in 300 ms.

## Verification

- `./gradlew build` — passed with the default SDK after updating to the latest `main`; 587 tests.
- `./gradlew test -PawsSdkRuntimeVersion=2.25.70` — passed after updating to the latest `main`; 587 tests.
- Focused rerun of `creatingASessionUsesFullConnectionTimeout` — passed.
- `git diff --check` — passed.
