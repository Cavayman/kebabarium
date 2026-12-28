import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../auth/auth.store';
import { ConfigStore } from '../core/config.store';
import { provideTestI18n } from '../core/testing';
import { MAP_PROVIDER_FACTORY } from '../map/map-provider';
import { FakeMapProvider } from '../map/testing';
import { PlaceCardComponent } from '../place/place-card.component';
import { ReviewFormComponent } from '../review/review-form.component';
import { HomePage } from './home.page';

describe('Published map reviews', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refreshes the marker and open card on success without waiting for polling', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const map = new FakeMapProvider();
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n(),
      { provide: MAP_PROVIDER_FACTORY, useValue: async () => map },
    ] }).overrideComponent(HomePage, { set: { template: `
      <kb-map [city]="currentCity()!" [places]="mapPlaces()" [columns]="true" providerKind="maplibre" />
      @if (selectedId(); as id) {
        <kb-place-card [placeId]="id" [summary]="selected()" [(rating)]="rating" (loaded)="detail.set($event)" (rated)="onRated($event)" />
      }
    ` } });
    await TestBed.compileComponents();
    const http = TestBed.inject(HttpTestingController);
    const cfg = TestBed.inject(ConfigStore);
    vi.spyOn(cfg, 'load').mockResolvedValue();
    cfg.cities.set([{ id: 1, slug: 'lviv', name: 'Львів', nameEn: 'Lviv', center: { lat: 49.832, lng: 24.022 }, zoom: 12.4, bbox: [23.9, 49.76, 24.13, 49.9], spots: 1 }]);
    const login = TestBed.inject(AuthStore).login('test-credential');
    http.expectOne('/api/auth/google').flush({ me: { id: 2, displayName: 'Тест', role: 'user' } });
    await login;
    const f = TestBed.createComponent(HomePage);
    f.componentRef.setInput('city', 'lviv');
    f.detectChanges();
    const place = { id: 150, name: 'Тест', lat: 49.84, lng: 24.01, score: 4.4, ourScore: 4.4, ourCount: 1, googleRating: null, status: 'open', reviews: [], nearby:[],branches:[],facts:null,movedFrom: [] };
    const url = '/api/cities/lviv/places';
    http.expectOne('/api/cities/lviv/stats').flush({});
    http.expectOne(url).flush(null, { status: 503, statusText: 'Down' });
    expect(f.componentInstance.placesFailed()).toBe(true);
    f.componentInstance.loadPlaces('lviv');
    http.expectOne(url).flush([place]);
    expect(f.componentInstance.placesFailed()).toBe(false);
    f.componentInstance.selectedId.set(150);
    f.detectChanges();
    http.expectOne('/api/places/150').flush(place);
    await f.whenStable();
    const layer=f.componentInstance.map()!;
    const canvas=f.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(canvas,{clientWidth:{value:800},clientHeight:{value:2000}});
    layer.refreshLabels();
    vi.spyOn(f.componentInstance.map()!, 'drop').mockImplementation(() => {});
    f.componentInstance.rating.set(5);
    f.detectChanges();
    const form = f.debugElement.query(By.directive(ReviewFormComponent)).componentInstance as ReviewFormComponent;
    expect(form.stars()).toBe(5);
    form.send();
    const post = http.expectOne('/api/places/150/reviews');
    expect(post.request.body.stars).toBe(5);
    post.flush({ id: 1, status: 'published' }, { status: 201, statusText: 'Created' });
    const refresh = http.expectOne(url);
    expect(refresh.request.cache).toBe('reload');
    const updated = { ...place, score: 4.7, ourScore: 4.7, ourCount: 2 };
    refresh.flush([updated]);
    f.detectChanges();
    http.expectOne('/api/places/150').flush(updated);
    f.detectChanges();
    expect(f.debugElement.query(By.directive(PlaceCardComponent)).componentInstance.detail().ourScore).toBe(4.7);
    expect(f.debugElement.query(By.directive(ReviewFormComponent))).toBeNull();
    f.componentInstance.selectedId.set(null);
    f.detectChanges();
    layer.refreshLabels();
    expect(layer.ninjas()[0]?.place.ourScore).toBe(4.7);
    http.verify();
  });
});
