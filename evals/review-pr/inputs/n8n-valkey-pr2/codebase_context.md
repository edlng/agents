# Codebase context

Base branch `main` holds only governance files (CONTRIBUTING, GOVERNANCE, LICENSE, MAINTAINERS, README). All code is new in this PR, so conventions come from the PR's own code. The full PR head checkout (18339e50) is in this workspace; read files there directly.

- Language/runtime: TypeScript, Node, npm. n8n community node package (`n8n-nodes-valkey-vector-store`), built with `@n8n/node-cli`; jest + ts-jest; eslint 9; prettier; husky + commitlint.
- Dependencies: `@langchain/valkey` (vendored tgz at vendor/), `@valkey/valkey-glide` (GlideClient / GlideClusterClient), `@n8n/ai-utilities` (VectorStoreValkeyBase / host vector-store factory), `n8n-workflow`.
- Layout: `credentials/ValkeyApi.credentials.ts`; `nodes/ValkeyVectorStore/ValkeyVectorStore.node.ts` (entry); `nodes/ValkeyVectorStore/shared/*`:
  client.ts (connect, cluster detection via INFO), config.ts (param readers: readStoreConfig, readDeclaredFields, readInsertConfig, readUpdateConfig, readFilterRows, booleanFlag, assertValidAttributePart), indexSchema.ts (FT.INFO normalization, readIndexInfo, assertCompatible, JSON index definition), insert.ts (insertBatch, InsertState, validateDocumentMetadata), clearIndex.ts (SCAN+UNLINK by prefix, drop index), filteredStore.ts (N8nValkeyVectorStore extends langchain ValkeyVectorStore), filters.ts, jsonWrite.ts / jsonSearch.ts (JSON storage path), retrieve.ts, errors.ts (ValkeyUserError + codes), descriptions.ts (n8n UI parameter definitions).
- Patterns: param reading via an injected `ParamReader`; user-facing errors as `ValkeyUserError` with a code; dependency injection for testability (`InsertDeps`, `ClientFactory`, `FtInfoFn`); readIndexInfo distinguishes "index missing" from other FT.INFO errors.
- Tests: test/*.test.ts unit tests with fixtures (test/fixtures/ftInfo.ts); test/integration against a real Valkey; test/e2e against n8n + Ollama.
- Tooling: .github/workflows (ci, e2e, security, lint-commits, lint-pr-title), dependabot.yml, .husky/pre-commit and commit-msg.
- Host framework: n8n. The node extends the `@n8n/ai-utilities` vector store base (modes: Insert, Get Many, Retrieve, Retrieve as Tool, Update). How n8n invokes the node (per run, per batch, per loop iteration, per tool call) and what types parameters arrive with are not documented here; check them in the installed packages under node_modules if present, or with the Context7 MCP tools.
- Server: Valkey with valkey-search (CI uses valkey/valkey-bundle). Client: valkey-glide.
