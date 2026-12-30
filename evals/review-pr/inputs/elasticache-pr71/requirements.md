# Requirements (from the PR title and body)

Title: Stop trusting a config that has gone too long unconfirmed

## PR body (verbatim)

Third of three PRs implementing periodic config refresh from the LLD. Based on `main`, which has #21 and PR2.

## The staleness window

`ConfigPolicy.staleness_duration` (one hour, positive int, no `None`) bounds how long a config stays trusted while refreshes fail. Confirmation restarts the window, and three things count: a config the server sends, an empty "unchanged" reply, and a new connection resolving its own config — so `_config_confirmed` is called from `_replace_config` and from the null-reply branch, which returns before `_replace_config` is reached.

Past the window, `_refresh_once` stops asking and calls `ConnectionManager.drop_connection()`. Closing notifies the manager exactly as a fault does, so the connection takes the ordinary reconnect path, and bringing a connection up resolves a config — which is what makes the drop a repair rather than an interruption.

The check sits **before** the send, not on the failure path, so it fires whatever stopped confirmation: failing refreshes, or ticks that found no connection during an outage.

`request()` is untouched. A stale config becomes "no connector," which the existing code already handles, so `fallback_duration` applies through its own path: `0` raises `PhotonCacheUnavailable`, the default passes through while reconnects retry. No new gate on the request path.

## Immediate degradation

Two failures can never fix themselves, so they alarm at `ERROR` on the first occurrence instead of only after an hour of silence. They still ride the window rather than dropping the connection early — nothing is gained by failing faster.

`PhotonConfigInvalid` — `parse_config_response` inspects `RespError.code` for `CONFIG_INVALID` before flattening it into a message, so a rejected override is finally distinguishable from a transient failure.

`PhotonConfigUnevaluable` — **`compile_predicates` reverses its contract.** It previously dropped an entry it couldn't compile and kept the rest; it now raises, because caching by the entries that happened to compile routes a different set of requests than the proxy resolved. This is customer-visible: `photon.client()` raises on a config this client can't fully evaluate rather than starting with reduced caching. Per path — bring-up propagates and the client doesn't start, reconnect propagates so the connector is closed and retried, a refresh tick alarms and keeps the last good config.

## Testing

346 passing. `session.py`, `config_policy.py`, `protocol.py` and `exceptions.py` at 100%.
