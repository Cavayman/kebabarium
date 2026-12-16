export * from './types';
export * from './scale';
export * from './scoring';
export const grillCosts = { auto: [10, 50, 200, 800, 3200], power: [20, 80, 320, 1280, 5120] };
export type GrillUpgrade = keyof typeof grillCosts;
export function grillSpent(auto: number, power: number) {
  return [...grillCosts.auto.slice(0, auto), ...grillCosts.power.slice(0, power)].reduce((n, v) => n + v, 0);
}
