import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMigrationReadiness } from './v10071-readiness-gate.mjs';

test('default state is blocked and lists all unresolved decisions and technical gates', () => {
  const result = evaluateMigrationReadiness();
  assert.equal(result.ready, false);
  assert.equal(result.disposition, 'blocked');
  assert.equal(result.pendingDecisions.length, 5);
  assert.equal(result.pendingTechnicalGates.length, 5);
  assert.equal(result.explicitMigrationApprovalRequired, true);
  assert.equal(result.executesMigration, false);
});

test('all business decisions alone are insufficient without technical gates', () => {
  const decisions = Object.fromEntries([
    'multi_fund_submission_atomicity',
    'submission_batch_model',
    'private_identity_ownership',
    'legacy_multifund_decision_history',
    'legacy_application_number_treatment'
  ].map(key => [key, 'approved']));
  const result = evaluateMigrationReadiness({ decisions });
  assert.equal(result.ready, false);
  assert.equal(result.pendingDecisions.length, 0);
  assert.equal(result.pendingTechnicalGates.length, 5);
});

test('all technical gates alone are insufficient without business decisions', () => {
  const technicalGates = Object.fromEntries([
    'sanitized_legacy_source_contract',
    'server_authorization_contract',
    'atomic_transaction_and_concurrency',
    'legacy_lineage_and_rollback',
    'operational_security_controls'
  ].map(key => [key, 'passed']));
  const result = evaluateMigrationReadiness({ technicalGates });
  assert.equal(result.ready, false);
  assert.equal(result.pendingDecisions.length, 5);
  assert.equal(result.pendingTechnicalGates.length, 0);
});

test('all gates plus explicit approval only mark eligible for separate review', () => {
  const decisions = Object.fromEntries([
    'multi_fund_submission_atomicity',
    'submission_batch_model',
    'private_identity_ownership',
    'legacy_multifund_decision_history',
    'legacy_application_number_treatment'
  ].map(key => [key, 'approved']));
  const technicalGates = Object.fromEntries([
    'sanitized_legacy_source_contract',
    'server_authorization_contract',
    'atomic_transaction_and_concurrency',
    'legacy_lineage_and_rollback',
    'operational_security_controls'
  ].map(key => [key, 'passed']));
  const result = evaluateMigrationReadiness({
    decisions,
    technicalGates,
    explicitMigrationApproval: true
  });
  assert.equal(result.ready, true);
  assert.equal(result.disposition, 'eligible_for_separate_review');
  assert.equal(result.executesMigration, false);
});

test('explicit approval is never implied and this gate never executes a migration', () => {
  const result = evaluateMigrationReadiness({
    decisions: {},
    technicalGates: {},
    explicitMigrationApproval: true
  });
  assert.equal(result.explicitMigrationApprovalRequired, false);
  assert.equal(result.ready, false);
  assert.equal(result.executesMigration, false);
});
