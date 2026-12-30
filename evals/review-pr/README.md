# review-pr recall eval

This eval measures how many of a human reviewer's comments a review run finds. The case `n8n-valkey-pr2` holds the 42 inline comments on `valkey-io/n8n-valkey#2` at head commit `18339e50`.

## What is in the case

- `cases/n8n-valkey-pr2.json` has the PR, the nine review shards, and the 42 labels. Each label has the comment text, the files a matching finding may cite, and `match`: regex groups that must all match the finding's claim, evidence, and fix.
- `baselines/n8n-valkey-pr2/` has the findings from the old process (`old-process.json`, 27 findings) and the new process (`new-process.json`, 83 findings, plus one file per shard).
- `inputs/n8n-valkey-pr2/` has the requirements and codebase context that reviewers get.

## Input and output contract

A reviewer gets the PR head source plus `REVIEW/diff.patch`, `REVIEW/files.txt`, the requirements, the codebase context, and the two review skill files. It returns one JSON array. Each finding has the string fields `id`, `lens`, `file`, `line_range`, `severity` (`important`, `nit`, or `pre-existing`), `claim`, `evidence`, and `suggested_fix`.

`score.mjs` checks that output before it scores it. It rejects a missing field, an unknown severity, a `file` that is not in the PR, a malformed `line_range`, and a repeated `id`.

## Score a findings file

```bash
node evals/review-pr/score.mjs evals/review-pr/cases/n8n-valkey-pr2.json <findings> [--shard N] [--min-recall 0.5] [--max-schema-errors 0]
```

`<findings>` is a JSON array, or agent text that contains one. A label counts as found when a finding cites one of the label's files and every `match` group matches its text. The matcher reproduces a model grading of both baselines: exactly for the old run (10 of 42), and with one extra partial match for the new run (29 against 28 matched plus 3 partial). `test/review-pr-eval.test.mjs` pins both results.

## Run it through litmus

Litmus runs a reviewer agent on one shard with a chosen model, then scores its output with a validator that reads the answer key. The reviewer never sees the labels.

```bash
node evals/review-pr/build-fixtures.mjs n8n-valkey-pr2
make litmus-batch MANIFEST=review-pr BUDGET=9 BATCH_ARGS="--model haiku"
```

`build-fixtures.mjs` clones the PR head and writes `litmus/fixtures/review-n8n-valkey-pr2-*`, which git ignores. Litmus skips the replay test for these cases until the fixtures exist. The recall for each shard is in the validator reason in `litmus/results/<run>/cases/*.json`, next to the cost and token counts.

## Add a case

Copy the case file for another PR, replace the labels and shards, and tune each `match` until `score.mjs` agrees with a manual grading of at least one recorded run. Add a test like the calibration test for it.

## Measurements (2026-12-22)

Reviewers ran the loosened `code-reviewer` prompt on shards 1, 3, and 7, which hold 22 of the 42 labels. Costs are the `cost_usd` litmus records.

| Reviewer model | Labels found | Findings | Cost |
|---|---|---|---|
| Opus, one pass | 13 of 22 | 38 | $2.54 |
| Haiku, one pass (3 runs) | 9, 9, 10 of 22 | 34 to 38 | about $0.35 |
| Haiku, two passes merged | 12 of 22 | 72 | about $0.70 |
| Haiku, three passes merged | 13 of 22 | 108 | about $1.00 |
| Sonnet, one pass | 4 of 22 | 12 | $2.02 |
| Old `code-reviewer` prompt, Sonnet, shard 3 only | 1 of 6 | 3 | $0.60 |

Validators ran on a seeded set of 12 true and 8 fabricated false findings. Haiku, Sonnet, and Opus each rejected all 8 false findings and none of the true ones. Haiku cost $0.09 and Opus $0.69.

Read these numbers with care. Each cell is one or three runs on one PR, so a difference of two labels is within run-to-run spread. The fabricated false findings are easier to catch than the subtle false positives a reviewer produces. The old prompt's 1 of 6 comes from the instructions "correctness and security only" and "omit the finding" without diff evidence, which the loosened prompt removes.

## Second family and tiered validators (2026-12-23)

Scores below use `grade.mjs` with two votes, on all 42 labels of the n8n case. It counts a finding that raises a label's issue as a question, and a label is found only when both votes say match. Costs marked "est." come from list prices and token totals, since Codex does not split input from output.

| Finders | Found | Important | Cost |
|---|---|---|---|
| Large model plus probes, one pass per shard | 30 of 42 | 9 of 15 | about $7.60 (extrapolated) |
| Small model, two passes merged | 27 | 8 | $2.68 |
| Second family, mid tier (GPT-6.1 Terra), one pass | 23 | 10 | about $1 to $1.50 (est.) |
| Small model, two passes, plus the second family | 33 | 12 | about $4 (est.) |

Terra on the five other shards found the same range as on shard 3. On the four runtime-heavy shards (3, 4, 6, 7) it found 13 of 20 labels and 10 of 12 important ones, against about 12 for the large model with probes.

Validators on 41 findings (21 whose quotes or lines failed the model-free check, and 20 important ones), with the large model's verdicts as the reference. I read each of its four rejections and one rescue against the source, and all five held.

| Validator | Bogus findings rejected (4) | True findings wrongly rejected | Same verdict as the large model |
|---|---|---|---|
| Small model | 1 | 1 | 18 of 41 |
| Terra, original rubric | 3 | 0 | 19 |
| Terra, rubric with severity wording | 1 | 0 | 28 |
| Terra, rubric with the fixed severity wording | 3 | 0 | 29 |

The first severity wording said to downgrade a test gap that another test covers. That conflicted with the rule to reject findings that existing code covers, so the second wording says to reject them. Terra's verdicts matched across two repeats on 37 of 41 findings.

Cost: the large model validated 41 findings for $2.30, about $0.055 each. Terra took 97k to 127k tokens per group of 20 to 21. The small model validated all 246 findings for $0.75.

The checks and the plan in `review-pr` use these numbers. Each figure is one run on one PR.

## Second suite: reviews by allenss-amazon on valkey-io/valkey-search (2026-12-23)

Five cases (`cases/valkey-search-pr*.json`) hold 11 hand-picked comments from five PRs: #1746, #1717, #1395, #1656, and #1526. They are design, concurrency, scalability, convention, and documentation-accuracy comments. I skipped pure style preferences and bare questions. Each case pins the commit he reviewed, not the final head, because later commits fixed some of what he found. The label `match` lists are empty, so only `grade.mjs` scores them.

```bash
node evals/review-pr/build-fixtures.mjs valkey-search-pr1746   # one per case
make litmus-batch MANIFEST=review-valkey-search BUDGET=12 BATCH_ARGS="--model haiku"
```

The fixtures leave out `third_party` and files over 200 KB, which is about 8 to 10 MB each.

| Reviewer | Labels found (of 11) | Important (of 3) | Cost |
|---|---|---|---|
| Small model (Haiku), one pass | 4 | 2 | $0.51 (measured) |
| Second family, mid tier (Terra), one pass | 4 | 2 | about $0.5 to $0.9 (est.) |

Both found the "checks only the first digit" bug, the missing long-tag test, and the two scalability points on #1717. Both missed the three documentation-accuracy comments on #1656 and #1526, the project convention on #1395, and the writer-lock comment on #1717. The cheap models find general issues in a diff and miss claims that need a reference check against the code or the project's conventions.

The suite is small. A one-label difference between runs is within noise.

Opus with probes allowed found the same 4 of 11 labels for $5.87, and recorded a probe on 1 of 36 findings. Its documentation findings were also partial matches at best.

A second try changed the docs lens in `code-review-excellence` to "verify each checkable statement against the code or a running server". Haiku on #1656 and #1526 then wrote specific reply-shape findings, for example that a KNN reply puts the distance pair first. On #1656 it reached the same sentence as the reviewer's comment, but argued a different point (the count holds only without a cursor), so both labels graded as partial matches. On #1526 it filed one finding. The two runs cost $0.27 and used no probes. This is one run each, so the change is a lead, not a result.

Two more tries on the docs lens, each with Haiku on #1656 and #1526:

- Adding "run the documented command against a throwaway instance" made Haiku start `valkey-bundle`. It found that the released search module (1.2.1) predates the PR, so `WITHSCORES`, `WITHCURSOR`, and `FT.CURSOR` fail, and it reported the replies "could not be checked". Execution is not possible for a feature that no published image has yet.
- The lens now says to trace the code line by line when no image matches the commit. A rerun scored 0 of 5 labels with one partial.

Across the three variants of the lens, Haiku never matched a documentation label. It reached the right sentence in the best run and argued a different point. This gap is open. The cause may be the task itself: the comments often turn on a specific fact in a reply builder that a reviewer has to find by reading the right function, and a cheap model reading a 150-line diff doesn't go looking for it.

Terra (read-only, no probes) with the same lens on #1656 and #1526 scored 0 of 5 labels with 3 partial matches, all on #1526: it reached each of the three sentences the reviewer commented on (the index-level FILTER, SORTBY, and CONSISTENT), but each finding made a different technical point (match-all queries, `LIMIT 0`, cluster arms going stale). It filed 8 and 6 findings and used 122k and 149k tokens. On #1656 it got no partials.

## Second reviewer next to the original skill (2026-12-23)

The 11 `elasticache-pr*` cases hold 82 inline comments that the repository owner left after running the original `review-pr`, so they are the original skill's curated output. Each configuration below ran once per PR on the whole diff, with no probes.

| Reviewer | Comments matched | Findings |
|---|---|---|
| Haiku, loosened prompt | 14 of 82 | 105 |
| Terra, loosened prompt | 13 of 82 | 82 |
| Haiku and Terra together | 21 of 82 | about 187 |
| Terra, original `code-reviewer` prompt and frame | 5 of 82 | 22 |
| Terra, loosened prompt, then Terra as validator | 14 of 82 | about 94 |

The original prompt gave 0 findings on PR 212. Terra as its own validator rejected 1 finding of about 100 and downgraded 46, so a same-model validator removes almost nothing.

To see whether the extras are real, Opus judged the 15 Terra findings on PRs 212, 75, and 318 that no comment matched. It rated 3 valid and important, 7 valid but minor, and 4 invalid. Terra had marked 11 of the 15 important. `review-pr` runs a Terra pass next to its reviewers for this reason, and the validator sets severity for those findings itself.
