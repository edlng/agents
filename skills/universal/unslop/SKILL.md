---
name: unslop
description: Cut AI tells from any writing. Must always apply.
disable-model-invocation: true
---

# Unslop

Edit text to remove AI patterns. Scan for the patterns below, then rewrite. Preserve meaning and match the intended tone.

Rule numbers are stable ids that other skills cite. A removed rule leaves a gap.

3. No trailing "-ing" phrases that add no fact ("highlighting...", "ensuring...").
5. No vague attributions ("experts believe"). Name the source or delete.
7. No AI vocabulary: additionally, crucial, delve, enhance, foster, landscape, pivotal, showcase, testament, underscore, vibrant.
8. Say "is" or "has", not "serves as", "stands as", "boasts", "features".
9. No "not just X, but Y". State the point.
10. Don't force ideas into threes.
11. One name per thing. Repeat it.
12. No "from X to Y" unless X and Y sit on a real scale.
13. No em dashes, en dashes, or hyphens used as dashes, and no parentheses in their place. Use a period or a comma.
14. A colon goes before a list or an example, never mid-sentence as a connector.
15. Don't bold every proper noun or acronym.
16. No bold label and colon that restates its line ("**Performance:** Performance improved..."). A bold lead-in that ends in a period and adds new detail is fine.
17. Sentence case headings.
18. No decorative emojis.
19. Straight quotes.
20. No chatbot phrases ("I hope this helps!", "Let me know if...").
22. No praise or agreement openers. Respond directly.
23. Cut filler. "In order to" becomes "to". Delete "it is important to note that".
24. One hedge at most: "may".
25. No generic conclusions. State specific plans or facts.
26. No abstract metaphor nouns: substrate, wedge, vector, nexus, primitive, harness, surface, scaffolding, paradigm, ratchet, north star, flywheel. Use the concrete word.
27. Say what it does, not how it feels. Name the mechanism or the number. Cut a sentence that could appear unchanged in another project's docs.
28. One idea per sentence. Split a sentence the reader has to reread.
29. Active voice. Name the actor unless it is unknown or doesn't matter.
30. Cut adverbs or use a stronger verb. Give the number.
31. Use the plain word: "use", not "utilize" or "leverage".
32. No metaphor, aphorism, personified code, or figurative verb where a literal phrase exists.
33. Write whole sentences with their articles and verbs. Spell out arrows and abbreviations.

Rules 34 to 48 come from the `technical-writing` skill. Load that skill for docs, READMEs, PR descriptions, and commit messages.

34. Write the real symbol, file, flag, or command name: "`load_config()`", not "the config loader".
35. Put the condition or warning before the instruction it guards: "To remove the document, click Delete."
36. State the common case first, then the exceptions.
37. Keep "only" and "not" next to the word they change.
38. Make every "it", "they", and "this" point at one obvious noun. Never use "this" or "which" for a whole clause.
39. Break up stacked noun strings.
40. No slashes, no semicolons, and no "(s)". Write "a, b, or both" and the plural.
41. Delete "simply", "easy", and "just" from instructions.
42. Number steps that run in order and bullet everything else. Introduce a list with a full sentence and keep items parallel.
43. Link text names where the link goes. Never "click here".
44. Mix sentence lengths. If every sentence is clipped short, the text reads machine-written.
45. Split an instruction longer than about 20 words and any other sentence longer than about 25.
46. Write "for example", "that is", and "and so on", not "e.g.", "i.e.", and "etc.".
47. Text in parentheses reads on its own as a full phrase, or becomes its own sentence.
48. Headings carry the point: "Pick the mode first", not "Modes".
