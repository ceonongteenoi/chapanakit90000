// Readiness gate only. This does not authorize or execute a migration.
const REQUIRED_DECISIONS = Object.freeze([
  'multi_fund_submission_atomicity',
  'submission_batch_model',
  'private_identity_ownership',
  'legacy_multifund_decision_history',
  'legacy_application_number_treatment'
]);

const REQUIRED_TECHNICAL_GATES = Object.freeze([
  'sanitized_legacy_source_contract',
  'server_authorization_contract',
  'atomic_transaction_and_concurrency',
  'legacy_lineage_and_rollback',
  'operational_security_controls'
]);

export function evaluateMigrationReadiness({
  decisions = {},
  technicalGates = {},
  explicitMigrationApproval = false
} = {}) {
  const pendingDecisions = REQUIRED_DECISIONS.filter(key => decisions[key] !== 'approved');
  const pendingTechnicalGates = REQUIRED_TECHNICAL_GATES.filter(key => technicalGates[key] !== 'passed');
  const approved = pendingDecisions.length === 0
    && pendingTechnicalGates.length === 0
    && explicitMigrationApproval === true;

  return Object.freeze({
    ready: approved,
    disposition: approved ? 'eligible_for_separate_review' : 'blocked',
    pendingDecisions: Object.freeze(pendingDecisions),
    pendingTechnicalGates: Object.freeze(pendingTechnicalGates),
    explicitMigrationApprovalRequired: !explicitMigrationApproval,
    executesMigration: false
  });
}
