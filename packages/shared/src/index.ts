export * from './types';
export * from './scale';
export * from './scoring';
export const grillCosts = { auto: [10, 50, 200, 800, 3200], power: [20, 80, 320, 1280, 5120],
  line: [2400, 9500, 38000, 152000, 608000],
  neon: [1500, 7500, 37500, 187500, 937500],
  sauce: [3600, 18000, 90000, 450000, 2250000] };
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
export function grillSpent(auto: number, power: number, line = 0, neon = 0, sauce = 0) {
  return [...grillCosts.auto.slice(0, auto), ...grillCosts.power.slice(0, power), ...grillCosts.line.slice(0,line), ...grillCosts.neon.slice(0,neon), ...grillCosts.sauce.slice(0,sauce)].reduce((n, v) => n + v, 0);
}

// Permanent kitchen upgrades feed active play even after a shift ends.
export function slicePower(power: number, line: number, neon: number, sauce: number) {
  return 1 + power * power + 2 * line + neon + sauce;
}
export function comboHeat(streak: number) {
  return streak >= 24 ? 4 : streak >= 12 ? 3 : streak >= 5 ? 2 : 1;
}
export function sliceUnits(streak: number) {
  return comboHeat(streak) * (streak % 8 === 0 ? 2 : 1);
}
export const batchTaps = 480;
