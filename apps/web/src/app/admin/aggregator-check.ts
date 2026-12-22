import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import type { City } from '@kebabarium/shared';

const directories = [
  ['Choice', 'choiceqr.com'],
  ['Glovo', 'glovoapp.com'],
  ['Restaurant Guru', 'restaurantguru.com'],
  ['Wolt', 'wolt.com'],
  ['Uber Eats', 'ubereats.com'],
] as const;
const ua = [
  ['Mister.Am', 'misteram.com.ua'],
  ['ТОП 20', 'top20.ua'],
] as const;
const pilots = {
  lutsk: [
    ['Донер Кебаб', 'https://lutsk.eu/ua/info-doner-kebab'],
    ['Just Doner', 'https://glovoapp.com/uk/ua/lutsk/stores/just-doner-lut'],
    ['Луцьк Кебаб', 'https://misteram.com.ua/lutsk/lutsk-kebab/info'],
  ],
  ternopil: [
    ['Хан · Центр', 'https://shaurma-han-shevchenka.choiceqr.com/'],
    ['Хан · Київська', 'https://shaurma-han-kyivska.choiceqr.com/'],
    ['Хан · Клінічна', 'https://shaurma-han-klinichna.choiceqr.com/'],
    ['Street Food Smak', 'https://glovoapp.com/uk/ua/ternopil/stores/amsk-smak-tnp'],
  ],
} as const;

export function directoryLinks(city: City, text: string) {
  const sites: (readonly [string, string])[] = [...directories];
  if (city.country === 'UA') sites.push(...ua);
  const pilot = city.slug === 'lutsk' || city.slug === 'ternopil';
  if (pilot) sites.push([city.slug + '.eu', city.slug + '.eu']);
  const links = sites.map(([label, host]) => ({
    label,
    url:
      'https://www.google.com/search?q=' +
      encodeURIComponent('site:' + host + ' ' + city.name + ' ' + text.trim()),
  }));
  if (pilot)
    links.unshift({
      label: 'Glovo · ' + city.name,
      url: 'https://glovoapp.com/uk/ua/' + city.slug + '/categories/yizha_1?type=shaurma_35119',
    });
  return links;
}

@Component({
  selector: 'kb-aggregator-check',
  imports: [FormsModule, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      <details #panel>
        <summary>{{ t('finder.verify') }} · {{ city().name }}</summary>
        <p>{{ t('finder.verifyHint') }}</p>
        <input
          class="field"
          data-check-name
          maxlength="160"
          list="kb-check-brands"
          [attr.aria-label]="t('finder.name')"
          [ngModel]="term()"
          (ngModelChange)="term.set($event)"
        />
        <datalist id="kb-check-brands">
          @for (name of names(); track name) {
            <option [value]="name"></option>
          }
        </datalist>
        <div>
          @for (link of links(); track link.label) {
            <a class="chip" [href]="link.url" target="_blank" rel="noreferrer noopener">{{ link.label }} ↗</a>
          }
        </div>
        @if (leads().length) {
          <p>{{ t('finder.leads') }}</p>
          <div>
            @for (row of leads(); track row[1]) {
              <a [href]="row[1]" target="_blank" rel="noreferrer noopener">{{ row[0] }} ↗</a>
            }
          </div>
        }
      </details></ng-container
    >
  `,
  styles:
    'details{margin:12px 0;padding:14px;border:1px solid #ffffff20;border-radius:14px}summary{font-weight:700;cursor:pointer}p{color:var(--dim);margin:12px 0 6px}input{width:100%}div{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}a{color:var(--acc2)}',
})
export class AggregatorCheck {
  readonly city = input.required<City>();
  readonly names = input.required<string[]>();
  private readonly panel = viewChild.required<ElementRef<HTMLDetailsElement>>('panel');
  readonly term = signal('kebab');
  readonly links = computed(() => directoryLinks(this.city(), this.term()));
  readonly leads = computed(() => {
    const { slug } = this.city();
    return slug === 'lutsk' || slug === 'ternopil' ? pilots[slug] : [];
  });
  open(name: string, address: string | null) {
    this.term.set([name, address].filter(Boolean).join(' ').slice(0, 160));
    const element = this.panel().nativeElement;
    element.open = true;
    element.scrollIntoView?.({ block: 'nearest' });
    element.querySelector('input')?.focus({ preventScroll: true });
  }
}
