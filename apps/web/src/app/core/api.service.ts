import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ChatMessage,
  ChatResponse,
  City,
  CityStats,
  FeedResponse,
  LeaderboardKind,
  LeaderboardRow,
  LoginResponse,
  Me,
  NearResponse,
  PlaceDetail,
  PlaceSummary,
  ReviewItem,
  ReviewResult,
  ReviewSource,
  ReviewSubmit,
  RuntimeConfig,
} from '@kebabarium/shared';
import { tap, type Observable } from 'rxjs';

export interface MyRatings {
  history: Array<ReviewItem & { status: string }>;
  top: Array<PlaceSummary & { myStars: number; citySlug: string }>;
  count: number;
}

export interface MePatch {
  nickname?: string;
  showRealName?: boolean;
  hideFromLeaderboard?: boolean;
  lang?: 'uk' | 'en' | 'pl';
}

const params = (o: Record<string, string | number | undefined | null>) =>
  new HttpParams({ fromObject: Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as Record<string, string> });

export type Candidate = { name: string } & (
  { url: string; nearby: string[]; lat: number; lng: number } |
  { id: number; address: string | null; mentions: number }
);

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  requestCity(country:string,city:string) {
    return this.http.put<{slug:string|null}>('/api/me/city-request',{country,city});
  }
  withdrawCity() { return this.http.delete<void>('/api/me/city-request'); }
  decideCity(country:string,cityKey:string,approved:boolean) {
    return this.http.put<void>('/api/admin/city-request',{country,cityKey,approved});
  }
  config(): Observable<RuntimeConfig> {
    return this.http.get<RuntimeConfig>('/api/config');
  }
  cities(): Observable<City[]> {
    return this.http.get<City[]>('/api/cities');
  }
  private ratingsDirty = false;
  places(city: string, fresh = false): Observable<PlaceSummary[]> {
    const reload = fresh || this.ratingsDirty;
    if (!reload) return this.http.get<PlaceSummary[]>(`/api/cities/${city}/places`);
    return this.http.get<PlaceSummary[]>(`/api/cities/${city}/places`, {
      cache: 'reload', headers: { 'X-Map-Refresh': '1' },
    }).pipe(tap(() => { this.ratingsDirty = false; }));
  }
  place(id: number, limit?: number, offset?: number): Observable<PlaceDetail> {
    return this.http.get<PlaceDetail>(`/api/places/${id}`, { params: params({ limit, offset }) });
  }
  feed(city: string, q: { since?: string; source?: 'all' | ReviewSource; limit?: number } = {}): Observable<FeedResponse> {
    return this.http.get<FeedResponse>(`/api/cities/${city}/feed`, { params: params(q) });
  }
  chat(city: string, after?: number): Observable<ChatResponse> {
    return this.http.get<ChatResponse>(`/api/cities/${city}/chat`, { params: params({ after }) });
  }
  say(city: string, text: string): Observable<ChatMessage> {
    return this.http.post<ChatMessage>(`/api/cities/${city}/chat`, { text });
  }
  leaderboard(city: string, kind: LeaderboardKind): Observable<LeaderboardRow[]> {
    return this.http.get<LeaderboardRow[]>(`/api/cities/${city}/leaderboard`, { params: params({ kind }) });
  }
  stats(city: string): Observable<CityStats> {
    return this.http.get<CityStats>(`/api/cities/${city}/stats`);
  }
  near(lat: number, lng: number, r?: 1 | 2 | 5): Observable<NearResponse> {
    return this.http.get<NearResponse>('/api/places/near', { params: params({ lat, lng, r }) });
  }
  submitReview(placeId: number, body: ReviewSubmit): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(`/api/places/${placeId}/reviews`, body).pipe(tap(() => { this.ratingsDirty = true; }));
  }
  editRating(placeId: number, body: { stars: number; text?: string }): Observable<ReviewResult> {
    return this.http.put<ReviewResult>(`/api/places/${placeId}/rating`, body).pipe(tap(() => { this.ratingsDirty = true; }));
  }
  deleteRating(placeId: number): Observable<void> {
    return this.http.delete<void>(`/api/places/${placeId}/rating`).pipe(tap(() => { this.ratingsDirty = true; }));
  }
  me(): Observable<Me | null> {
    return this.http.get<Me | null>('/api/me');
  }
  login(credential: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>('/api/auth/google', { credential });
  }
  logout(): Observable<unknown> {
    return this.http.post('/api/auth/logout', {});
  }
  updateMe(patch: MePatch): Observable<Me> {
    return this.http.patch<Me>('/api/me', patch);
  }
  myRatings(): Observable<MyRatings> {
    return this.http.get<MyRatings>('/api/me/ratings');
  }

  // ---------- admin ----------
  admin = {
    candidates: (source: 'osm' | 'reviews', city: string) =>
      this.http.post<Candidate[]>('/api/admin/candidates/' + source, {}, { params: { city } }),
    overview: (city: string) => this.http.get<AdminOverview>('/api/admin/overview', { params: params({ city }) }),
    places: (q: { city?: string; status?: string; q?: string; deadCandidate?: 1; page?: number; sort?: AdminPlaceSort }) =>
      this.http.get<{ items: AdminPlace[]; total: number; page: number }>('/api/admin/places', { params: params(q) }),
    patchPlace: (id: number, patch: Partial<Pick<AdminPlace, 'name' | 'chainId' | 'logoUrl' | 'district' | 'status'>> & { deadCandidate?: boolean }) =>
      this.http.patch<AdminPlace>(`/api/admin/places/${id}`, patch),
    moveTo: (id: number, otherId: number) => this.http.post(`/api/admin/places/${id}/move-to/${otherId}`, {}),
    chains: (city = 'lviv') => this.http.get<AdminChain[]>('/api/admin/chains', { params: params({ city }) }),
    createChain: (b: { name: string; cityId?: number; logoUrl?: string | null }) => this.http.post<AdminChain>('/api/admin/chains', b),
    patchChain: (id: number, b: { name?: string; logoUrl?: string | null }) => this.http.patch<AdminChain>(`/api/admin/chains/${id}`, b),
    deleteChain: (id: number) => this.http.delete<void>(`/api/admin/chains/${id}`),
    reviews: (status: 'pending' | 'held', page = 1) =>
      this.http.get<{ items: AdminReview[]; page: number }>('/api/admin/reviews', { params: params({ status, page }) }),
    approve: (id: number) => this.http.post(`/api/admin/reviews/${id}/approve`, {}),
    hide: (id: number) => this.http.post(`/api/admin/reviews/${id}/hide`, {}),
    hideIdentity: (ratingId: number) => this.http.post<{ hidden: number }>('/api/admin/reviews/hide-identity', { ratingId }),
    bans: () => this.http.get<AdminBan[]>('/api/admin/bans'),
    ban: (b: { ratingId: number; kind: 'ip_prefix' | 'device' | 'user'; days: number | null; reason?: string }) =>
      this.http.post<AdminBan>('/api/admin/bans', b),
    unban: (id: number) => this.http.delete<void>(`/api/admin/bans/${id}`),
    sync: (kind: 'discovery' | 'refresh' | 'threads' | 'all') => this.http.post<{ runId: number }>('/api/admin/sync', { kind }),
    syncRuns: () => this.http.get<AdminSyncRun[]>('/api/admin/sync-runs'),
    chat: (city: string) => this.http.get<AdminChatMessage[]>('/api/admin/chat', { params: params({ city }) }),
    hideChat: (id: number) => this.http.delete<void>(`/api/admin/chat/${id}`),
    scan: (city: string,remaining?:number) => this.http.post<AdminScanChunk>('/api/admin/scan', remaining?{city,remaining}:{city}),
    ratings: (city:string) =>
      this.http.post<{ runId: number; done: number; remaining: number; externalAdded: number; error: string | null; notes: string[] }>('/api/admin/ratings', {city}),
    budget: () => this.http.get<{ month: string; usage: { sku: string; used: number; cap: number }[] }>('/api/admin/budget'),
    settings: () => this.http.get<AdminSettingsResponse>('/api/admin/settings'),
    saveSettings: (patch: Partial<SearchSettings>) => this.http.put<AdminSettingsResponse>('/api/admin/settings', patch),
  };
}

export interface AdminPlace {
  id: number;
  name: string;
  address: string | null;
  district: string | null;
  chainId: number | null;
  chainName: string | null;
  logoUrl: string | null;
  status: 'open' | 'closed_temp' | 'dead' | 'hidden';
  deadReason: string | null;
  deadCandidate: boolean;
  movedToPlaceId: number | null;
  googleRating: number | null;
  googleRatingCount: number | null;
  googlePlaceId: string | null;
  lastSeenAt: string | null;
  lat: number;
  lng: number;
}

export type AdminPlaceSort = 'name' | 'rating' | 'reviews' | 'newest' | 'seen';

export interface AdminChatMessage {
  id: number;
  author: string | null;
  userId: number;
  text: string;
  status: 'visible' | 'hidden';
  createdAt: string;
}

/** Per-city numbers for the admin overview (all counted server-side from the data). */
export type LaunchTotals = Record<'visits'|'plays'|'opens'|'nearby'|'creates'|'joins'|'returns_next', number>;
export interface AdminOverview {
  cityRequests?: {country:string;cityKey:string;city:string;votes:number;approved:0|1|null}[];
  channels?: (LaunchTotals & { channel:string })[];
  launch?: LaunchTotals;
  city: { slug: string; name: string };
  places: { total: number; open: number; closedTemp: number; dead: number; hidden: number; unrated: number; deadCandidates: number };
  reviews: { published: number; pending: number; held: number; google: number; threads: number };
  lastSyncAt: string | null;
  lastScanAt: string | null;
}

export interface AdminChain {
  id: number;
  name: string;
  slug: string;
  logoUrl: string | null;
  cityId: number | null;
  spots?: number;
}

export interface AdminReview {
  id: number;
  placeId: number;
  placeName: string;
  stars: number;
  text: string | null;
  nickname: string | null;
  userId: number | null;
  userNickname: string | null;
  reasons: string[];
  createdAt: string;
  anonymous: boolean;
  identity: { network: string; ip: string; device: string };
}

export interface AdminBan {
  id: number;
  kind: string;
  value: string;
  reason: string | null;
  until: string | null;
  createdAt: string;
}

/** One chunk of a full city scan: `done` of `total` search pairs were finished by this request. */
export interface AdminScanChunk {
  detailsFetched?: number;
  runId: number;
  done: number;
  total: number;
  cursor: number;
  placesAdded: number;
  callsUsed: number;
  error: string | null;
  notes: string[];
}

export interface AdminSyncRun {
  id: number;
  kind: string;
  startedAt: string;
  finishedAt: string | null;
  callsUsed: number;
  placesAdded: number;
  placesUpdated: number;
  markedDead: number;
  externalAdded: number;
  threadsStatus: string | null;
  error: string | null;
  notes: string | null;
}

/** Admin-editable search and sync settings (worker: src/sync/settings.ts). */
export interface SearchSettings {
  queries: string[];
  threadsQueries: string[];
  tileKm: number;
  maxPagesPerSearch: number;
  discoveryCallsPerRun: number;
  scanCallsPerRequest: number;
  refreshPerRun: number;
  threadsPerRun: number;
  deadNotSeenDays: number;
  deadNoActivityDays: number;
  caps: Record<string, number>;
}
export type NumericSetting = Exclude<keyof SearchSettings, 'queries' | 'threadsQueries' | 'caps'>;
export interface AdminSettingsResponse {
  settings: SearchSettings;
  defaults: SearchSettings;
  bounds: Record<NumericSetting, [number, number]>;
  capMax: Record<string, number>;
}
