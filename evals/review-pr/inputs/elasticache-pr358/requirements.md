# Requirements (from the PR title and body)

Title: Reject concurrent ElastiCache installs in Node.js and Python

## PR body (verbatim)

Fixes [#343](https://github.com/awslabs/elasticache-integration-client/issues/343), [#338](https://github.com/awslabs/elasticache-integration-client/issues/338)

Reserve the SDK client before cache startup so a concurrent `install()` raises `ElastiCacheIntegrationsConfigError` before opening a second connection. Release the reservation after failure so callers can retry, and prevent shutdown during startup from leaving a cache attached.

### Verification

- Passed 155 focused Node tests and 111 focused Python tests, plus formatting, lint, type, package, and license checks.
- Full suites passed 606 of 609 Node tests and 592 of 593 Python tests. Both Node reconnect-exit timeouts and the Python reconnect failure also occurred on the base commit. The Node finite-fallback test passed on the base commit and failed in the full run.
- The denylist check was skipped because its CI secret was unavailable locally.
