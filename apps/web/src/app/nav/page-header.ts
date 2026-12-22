import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { LogoMarkComponent } from '../ui/icon.component';

export function mapOrigin(city:string|null|undefined){
  return city && /^[a-z][a-z0-9-]{0,60}$/.test(city) && !['admin','me','groups','privacy','cut','not-found'].includes(city) ? city : 'lviv';
}

@Component({
  selector:'kb-page-header',
  changeDetection:ChangeDetectionStrategy.OnPush,
  imports:[RouterLink,TranslocoDirective,LogoMarkComponent],
  template:`<header *transloco="let t">
    <a class="chip glass" [routerLink]="['/', city()]">← {{ t('notFound.back') }}</a>
    <span><kb-logo-mark [size]="20"/>{{t('brand')}}</span>
  </header>`,
  styles:`
    header,span {display:flex;align-items:center}
    header {justify-content:space-between;gap:10px}
    span {font:800 13px var(--font-display);color:var(--acc);gap:6px}
    .chip {height:42px;border:1px solid var(--edge)}
  `
})
export class PageHeader {
  readonly city=input.required<string>();
}
