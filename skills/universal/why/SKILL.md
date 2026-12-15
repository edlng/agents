---
name: why
description: "Use for 'why does X work this way', 'why we picked Y', design rationale, regressions, postmortems, or data-backed thresholds. Reads git and gh history first, then Pippin and the Amazon internal wiki when the trail is thin, and returns a cited read on decisions and tradeoffs. Use how for runtime behavior."
---

# Why

Answer from the record, not the code. Read the commits and PR discussions that introduced the target and each later change. Cite what the authors wrote, mark your own inferences as inferences, and say what the record does not answer.

If the target is vague, state your best reading from the conversation and proceed. The user can redirect.

1. Anchor on the code. Find the file, line range, and key symbols. Run `git blame -L <start>,<end> <file>` and `git log --follow -- <file>`, and trace back past the latest commit. The current shape is often many earlier decisions stacked up.
2. Read the PRs. Take PR numbers from merge commit subjects and read each with `gh pr view <number> --json title,body,comments,reviews,closingIssuesReferences`. Review threads often hold the answer to "why not X?".
3. Widen only when the trail is thin. Search Pippin design docs and their review comments with the Pippin MCP read tools (`pippin_search`, `pippin_get_artifact`, `pippin_get_artifact_comments`). Search the Amazon internal wiki with `InternalSearch` and read pages with `ReadInternalWebsites`. Check each page's last-edited date against the PR, since wiki pages drift. When the code looks defensive (retries, timeouts, limits, feature flags), search for the incident or ticket it came from.
4. Write the answer. Lead with the direct answer. Give every claim a tier and cite its source:
   - Direct: an author wrote the reason down. State it and cite it.
   - Supported: several indirect sources agree. Name each one.
   - Inferred: your reading of the context. Say "likely" and give the reasoning.
   - Unknown: the record is silent. Say so and name what you searched.

End with one line per source you checked, including the ones that returned nothing or that you skipped, with the reason. If the question leads into a change to this code, add a Preserve, Change, Avoid, and Risk list for planning it.
