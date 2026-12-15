import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PlaceSummary } from '@kebabarium/shared';
import { monogram } from '../place/logo-tile.component';

export function isNinja(p: PlaceSummary): boolean {
  return p.status !== 'dead' && p.rank != null && p.rank >= 1 && p.rank <= 10;
}

// The clan follows the brand. Fur and techniques belong to the branch, independent of its rank.
const clans: [RegExp, string, string, string][] = [
  [/fermali/i, '#ffad32', '#ff5044', 'FT'],
  [/на мангал/i, '#ff424a', '#ffbd56', 'НМ'],
  [/lysko/i, '#ff792e', '#a1faec', 'L'],
  [/^шаурма$/i, '#41d6c6', '#ffdd89', 'Ш'],
  [/бест кебаб/i, '#ffd234', '#ff8039', 'БК'],
  [/чіліс/i, '#e93846', '#bcf75e', 'Ч'],
  [/кебабця/i, '#c785ff', '#ffe655', 'К'],
];
const branches = [118,116,49,165,48,12,8,70,144,351];
const coats = [
  ['#f4f2ef','#686678','#87deff'], ['#ffcc80','#b85528','#8affe6'],
  ['#666382','#302b48','#ffe372'], ['#fff3cf','#e97633','#adffaf'],
  ['#fbf7ea','#454357','#8adfff'], ['#b1b4ce','#555472','#ffe773'],
  ['#f2dfca','#754133','#85ffbd'], ['#565369','#25223c','#ffae60'],
  ['#ece4ff','#9685b5','#62ebf5'], ['#ffdaa2','#ef9650','#d6ff73'],
] as const;

export function costume(p: PlaceSummary) {
  const name = p.chainName || p.name;
  const clan = clans.find(([pattern]) => pattern.test(name));
  const seed = branches.indexOf(p.id);
  const variant = seed < 0 ? p.id % coats.length : seed;
  const [fur, patch, eye] = coats[variant]!;
  const hue = Array.from(name).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 0);
  return { fur, patch, eye, variant, skill: variant === 8 ? 3 : variant % 4,
    color: clan?.[1] ?? `hsl(${hue},90%,62%)`, light: clan?.[2] ?? '#aafaff',
    mark: clan?.[3] ?? monogram(name) };
}

@Component({
  selector: 'kb-ninja',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ninja.html',
  styleUrl: './ninja.scss',
})
export class Ninja {
  readonly place = input.required<PlaceSummary>();
  readonly casting = input(false);
  readonly look = computed(() => costume(this.place()));
}
