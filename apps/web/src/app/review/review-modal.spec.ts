import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PlaceSummary } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { AuthUiStore } from '../auth/auth-ui.store';
import { ConfigStore } from '../core/config.store';
import { provideTestI18n } from '../core/testing';
import { ReviewModalComponent } from './review-modal.component';

const place = (id: number, name: string, status: PlaceSummary['status'] = 'open'): PlaceSummary => ({
  id, name, lat: 0, lng: 0, district: null, address: null, status, deadReason: null, movedToPlaceId: null, chainId: null, chainName: null,
  logoUrl: null, score: 4, ourScore: null, ourCount: 0, googleRating: null, googleRatingCount: null, googleAttribution: false, reviewCount: 0,
});

describe('ReviewModalComponent', () => {
  let http: HttpTestingController;

  function open(preselect: number | null = 2) {
    const f = TestBed.createComponent(ReviewModalComponent);
    f.componentRef.setInput('places', [place(1, 'Шаурма на Коновальця'), place(2, 'Doner біля Ринку'), place(12, 'Патона', 'dead')]);
    f.componentRef.setInput('placeId', preselect);
    f.detectChanges();
    return f;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(ConfigStore).config.set({ allowGuestReviews: true, turnstileSiteKey: null, mapsBrowserKey: null, mapId: null, googleClientId: null, mapProvider: 'maplibre' });
  });

  it('keeps a guest draft through sign-in and asks again after session expiry', () => {
    TestBed.inject(ConfigStore).config.set(null); // legacy or loading config must also default to login
    const auth = TestBed.inject(AuthStore);
    const ui = TestBed.inject(AuthUiStore);
    const f = open();
    const modal = f.componentInstance;
    modal.stars.set(4);
    modal.text.set('мій відгук');
    expect(f.nativeElement.querySelector('#rv-nick')).toBeNull();
    f.nativeElement.querySelector('.send').click();
    expect(ui.loginOpen()).toBe(true);
    http.expectNone(() => true);
    auth.me.set({ id: 1, nickname: 'oleg', displayName: 'oleg', firstName: null, lastName: null, avatarUrl: null, role: 'user', showRealName: false, hideFromLeaderboard: false, lang: null });
    ui.loginOpen.set(false);
    f.detectChanges();
    http.expectNone(() => true);
    f.nativeElement.querySelector('.send').click();
    const req = http.expectOne('/api/places/2/reviews');
    expect(req.request.body).toEqual({stars:4,text:'мій відгук'});
    req.flush({error:{code:'unauthenticated'}},{status:401,statusText:'Unauthorized'});
    expect(ui.loginOpen()).toBe(true);
    expect(auth.me()).toBeNull();
    expect(modal.text()).toBe('мій відгук');
    expect(modal.stars()).toBe(4);
  });

  it('requires stars before sending', () => {
    const f = open();
    f.nativeElement.querySelector('.send').click();
    f.detectChanges();
    expect(f.nativeElement.querySelector('.err').textContent).toContain('Постав оцінку зірками');
    http.expectNone(() => true);
  });

  it('autocompletes only open places', () => {
    const f = open(null);
    f.componentInstance.query.set('ша');
    f.detectChanges();
    expect(f.componentInstance.suggestions().map((p) => p.id)).toEqual([1]);
  });

  it('forgets the preselected place as soon as another one is typed', () => {
    const f = open(2);
    f.componentInstance.onQuery('Шаурма');
    f.componentInstance.stars.set(5);
    f.nativeElement.querySelector('.send').click();
    f.detectChanges();
    http.expectNone(() => true);
    expect(f.nativeElement.querySelector('.err').textContent).toContain('Вибери заклад');
  });

  it('lists every branch with its street and lets the keyboard pick one', () => {
    const f = open(null);
    const branches = Array.from({ length: 9 }, (_, i) => ({ ...place(20 + i, 'Я люблю кебаб'), address: `вулиця Зелена, ${i + 1}, Львів, Львівська область, Україна, 79000` }));
    f.componentRef.setInput('places', branches);
    f.componentInstance.onQuery('люблю');
    f.detectChanges();
    const options = [...f.nativeElement.querySelectorAll('.sug button')] as HTMLButtonElement[];
    expect(options).toHaveLength(9);
    expect(options[8]!.textContent).toContain('вулиця Зелена, 9');
    options[8]!.click();
    f.detectChanges();
    expect(f.componentInstance.selected()?.id).toBe(28);
    expect(f.nativeElement.querySelector('.sug')).toBeNull();
    expect(f.nativeElement.querySelector('.picked').textContent).toContain('вулиця Зелена, 9');
  });

  it('finds a branch by its street', () => {
    const f = open(null);
    f.componentRef.setInput('places', [{ ...place(31, 'Doner'), address: 'вулиця Галицька, 15' }, { ...place(32, 'Doner'), address: 'вулиця Зелена, 2' }]);
    f.componentInstance.onQuery('doner зелена');
    expect(f.componentInstance.suggestions().map((p) => p.id)).toEqual([32]);
  });

  it('posts the review and reports a cooldown in days', () => {
    const f = open();
    f.componentInstance.stars.set(5);
    f.componentInstance.text.set('топ');
    f.nativeElement.querySelector('.send').click();
    const req = http.expectOne('/api/places/2/reviews');
    expect(req.request.body).toMatchObject({ stars: 5, text: 'топ' });
    req.flush({ error: { code: 'cooldown', message: '', retryAfterSec: 3 * 86400 + 5 } }, { status: 429, statusText: 'Too Many' });
    f.detectChanges();
    expect(f.nativeElement.querySelector('.err').textContent).toContain('через 4 дн.');
  });

  it('resets the single-use Turnstile token after a failed submit', async () => {
    const reset = vi.fn();
    window.turnstile = { render: (_el, o) => ((o['callback'] as (t: string) => void)('tok-1'), 'w1'), reset, remove: () => {} };
    TestBed.inject(ConfigStore).config.set({ allowGuestReviews:true, turnstileSiteKey: 'site', mapsBrowserKey: null, mapId: null, googleClientId: null, mapProvider: 'maplibre' });
    const f = open();
    await f.whenStable();
    await new Promise((r) => setTimeout(r));
    f.componentInstance.stars.set(4);
    f.nativeElement.querySelector('.send').click();
    const req = http.expectOne('/api/places/2/reviews');
    expect(req.request.body.turnstileToken).toBe('tok-1');
    req.flush({ error: { code: 'rate_limited', message: '' } }, { status: 429, statusText: 'Too Many' });
    expect(reset).toHaveBeenCalledWith('w1');
    f.nativeElement.querySelector('.send').click();
    expect(http.expectOne('/api/places/2/reviews').request.body.turnstileToken).toBeUndefined();
    delete window.turnstile;
  });

  it('hides the nickname field for logged-in users', () => {
    TestBed.inject(AuthStore).me.set({ id: 1, nickname: 'oleg', displayName: 'oleg', firstName: null, lastName: null, avatarUrl: null, role: 'user', showRealName: false, hideFromLeaderboard: false, lang: null });
    const f = open();
    expect(f.nativeElement.querySelector('input[name=nickname]')).toBeNull();
    expect(f.nativeElement.querySelector('.hint')).toBeNull();
  });
});
