const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

const mixedHsnItems = [
  { id: 1, name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 640, qty: 1 },
  { id: 4, name: 'Sunflower oil', sku: 'OIL-001', hsn: '1512', price: 190, qty: 2 }
];

test('CURRENT BEHAVIOUR: checkout uses HSN slabs and discounts before calculating GST', () => {
  const totals = pricing.computeTotals(mixedHsnItems, 'SAVE10');

  assert.equal(totals.subtotal, 1020);
  assert.equal(totals.discount, 102);
  assert.equal(totals.taxable, 918);
  assert.equal(totals.lines[0].gstPercent, 5);
  assert.equal(totals.lines[1].gstPercent, 5);
  assert.equal(totals.tax, 45.9);
  assert.equal(totals.cgst, 22.95);
  assert.equal(totals.sgst, 22.95);
  assert.equal(totals.total, 963.9);
});

test('invoice uses the checkout GST breakdown and billed totals', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 640, qty: 1 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const figures = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });

  assert.equal(figures.subtotal, billed.subtotal);
  assert.equal(figures.discount, billed.discount);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.cgst, billed.cgst);
  assert.equal(figures.sgst, billed.sgst);
  assert.equal(figures.total, billed.total);
  assert.equal(figures.rows[0].gstPercent, billed.lines[0].gstPercent);
  assert.equal(figures.rows[0].lineTax, billed.lines[0].tax);
});

test('invoice uses HSN slabs and applies the coupon consistently with checkout', () => {
  const billed = pricing.computeTotals(mixedHsnItems, 'SAVE10');
  const figures = invoice.computeInvoiceFigures({
    items: mixedHsnItems,
    coupon: 'SAVE10'
  });

  assert.equal(figures.subtotal, billed.subtotal);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[1].gstPercent, 5);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.discount, billed.discount);
  assert.equal(figures.total, billed.total);
});

test('invoice applies the configured maximum coupon discount consistently with checkout', () => {
  const items = [{ id: 8, name: 'Tea', hsn: '0902', price: 5000, qty: 1 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const figures = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });

  assert.equal(billed.discount, 150);
  assert.equal(figures.discount, billed.discount);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.total, billed.total);
});

test('reconciliation matches invoice figures to an in-memory billed order', () => {
  const billed = pricing.computeTotals(mixedHsnItems, 'SAVE10');
  const db = {
    orders: [{
      id: 1002,
      date: '05/01/2022',
      customer: 'Anil Kulkarni',
      coupon: 'SAVE10',
      items: mixedHsnItems,
      subtotal: billed.subtotal,
      discount: billed.discount,
      tax: billed.tax,
      total: billed.total
    }]
  };

  const result = reports.getGstReconciliation(db);

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.rows[0].ledgerTax, 45.9);
  assert.equal(result.rows[0].invoiceTax, 45.9);
  assert.equal(result.rows[0].ledgerTotal, 963.9);
  assert.equal(result.rows[0].invoiceTotal, 963.9);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
});

test('CURRENT BEHAVIOUR: cancelled orders are omitted from GST reconciliation', () => {
  const result = reports.getGstReconciliation({
    orders: [{ id: 9, status: 'cancelled', items: [], total: 0, tax: 0 }]
  });

  assert.equal(result.totalChecked, 0);
  assert.equal(result.mismatchCount, 0);
  assert.deepEqual(result.rows, []);
});
