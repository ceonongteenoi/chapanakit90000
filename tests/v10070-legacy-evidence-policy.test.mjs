import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLegacyEvidence } from './v10070-legacy-evidence-policy.mjs';
import { legacyEvidenceFixtures } from './v10070-legacy-evidence-fixtures.mjs';

for (const fixture of legacyEvidenceFixtures) {
  test(fixture.name, () => {
    const result = classifyLegacyEvidence(fixture.evidence);
    assert.equal(result.disposition, fixture.expectedDisposition);
    assert.equal(result.mayAutoSplit, false);
    assert.equal(result.mayRewriteSource, false);
  });
}

test('unknown or absent evidence fails closed', () => {
  const result = classifyLegacyEvidence({});
  assert.equal(result.disposition, 'unresolved');
  assert.deepEqual(result.issues, [
    'unknown_fund',
    'unknown_status',
    'ambiguous_decision_history'
  ]);
});

test('multiple issues are retained rather than collapsed to one guessed answer', () => {
  const result = classifyLegacyEvidence({
    fund: 'conflicting_fund_evidence',
    status: 'unknown_status',
    decision: 'ambiguous_decision_history'
  });
  assert.equal(result.disposition, 'unresolved');
  assert.equal(result.issues.length, 3);
});

test('only clear single-fund evidence is a review candidate, never auto-approved', () => {
  const result = classifyLegacyEvidence({
    fund: 'single_fund_clear',
    status: 'known_status',
    decision: 'clear_decision_history'
  });
  assert.equal(result.disposition, 'candidate_for_review');
  assert.equal(result.mayAutoSplit, false);
  assert.equal(result.mayRewriteSource, false);
});
