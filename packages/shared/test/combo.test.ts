import { expect, it } from 'vitest';
import { comboHeat, comboSteps, sliceUnits } from '../src';

it('advances a single tier per threshold and keeps tomato bonuses at the cap', () => {
  expect(comboHeat(0)).toBe(1);
  expect(comboSteps).toHaveLength(25);
  comboSteps.forEach((step, i) => {
    if (i) expect(comboHeat(step - 1)).toBe(i);
    expect(comboHeat(step)).toBe(i + 1);
  });
  expect(sliceUnits(24)).toBe(8);
  expect(sliceUnits(320)).toBe(50);
  expect(sliceUnits(321)).toBe(25);
  expect(sliceUnits(1000)).toBe(50);
});
