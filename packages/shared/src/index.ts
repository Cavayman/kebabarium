export * from './types';
export * from './scale';
export * from './scoring';
export const grillCosts = { auto: [10, 50, 200, 800, 3200], power: [20, 80, 320, 1280, 5120],
  line: [2400, 9500, 38000, 152000, 608000],
  neon: [1500, 7500, 37500, 187500, 937500],
  sauce: [3600, 18000, 90000, 450000, 2250000],
  lava: [180000, 900000, 4500000, 22500000, 112500000],
  kitsune: [350000, 1750000, 8750000, 43750000, 218750000],
  solar: [650000, 3250000, 16250000, 81250000, 406250000],
};
export type GrillUpgrade = keyof typeof grillCosts;
export const shifts = {
  rookie: { price: 60, seconds: 600, rate: 1 },
  regular: { price: 1200, seconds: 3600, rate: 3 },
  ace: { price: 12000, seconds: 28800, rate: 6 },
};
export type Shift = keyof typeof shifts;
export const workers = Object.keys(shifts) as Shift[];
export const shiftSlots = (kind: Shift) => [kind, `${kind}2`, `${kind}3`, `${kind}4`] as const;
export type ShiftSlot = ReturnType<typeof shiftSlots>[number];
export const idleCap = 86400;
export const upgrades = Object.keys(grillCosts) as GrillUpgrade[];
export function grillSpent(owned: Partial<Record<GrillUpgrade, number>>) {
  let spent = 0;
  for (const kind of upgrades) {
    for (let i = 0; i < (owned[kind] ?? 0); i++) spent += grillCosts[kind][i]!;
  }
  return spent;
}

// Permanent kitchen upgrades feed active play even after a shift ends.
export function slicePower(power: number, line: number, neon: number, sauce: number, kitsune = 0) {
  return 1 + power * power + 2 * line + neon + sauce + 2 * kitsune;
}
export const comboSteps = [
  1, 5, 12, 24, 36, 48, 60, 72, 84, 96,
  110, 124, 138, 152, 166, 180, 194, 208, 222, 236,
  252, 268, 284, 300, 320,
] as const;
export function comboHeat(streak: number) {
  let heat = 1;
  while (heat < comboSteps.length && streak >= comboSteps[heat]!) heat++;
  return heat;
}
export function sliceUnits(streak: number) {
  return comboHeat(streak) * (streak % 8 === 0 ? 2 : 1);
}
export const batchTaps = 480;
