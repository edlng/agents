---
name: principle-type-system-discipline
description: "Apply when designing types, reviewing a function signature, or writing code in any statically-typed language. Make illegal states unrepresentable, give semantic primitives their own types, parse external data at boundaries, handle every variant, and derive types from authoritative schemas."
---

# Type System Discipline

Make the compiler reject impossible states, mismatched primitives, and unhandled variants.

- **Make illegal states unrepresentable.** Use an enum, sealed type, or tagged union instead of a set of booleans or nullable fields that must agree.
- **Give semantic primitives their own types.** If two arguments share a primitive type but mean different things, such as a key name and a channel name, give each its own type. Validate once at creation.
- **Parse external data at the boundary.** JSON, RPC payloads, CLI args, config, environment variables, and database rows go through one parse function that returns the typed model.
- **Handle every variant.** Use the language's exhaustive match or switch so a new variant fails the build instead of falling through a default branch.
- **Derive types from authoritative schemas.** When a schema file owns a shape, such as a protobuf or a Smithy model, generate or derive the type from it instead of writing a parallel one.

Stop when the type adds ceremony without rejecting a real mistake. See the `principle-boundary-discipline` skill for where the parsing goes.
