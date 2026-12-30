# Requirements (from the PR title and body)

Title: Prepare For first RC releases for npm, Maven, and PyPI

## PR body (verbatim)

## Summary

- Bump Node and Java to `0.0.2-rc.1` and Python to the PEP 440 equivalent `0.0.2rc1`.
- Synchronize Node package metadata, lockfile, exported version, and tests.
- Support the initial npm package publication from the private repository using a short-lived `NPM_BOOTSTRAP_TOKEN`.
- Document transitioning npm to tokenless trusted publishing and provenance after repository publication.

## Verification

- Node: `npm ci`, `npm run verify`, and `npm run pack:smoke` — 551 tests passed and package consumer checks passed.
- Java: `./gradlew build` and `./gradlew -PreleasePublishing clean build publishToMavenLocal` — successful.
- Python: `python -m pytest` — 531 tests passed with 94.81% coverage.
- Python distributions built successfully; `twine check` passed for the wheel and source distribution.
- `git diff --check` passed.
- Confirmed the branch is synchronized with its upstream.

## Release configuration checked

- The protected `release` environment exists with required reviewers.
- Both `v*.*.*` and `v*.*.*-rc*` tag policies are configured.
- Maven Central credentials, Maven signing credentials, and the npm bootstrap token are present as environment secrets.
- The Maven public key is retrievable from keys.openpgp.org with fingerprint `8E1E57E97FF74C2CBCCB604045FF1BFCF8B026B8` and the expected team identity.
- PyPI publishing remains secretless through OIDC trusted publishing.

After merging, create the annotated `v0.0.2-rc.1` tag to start all three release workflows. After the initial npm publication, configure its trusted publisher, revoke the bootstrap token, and delete `NPM_BOOTSTRAP_TOKEN`.
