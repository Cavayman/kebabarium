export * from './types';
export * from './scale';
export * from './scoring';
export const grillCosts = { auto: [10, 50, 200, 800, 3200], power: [20, 80, 320, 1280, 5120] };
export type GrillUpgrade = keyof typeof grillCosts;
export const shifts = {
  rookie: { price: 60, seconds: 600, rate: 1 },
  regular: { price: 1200, seconds: 3600, rate: 3 },
  ace: { price: 12000, seconds: 28800, rate: 6 },
};
export type Shift = keyof typeof shifts;
export const workers = Object.keys(shifts) as Shift[];
export const idleCap = 86400;
export function grillSpent(auto: number, power: number) {
  return [...grillCosts.auto.slice(0, auto), ...grillCosts.power.slice(0, power)].reduce((n, v) => n + v, 0);
}
