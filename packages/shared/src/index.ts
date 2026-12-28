export * from './types';
export * from './discovery';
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

export const countryCodes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');

export function cityName(input:string) {
  return input.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[’‘ʼ]/gu,"'");
}
export const validCity = /^(?=.*\p{L})[\p{L}\p{M}\p{N} .’ʼ'-]{1,80}$/u;
export * from './place-text';
export * from './hours';
export * from './facts';
