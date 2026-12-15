const FUND_EVIDENCE = new Set([
  'single_fund_clear',
  'multi_fund_clear',
  'missing_fund',
  'unknown_fund',
  'conflicting_fund_evidence'
]);
const STATUS_EVIDENCE = new Set(['known_status', 'unknown_status']);
const DECISION_EVIDENCE = new Set(['clear_decision_history', 'ambiguous_decision_history']);

export function classifyLegacyEvidence(evidence = {}) {
  const fund = FUND_EVIDENCE.has(evidence.fund) ? evidence.fund : 'unknown_fund';
  const status = STATUS_EVIDENCE.has(evidence.status) ? evidence.status : 'unknown_status';
  const decision = DECISION_EVIDENCE.has(evidence.decision)
    ? evidence.decision
    : 'ambiguous_decision_history';

  const issues = [];
  if (fund !== 'single_fund_clear') issues.push(fund);
  if (status !== 'known_status') issues.push(status);
  if (decision !== 'clear_decision_history') issues.push(decision);

  return Object.freeze({
    disposition: issues.length === 0 ? 'candidate_for_review' : 'unresolved',
    fund,
    status,
    decision,
    issues: Object.freeze(issues),
    mayAutoSplit: false,
    mayRewriteSource: false
  });
}
