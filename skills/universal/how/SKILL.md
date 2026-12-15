---
name: how
description: "Use for \"how does X work\", code walkthroughs before changing something, and placement / ownership / layering questions (\"where should this live\", \"which package owns this\", \"is this the right layer\"). Explains subsystem architecture, runtime flow, onboarding mental models. Use why for motivation."
---

# How

Explore the codebase to answer "how does X work?" questions.

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

Spawn one read-only `explore` agent at its catalog model and effort. It explores and explains in one pass. Give it the user's question and this brief, which replaces the agent's default survey report:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. Use these sections and drop any that do not apply: Overview, Key Concepts, How It Works, Where Things Live, Gotchas. Name real files and functions. Use prose, not pseudocode, and say which questions you could not answer.

## 2. Present

Present the agent's output. Light edits for clarity or context from the conversation are fine. Do not substantially rewrite it.

## Visuals (on request only)

Add a diagram only when the user asks for a diagram, visual, picture, or drawing. Otherwise write no files. When asked, write a JSON spec with a few boxes, short labels, and labeled arrows, then run `node ../_shared/svg-diagram.mjs <spec.json> <out.svg>`. The path is relative to this skill's directory, and the script's header documents the spec. It lays every box out on a grid at one size, so the diagram lines up. Do not hand-write SVG. Put both files in a new directory from `mktemp -d`, then open the SVG with `open -a "Google Chrome" <file>`. Do not use Mermaid.
