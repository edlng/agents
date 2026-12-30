# Requirements (from the PR title and body)

Title: fix: give DB 0 names with a numeric hash tag their own metadata id

## PR body (verbatim)

## Summary

A DB 0 index whose name starts with a hash tag of digits, such as `{1}idx`, gets a metadata id that other nodes read as a different index. `ObjName::Encode` stores DB 0 `{1}idx` under the id `{1}idx`, and `ObjName::Decode` reads that id as DB 1 `idx`. A receiving node creates DB 0 `{1}idx` from the protobuf, then looks up DB 1 `idx`, does not find it and aborts. One `FT.CREATE` of such a name aborts every other primary and the replicas of the creator, and a node that restarts aborts again on the same entry.

`Decode` also read a DB number from any tag that starts with a digit. It parsed only the leading digits and ignored the rest of the tag, so `{2024-x}idx` read as DB 2024 `idx`. It passed the digits to `std::stoul`, so a tag with more digits than an `unsigned long` holds threw `std::out_of_range` and terminated the node, and a larger value wrapped, so `{4294967297}idx` read as DB 1.

`Encode` and `Decode` now share one rule, `vmsdk::ParseDbTag`. A tag at the start of the name is a DB number only when it holds digits only and fits in an `int32_t`, the most databases Valkey allows. `Encode` gives a DB 0 name that matches this rule the prefix `{0}`. `Decode` reads any other tag, including a tag later in the name, as part of a DB 0 name.

| Index (DB, name) | Id without this PR | `Decode` without this PR | Id with this PR | `Decode` with this PR |
|---|---|---|---|---|
| 0, `{1}idx` | `{1}idx` | DB 1 `idx`, aborts | `{0}{1}idx` | 0, `{1}idx` |
| 0, `{2024-x}idx` | `{2024-x}idx` | DB 2024 `idx`, aborts | `{2024-x}idx` | 0, `{2024-x}idx` |
| 0, `{4294967297}idx` | `{4294967297}idx` | DB 1 `idx`, aborts | `{4294967297}idx` | 0, `{4294967297}idx` |
| 0, `{999...}idx` (30 digits) | `{999...}idx` | `std::stoul` throws | `{999...}idx` | 0, `{999...}idx` |
| 0, `abc{123}def` | `abc{123}def` | 0, `abc{123}def` | `abc{123}def` | 0, `abc{123}def` |
| 1, `idx` | `{1}idx` | 1, `idx` | `{1}idx` | 1, `idx` |

The id `{0}{1}idx` needs a module that can decode it. Release 1.1.0 is the first whose `Decode` reads `{0}{1}idx` correctly, so `GetMinVersion` stamps these indexes with 1.1.0, as it already does for indexes in other DBs, which use the same `{<db>}<name>` form. An older module then rejects the metadata and the RDB instead of reading the id wrong.

## Evidence

- **Before:** Without this PR, all 5 tests in `integration/test_hash_tag_index_name.py` fail: peers abort with `Bad StatusOr access: NOT_FOUND: Index schema not found`, and the client gets `Unable to contact all cluster members`. For the name whose tag has 30 digits, peers terminate in `std::stoul` with `std::out_of_range`. The new unit tests also fail: `Encode` does not write `{0}{1}idx`, the minimum version reads 1.0.0, and `Decode` reads `{12-x}idx` as DB 12 `idx`, `{1abc}def` as DB 1 `def` and `{4294967297}idx` as DB 1 `idx`. The `ValidateMetadata` test from #1770 rejects the id `{0}{5}idx` for DB 0 `{5}idx`.
  **After:** All unit tests pass, except 9 vector tests in `indexes_test` and `vector_index_test` that fail the same way without this PR. All 146 tests in the cluster integration files for metadata, metadata validation, `FT.INTERNAL_UPDATE`, `FT.CREATE`, `FT.DROPINDEX`, DB numbers, restore, save and restore, versioning and RDB compatibility pass, including the 5 tests in `integration/test_hash_tag_index_name.py` (3 shards, 1 replica each). These tests create, search and drop `{1}idx`, `{2024-x}idx`, `{0}idx` and a name whose tag has 30 digits in DB 0, and restart nodes from their RDB.

## Merge Danger

**Door:** Two-way for names whose tag is a DB number, except for a rollback to a build that has #1770 but not this PR. A node that rolls back to a build without this PR and without #1770 reads `{0}{1}idx` correctly and loads an RDB with the minimum version 1.1.0. For other DB 0 names that start with a digit tag, such as `{2024-x}idx`, see the failure cases.

**Blast Radius:** Cluster metadata, for DB 0 index names that start with a hash tag whose first character is a digit.

**Failure cases that remain:**

- An unfixed node still stores such a name under the old id, and its unfixed peers still abort. This PR cannot change code that is already deployed.
- A fixed node rejects an entry for a name such as DB 0 `{1}idx` under the old id `{1}idx`: the metadata validation from #1770 compares the id with `Encode`, which now gives `{0}{1}idx`. A replica rejects the update and misses the index, a primary rejects all metadata it fetches from a peer that holds the entry, and a node that restarts from an RDB that holds the entry fails the load and exits. Only an unfixed node writes such an entry, and only when a client creates such a name on it.
- A fixed node stores a DB 0 name such as `{2024-x}idx`, or one whose tag is larger than `INT_MAX`, under its bare id. A node without this PR reads that id as a DB number and aborts, or terminates in `std::stoul`. This can happen while some nodes still run the build without this PR, for example after a crashed node restarts on the fixed build, and after a rollback to a build without this PR. Create names that start with a digit tag only after every node runs the fix, and drop them before such a rollback.
- A node that rolls back to a build with #1770 but without this PR rejects the `{0}{1}idx` ids this PR writes, because its `Encode` gives `{1}idx`. On such a node a replica misses the index, a primary rejects all metadata it fetches from a peer that holds such an id, and a restart from an RDB that holds such an id fails the load and the server exits. Drop these indexes before such a rollback: a dropped index leaves only a tombstone, which #1770 does not validate.

**Why we do not repair entries under the old id:** A repair would change how every node reads every metadata update, `FT.CREATE` and `FT.DROPINDEX`, to cover an entry that no running cluster holds. Reading both meanings of an ambiguous id is not safe either: a fixed cluster can legally hold both DB 1 `idx` and DB 0 `{1}idx`, so a drop of one would match both.

