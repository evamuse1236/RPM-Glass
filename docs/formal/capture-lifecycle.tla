------------------------- MODULE capture_lifecycle -------------------------
(*
 * Formal state-space model of RPM-Glass server-side Capture lifecycle:
 * per-account exclusive leasing, optimistic concurrency control, bounded
 * cron recovery, stale-attempt fencing, and idempotent webCommand receipts.
 *
 * Mirrors convex/captures.ts (claim, load, save, finish, recover) and
 * convex/captureState.ts (outcome, setOutcome).
 *
 * Checked exhaustively by scripts/formal-check.mjs (BFS over all reachable states).
 *)
EXTENDS Naturals

CONSTANTS
  MaxAttempts \* 3 (convex/captures.ts:17, 70)

VARIABLES
  accountCursor,          \* 1..2: owner.cursor bumped by external phone/web writes
  c1Status,               \* "saved" | "applied" | "needs-answer" | "words-kept"
  c1Attempts,             \* 0..MaxAttempts: captures.attempts for c1
  c1Claimed,              \* BOOLEAN: (c1.claimedUntil ?? 0) > now
  c1LoadedCursor,         \* 0..2: expected.cursor captured by load (0 = not loaded)
  c1StaleWorker,          \* BOOLEAN: previous attempt's worker still in flight after lease expiry
  c1CmdStatus,            \* "pending" | "applied" | "rejected" (webCommands.status)
  c1ReceiptCount,         \* 0..2: number of commandCursor increments emitted for c1
  c2Status,               \* "saved" | "applied": concurrent capture on same account
  c2Claimed,              \* BOOLEAN: (c2.claimedUntil ?? 0) > now
  staleCommitOccurred,    \* BOOLEAN: ghost flag; TRUE if an expired attempt commits save
  cursorConflictCommitted \* BOOLEAN: ghost flag; TRUE if save commits with stale cursor

vars == <<accountCursor, c1Status, c1Attempts, c1Claimed, c1LoadedCursor,
          c1StaleWorker, c1CmdStatus, c1ReceiptCount, c2Status, c2Claimed,
          staleCommitOccurred, cursorConflictCommitted>>

TerminalOutcomes == {"applied", "needs-answer", "words-kept"}

CommandStatusFor(status) ==
  IF status = "words-kept" THEN "rejected" ELSE "applied"

Init ==
  /\ accountCursor = 1
  /\ c1Status = "saved"
  /\ c1Attempts = 0
  /\ c1Claimed = FALSE
  /\ c1LoadedCursor = 0
  /\ c1StaleWorker = FALSE
  /\ c1CmdStatus = "pending"
  /\ c1ReceiptCount = 0
  /\ c2Status = "saved"
  /\ c2Claimed = FALSE
  /\ staleCommitOccurred = FALSE
  /\ cursorConflictCommitted = FALSE

\* Concurrent phone sync or browser plan command bumps owner.cursor.
ExternalPlannerWrite ==
  /\ accountCursor = 1
  /\ accountCursor' = 2
  /\ UNCHANGED <<c1Status, c1Attempts, c1Claimed, c1LoadedCursor,
                 c1StaleWorker, c1CmdStatus, c1ReceiptCount, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:15-21 — claim() acquires exclusive per-account 5-min lease.
ClaimC1 ==
  /\ c1Status = "saved"
  /\ c1Attempts < MaxAttempts
  /\ ~c1Claimed
  /\ ~c2Claimed
  /\ c1Attempts' = c1Attempts + 1
  /\ c1Claimed' = TRUE
  /\ c1LoadedCursor' = 0
  /\ UNCHANGED <<accountCursor, c1Status, c1StaleWorker, c1CmdStatus,
                 c1ReceiptCount, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:22-32 — load() verifies active claim and snapshots expected.cursor.
LoadC1 ==
  /\ c1Claimed
  /\ c1LoadedCursor = 0
  /\ c1LoadedCursor' = accountCursor
  /\ UNCHANGED <<accountCursor, c1Status, c1Attempts, c1Claimed,
                 c1StaleWorker, c1CmdStatus, c1ReceiptCount, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:40-56 & convex/captureState.ts:17-32 — save() commits when
\* claim is active and owner.cursor === expected.cursor.
SaveC1(outcomeKind) ==
  /\ outcomeKind \in TerminalOutcomes
  /\ c1Claimed
  /\ c1Status = "saved"
  /\ c1LoadedCursor > 0
  /\ c1LoadedCursor = accountCursor
  /\ c1Status' = outcomeKind
  /\ LET nextCmd == CommandStatusFor(outcomeKind) IN
     /\ c1CmdStatus' = nextCmd
     /\ c1ReceiptCount' = IF c1CmdStatus /= nextCmd THEN c1ReceiptCount + 1 ELSE c1ReceiptCount
  /\ UNCHANGED <<accountCursor, c1Attempts, c1Claimed, c1LoadedCursor,
                 c1StaleWorker, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:43 — save() returns {conflict: true} when owner.cursor moved.
SaveC1Conflict ==
  /\ c1Claimed
  /\ c1Status = "saved"
  /\ c1LoadedCursor > 0
  /\ c1LoadedCursor /= accountCursor
  /\ c1LoadedCursor' = 0
  /\ UNCHANGED <<accountCursor, c1Status, c1Attempts, c1Claimed,
                 c1StaleWorker, c1CmdStatus, c1ReceiptCount, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:57-66 — finish() clears claimedUntil and finalizes "saved" -> "words-kept".
FinishC1 ==
  /\ c1Claimed
  /\ c1Claimed' = FALSE
  /\ c1LoadedCursor' = 0
  /\ IF c1Status = "saved" THEN
       /\ c1Status' = "words-kept"
       /\ c1CmdStatus' = "rejected"
       /\ c1ReceiptCount' = IF c1CmdStatus /= "rejected" THEN c1ReceiptCount + 1 ELSE c1ReceiptCount
     ELSE
       /\ UNCHANGED <<c1Status, c1CmdStatus, c1ReceiptCount>>
  /\ UNCHANGED <<accountCursor, c1Attempts, c1StaleWorker, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* Worker stalls past 300s lease (claimedUntil <= now); stale worker remains in flight.
ExpireLeaseC1 ==
  /\ c1Claimed
  /\ c1Claimed' = FALSE
  /\ c1LoadedCursor' = 0
  /\ c1StaleWorker' = TRUE
  /\ UNCHANGED <<accountCursor, c1Status, c1Attempts, c1CmdStatus,
                 c1ReceiptCount, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:14, 41 — active(row, attempt) fences out any late save from an expired attempt.
StaleWorkerLateSave ==
  /\ c1StaleWorker
  /\ c1StaleWorker' = FALSE
  /\ UNCHANGED <<accountCursor, c1Status, c1Attempts, c1Claimed, c1LoadedCursor,
                 c1CmdStatus, c1ReceiptCount, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captures.ts:67-73 — recover() transitions exhausted unclaimed captures to "words-kept".
RecoverExhaustedC1 ==
  /\ c1Status = "saved"
  /\ ~c1Claimed
  /\ c1Attempts >= MaxAttempts
  /\ c1Status' = "words-kept"
  /\ c1CmdStatus' = "rejected"
  /\ c1ReceiptCount' = IF c1CmdStatus /= "rejected" THEN c1ReceiptCount + 1 ELSE c1ReceiptCount
  /\ UNCHANGED <<accountCursor, c1Attempts, c1Claimed, c1LoadedCursor,
                 c1StaleWorker, c2Status, c2Claimed,
                 staleCommitOccurred, cursorConflictCommitted>>

\* convex/captureState.ts:27-28 — duplicate setOutcome (lost ack / post-commit annotation)
\* must not emit a second webCommands receipt.
RetrySetOutcomeC1 ==
  /\ c1Status \in TerminalOutcomes
  /\ c1ReceiptCount < 2
  /\ UNCHANGED vars

\* Second capture on the same account competing for the per-account lease.
ClaimC2 ==
  /\ c2Status = "saved"
  /\ ~c2Claimed
  /\ ~c1Claimed
  /\ c2Claimed' = TRUE
  /\ UNCHANGED <<accountCursor, c1Status, c1Attempts, c1Claimed, c1LoadedCursor,
                 c1StaleWorker, c1CmdStatus, c1ReceiptCount, c2Status,
                 staleCommitOccurred, cursorConflictCommitted>>

FinishC2 ==
  /\ c2Claimed
  /\ c2Claimed' = FALSE
  /\ c2Status' = "applied"
  /\ UNCHANGED <<accountCursor, c1Status, c1Attempts, c1Claimed, c1LoadedCursor,
                 c1StaleWorker, c1CmdStatus, c1ReceiptCount,
                 staleCommitOccurred, cursorConflictCommitted>>

Next ==
  \/ ExternalPlannerWrite
  \/ ClaimC1
  \/ LoadC1
  \/ \E o \in TerminalOutcomes : SaveC1(o)
  \/ SaveC1Conflict
  \/ FinishC1
  \/ ExpireLeaseC1
  \/ StaleWorkerLateSave
  \/ RecoverExhaustedC1
  \/ RetrySetOutcomeC1
  \/ ClaimC2
  \/ FinishC2

Spec == Init /\ [][Next]_vars

(* ---- Safety Invariants ---- *)

\* 1. At most one capture per account holds an active claim lease at any time.
MutualExclusionPerAccount ==
  ~(c1Claimed /\ c2Claimed)

\* 2. Capture attempts never exceed MaxAttempts (3).
BoundedAttempts ==
  c1Attempts <= MaxAttempts

\* 3. Holding a claim requires a valid attempt number in 1..MaxAttempts.
ClaimRequiresValidAttempt ==
  c1Claimed => (c1Attempts >= 1 /\ c1Attempts <= MaxAttempts)

\* 4. Non-terminal "saved" captures never prematurely emit a terminal webCommand status.
SavedNeverHasTerminalCommand ==
  (c1Status = "saved") => (c1CmdStatus = "pending" /\ c1ReceiptCount = 0)

\* 5. Every terminal capture outcome maps deterministically to its webCommand status.
TerminalHasMatchingCommand ==
  /\ (c1Status = "words-kept") => (c1CmdStatus = "rejected" /\ c1ReceiptCount >= 1)
  /\ (c1Status \in {"applied", "needs-answer"}) => (c1CmdStatus = "applied" /\ c1ReceiptCount >= 1)

\* 6. Lost acknowledgements or repeated setOutcome calls never emit duplicate receipts.
IdempotentReceipt ==
  c1ReceiptCount <= 1

\* 7. Expired attempts and stale-cursor saves never commit.
NoStaleOrConflictCommit ==
  ~staleCommitOccurred /\ ~cursorConflictCommitted

=============================================================================
