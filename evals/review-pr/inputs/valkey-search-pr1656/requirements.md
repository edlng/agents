# Requirements (from the PR title and body)

Title: align documentations ahead of 1.3 GA

## PR body (verbatim)

## Docs: add `## Reply` sections to command docs

### Why

valkey-doc moved command reply descriptions out of `resp2_replies.json` / `resp3_replies.json` and into each command's markdown, as a `## Reply` section ([valkey-io/valkey-doc#518](https://github.com/valkey-io/valkey-doc/pull/518)). Since then, valkey-doc's FT command pages get their reply text from the markdown we sync over, so our docs need the same sections. Before this PR, `FT.AGGREGATE`, `FT.CURSOR` and `FT.HYBRID` had no reply entry at all, so their valkey.io pages showed no reply.

The matching valkey-doc change is [valkey-io/valkey-doc#519](https://github.com/valkey-io/valkey-doc/pull/519).

### What

- Add a `## Reply` section to every command doc: `FT.CREATE`, `FT.DROPINDEX`, `FT._LIST`, `FT.INFO`, `FT.SEARCH`, `FT.AGGREGATE`, `FT.CURSOR` and `FT.HYBRID`. The sections follow #518's format: RESP3 type names as plain words, and `OK` written as just the value. Each section sits before the Examples and Notes sections.
- `FT.AGGREGATE`: the Result section said the first element of the reply has "no particular meaning". The server has always sent the number of records in the reply there, so the doc now says that.

Each Reply section was checked against the reply code in `src/commands/` (`ft_search.cc`, `ft_aggregate_exec.cc`, `ft_cursor.cc` and `ft_hybrid.cc`). The checks covered the `FT.SEARCH` KNN count cap, the `WITHSCORES` / `WITHSORTKEYS` element order, the sort-key prefix and Null behavior below and above `search.emulate-release` 1.3.0, and the `WITHCURSOR` reply shape of each command.

This is a docs-only change.

