import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import type { City, Me } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { ConfigStore } from '../core/config.store';
import { provideTestI18n } from '../core/testing';
import { GroupsPage, groupSpots, type Post } from './groups.page';

describe('Private boards', () => {
  it('only counts votes, breaks ties by turnout and keeps unrated spots in the feed', () => {
    const posts = [
      { placeId: 1, stars: null },
      { placeId: 2, stars: 4 },
      { placeId: 3, stars: 3 },
      { placeId: 3, stars: 5 },
      { placeId: 3, stars: null },
    ] as Post[];
    expect(groupSpots(posts, false).map((c) => c.place.placeId)).toEqual([1, 2, 3]);
    expect(groupSpots(posts, true).map((c) => [c.place.placeId, c.score, c.count])).toEqual([
      [3, 4, 2],
      [2, 4, 1],
    ]);
  });
  it('shares a place only in the chosen group and loads the updated score', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
    });
    const http = TestBed.inject(HttpTestingController);
    const cfg = TestBed.inject(ConfigStore);
    vi.spyOn(cfg, 'load').mockResolvedValue();
    cfg.cities.set([{ slug: 'lviv', name: 'Львів', id: 1 } as City]);
    TestBed.inject(AuthStore).me.set({ id: 7 } as Me);
    const f = TestBed.createComponent(GroupsPage),
      c = f.componentInstance;
    f.detectChanges();
    await Promise.resolve();
    http.expectOne('/api/cities/lviv/places').flush([{ id: 8, name: 'Doner', address: 'Main' }]);
    await Promise.resolve();
    await Promise.resolve();
    http.expectOne('/api/groups').flush([{ id: 'a', name: 'Crew', members: 1, ownerId: 7 }]);
    await Promise.resolve();
    const data = { members: [{ id: 7, name: 'Mia' }], posts: [], invite: 'token' };
    http.expectOne('/api/groups/a').flush(data);
    await f.whenStable();
    c.query.set('don');
    c.pick(c.results()[0]!);
    c.note.set('Love');
    c.stars.set(5);
    c.publish();
    const put = http.expectOne('/api/groups/a/posts');
    expect(put.request.body).toEqual({ placeId: 8, note: 'Love', stars: 5 });
    put.flush({ ok: true });
    await Promise.resolve();
    http
      .expectOne('/api/groups/a')
      .flush({ ...data, posts: [{ ...put.request.body, id: 1, userId: 7, name: 'Doner', city: 'lviv' }] });
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Love');
    expect(c.cards()[0]?.score).toBe(5);
    http.verify();
  });
});
