# Requirements (from PR title and body)

Title: feat: add Valkey Vector Store node

## PR body (verbatim)
### Add Valkey Vector Store node
Adds an n8n community node that uses [Valkey](https://valkey.io/) with the ValkeySearch module as a vector store, built on [`@langchain/valkey`](https://github.com/valkey-io/langchainjs-valkey).

n8n's Redis Vector Store node does not work with Valkey, because it creates `TEXT` index fields, which ValkeySearch rejects with `Unknown argument 'TEXT'` ([n8n#21361](https://github.com/n8n-io/n8n/issues/21361)). This node stores documents without any `TEXT` field.

## Features

- **Credential:** host, port, ACL user, password, TLS and database number. **Test connection** runs `PING` with a timeout.
- **Metadata filtering:**
  - Top-level metadata fields can be indexed as `TAG` or `NUMERIC`.
  - Conditions are combined with AND and are checked against the index schema when the node runs.
  - In **Retrieve as Tool** mode, the filter comes only from the node configuration, so it can be used for tenant isolation.
- **Document IDs:**
  - An optional **ID Metadata Field** sets the document key.
  - Re-inserting a document with the same ID replaces the whole document.
  - **Update** creates the document if the ID does not exist, and rejects a document whose ID field names a different document.
- **Existing indexes:** Insert writes every `TAG` and `NUMERIC` field the index defines. Each declared field must exist in the index with the same type.
- **Delete Index and Documents:** deletes the documents under the prefixes the index was built with, then drops and recreates the index. The clear runs once per execution, across all batches.

## Extracted requirements
1. Built: an n8n community node "Valkey Vector Store" using Valkey + ValkeySearch via `@langchain/valkey`, plus a `ValkeyApi` credential.
2. Acceptance criteria (explicit):
   - AC1 Credential: host, port, ACL user, password, TLS, database number; Test connection runs PING with a timeout.
   - AC2 Never creates TEXT index fields (ValkeySearch rejects TEXT).
   - AC3 Top-level metadata fields indexable as TAG or NUMERIC.
   - AC4 Filter conditions combined with AND and checked against the index schema at run time.
   - AC5 In Retrieve as Tool mode the filter comes only from node configuration (usable for tenant isolation).
   - AC6 Optional ID Metadata Field sets the document key; re-insert with same ID replaces the whole document.
   - AC7 Update creates the document if the ID does not exist, and rejects a document whose ID field names a different document.
   - AC8 Existing indexes: Insert writes every TAG and NUMERIC field the index defines; each declared field must exist in the index with the same type.
   - AC9 Delete Index and Documents: deletes docs under the index's prefixes, drops and recreates the index; the clear runs once per execution across all batches.
3. Edge cases / constraints: n8n expression values (strings vs numbers vs booleans), batching, existing indexes created by other tools, HASH vs JSON storage, cluster vs standalone.
4. Implicit constraints: tenant isolation correctness (security), no data loss of other apps' keys, connection lifecycle (no leaks), CI/supply-chain hygiene, docs accuracy.
