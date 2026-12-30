# Requirements (from the PR title and body)

Title: Accept NOHL and SORTABLE UNF in FT.CREATE, and report sortable/unf in FT.INFO

## PR body (verbatim)

Fixes #1370
Fixes #1371

`NOHL` and `SORTABLE UNF` are RediSearch `FT.CREATE` options that valkey-search rejects, so an index definition carrying either fails to create.

```
FT.CREATE idx ON HASH PREFIX 1 d: NOHL SCHEMA t TAG
-> Unexpected parameter `NOHL`, expecting `SCHEMA`

FT.CREATE idx ON HASH PREFIX 1 d: SCHEMA sku TAG SORTABLE UNF
-> Invalid field type for field `UNF`: Missing argument
```

`UNF` reports the *following* field when one exists, because the leftover token is read as the next field identifier.

Both are no-ops for valkey-search. No query or sort behavior changes.

## NOHL

`NOHL` declines to store the byte offsets that `HIGHLIGHT` and `SUMMARIZE` need. Neither command exists here, so valkey-search already behaves as though `NOHL` were set on every index — passing it or omitting it is indistinguishable. It is accepted and ignored, storing nothing.

It is deliberately not mapped onto `with_offsets`. `NOOFFSETS` drops per-word offsets and would break phrase, `SLOP` and `INORDER` queries; RediSearch documents `NOHL` as *implied by* `NOOFFSETS`, not equivalent to it — confirmed by measurement, creating with `NOOFFSETS` alone reports `NOHL` as well.

## SORTABLE UNF

`UNF` keeps a sortable field's sort value as the original bytes rather than lowercased. valkey-search keeps no sort side table — `ApplySorting` compares the stored field value through `expr::Compare`, byte-wise and without normalization — so raw-byte ordering is already what `UNF` asks for.

`UNF` is consumed only when it directly follows `SORTABLE`. Measured against Redis, that matches: `TAG SORTABLE SEPARATOR ;`, `TEXT SORTABLE NOSTEM` and a bare `UNF` are all rejected there too, so requiring `SORTABLE` last is correct rather than a limitation.

## FT.INFO

Redis reports all three of these as **bare tokens with no value** — `SORTABLE` and `UNF` appended to the attribute entry, and `NOHL` inside a top-level `index_options` array. A bare token cannot be read by a generic key/value parser: a client walking the array in twos reads `SORTABLE` as a key and runs off the end, and with two bare tokens (`SORTABLE UNF`) the count is even again, so it silently parses as `{"SORTABLE": "UNF"}`.

This PR does not copy that shape. It follows the convention the attribute reply already uses for `CASESENSITIVE` and `WEIGHT` — a pair carrying a value, present whether or not the option was declared:

```
FT.CREATE products ON HASH PREFIX 1 p: SCHEMA
  sku    TAG     SORTABLE UNF
  brand  TAG     SORTABLE
  colour TAG
  amount NUMERIC SORTABLE
  vec    VECTOR  FLAT 6 TYPE FLOAT32 DIM 2 DISTANCE_METRIC L2

CONFIG SET search.emulate-release 1.3.0
FT.INFO products   ->   attributes:

  sku     ... type TAG      SEPARATOR , CASESENSITIVE 0 size 0   SORTABLE 1  UNF 1
  brand   ... type TAG      SEPARATOR , CASESENSITIVE 0 size 0   SORTABLE 1  UNF 0
  colour  ... type TAG      SEPARATOR , CASESENSITIVE 0 size 0   SORTABLE 0  UNF 0
  amount  ... type NUMERIC  size 0                               SORTABLE 1
  vec     ... type VECTOR   index { ... }
```

Each is reported only where it can mean something, both rules measured against `redis:8` (search `81000`):

- **`SORTABLE` is omitted for `VECTOR`.** Redis rejects `SORTABLE` on a vector field outright (`Field 'SORTABLE' does not have a type`), so a vector attribute can never carry it.
- **`UNF` is omitted for `NUMERIC`.** `UNF` suppresses the normalization of a sort value, and a number has none to suppress. Redis does report it there — `NUMERIC SORTABLE` comes back as `['SORTABLE','UNF']` even when `UNF` was never written — but the value carries no information, so it is left out rather than echoed.

The flags are recorded on `data_model::Attribute`. Both RDB save paths already serialize it via `Attribute::ToProto`, so they survive a reload and reach replicas and cluster peers. Adding the pairs changes reply shape, so they are gated behind `search.emulate-release` >= 1.3.0, alongside the existing `ft_info_score_field` gate in the same reply. The `FT.CREATE` syntax itself is **not** gated: the command previously failed outright, so there is no prior behavior to preserve.

**Nothing is reported for `NOHL`.** Redis puts it in a top-level `index_options` array that valkey-search does not emit at all. Since `HIGHLIGHT` and `SUMMARIZE` do not exist here, valkey-search behaves as though `NOHL` were set on every index, so the value could never differ between two of them — it would describe the module rather than the index. `NOHL` is accepted and discarded, storing nothing. Worth adding if highlighting is ever implemented, at which point it becomes meaningful.

## Note for #1353 item 3

That item is the inverse of `UNF`: bare `SORTABLE` should collate case-insensitively and today does not. Fixing it makes `UNF` change sorting, at which point `ApplySorting` must consult the flag this PR now stores — otherwise `SORTABLE UNF` would silently start sorting case-insensitively.

## Testing

Unit:
- `testing/ft_create_parser_test.cc`, which had **no `SORTABLE` coverage at all** before this: `UNF` last, `UNF` followed by another field, `SORTABLE` alone, `NOHL` accepted, `NOHL` away from `SCHEMA` and repeated, bare `UNF` rejected. Every case asserts the parsed flags, including the ~40 pre-existing ones, which now also prove the parser does not set them spuriously.
- `testing/ft_info_test.cc` expectations carry the new pairs, with the legacy-shape transform dropping them so both sides of the gate stay derived from one string.

Integration:
- `test_ft_create.py` — both options on one index, a tag query confirming `NOHL` left offsets alone, `SORTBY` returning raw-byte order, bare `UNF` rejected. The sort data is `a` and `B` rather than `A` and `b`, so the assertion distinguishes raw-byte ordering from case-insensitive collation instead of holding under both.
- `test_ft_info_sortable.py` — values reflect what was declared, `UNF` absent for `NUMERIC` and both absent for `VECTOR`, nothing emitted below `emulate-release` 1.3.0, every attribute entry asserted to have an even length so no bare token can creep in, and the flags surviving `DEBUG RELOAD`.

Every compatibility claim above was measured against `redis:8` (search `81000`, the 1.3 target per COMPATIBILITY.md) and cross-checked on `redis/redis-stack-server` (search `21020`); the two agree on every case here.


