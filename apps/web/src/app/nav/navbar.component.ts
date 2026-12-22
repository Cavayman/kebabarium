import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import {localizedCity} from '../core/config.store';
import {LangService} from '../core/i18n';
import { AuthUiStore } from '../auth/auth-ui.store';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import type { City } from '@kebabarium/shared';
import { LayoutStore } from '../state/layout.store';
import { ViewStore } from '../state/view.store';
import { IconComponent, LogoMarkComponent } from '../ui/icon.component';

@Component({
  selector: 'kb-navbar',
  imports: [IconComponent, LogoMarkComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'outside($event)', '(document:keydown.escape)': 'cityOpen.set(false)' },
  template: `
    <nav class="pill glass" (click)="showHint() && dismiss()" *transloco="let t">
      <button class="apps" type="button" aria-haspopup="dialog" [attr.aria-label]="t('apps.title')" [title]="t('apps.title')" (click)="cityOpen.set(false);launcher.emit()"><kb-icon name="apps" [size]="19"/></button>
      <a class="logo" href="/" (click)="$event.preventDefault(); home()" [attr.aria-label]="t('brand')">
        <kb-logo-mark /><span class="word">{{ t('brand') }}</span>
      </a>
      <div class="city">
        <button class="chip" type="button" aria-haspopup="listbox" [attr.aria-expanded]="cityOpen()" (click)="cityOpen.set(!cityOpen())">
          <kb-icon name="pin" [size]="15" /><span>{{ current() ? label(current()!) : "" }}</span><kb-icon class="car" name="chevron" [size]="12" />
        </button>
        @if (cityOpen()) {
          <ul class="menu glass" role="listbox">
            @for (c of cities(); track c.id) {
              <li role="option" [attr.aria-selected]="c.slug === current()?.slug" (click)="choose(c)">
                {{ label(c) }} <small>{{ t('nav.spots', { n: c.spots }) }}</small>
              </li>
            }
            <li role="option" aria-selected="false" tabindex="0" (click)="askCity()" (keydown.enter)="askCity()" (keydown.space)="$event.preventDefault();askCity()">＋ {{ t('expansion.other') }}</li>
          </ul>
        }
      </div>
      <div class="views" role="group" [attr.aria-label]="t('nav.viewMap') + ' / ' + t('nav.view3d') + ' / ' + t('nav.viewDash')">
        <button type="button" data-view="map" [class.on]="view.view() === 'map'" [attr.aria-pressed]="view.view() === 'map'" [attr.title]="t('nav.viewMap')" [attr.aria-label]="t('nav.viewMap')" (click)="view.set('map')"><kb-icon name="pin" [size]="15" /></button>
        <button type="button" data-view="3d" [class.on]="view.view() === '3d'" [attr.aria-pressed]="view.view() === '3d'" [attr.title]="t('nav.view3d')" [attr.aria-label]="t('nav.view3d')" (click)="view.set('3d')"><kb-icon name="cube" [size]="15" /></button>
        <button type="button" data-view="dash" [class.on]="view.view() === 'dash'" [attr.aria-pressed]="view.view() === 'dash'" [attr.title]="t('nav.viewDash')" [attr.aria-label]="t('nav.viewDash')" (click)="view.set('dash')"><kb-icon name="chart" [size]="15" /></button>
      </div>
      <button class="chip" type="button" data-review [attr.aria-label]="t('fab.review')" [title]="t('fab.review')" (click)="review.emit()">
        <kb-icon name="pen" [size]="15" /><span class="lbl">{{ t('fab.review') }}</span>
      </button>
      <button class="chip chat" type="button" data-chat [class.on]="chatOpen()" [attr.aria-pressed]="chatOpen()" [attr.aria-label]="t('chat.title')" (click)="toggleChat()">
        <kb-icon name="chat" [size]="15" /><span class="lbl">{{ t('chat.title') }}</span>
      </button>
      <button class="chip chat" type="button" [class.on]="groupsOpen()" [attr.aria-pressed]="groupsOpen()" [attr.aria-label]="t('groups.title')" [title]="t('groups.title')" (click)="groups()">
        <kb-icon name="users" [size]="15"/><span class="lbl">{{ t('groups.title') }}</span>
      </button>
      <ng-content />
      @if(showHint() && !cityOpen() && !layout.sheetOpen() && !authUi.cityOpen()){
        <div class="ask glass">
          <button type="button" (click)="askCity()">{{t('expansion.title')}} ›</button>
          <button type="button" (click)="dismiss()" [attr.aria-label]="t('expansion.skip')">×</button>
        </div>
      }
    </nav>
  `,
  styles: `
    :host { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); z-index: 9; max-width: calc(100% - 16px); }
    .ask {position:absolute;left:50%;transform:translateX(-50%);top:calc(100% + 8px);display:flex;border-radius:20px;background:#211e23ee}
    @media(max-width:600px){.ask{left:auto;right:0;transform:none}}
    @media(min-width:801px) and (max-width:1119px){.ask{left:calc(50% + 65px);transform:none;white-space:nowrap}}
    .ask button {cursor:pointer;border:0;background:none;padding:9px 12px;color:var(--acc2);font-size:13px;font-weight:700}
    .ask button+button {color:var(--fg);font-size:16px}
    .apps{display:grid;place-items:center;flex:none;width:34px;height:34px;border:1px solid #ffbc5d80;border-radius:50%;background:linear-gradient(140deg,#ffb33a,#ff7500);cursor:pointer;color:#281506}
    .apps:hover{filter:brightness(1.15)}
    .apps:focus-visible{outline:2px solid white}
    .pill { display: flex; align-items: center; gap: 6px; padding: 6px; border-radius: 999px; white-space: nowrap; }
    .logo { display: flex; align-items: center; gap: 8px; padding: 0 10px 0 6px; color: var(--acc-hover); text-decoration: none; font-family: var(--font-display); font-weight: 800; font-size: 14px; }
    .city { position: relative; }
    .car { opacity: .6; }
    .menu { background:#211e23f5;max-height:calc(100dvh - 90px);overflow:auto;z-index:2;position: absolute; top: 44px; left: 0; min-width: 190px; margin: 0; padding: 6px; list-style: none; border-radius: 16px; }
    .menu li { padding: 8px 10px; border-radius: 10px; font-size: 13px; cursor: pointer; display: flex; justify-content: space-between; gap: 10px; }
    .menu li:hover, .menu li[aria-selected=true] { background: var(--hover); }
    .menu small { color: var(--dim); }
    .views { display: flex; gap: 2px; padding: 2px; border-radius: 999px; background: rgba(255,255,255,.06); }
    .views button { width: 30px; height: 30px; border: 0; border-radius: 999px; display: grid; place-items: center; background: none; color: var(--dim); cursor: pointer; transition: background .15s, color .15s; }
    .views button:hover { color: var(--fg); }
    .views button.on { background: var(--acc); color: #1a0a00; }
    .views button:focus-visible { outline: 2px solid var(--acc2); outline-offset: 1px; }
    .chip.chat.on { background: var(--acc); color: #1a0a00; }
    /* phones: the bar must fit 375px — icon-only buttons, tighter gaps */
    @media (max-width: 890px) {
      .pill { gap: 4px; padding: 5px; }
      .word, .lbl { display: none; }
      .logo { display:none }
      .chip { padding: 0 9px; font-size: 12px; }
      .views button { width: 28px; height: 28px; }
    }
    /* the narrowest phones (320px): drop the logo mark and the city chevron, keep every button */
    @media (max-width: 450px) {
      .logo, .car { display: none; }
      .chip { padding: 0 6px; }
      .chip[data-review],.chip[data-chat] {min-width:32px;min-height:34px;padding:0}
      .city kb-icon {display:none}
      .city .chip {color:var(--dim);font-size:11px}
      .city span { max-width: 54px; overflow: hidden; text-overflow: ellipsis; }
    }
    @media (max-width: 400px) {
      .views button[data-view=dash]{display:none}
      .apps{width:31px;height:31px}
    }
    @media (max-width: 350px) {
      .chip[data-review]{display:none}
    }
    @media (max-width: 370px) {
      .views button { width:24px; }
      .pill { gap:2px;padding:4px; }
      .chip { padding:0 5px; }
      .city kb-icon { display:none }
    }
  `,
})
export class NavbarComponent {
  readonly language=inject(LangService);
  label(city:City){return localizedCity(city,this.language.current())}
  readonly cities = input<City[]>([]);
  readonly current = input<City | null>(null);
  readonly launcher=output<void>();
  readonly review = output<void>();
  readonly chatToggled = output<void>();
  readonly cityOpen = signal(false);
  protected readonly view = inject(ViewStore);
  protected readonly layout = inject(LayoutStore);
  readonly chatOpen = computed(() => this.view.view()!=='dash' && this.layout.isOpen('chat'));
  readonly groupsOpen = computed(() => this.view.view()!=='dash' && this.layout.isOpen('groups'));

  toggleChat(): void {
    this.dismiss();
    this.chatToggled.emit();
    this.togglePanel('chat');
  }
  groups(){this.dismiss();this.chatToggled.emit();this.togglePanel('groups')}
  private togglePanel(id:'groups'|'chat'){
    if(this.view.view()==='dash'){
      this.view.set('3d');
      this.layout.open(id);
    }else if(this.layout.isOpen(id))this.layout.collapse(id);
    else this.layout.open(id);
  }
  private readonly router = inject(Router);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly authUi=inject(AuthUiStore);
  readonly showHint=signal(false);
  constructor(){
    try { this.showHint.set(!localStorage.getItem('kb.cityHint.v1')); } catch {}
  }
  dismiss(){
    this.showHint.set(false);
    try {localStorage.setItem('kb.cityHint.v1','1');} catch {}
  }
  askCity() {
    this.dismiss();
    this.cityOpen.set(false);
    this.authUi.cityOpen.set(true);
  }

  choose(c: City): void {
    this.dismiss();
    this.cityOpen.set(false);
    void this.router.navigate(['/', c.slug]);
  }

  home(): void {
    void this.router.navigate(['/', this.current()?.slug ?? 'lviv']);
  }

  outside(e: Event): void {
    if (this.cityOpen() && !this.el.nativeElement.contains(e.target as Node)) this.cityOpen.set(false);
  }
}
