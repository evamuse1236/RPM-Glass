// Exhaustive BFS state-space model checker for docs/formal/capture-lifecycle.tla.
// Verifies convex/captures.ts and convex/captureState.ts safety invariants across
// every reachable state with zero external dependencies.
//
//   node scripts/formal-check.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot } from './parts.mjs';

const MAX_ATTEMPTS = 3;
const TERMINAL_OUTCOMES = /** @type {const} */ (['applied', 'needs-answer', 'words-kept']);

/**
 * @typedef {{
 *   accountCursor: 1 | 2,
 *   c1Status: 'saved' | 'applied' | 'needs-answer' | 'words-kept',
 *   c1Attempts: 0 | 1 | 2 | 3,
 *   c1Claimed: boolean,
 *   c1LoadedCursor: 0 | 1 | 2,
 *   c1StaleWorker: boolean,
 *   c1CmdStatus: 'pending' | 'applied' | 'rejected',
 *   c1ReceiptCount: number,
 *   c2Status: 'saved' | 'applied',
 *   c2Claimed: boolean,
 *   staleCommitOccurred: boolean,
 *   cursorConflictCommitted: boolean,
 * }} CaptureState
 *
 * @typedef {{
 *   skipAccountExclusion?: boolean,
 *   skipStaleAttemptGuard?: boolean,
 *   skipReceiptDedup?: boolean,
 *   skipCursorOccCheck?: boolean,
 * }} FaultInjection
 */

const commandStatusFor = (status) => (status === 'words-kept' ? 'rejected' : 'applied');

/** @returns {CaptureState} */
export function initialState() {
  return {
    accountCursor: 1,
    c1Status: 'saved',
    c1Attempts: 0,
    c1Claimed: false,
    c1LoadedCursor: 0,
    c1StaleWorker: false,
    c1CmdStatus: 'pending',
    c1ReceiptCount: 0,
    c2Status: 'saved',
    c2Claimed: false,
    staleCommitOccurred: false,
    cursorConflictCommitted: false,
  };
}

/** @param {CaptureState} s */
function stateKey(s) {
  return [
    s.accountCursor,
    s.c1Status,
    s.c1Attempts,
    s.c1Claimed ? 1 : 0,
    s.c1LoadedCursor,
    s.c1StaleWorker ? 1 : 0,
    s.c1CmdStatus,
    s.c1ReceiptCount,
    s.c2Status,
    s.c2Claimed ? 1 : 0,
    s.staleCommitOccurred ? 1 : 0,
    s.cursorConflictCommitted ? 1 : 0,
  ].join('|');
}

/**
 * @param {CaptureState} s
 * @param {FaultInjection} faults
 * @returns {Array<{ action: string, next: CaptureState }>}
 */
function transitions(s, faults = {}) {
  /** @type {Array<{ action: string, next: CaptureState }>} */
  const out = [];

  if (s.accountCursor === 1) {
    out.push({ action: 'ExternalPlannerWrite', next: { ...s, accountCursor: 2 } });
  }

  if (s.c1Status === 'saved' && s.c1Attempts < MAX_ATTEMPTS && !s.c1Claimed && (faults.skipAccountExclusion || !s.c2Claimed)) {
    out.push({
      action: 'ClaimC1',
      next: {
        ...s,
        c1Attempts: /** @type {0 | 1 | 2 | 3} */ (s.c1Attempts + 1),
        c1Claimed: true,
        c1LoadedCursor: 0,
      },
    });
  }

  if (s.c1Claimed && s.c1LoadedCursor === 0) {
    out.push({
      action: 'LoadC1',
      next: {
        ...s,
        c1LoadedCursor: s.accountCursor,
      },
    });
  }

  if (s.c1Claimed && s.c1Status === 'saved' && s.c1LoadedCursor > 0) {
    const cursorMatches = s.c1LoadedCursor === s.accountCursor;
    if (cursorMatches || faults.skipCursorOccCheck) {
      for (const outcomeKind of TERMINAL_OUTCOMES) {
        const nextCmd = commandStatusFor(outcomeKind);
        out.push({
          action: `SaveC1(${outcomeKind})`,
          next: {
            ...s,
            c1Status: outcomeKind,
            c1CmdStatus: nextCmd,
            c1ReceiptCount: s.c1CmdStatus !== nextCmd ? s.c1ReceiptCount + 1 : s.c1ReceiptCount,
            cursorConflictCommitted: s.cursorConflictCommitted || !cursorMatches,
          },
        });
      }
    }
    if (!cursorMatches) {
      out.push({
        action: 'SaveC1Conflict',
        next: {
          ...s,
          c1LoadedCursor: 0,
        },
      });
    }
  }

  if (s.c1Claimed) {
    if (s.c1Status === 'saved') {
      out.push({
        action: 'FinishC1',
        next: {
          ...s,
          c1Claimed: false,
          c1LoadedCursor: 0,
          c1Status: 'words-kept',
          c1CmdStatus: 'rejected',
          c1ReceiptCount: s.c1CmdStatus !== 'rejected' ? s.c1ReceiptCount + 1 : s.c1ReceiptCount,
        },
      });
    } else {
      out.push({
        action: 'FinishC1',
        next: {
          ...s,
          c1Claimed: false,
          c1LoadedCursor: 0,
        },
      });
    }

    out.push({
      action: 'ExpireLeaseC1',
      next: {
        ...s,
        c1Claimed: false,
        c1LoadedCursor: 0,
        c1StaleWorker: true,
      },
    });
  }

  if (s.c1StaleWorker) {
    if (faults.skipStaleAttemptGuard) {
      out.push({
        action: 'StaleWorkerLateSave',
        next: {
          ...s,
          c1StaleWorker: false,
          staleCommitOccurred: true,
        },
      });
    } else {
      out.push({
        action: 'StaleWorkerLateSave',
        next: {
          ...s,
          c1StaleWorker: false,
        },
      });
    }
  }

  if (s.c1Status === 'saved' && !s.c1Claimed && s.c1Attempts >= MAX_ATTEMPTS) {
    out.push({
      action: 'RecoverExhaustedC1',
      next: {
        ...s,
        c1Status: 'words-kept',
        c1CmdStatus: 'rejected',
        c1ReceiptCount: s.c1CmdStatus !== 'rejected' ? s.c1ReceiptCount + 1 : s.c1ReceiptCount,
      },
    });
  }

  if (s.c1Status !== 'saved' && s.c1ReceiptCount < 2) {
    out.push({
      action: 'RetrySetOutcomeC1',
      next: faults.skipReceiptDedup ? { ...s, c1ReceiptCount: s.c1ReceiptCount + 1 } : { ...s },
    });
  }

  if (s.c2Status === 'saved' && !s.c2Claimed && (faults.skipAccountExclusion || !s.c1Claimed)) {
    out.push({
      action: 'ClaimC2',
      next: {
        ...s,
        c2Claimed: true,
      },
    });
  }

  if (s.c2Claimed) {
    out.push({
      action: 'FinishC2',
      next: {
        ...s,
        c2Claimed: false,
        c2Status: 'applied',
      },
    });
  }

  return out;
}

/** @type {Array<{ name: string, check: (s: CaptureState) => boolean }>} */
export const INVARIANTS = [
  {
    name: 'MutualExclusionPerAccount',
    check: (s) => !(s.c1Claimed && s.c2Claimed),
  },
  {
    name: 'BoundedAttempts',
    check: (s) => s.c1Attempts <= MAX_ATTEMPTS,
  },
  {
    name: 'ClaimRequiresValidAttempt',
    check: (s) => !s.c1Claimed || (s.c1Attempts >= 1 && s.c1Attempts <= MAX_ATTEMPTS),
  },
  {
    name: 'SavedNeverHasTerminalCommand',
    check: (s) => s.c1Status !== 'saved' || (s.c1CmdStatus === 'pending' && s.c1ReceiptCount === 0),
  },
  {
    name: 'TerminalHasMatchingCommand',
    check: (s) => {
      if (s.c1Status === 'words-kept') return s.c1CmdStatus === 'rejected' && s.c1ReceiptCount >= 1;
      if (s.c1Status === 'applied' || s.c1Status === 'needs-answer') return s.c1CmdStatus === 'applied' && s.c1ReceiptCount >= 1;
      return true;
    },
  },
  {
    name: 'IdempotentReceipt',
    check: (s) => s.c1ReceiptCount <= 1,
  },
  {
    name: 'NoStaleOrConflictCommit',
    check: (s) => !s.staleCommitOccurred && !s.cursorConflictCommitted,
  },
];

/**
 * Exhaustive BFS over all reachable states of the capture lifecycle model.
 * @param {FaultInjection} faults
 */
export function checkModel(faults = {}) {
  const start = initialState();
  const visited = new Map([[stateKey(start), { state: start, parent: null, action: 'Init' }]]);
  const queue = [start];
  let head = 0;
  let transitionCount = 0;

  const traceTo = (key) => {
    const steps = [];
    let current = key;
    while (current) {
      const node = visited.get(current);
      if (!node) break;
      steps.push({ action: node.action, state: node.state });
      current = node.parent;
    }
    return steps.reverse();
  };

  while (head < queue.length) {
    const state = queue[head++];
    const key = stateKey(state);

    for (const inv of INVARIANTS) {
      if (!inv.check(state)) {
        return {
          ok: false,
          statesExplored: visited.size,
          transitionsExplored: transitionCount,
          invariantsChecked: INVARIANTS.map((i) => i.name),
          violation: { invariant: inv.name, trace: traceTo(key) },
        };
      }
    }

    for (const { action, next } of transitions(state, faults)) {
      transitionCount += 1;
      const nextKey = stateKey(next);
      if (!visited.has(nextKey)) {
        visited.set(nextKey, { state: next, parent: key, action });
        queue.push(next);
      }
    }
  }

  return {
    ok: true,
    statesExplored: visited.size,
    transitionsExplored: transitionCount,
    invariantsChecked: INVARIANTS.map((i) => i.name),
    violation: null,
  };
}

/** Verifies that convex/captures.ts and convex/captureState.ts still match the modeled guards. */
export function checkCodeAlignment(
  capturesSource = readFileSync(path.join(repoRoot, 'convex/captures.ts'), 'utf8'),
  stateSource = readFileSync(path.join(repoRoot, 'convex/captureState.ts'), 'utf8'),
) {
  const requiredInCaptures = [
    { label: 'active(row, attempt) lease + attempt guard', pattern: /active\s*=\s*\([^)]*\)\s*=>\s*row\s*&&\s*row\.attempts\s*===\s*attempt\s*&&\s*\(row\.claimedUntil\s*\?\?\s*0\)\s*>\s*Date\.now\(\)/ },
    { label: '3-attempt bound in claim()', pattern: /row\.attempts\s*>=\s*3/ },
    { label: 'per-account exclusive lease check in claim()', pattern: /accountRows\.some\(other\s*=>\s*other\._id\s*!==\s*row\._id\s*&&\s*\(other\.claimedUntil\s*\?\?\s*0\)\s*>\s*Date\.now\(\)\)/ },
    { label: '5-minute claim lease duration', pattern: /claimedUntil:\s*Date\.now\(\)\s*\+\s*300000/ },
    { label: 'optimistic concurrency check in save()', pattern: /owner\.cursor\s*!==\s*expected\.cursor/ },
    { label: 'claim release in finish()', pattern: /claimedUntil:\s*undefined/ },
    { label: 'exhausted capture recovery to words-kept', pattern: /if\s*\(row\.attempts\s*>=\s*3\)\s*await\s+setOutcome\(ctx,\s*row,\s*\{\s*status:\s*"words-kept"/ },
  ];
  const requiredInState = [
    { label: 'non-final saved guard in setOutcome()', pattern: /const\s+final\s*=\s*result\.status\s*!==\s*"saved"/ },
    { label: 'words-kept to rejected command mapping', pattern: /result\.status\s*===\s*"words-kept"\s*\?\s*"rejected"/ },
    { label: 'idempotent receipt deduplication guard', pattern: /command\.status\s*===\s*status\s*&&\s*command\.message\s*===\s*message\s*&&\s*equal\(command\.inverse\s*\?\?\s*\[\],\s*row\.inverse\s*\?\?\s*\[\]\)/ },
  ];
  return [
    ...requiredInCaptures.filter(({ pattern }) => !pattern.test(capturesSource)).map(({ label }) => `convex/captures.ts: ${label}`),
    ...requiredInState.filter(({ pattern }) => !pattern.test(stateSource)).map(({ label }) => `convex/captureState.ts: ${label}`),
  ];
}

function main() {
  const drift = checkCodeAlignment();
  if (drift.length) {
    console.error(`formal-check: source drifted from docs/formal/capture-lifecycle.tla:\n  missing: ${drift.join('\n  missing: ')}`);
    process.exit(1);
  }
  const result = checkModel();
  if (!result.ok) {
    console.error(`formal-check: INVARIANT VIOLATED (${result.violation.invariant}) after ${result.statesExplored} states:`);
    for (const step of result.violation.trace) {
      console.error(`  -> ${step.action}: ${JSON.stringify(step.state)}`);
    }
    process.exit(1);
  }
  console.log(
    `formal-check: ok (${result.statesExplored} reachable states, ${result.transitionsExplored} transitions, ${result.invariantsChecked.length} invariants verified)`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
