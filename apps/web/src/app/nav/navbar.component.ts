import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import type { City } from '@kebabarium/shared';
import { AccountComponent } from '../auth/account.component';
import { AuthUiStore } from '../auth/auth-ui.store';
import { localizedCity } from '../core/config.store';
import { LangService } from '../core/i18n';
import { IconComponent } from '../ui/icon.component';

/** The name of the site on the left; the city and the visitor on the right. */
@Component({
  selector: 'kb-navbar',
  imports: [AccountComponent, IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'outside($event)', '(document:keydown.escape)': 'open.set(false)' },
  template: `
    <ng-container *transloco="let t">
      <a class="logo" [href]="'/' + (current()?.slug ?? 'lviv')" (click)="$event.preventDefault(); home()"><img src="/ninja.svg" width="40" height="40" alt="">{{ t('brand') }}</a>
      <div class="pill glass">
        <button type="button" class="city" aria-haspopup="listbox" [attr.aria-expanded]="open()" (click)="open.set(!open())">
          <kb-icon name="pin" [size]="17" /><span>{{ current() ? label(current()!) : '' }}</span><kb-icon name="chevron" [size]="13" />
        </button>
        <kb-account [city]="current()?.slug ?? 'lviv'" />
      </div>
      @if (open()) {
        <ul class="menu" role="listbox">
          @for (c of cities(); track c.id) {
            <li role="option" tabindex="0" [attr.aria-selected]="c.slug === current()?.slug" (click)="choose(c)" (keydown.enter)="choose(c)">{{ label(c) }} <small>{{ t('nav.spots', { n: c.spots }) }}</small></li>
          }
          <li role="option" aria-selected="false" tabindex="0" (click)="askCity()" (keydown.enter)="askCity()">＋ {{ t('expansion.other') }}</li>
        </ul>
      }
    </ng-container>
  `,
  styles: `
    :host { position: absolute; z-index: 9; top: calc(16px + env(safe-area-inset-top)); left: 24px; right: 24px; display: flex; align-items: center; justify-content: space-between; pointer-events: none; }
    :host > * { pointer-events: auto; }
    .logo { display: flex; align-items: center; gap: 8px; color: var(--fg); font: 800 19px var(--font-display); text-decoration: none; text-shadow: 0 2px 8px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.9); rotate: -2deg; }
    .logo::first-letter { text-transform: uppercase; }
    .pill { display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: 999px; }
    .city { display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 12px; border: 0; border-radius: 999px; background: none; color: var(--fg); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
    .city:hover { background: var(--hover); }
    .city kb-icon:first-child { color: var(--acc2); }
    .city span { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .menu { position: absolute; right: 0; top: 58px; min-width: 220px; max-height: calc(100dvh - 100px); margin: 0; padding: 8px; overflow: auto; list-style: none; border: 1px solid var(--edge); border-radius: 22px; background: var(--solid); box-shadow: var(--shadow); }
    li { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 44px; padding: 0 12px; border-radius: 14px; font-size: 15px; cursor: pointer; }
    li:hover, li[aria-selected=true] { background: var(--hover); }
    small { color: var(--dim); font-size: 13px; }
    @media (max-width: 800px) {
      :host { top: calc(8px + env(safe-area-inset-top)); left: 12px; right: 10px; }
      .logo { gap: 5px; font-size: 14px; img { width: 32px; height: 32px; } }
      .city { gap: 5px; padding: 0 8px; }
      .city span { max-width: 96px; }
    }
    @media (max-width: 350px) { .logo { font-size: 0; } }
  `,
})
export class NavbarComponent {
  readonly cities = input<City[]>([]);
  readonly current = input<City | null>(null);
  readonly open = signal(false);
  private readonly language = inject(LangService);
  private readonly router = inject(Router);
  private readonly authUi = inject(AuthUiStore);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  label(city: City): string {
    return localizedCity(city, this.language.current());
  }
  askCity(): void {
    this.open.set(false);
    this.authUi.cityOpen.set(true);
  }
  choose(c: City): void {
    this.open.set(false);
    void this.router.navigate(['/', c.slug]);
  }
  home(): void {
    void this.router.navigate(['/', this.current()?.slug ?? 'lviv']);
  }
  outside(e: Event): void {
    if (this.open() && !this.el.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}
