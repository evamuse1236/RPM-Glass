import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCodeAlignment, checkModel, INVARIANTS } from './formal-check.mjs';

test('convex/captures.ts and convex/captureState.ts match every guard assumed by docs/formal/capture-lifecycle.tla', () => {
  assert.deepEqual(checkCodeAlignment(), []);
});

test('all capture lifecycle safety invariants hold across every reachable state', () => {
  const result = checkModel();
  assert.equal(result.ok, true, `unexpected violation: ${JSON.stringify(result.violation)}`);
  assert.ok(result.statesExplored > 50, `expected non-trivial state space, got ${result.statesExplored}`);
  assert.equal(result.invariantsChecked.length, INVARIANTS.length);
});

test('omitting the per-account active-claim check produces a shortest counterexample for MutualExclusionPerAccount', () => {
  const result = checkModel({ skipAccountExclusion: true });
  assert.equal(result.ok, false);
  assert.equal(result.violation.invariant, 'MutualExclusionPerAccount');
  const actions = result.violation.trace.map((step) => step.action);
  assert.ok(actions.includes('ClaimC1') && actions.includes('ClaimC2'), `expected both claims in trace: ${actions.join(' -> ')}`);
});

test('omitting the active(row, attempt) fence in save() allows an expired worker to commit and violates NoStaleOrConflictCommit', () => {
  const result = checkModel({ skipStaleAttemptGuard: true });
  assert.equal(result.ok, false);
  assert.equal(result.violation.invariant, 'NoStaleOrConflictCommit');
  const actions = result.violation.trace.map((step) => step.action);
  assert.ok(actions.includes('ExpireLeaseC1'), `expected ExpireLeaseC1 in trace: ${actions.join(' -> ')}`);
  assert.equal(actions.at(-1), 'StaleWorkerLateSave');
});

test('omitting the duplicate-receipt guard in setOutcome() violates IdempotentReceipt on lost-ack retry', () => {
  const result = checkModel({ skipReceiptDedup: true });
  assert.equal(result.ok, false);
  assert.equal(result.violation.invariant, 'IdempotentReceipt');
  assert.equal(result.violation.trace.at(-1).action, 'RetrySetOutcomeC1');
});

test('omitting the optimistic cursor check in save() allows a stale-cursor commit and violates NoStaleOrConflictCommit', () => {
  const result = checkModel({ skipCursorOccCheck: true });
  assert.equal(result.ok, false);
  assert.equal(result.violation.invariant, 'NoStaleOrConflictCommit');
  const actions = result.violation.trace.map((step) => step.action);
  assert.ok(actions.includes('ExternalPlannerWrite'), `expected ExternalPlannerWrite in trace: ${actions.join(' -> ')}`);
  assert.match(actions.at(-1), /^SaveC1\(/);
});
