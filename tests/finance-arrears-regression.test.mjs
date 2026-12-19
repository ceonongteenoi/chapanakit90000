import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Execute the production finance functions extracted from index.html. These are
// parity tests, not a second implementation of the arrears formula.
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('function finForFund(');
const end = html.indexOf('function fstat(', start);
assert.notEqual(start, -1, 'production per-fund finance calculator must exist');
assert.notEqual(end, -1, 'production finance calculator must end before fstat');
const productionFinanceSource = html.slice(start, end);

function makeFinance({ payments = [], funds = [], levies = [], settings = {}, year = 2026 } = {}) {
  const context = {
    IDX: {
      pm: new Map([['M-1', payments]]),
      f: new Map(funds.map(fund => [fund.id, fund]))
    },
    S: { settings: { entry: 0, due: 0, levy: 0, ...settings }, levies },
    Y: year,
    isSettledPayment: payment => !!payment && !payment.voided &&
      (payment.paymentStatus == null || payment.paymentStatus === 'paid'),
    isCollectionOnlyFund: id => String(id || '') === 'F5',
    isMembershipFund: id => !!id && String(id) !== 'F5',
    sum: (items, pick) => items.reduce((total, item) => total + (Number(pick(item)) || 0), 0),
    fundEntryFee: id => {
      const fund = context.IDX.f.get(id);
      return Number(fund && fund.entryFee != null ? fund.entryFee : context.S.settings.entry) || 0;
    }
  };
  return vm.runInNewContext(
    productionFinanceSource + '\n({ fin, finForFund })',
    context
  );
}

const baseMember = overrides => ({
  id: 'M-1',
  funds: ['F1'],
  fundMemberships: [{ fundId: 'F1', status: 'active', joinedAt: '2023-01-01' }],
  coverageStart: '2023-01-01',
  appliedAt: '2023-01-01',
  status: 'ปกติ',
  ...overrides
});

test('arrears use the member-fund join year and only settled annual payments', () => {
  const finance = makeFinance({
    funds: [{ id: 'F1', name: 'กองทุนหนึ่ง', entryFee: 100, annualFee: 100 }],
    payments: [
      { id: 'P1', fundId: 'F1', type: 'entry', amount: 100, paymentStatus: 'paid' },
      { id: 'P2', fundId: 'F1', type: 'due', period: '2023', amount: 100, paymentStatus: 'paid' },
      { id: 'P3', fundId: 'F1', type: 'due', period: '2024', amount: 40, paymentStatus: 'paid' },
      { id: 'P4', fundId: 'F1', type: 'due', period: '2025', amount: 100, paymentStatus: 'pending' },
      { id: 'P5', fundId: 'F1', type: 'due', period: '2026', amount: 100, voided: true }
    ]
  });
  const result = finance.fin(baseMember());
  assert.deepEqual(Array.from(result.owed), [2024, 2025, 2026]);
  assert.equal(result.owedDetails.reduce((n, item) => n + item.remaining, 0), 260);
  assert.equal(result.entryOwed, 0);
  assert.equal(result.owedAmt, 260);
  assert.equal(result.total, 240, 'pending and voided payments must not count as settled totals');
});

test('death and archive dates cap annual arrears at the earlier applicable year', () => {
  const finance = makeFinance({
    funds: [{ id: 'F1', name: 'กองทุนหนึ่ง', entryFee: 200, annualFee: 100 }],
    payments: [
      { id: 'P1', fundId: 'F1', type: 'entry', amount: 50, paymentStatus: 'paid' },
      { id: 'P2', fundId: 'F1', type: 'due', period: '2023', amount: 100, paymentStatus: 'paid' },
      { id: 'P3', fundId: 'F1', type: 'due', period: '2024', amount: 25, paymentStatus: 'paid' }
    ]
  });
  const result = finance.fin(baseMember({
    deathDate: '2025-06-01',
    archivedAt: '2024-09-01'
  }));
  assert.deepEqual(Array.from(result.owed), [2024]);
  assert.equal(result.owedDetails[0].remaining, 75);
  assert.equal(result.entryOwed, 150);
  assert.equal(result.owedAmt, 225);
});

test('archived members do not accrue entry-fee arrears and annual accrual stops at archive year', () => {
  const finance = makeFinance({
    funds: [{ id: 'F1', name: 'กองทุนหนึ่ง', entryFee: 200, annualFee: 80 }]
  });
  const result = finance.fin(baseMember({
    status: 'เก็บถาวร',
    archivedAt: '2024-02-01'
  }));
  assert.deepEqual(Array.from(result.owed), [2023, 2024]);
  assert.equal(result.entryOwed, 0);
  assert.equal(result.owedAmt, 160);
});

test('inactive or unknown fund membership suppresses annual arrears but remains reviewable', () => {
  const finance = makeFinance({
    funds: [{ id: 'F1', name: 'กองทุนหนึ่ง', entryFee: 200, annualFee: 80 }]
  });
  for (const status of ['ended', 'unknown']) {
    const result = finance.fin(baseMember({
      fundMemberships: [{ fundId: 'F1', status, joinedAt: '2023-01-01' }]
    }));
    assert.deepEqual(Array.from(result.owed), []);
    assert.equal(result.entryOwed, 200, 'entry-fee balance remains visible for manual review');
    assert.equal(result.owedAmt, 200);
    assert.equal(result.fundMembershipReview.length, 1);
    assert.equal(result.fundMembershipReview[0].status, status);
  }
});

test('fund aggregation deduplicates member fund IDs and includes funds found in settled payment history', () => {
  const finance = makeFinance({
    funds: [
      { id: 'F1', name: 'กองทุนหนึ่ง', entryFee: 0, annualFee: 0 },
      { id: 'F2', name: 'กองทุนสอง', entryFee: 0, annualFee: 0 }
    ],
    payments: [
      { id: 'P1', fundId: 'F2', type: 'other', amount: 30, paymentStatus: 'paid' },
      { id: 'P2', fundId: 'F2', type: 'other', amount: 40, paymentStatus: 'pending' }
    ]
  });
  const result = finance.fin(baseMember({ funds: ['F1', 'F1'] }));
  assert.equal(result.total, 30);
  assert.equal(result.pays.length, 1);
  assert.deepEqual(Array.from(result.pays, p => p.fundId), ['F2']);
});

test('legacy members without fund links retain the documented F1 fallback', () => {
  const finance = makeFinance({
    funds: [{ id: 'F1', name: 'กองทุนเดิม', entryFee: 25, annualFee: 0 }]
  });
  const result = finance.fin(baseMember({ funds: [], fundMemberships: [] }));
  assert.equal(result.entryOwed, 25);
  assert.equal(result.owedByFund[0].fundId, 'F1');
});

test('levy obligations remain separate from the navigation overdue amount', () => {
  const finance = makeFinance({
    funds: [{ id: 'F1', name: 'กองทุนหนึ่ง', entryFee: 0, annualFee: 0, perDeathFee: 50 }],
    levies: [{ id: 'L1', fundId: 'F1', status: 'open', per: 50 }]
  });
  const result = finance.fin(baseMember({
    funds: ['F1'],
    fundMemberships: [{ fundId: 'F1', status: 'active', joinedAt: '2026-01-01' }]
  }));
  assert.equal(result.levyOwed, 50);
  assert.equal(result.owedAmt, 0, 'the current navigation predicate excludes levyOwed');
});
