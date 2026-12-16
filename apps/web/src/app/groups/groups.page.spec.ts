import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { City, Me } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { ConfigStore } from '../core/config.store';
import { provideTestI18n } from '../core/testing';
import { GroupsPage, groupSpots, type Post } from './groups.page';

describe('Private boards', () => {
  it('redeems the slug and fragment as guest, then reloads the conversation as a Google member', async () => {
    const invite = '33f60bfc-3792-484c-909d-4ddd68933418';
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              fragment: invite,
              paramMap: convertToParamMap({ slug: 'wrap-club' }),
              queryParamMap: convertToParamMap({}),
              data: {},
            },
          },
        },
      ],
    });
    const http = TestBed.inject(HttpTestingController),
      auth = TestBed.inject(AuthStore);
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    auth.loaded.set(true);
    const f = TestBed.createComponent(GroupsPage),
      c = f.componentInstance;
    http.expectOne('/api/player').flush(null);
    f.detectChanges();
    c.nick.set('Buddy');
    const enter = c.enter();
    http.expectOne('/api/player/guest').flush({ guest: 1, id: 91, name: 'Buddy' });
    await enter;
    f.detectChanges();
    const join = http.expectOne('/api/groups/join');
    expect(join.request.body).toEqual({ invite, slug: 'wrap-club' });
    join.flush({ id: 'crew' });
    await Promise.resolve();
    for (const id of [91, 92]) {
      if (id === 92) {
        auth.me.set({ id } as Me);
        f.detectChanges();
      }
      http.expectOne('/api/groups').flush([{ id: 'crew', ownerId: 7, name: 'Crew', members: 2 }]);
      await Promise.resolve();
      http.expectOne('/api/groups/crew').flush({ members: [{ id, name: 'Buddy', cuts: 14 }], posts: [], invite: null });
      await vi.waitFor(() => expect(c.busy()).toBe(false));
      f.detectChanges();
      http
        .expectOne('/api/groups/crew/activity')
        .flush({ plans: [], debts: [], messages: [{ id: 5, author: id, message: 'Hi', created: 10 }] });
      await f.whenStable();
      f.detectChanges();
      expect(f.nativeElement.querySelector('.bubble.mine').textContent).toContain('Hi');
      expect(c.me()?.id).toBe(id);
      localStorage.removeItem('kb.room.' + id);
    }
    http.verify();
  });
  it('opens the last signed-in room even when the city catalog fails', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
    });
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockRejectedValue(new Error('catalog'));
    TestBed.inject(AuthStore).me.set({ id: 812 } as Me);
    localStorage.setItem('kb.room.812', 'second');
    const f = TestBed.createComponent(GroupsPage);
    f.detectChanges();
    http.expectOne('/api/groups').flush([
      { id: 'first', name: 'First', ownerId: 7, members: 2 },
      { id: 'second', name: 'Crew', ownerId: 812, members: 1 },
    ]);
    await Promise.resolve();
    http.expectOne('/api/groups/second').flush({ members: [], posts: [], invite: 'token' });
    await f.whenStable();
    f.detectChanges();
    http.expectOne('/api/groups/second/activity').flush({ plans: [], debts: [], messages: [] });
    expect(f.nativeElement.querySelector('.profile h2').textContent).toContain('Crew');
    expect(f.nativeElement.querySelectorAll('.switch button')).toHaveLength(2);
    localStorage.removeItem('kb.room.812');
    http.verify();
  });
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
    c.roomMode.set('board');
    http.expectOne('/api/groups/a').flush(data);
    await f.whenStable();
    c.query.set('don');
    c.pick(c.results()[0]!);
    f.detectChanges();
    f.nativeElement.querySelector('.stars button:last-child').click();
    f.detectChanges();
    f.nativeElement.querySelector('.quip').click();
    f.detectChanges();
    expect(f.nativeElement.querySelector('textarea').value).toBe('Мені дві. Я на дієті.');
    expect(f.nativeElement.querySelector('.quip')).toBeNull();
    c.note.set('Love');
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
    c.manage('rename');
    f.detectChanges();
    const dialog = f.nativeElement.querySelector('dialog');
    expect(dialog.open).toBe(true);
    dialog.querySelector('button').click();
    f.detectChanges();
    expect(f.nativeElement.querySelector('dialog')).toBeNull();
    http.verify();
  });

  it('joins by invitation and combines the two friends’ scores after a vote', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
    });
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    TestBed.inject(AuthStore).me.set({ id: 9 } as Me);
    const f = TestBed.createComponent(GroupsPage),
      c = f.componentInstance;
    f.detectChanges();
    await Promise.resolve();
    http.expectOne('/api/groups').flush([]);
    await vi.waitFor(() => expect(c.busy()).toBe(false));
    c.invite.set('https://example.org/groups#token');
    c.create(true);
    const join = http.expectOne('/api/groups/join');
    expect(join.request.body).toEqual({ invite: 'token' });
    join.flush({ id: 'a' });
    await Promise.resolve();
    http.expectOne('/api/groups').flush([{ id: 'a', name: 'Crew', ownerId: 7, members: 2 }]);
    await Promise.resolve();
    const members = [
      { id: 7, name: 'Mia' },
      { id: 9, name: 'Leo' },
    ];
    const post = { id: 1, userId: 7, placeId: 8, name: 'Doner', city: 'lviv', stars: 3, note: 'Mid' };
    c.roomMode.set('board');
    http.expectOne('/api/groups/a').flush({ members, posts: [post], invite: null });
    await vi.waitFor(() => expect(c.busy()).toBe(false));
    f.detectChanges();
    expect(f.nativeElement.querySelector('input[readonly]')).toBeNull();
    expect(f.nativeElement.querySelector('.post .link')).toBeNull();
    f.nativeElement.querySelector('.card button').click();
    f.detectChanges();
    expect(c.note()).toBe('');
    c.stars.set(5);
    c.publish();
    http.expectOne('/api/groups/a/posts').flush({ ok: true });
    await Promise.resolve();
    http
      .expectOne('/api/groups/a')
      .flush({ members, posts: [post, { ...post, id: 2, userId: 9, stars: 5, note: 'Great' }], invite: null });
    await f.whenStable();
    c.ranked.set(true);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.rating').textContent).toContain('4.0');
    expect(f.nativeElement.querySelectorAll('.post .link')).toHaveLength(1);
    http.verify();
  });
});
