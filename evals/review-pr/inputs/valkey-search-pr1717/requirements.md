# Requirements (from the PR title and body)

Title: Drain index HugeFlatHashMaps from server cron

## PR body (verbatim)

Fixes #1688. Index-owned HugeFlatHashMaps (db_key_info_, index_key_info_, VectorBase's two key maps and the FLAT label map) only migrate on inserts and erases, so when ingestion stops mid-migration their old tables are never freed. Lookups never migrate, so read-only traffic does not help.

Server cron now drains them with no traffic and without visiting every schema or field. A schema queues a weak pointer in a global FIFO when one of its maps needs migration, and keeps its own queue of indexes that need it; requests come from the mutation paths, so RDB loads (which replay every key) and erase-triggered shrinks are covered too. Each tick serves only the front schema with the whole cron batch: db_key_info_ is main-thread only, so cron migrates it directly, and one low-priority task on the mutations pool migrates a single writer-side table inside the write phase, since searches read those tables without locks. A schema or index with work left requeues at the front, so old tables are freed one at a time.

NeedsMigration()/MigrateSome() are added to IndexBase with no-op defaults so the schema can drain any index without casting; VectorBase and VectorFlat override them, and hnswlib's BruteforceSearch gets the same pair because it owns the FLAT label map. IndexBase also carries an atomic "queued" flag so writers dedupe requests without taking the schema's queue mutex on every mutation.

Measured on a release build with a 1M-key FLAT index after ingestion stopped mid-migration: 203.4MB is reclaimed with no traffic vs 52.4MB on main (which leaves 5 tables behind). The tables are freed one by one over ~87s (65% within 22s), and each migration task holds the write phase for ~0.15ms on average.

test_huge_hash_map_migration covers FLAT and HNSW over HASH, FLAT over JSON, shrinking after deletes, and DEBUG RELOAD: backgrounds stay put with cron migration off and drain to zero once it is back on. This also fixes an uninitialized flag in FT._DEBUG SHOW_INFO that made the shrink test flaky under ASAN.

