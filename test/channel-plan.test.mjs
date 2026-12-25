import test from 'node:test';
import assert from 'node:assert/strict';
import { gmrsPowerPlan, planTransmit, suggestedDirection } from '../dist/channel-plan.mjs';

test('simplex RX changes keep TX in step', () => {
  assert.deepEqual(planTransmit('146.52000', {autoDirection:true}).tx, '146.52000');
  assert.equal(suggestedDirection(146.52), 0);
});

test('US repeater output ranges suggest direction and standard TX', () => {
  assert.deepEqual(planTransmit('146.76000', {autoDirection:true}).tx, '146.16000');
  assert.equal(planTransmit('146.76000', {autoDirection:true}).direction, 1);
  assert.deepEqual(planTransmit('147.12000', {autoDirection:true}).tx, '147.72000');
  assert.equal(planTransmit('147.12000', {autoDirection:true}).direction, 2);
  assert.deepEqual(planTransmit('224.50000', {autoDirection:true}).tx, '222.90000');
});

test('70 cm keeps direction local but applies a selected 5 MHz split', () => {
  const unknown = planTransmit('444.50000', {autoDirection:true});
  assert.equal(unknown.tx, '444.50000');
  assert.match(unknown.message, /varies locally/);
  assert.equal(planTransmit('444.50000', {direction:2}).tx, '449.50000');
  assert.equal(planTransmit('447.50000', {direction:1}).tx, '442.50000');
  assert.equal(planTransmit('447.50000', {direction:2}).tx, null);
});

test('existing custom splits follow RX without being replaced', () => {
  const result = planTransmit('146.95000', {direction:0, customShift:0.475});
  assert.equal(result.tx, '147.42500');
  assert.equal(result.direction, 0);
  assert.equal(planTransmit('146.', {autoDirection:true}), null);
});

test('US GMRS power suggestions cover exactly the fourteen interstitial TX frequencies', () => {
  for (const [start, first, power] of [[46256250,1,1],[46756250,8,0]]) {
    for (let i = 0; i < 7; i++) {
      const units = start + i * 2500;
      assert.deepEqual(gmrsPowerPlan(units/100000),{channel: first+i, power});
      for (const delta of [-1250,-1,1,1250]) assert.equal(gmrsPowerPlan((units+delta)/100000),null);
    }
  }
  for (const tx of ['', null, '467.562501', '467.73750', '462.5375', '146.52']) assert.equal(gmrsPowerPlan(tx),null);
});
