import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PlaceSummary } from '@kebabarium/shared';
import { monogram } from '../place/logo-tile.component';

// The clan follows the brand. Techniques belong to the branch, independent of its rank.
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
const variants = 10;

export function outfit(id:number) {
  const seed=branches.indexOf(id);
  const variant=seed<0 ? id%variants : seed;
  return {variant,skill:variant===8?3:variant%4};
}

/** What a character wears tells places apart at a glance; the crown belongs to the city's champion alone. */
export const hats = ['none','chef','headphones','cap','glasses','beanie','cowboy'] as const;
export type Hat = typeof hats[number];
const wardrobe: Hat[] = ['beanie','chef','headphones','cap','glasses','cowboy','beanie','chef','headphones','cap'];
export const hat = (id:number):Hat => wardrobe[outfit(id).variant]!;

export function power(p:PlaceSummary) {
  return p.status==='dead'||p.score==null ? 0 : p.score<3 ? 1 : p.score<4 ? 2 : p.score<4.7 ? 3 : p.score<4.9 ? 4 : 5;
}

const roots:[RegExp,string,string][]=[
  [/фермалі|fermali/i,'Ферма','Ferma'],
  [/на мангал|na man[gґ]al/i,'Манґал','Mangal'],
  [/i love|я люблю/i,'Лав','Love'],
  [/кебабця/i,'Кеба','Keba'],
  [/lysko|лиско/i,'Лис','Lys'],
  [/чиліс|чіліс|chili/i,'Чилі','Chili'],
  [/бест|best/i,'Бест','Best'],
  [/royal/i,'Роял','Royal'],
];
export function nickname(p:PlaceSummary,english=false) {
  const name=p.chainName?.trim()||p.name;
  const match=roots.find(([re])=>re.test(name));
  const words=name.match(/[\p{L}\p{N}]+/gu)??[];
  const stem=match?.[english?2:1] ?? (words.find(w=>w.length>1&&!/^(kebab|кебаб|шаурма|shawarma|донер|doner|house|на|кафе|pizza|піца)$/i.test(w))
    ?? words[0] ?? (english?'Keba':'Кеба')).slice(0,12);
  const {variant}=outfit(p.id);
  const suffix=english?['ro','mi','maru','hime','ken','hana','jin','ka','yuki','rin']
    :['ро','мі','мару','хіме','кен','хана','джін','ка','юкі','рін'];
  const ending=suffix[variant]!;
  return stem+'-'+(stem.toLowerCase().endsWith(ending)?(english?'san':'сан'):ending);
}

export function maturity(p:PlaceSummary) {
  const count=p.reviewCount ?? 0;
  return count<10 ? 0 : count<100 ? 1 : count<500 ? 2 : 3;
}

export function costume(p: PlaceSummary) {
  const name = p.chainName || p.name;
  const clan = clans.find(([pattern]) => pattern.test(name));
  const {variant,skill}=outfit(p.id);
  const hue = Array.from(name).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 0);
  const level=power(p);
  const tier = p.status==='dead' ? 'closed' : !level ? 'new' : level===1 ? 'zombie' : level>=4 ? 'elite' : 'normal';
  const dough = [
    ['#efce99','#eed4ae','#e9c592'],
    ['#a287f7','#bc83ed','#9586f3'],
    ['#83b9fc','#83d0ec','#9ba6ee'],
    ['#ffd682','#ffbc63','#ffda95'],
    ['#ffab45','#ffb85b','#ff9444'],
    ['#ff792e','#ff9033','#ff8527'],
  ][level]![variant%3]!;
  const king=p.rank===1;
  return { king, hat:king||tier==='zombie'||tier==='closed'?'none' as Hat:hat(p.id), dough, age:maturity(p), variant, tier, skill, lean:level===2, maxed:level===5, warrior:skill%2===0,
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
