# Formal Model: Server-Side Capture Lifecycle

This folder holds a TLA+ specification (`docs/formal/capture-lifecycle.tla`) and a zero-dependency exhaustive BFS state-space model checker (`scripts/formal-check.mjs`) for RPM-Glass's server-side Capture lifecycle (`convex/captures.ts` and `convex/captureState.ts`).

## Why model-check the capture lifecycle?

Server-side Capture coordinates multiple asynchronous actors over one account's planner state:
1. **Per-account exclusive leasing (`claim`)**: Two captures for the same account must never run concurrently against the same `captureState` and `plannerRecords`.
2. **Stale-attempt fencing (`active`)**: If a worker stalls past its 5-minute lease (`claimedUntil`) and cron `recover` schedules a retry, the expired worker's late `save` or `finish` must not overwrite newer state.
3. **Optimistic concurrency control (`save`)**: If a phone sync or browser `plan` command advances `owner.cursor` while the model is running, `save` must return `{conflict: true}` rather than clobbering concurrent edits.
4. **Idempotent command receipts (`setOutcome`)**: A lost acknowledgement or post-commit annotation must not bump `commandCursor` or emit a duplicate receipt on `webCommands`.
5. **Bounded recovery (`recover`)**: Unclaimed `"saved"` captures retry at most 3 times before settling to `"words-kept"` (`webCommands.status = "rejected"`).

Unit and cloud tests check specific paths; the model checker explores **every reachable interleaving** of concurrent captures, external planner writes, lease expiries, stale worker saves, cron recovery, and duplicate `setOutcome` calls.

## Running the checker

```bash
node scripts/formal-check.mjs
node --test scripts/formal-check.test.mjs
```

`scripts/formal-check.mjs` also verifies that `convex/captures.ts` and `convex/captureState.ts` still contain every implementation guard assumed by the model.

## Verified Safety Invariants

| Invariant | Meaning | Code anchor |
|---|---|---|
| `MutualExclusionPerAccount` | At most one capture per account holds an active claim lease at any time | `convex/captures.ts` `claim` (`accountRows.some(...)`) |
| `BoundedAttempts` | A capture never exceeds 3 attempts | `convex/captures.ts` `claim` & `recover` (`row.attempts >= 3`) |
| `ClaimRequiresValidAttempt` | Any active claim has `attempts` in `1..3` | `convex/captures.ts` `claim` (`attempts: row.attempts + 1`) |
| `SavedNeverHasTerminalCommand` | A non-terminal `"saved"` capture never prematurely writes a terminal `webCommands` receipt | `convex/captureState.ts` `setOutcome` (`if (!final) return`) |
| `TerminalHasMatchingCommand` | `"words-kept"` maps to `webCommands.status = "rejected"`; `"applied"` / `"needs-answer"` map to `"applied"` | `convex/captureState.ts` `setOutcome` |
| `IdempotentReceipt` | Duplicate `setOutcome` calls for the same terminal outcome emit at most one `commandCursor` receipt | `convex/captureState.ts` `setOutcome` (`command.status === status && ...`) |
| `NoStaleOrConflictCommit` | Neither an expired attempt nor a stale `expected.cursor` can commit `save` | `convex/captures.ts` `active()` & `owner.cursor !== expected.cursor` |

## Statechart

```mermaid
stateDiagram-v2
    [*] --> SavedUnclaimed : web capture inserted (attempts=0, cmd=pending)

    state SavedUnclaimed {
        [*] --> ReadyToClaim : attempts < 3 & no other capture claimed
        [*] --> Exhausted : attempts >= 3
    }

    SavedUnclaimed --> ClaimedUnloaded : ClaimC1 [attempts++, claimedUntil=now+300s]
    SavedUnclaimed --> WordsKept : RecoverExhaustedC1 [attempts >= 3, cmd=rejected]

    state ClaimedActive {
        ClaimedUnloaded --> ClaimedLoaded : LoadC1 [snapshot expected.cursor]
        ClaimedLoaded --> ClaimedUnloaded : SaveC1Conflict [owner.cursor != expected.cursor]
    }

    ClaimedUnloaded --> SavedUnclaimed : ExpireLeaseC1 [lease expires, stale worker fenced by active()]
    ClaimedLoaded --> SavedUnclaimed : ExpireLeaseC1 [lease expires, stale worker fenced by active()]
    ClaimedUnloaded --> WordsKept : FinishC1 [error before commit, cmd=rejected]
    ClaimedLoaded --> WordsKept : FinishC1 [error before commit, cmd=rejected]

    ClaimedLoaded --> Applied : SaveC1(applied) [cursor matches, cmd=applied]
    ClaimedLoaded --> NeedsAnswer : SaveC1(needs-answer) [cursor matches, cmd=applied]
    ClaimedLoaded --> WordsKept : SaveC1(words-kept) [cursor matches, cmd=rejected]

    Applied --> Applied : FinishC1 / RetrySetOutcomeC1 [idempotent, no extra receipt]
    NeedsAnswer --> NeedsAnswer : FinishC1 / RetrySetOutcomeC1 [idempotent, no extra receipt]
    WordsKept --> WordsKept : FinishC1 / RetrySetOutcomeC1 [idempotent, no extra receipt]
```
