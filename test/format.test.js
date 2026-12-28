import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axisCost, cost, dayFull, dayShort, dayYear, setCurrency, tokens } from '../public/js/format.js';

const flat = (s) => s.replace(/[\u00a0\u202f]/g, ' ');

test('montants : lisibles du centième au milliard', () => {
  setCurrency({ displayCurrency: 'USD' });
  assert.deepEqual([0, 0.004, 0.05, 99.99, 1234.5, 99_999, 9_999_999, 25.4e6, 219e6, 25.4e9].map(cost).map(flat),
    ['0 $', '< 0,01 $', '0,05 $', '99,99 $', '1 235 $', '99 999 $', '9 999 999 $', '25,4 M $', '219 M $', '25,4 Md $']);
  assert.deepEqual([0, 0.5, 20, 1500, 2e6, 3e9].map(axisCost).map(flat), ['0 $', '0,50 $', '20 $', '1 500 $', '2 M $', '3 Md $']);
  assert.deepEqual([0, 999, 999_500, 1e6, 2.96e12].map(tokens).map(flat), ['0', '999', '1 M', '1 M', '2 960 Md']);
});

test('montants : le seuil d’arrondi suit la devise affichée', () => {
  setCurrency({ displayCurrency: 'CHF', fxRate: 0.8 });
  assert.deepEqual([11e6, 13e6].map(cost).map(flat), ['8 800 000 CHF', '10,4 M CHF']);
  setCurrency({ displayCurrency: 'USD' });
});

test('dates : le premier du mois s’écrit « 1er », les autres jours restent des nombres', () => {
  assert.deepEqual([dayFull('2027-01-01'), dayShort('2026-12-01'), dayYear('2026-02-01'), dayYear('2026-12-11'), dayShort('2026-12-21')].map(flat),
    ['vendredi, 1er janvier 2027', '1er déc.', '1er févr. 2026', '11 déc. 2026', '21 déc.']);
});
