// Fabricated evidence facts only. This is not a parser for applicant_data.
export const legacyEvidenceFixtures = [
  {
    name: 'single fund, recognized status, clear decision',
    evidence: { fund: 'single_fund_clear', status: 'known_status', decision: 'clear_decision_history' },
    expectedDisposition: 'candidate_for_review'
  },
  {
    name: 'multiple explicit funds',
    evidence: { fund: 'multi_fund_clear', status: 'known_status', decision: 'clear_decision_history' },
    expectedDisposition: 'unresolved'
  },
  {
    name: 'missing fund reference',
    evidence: { fund: 'missing_fund', status: 'known_status', decision: 'clear_decision_history' },
    expectedDisposition: 'unresolved'
  },
  {
    name: 'unknown fund reference',
    evidence: { fund: 'unknown_fund', status: 'known_status', decision: 'clear_decision_history' },
    expectedDisposition: 'unresolved'
  },
  {
    name: 'conflicting fund representations',
    evidence: { fund: 'conflicting_fund_evidence', status: 'known_status', decision: 'clear_decision_history' },
    expectedDisposition: 'unresolved'
  },
  {
    name: 'unknown or malformed status',
    evidence: { fund: 'single_fund_clear', status: 'unknown_status', decision: 'clear_decision_history' },
    expectedDisposition: 'unresolved'
  },
  {
    name: 'ambiguous shared decision history',
    evidence: { fund: 'single_fund_clear', status: 'known_status', decision: 'ambiguous_decision_history' },
    expectedDisposition: 'unresolved'
  },
  {
    name: 'multiple unresolved evidence dimensions',
    evidence: { fund: 'conflicting_fund_evidence', status: 'unknown_status', decision: 'ambiguous_decision_history' },
    expectedDisposition: 'unresolved'
  }
];
