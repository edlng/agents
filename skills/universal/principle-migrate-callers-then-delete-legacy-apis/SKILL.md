---
name: principle-migrate-callers-then-delete-legacy-apis
description: "Apply when introducing a new internal API while old callers still exist. Migrate the callers and delete the old API in the same change instead of keeping compatibility layers."
---

# Migrate Callers Then Delete Legacy APIs

When a new internal API replaces an old one, finish the move in one change:

- Move every caller to the new API.
- Delete the old API, its adapters, and its shims.
- Update tests to assert the new contract, and delete tests that only protect the old implementation.

A compatibility layer kept "for now" doubles the surface every reader and reviewer must understand, and it rarely gets removed later.

This applies only when no external user depends on the old API. For a published library API, such as a client's public methods, follow the project's deprecation policy instead.
