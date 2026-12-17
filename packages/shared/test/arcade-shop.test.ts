import { expect, it } from 'vitest';
import { grillSpent, slicePower, upgrades, grillCosts } from '../src';

it('keeps old balances and accounts for every permanent purchase', () => {
  expect(grillSpent({ auto: 1, power: 2 })).toBe(110);
  expect(grillSpent({ lava: 1, solar: 1, kitsune: 1 })).toBe(1180000);
  expect(grillSpent({ lava: 5, solar: 5, kitsune: 5 })).toBe(921580000);
  expect(slicePower(5, 5, 5, 5, 5)).toBe(56);
  for (const kind of upgrades) {
    expect(grillCosts[kind]).toHaveLength(5);
    grillCosts[kind].forEach((cost, i) => {
      expect(grillSpent({ [kind]: i+1 }) - grillSpent({ [kind]: i })).toBe(cost);
    });
  }
});
