import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PlaceSummary } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { AuthUiStore } from '../auth/auth-ui.store';
import { ConfigStore } from '../core/config.store';
import { provideTestI18n } from '../core/testing';
import { ReviewFormComponent } from './review-form.component';

const place = (id: number, name: string, status: PlaceSummary['status'] = 'open'): PlaceSummary => ({
  id, name, lat: 0, lng: 0, district: null, address: null, status, deadReason: null, movedToPlaceId: null, chainId: null, chainName: null,
  logoUrl: null, score: 4, ourScore: null, ourCount: 0, googleRating: null, googleRatingCount: null, googleAttribution: false, reviewCount: 0,
});

describe('ReviewFormComponent', () => {
  let http: HttpTestingController;

  function open(spot = place(2, 'Doner біля Ринку'), initial = 0) {
    const f = TestBed.createComponent(ReviewFormComponent);
    f.componentRef.setInput('place', spot);
    f.componentRef.setInput('initial', initial);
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
    const form = f.componentInstance;
    form.stars.set(4);
    form.text.set('мій відгук');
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
    expect(form.text()).toBe('мій відгук');
    expect(form.stars()).toBe(4);
  });

  it('requires stars before sending', () => {
    const f = open();
    f.nativeElement.querySelector('.send').click();
    f.detectChanges();
    expect(f.nativeElement.querySelector('.err').textContent).toContain('Постав оцінку зірками');
    http.expectNone(() => true);
  });

  it('starts with the stars chosen before it opened and tells the character about every change', () => {
    const seen: number[] = [];
    const f = TestBed.createComponent(ReviewFormComponent);
    f.componentInstance.starsChange.subscribe(n => seen.push(n));
    f.componentRef.setInput('place', place(2, 'Doner'));
    f.componentRef.setInput('initial', 4);
    f.detectChanges();
    f.componentInstance.choose(2);
    expect(seen).toEqual([4, 2]);
  });

  it('keeps an unsent draft when the card is closed and opened again', () => {
    const first = open();
    first.componentInstance.choose(3);
    first.componentInstance.text.set('соусу мало');
    first.detectChanges();
    first.destroy();
    expect(open(place(5, 'Інший')).componentInstance.text()).toBe('');
    const again = open().componentInstance;
    expect(again.text()).toBe('соусу мало');
    expect(again.stars()).toBe(3);
  });

  it('does not send a rating for a closed place', () => {
    const f = open(place(12, 'Патона', 'dead'), 5);
    f.nativeElement.querySelector('.send').click();
    f.detectChanges();
    http.expectNone(() => true);
    expect(f.nativeElement.querySelector('.err').textContent).toContain('не працює');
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
