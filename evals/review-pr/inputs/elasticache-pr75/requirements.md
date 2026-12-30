# Requirements (from the PR title and body)

Title: Add CD pipeline (java)

## PR body (verbatim)

## Summary

- Add a SHA-pinned Java release workflow for annotated stable and release-candidate tags.
- Add manual, non-publishing dry runs matching the Node release workflow.
- Build and validate reproducible JAR, sources, Javadocs, POM, and checksum artifacts.
- Run clean Gradle and Maven consumer smoke tests.
- Gate signing and Maven Central publication through the protected `release` environment.
- Bundle the unpublished IAM toolkit into the release JAR and publish correct dependency scopes.

## Verification

- `./gradlew --no-daemon build`
- Full release build and local Maven publication
- Gradle and Maven consumer smoke tests
- Artifact, POM, and JAR-content validation
- Byte-for-byte rebuild checksum comparison
- Manual, annotated-tag, invalid-tag, and unsupported-event workflow-mode tests
- Workflow YAML and shell syntax checks
