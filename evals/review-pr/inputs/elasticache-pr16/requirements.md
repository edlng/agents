# Requirements (from the PR title and body)

Title: Add Java CEL predicate routing

## PR body (verbatim)

## Summary

- Compile `photon.config` CEL expressions once during session startup using CEL-Java.
- Evaluate request metadata, HTTP fields, JSON body, and predicate-bound variables.
- Route reads, writes, batches, and transactions according to proxy-authored expressions.
- Pass unmatched or unevaluable requests to the original signed origin request.
- Fail safely on invalid expressions, evaluation errors, malformed JSON, and oversized bodies.
- Update mocks, documentation, and focused regression coverage.

## Verification

- Focused CEL, session, and SDK transport tests passed.
- `./gradlew build` passed.
- 255 tests passed with zero failures.
- Compiled on OpenJDK 17 targeting Java 8.
- CEL-Java artifacts were verified as Java 8 bytecode.
