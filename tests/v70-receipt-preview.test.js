'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Preview = require('../public/js/v70-receipt-preview');

test('provides the approved synthetic multi-fund receipt example', () => {
  const receipt = Preview.sampleReceipt;
  assert.equal(receipt.receipt_no, 'RC-000456');
  assert.equal(receipt.member_code, '00125');
  assert.equal(receipt.items.length, 3);
  assert.equal(receipt.items.reduce((sum, item) => sum + item.amount, 0), 894);
  assert.deepEqual(receipt.items.map((item) => item.amount), [648, 50, 196]);
  assert.equal(receipt.status, 'issued');
});

test('mounts preview and print actions without touching a database', () => {
  let printAction;
  let printed = 0;
  const frame = {};
  const button = { addEventListener: (event, callback) => { if (event === 'click') printAction = callback; } };
  const doc = {
    defaultView: {
      V70ReceiptPrint: {
        render: (receipt) => 'receipt:' + receipt.receipt_no,
        print: () => { printed += 1; },
      },
    },
    getElementById: (id) => id === 'receiptPreview' ? frame : id === 'printReceiptPreview' ? button : null,
  };
  Preview.mountPreview(doc);
  assert.equal(frame.srcdoc, 'receipt:RC-000456');
  assert.equal(typeof printAction, 'function');
  printAction();
  assert.equal(printed, 1);
});
