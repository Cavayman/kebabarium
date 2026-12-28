import worker from '../src/index';
import {vi} from 'vitest';
import { createExecutionContext,env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { cookieFrom, googleIdToken, MUTATE_HEADERS, seedDev } from './helpers';

const url = (p: string) => `http://kb.test${p}`;
let admin: string;
let user: string;

async function loginAs(sub: string, email: string) {
  const credential = await googleIdToken({ sub, email });
  const res = await SELF.fetch(url('/api/auth/google'), { method: 'POST', headers: MUTATE_HEADERS, body: JSON.stringify({ credential }) });
  return cookieFrom(res, 'kb_session')!;
}

const call = (method: string, path: string, cookie: string, body?: unknown) =>
  SELF.fetch(url(path), {
    method,
    headers: { ...MUTATE_HEADERS, Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  await seedDev();
  admin = await loginAs('admin-1', 'admin@example.com');
  user = await loginAs('user-1', 'user1@example.com');
});

describe('reviewed discovery',()=>{
  const path='/api/admin/discover';
  const candidate={source:'osm',ref:'node/954',name:'I Love Kebab',address:'Test 4',lat:49.81,lng:24.1,category:'kebab'};
  const request={city:'lviv',candidate,evidence:'On site',neighbors:[],reviewed:true};
  it('keeps city previews private and activates only with an explicit first publication',async()=>{
    const preview={...request,city:'lutsk',candidate:{...candidate,lat:50.74,lng:25.34}};
    expect((await call('GET',path+'/sample?city=lutsk',user)).status).toBe(403);
    expect((await call('POST',path+'/compare',user,{city:'lutsk'})).status).toBe(403);
    await env.DB.prepare("INSERT INTO discovery_samples(slug,sample) VALUES('lutsk','{}')").run();
    expect(await (await call('GET',path+'/sample?city=lutsk',admin)).json()).toEqual({});
    expect(await (await call('GET',path+'/catalog?city=lutsk',admin)).json()).toEqual([]);
    expect((await call('POST',path+'/add',admin,preview)).status).toBe(409);
    expect(await env.DB.prepare("SELECT id FROM cities WHERE slug='lutsk'").first()).toBeNull();
    const published=await call('POST',path+'/add',admin,{...preview,activate:true});
    expect(published.status).toBe(201);
    expect(await published.json()).toMatchObject({cityId:expect.any(Number)});
    const collision={...preview,activate:true,city:'ternopil',candidate:{...candidate,lat:49.55,lng:25.6}};
    expect((await call('POST',path+'/add',admin,collision)).status).toBe(409);
    expect(await env.DB.prepare("SELECT id FROM cities WHERE slug='ternopil'").first()).toBeNull();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM places WHERE discovery_key='osm:node/954' AND city_id=(SELECT id FROM cities WHERE slug='lutsk')"),
      env.DB.prepare("DELETE FROM cities WHERE slug='lutsk'"),
      env.DB.prepare("DELETE FROM discovery_samples WHERE slug='lutsk'"),
    ]);
  });
  it('compares Google IDs within the preview city and returns only counts',async()=>{
    const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async (input,init)=>{
      expect(String(input)).toBe('https://places.googleapis.com/v1/places:searchText');
      expect(new Headers(init?.headers).get('X-Goog-FieldMask')).toBe('places.id,nextPageToken');
      const query=JSON.parse(String(init?.body));
      expect(query.locationRestriction.rectangle.low).toEqual({latitude:49.5,longitude:25.52});
      return Response.json({places:[{id:'private_id'},{id:'private_id'}]});
    });
    try{
      const res=await worker.fetch(new Request(url(path+'/compare'),{method:'POST',headers:{...MUTATE_HEADERS,Cookie:admin},
        body:JSON.stringify({city:'ternopil'})}),{...env,GOOGLE_PLACES_KEY:'fake'},createExecutionContext());
      expect(res.status).toBe(200);
      const stats=await res.json<{total:number;calls:number;queries:{added:number}[]}>();
      expect(stats).toMatchObject({total:1,calls:8});
      expect(stats.queries.map(q=>q.added)).toEqual([1,0,0,0,0,0,0,0]);
      expect(JSON.stringify(stats)).not.toContain('private_id');
    }finally{spy.mockRestore();}
  });
  it('requires an administrator, explicit review and a valid in-city reference',async()=>{
    expect((await call('GET',path+'/catalog?city=lviv',user)).status).toBe(403);
    expect((await call('POST',path+'/search',user,{city:'lviv',source:'osm'})).status).toBe(403);
    expect((await call('POST',path+'/add',user,request)).status).toBe(403);
    for(const change of [{reviewed:false},{evidence:''},{candidate:{...candidate,lat:0}},{candidate:{...candidate,ref:'fake'}}]){
      expect((await call('POST',path+'/add',admin,{...request,...change})).status).toBe(400);
    }
    expect((await call('POST',path+'/search',admin,{city:'none',source:'osm'})).status).toBe(404);
  });
  it('includes existing entries in searches without inserting candidates',async()=>{
    const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async ()=>Response.json({elements:[
      {type:'node',id:15,lat:49.8418,lon:24.0318,tags:{name:'Doner біля Ринку'}},
      {type:'way',id:16,center:{lat:49.81,lon:24.1},tags:{name:'Test',cuisine:'pizza;kebab'}},
      {type:'node',id:17,lat:0,lon:0,tags:{name:'Far Kebab'}}
    ]}));
    try{
      const res=await worker.fetch(new Request(url(path+'/search'),{method:'POST',headers:{...MUTATE_HEADERS,Cookie:admin},
        body:JSON.stringify({city:'lviv',source:'osm'})}),env,createExecutionContext());
      expect(await res.json()).toMatchObject([{ref:'node/15'},{ref:'way/16'}]);
      expect(await env.DB.prepare('SELECT id FROM places WHERE discovery_key IS NOT NULL').first()).toBeNull();
    }finally{spy.mockRestore();}
  });
  it('uses only recent OSM snapshots on failure and keeps the catalogue private', async () => {
    const captured = [{ source: 'osm', ref: 'node/1' }];
    const read = vi.spyOn(caches.default, 'match');
    const upstream = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, {status:400}));
    try {
      for (const [hours, state] of [[0, 'HIT'], [2, 'STALE'], [25, null]] as const) {
        read.mockResolvedValueOnce(Response.json(captured, {
          headers:{'X-Scanned-At': String(Date.now() - 3600000 * hours)},
        }));
        const res = await worker.fetch(new Request(url(path+'/search'), {
          method:'POST', headers:{...MUTATE_HEADERS, Cookie:admin},
          body:JSON.stringify({city:'lviv',source:'osm'}),
        }), env, createExecutionContext());
        expect(res.headers.get('X-OSM-Cache')).toBe(state);
        if (state) {
          expect(res.headers.get('Cache-Control')).toBe('no-store');
          expect(await res.json()).toEqual(captured);
        } else expect(res.status).toBe(503);
      }
      expect(upstream).toHaveBeenCalledTimes(2);
    } finally {
      read.mockRestore();
      upstream.mockRestore();
    }
  });
  it('persists provenance and blocks replays, renamed source records and duplicates including hidden places',async()=>{
    const res=await call('POST',path+'/add',admin,request);
    expect(res.status).toBe(201);
    const added=await res.json<{id:number}>();
    const row=await env.DB.prepare('SELECT google_place_id,discovery_key,discovery_review FROM places WHERE id=?').bind(added.id).first<{discovery_review:string}>();
    expect(row).toMatchObject({google_place_id:null,discovery_key:'osm:node/954'});
    expect(JSON.parse(row!.discovery_review)).toMatchObject({evidence:'On site',reviewer:expect.any(Number)});
    await env.DB.prepare("UPDATE places SET status='hidden' WHERE id=?").bind(added.id).run();
    expect(await (await call('GET',path+'/catalog?city=lviv',admin)).json()).toContainEqual(expect.objectContaining({id:added.id,status:'hidden'}));
    for(const change of [{},{name:'Different',lat:49.88},{name:'Я ♥ Кебаб',ref:'node/999'}]){
      expect((await call('POST',path+'/add',admin,{...request,candidate:{...candidate,...change}})).status).toBe(409);
    }
  });
  it('requires acknowledgement of neighbors but allows two brands at one address',async()=>{
    const other={...candidate,ref:'node/955',name:'Another kebab',lat:49.8418,lng:24.0318,address:'Ринок 14'};
    expect((await call('POST',path+'/add',admin,{...request,candidate:other})).status).toBe(409);
    expect((await call('POST',path+'/add',admin,{...request,candidate:other,neighbors:[2]})).status).toBe(201);
  });
  it('lets an open source confirm an existing place and publishes only safe details',async()=>{
    const place=await env.DB.prepare('SELECT id,name,address,lat,lng FROM places WHERE id=1').first<{id:number;name:string;address:string;lat:number;lng:number}>();
    const record={...candidate,ref:'node/7001',name:place!.name,address:place!.address,lat:place!.lat,lng:place!.lng,
      facts:{hours:'Mo-Su 10:00-22:00',phone:'+380 67 111 22 33',website:'javascript:alert(1)'}};
    const confirm=(cookie:string|undefined,change={},placeId=1)=>call('POST',path+'/confirm',cookie as string,{city:'lviv',placeId,candidate:{...record,...change}});
    expect((await confirm(user)).status).toBe(403);
    // The record stands next to place 1, so it says nothing about a place across the city.
    expect((await confirm(admin,{lat:49.77,lng:23.92})).status).toBe(409);
    expect((await confirm(admin)).status).toBe(200);
    const detail=await (await call('GET','/api/places/1',user)).json<{facts:unknown;nearby:{id:number;distanceM:number}[]}>();
    expect(detail.facts).toMatchObject({hours:'Mo-Su 10:00-22:00',phone:'+380671112233',website:null,
      sources:[{source:'osm',url:'https://www.openstreetmap.org/node/7001'}]});
    expect(detail.nearby.length).toBeGreaterThan(0);
    expect(detail.nearby.map(p=>p.id)).not.toContain(1);
    expect(detail.nearby.map(p=>p.distanceM)).toEqual(detail.nearby.map(p=>p.distanceM).sort((a,b)=>a-b));
    // Repeating the check refreshes the details instead of adding a second record.
    expect((await confirm(admin,{facts:{hours:'Mo-Su 09:00-21:00'}})).status).toBe(200);
    const rows=await env.DB.prepare('SELECT hours,phone FROM place_sources WHERE ref=?').bind('node/7001').all();
    expect(rows.results).toEqual([{hours:'Mo-Su 09:00-21:00',phone:null}]);
  });
  it('keeps the AllThePlaces release and optional verification link on reviewed records',async()=>{
    const hit={...candidate,source:'alltheplaces',ref:'b'.repeat(64),lat:49.89,lng:24.085,
      version:'2026-12-05-13-32-33',datasets:['brand_ua']};
    const payload={...request,candidate:hit,reviewUrl:'https://kebab.choiceqr.com/'};
    expect((await call('POST',path+'/add',admin,{...payload,reviewUrl:'https://invalid.test'})).status).toBe(400);
    expect((await call('POST',path+'/add',admin,{...payload,candidate:{...hit,ref:'bad'}})).status).toBe(400);
    expect((await call('POST',path+'/add',admin,payload)).status).toBe(201);
    const entry=await env.DB.prepare('SELECT discovery_review FROM places WHERE discovery_key=?')
      .bind('alltheplaces:'+hit.ref).first<string>('discovery_review');
    expect(JSON.parse(entry!)).toMatchObject({version:hit.version,datasets:hit.datasets,reviewUrl:payload.reviewUrl});
  });
  it('validates and records Foursquare provenance for reviewed archive hits',async()=>{
    const hit={...candidate,source:'foursquare',ref:'abcdef012345678901234567',lat:49.88,lng:24.085};
    const add=(candidate:unknown)=>call('POST',path+'/add',admin,{...request,candidate});
    const data={...hit,version:'2025-02-06',refreshed:'2022-04-30'};
    expect((await add(hit)).status).toBe(400);
    expect((await add({...data,ref:'invalid'})).status).toBe(400);
    expect((await add(data)).status).toBe(201);
    expect((await add(data)).status).toBe(409);
    const entry=await env.DB.prepare('SELECT discovery_review FROM places WHERE discovery_key=?')
      .bind('foursquare:'+hit.ref).first<string>('discovery_review');
    expect(JSON.parse(entry!)).toMatchObject({version:data.version,refreshed:data.refreshed});
  });
  it('records the Overture release and contributing datasets with the reviewed entry',async()=>{
    const hit={...candidate,source:'overture',ref:crypto.randomUUID(),lat:49.89,lng:24.095};
    expect((await call('POST',path+'/add',admin,{...request,candidate:hit})).status).toBe(400);
    const metadata={version:'2026-12-16.0',datasets:['meta','Overture']};
    const res=await call('POST',path+'/add',admin,{...request,candidate:{...hit,...metadata}});
    expect(res.status).toBe(201);
    const entry=await env.DB.prepare('SELECT discovery_review FROM places WHERE discovery_key=?')
      .bind('overture:'+hit.ref).first<string>('discovery_review');
    expect(JSON.parse(entry!)).toMatchObject(metadata);
  });
});
describe('city setup',()=>{
  it('bounds Google preview calls and leaves the city catalogue untouched',async()=>{
    const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async input=>{
      if(String(input).endsWith('searchText'))return Response.json({places:Array.from({length:20},(_,i)=>({id:'mock'+i}))});
      return Response.json({displayName:{text:'Test Kebab'},location:{latitude:50.08,longitude:14.42}});
    });
    try{
      const request=async (path:string,params:unknown)=>worker.fetch(new Request(url('/api/admin/cities/'+path),{
        method:'POST',headers:{...MUTATE_HEADERS,Cookie:admin},body:JSON.stringify(params)
      }),{...env,GOOGLE_PLACES_KEY:'fake'},createExecutionContext());
      const city=await request('locate',{country:'CZ',name:'Praha'});
      expect(city.status).toBe(200);
      expect(spy).toHaveBeenCalledTimes(2);
      const preview=await request('preview',{lat:50.08,lng:14.42,km:5,term:'kebab'});
      expect(await preview.json()).toHaveLength(5);
      expect(spy).toHaveBeenCalledTimes(8);
      expect(await env.DB.prepare("SELECT id FROM places WHERE google_place_id='mock0'").first()).toBeNull();
    }finally{spy.mockRestore();}
  });
  it('protects setup and publishes a reviewed set atomically',async()=>{
    const path='/api/admin/cities';
    const data={name:'Прага',nameEn:'Prague',country:'CZ',slug:'prague',lat:50.08,lng:14.42,km:8,terms:['kebab'],places:[{id:'test-prague',name:'Kebab',address:'Praha',lat:50.08,lng:14.42}]};
    for(const suffix of ['','/locate','/preview']) expect((await call('POST',path+suffix,user,data)).status).toBe(403);
    for(const bad of [{slug:'admin'},{km:100},{places:[]},{lat:43},{terms:[]}])
      expect((await call('POST',path,admin,{...data,...bad})).status).toBe(400);
    expect((await call('POST',path,admin,data)).status).toBe(201);
    expect((await call('POST',path,admin,data)).status).toBe(409);
    const cities=await (await SELF.fetch(url('/api/cities'))).json();
    expect(cities).toContainEqual(expect.objectContaining({slug:'prague',country:'CZ',spots:1}));
    expect((await call('PUT','/api/me/city-request',user,{country:'CZ',city:'Prague'})).status).toBe(200);
    expect((await call('POST',path,admin,{...data,slug:'brno',name:'Брно',nameEn:'Brno'})).status).toBe(409);
    expect(await env.DB.prepare("SELECT id FROM cities WHERE slug='brno'").first()).toBeNull();
  });
});
describe('admin guard', () => {
  it('refuses regular users and anonymous visitors', async () => {
    expect((await call('GET', '/api/admin/places?city=lviv', user)).status).toBe(403);
    expect((await SELF.fetch(url('/api/admin/places?city=lviv'))).status).toBe(401);
  });
});

describe('overview', () => {
  it('counts visits and first cuts separately without a user session', async () => {
    const count = (event: string) => SELF.fetch(url('/api/launch/'+event), {method:'POST',headers:{...MUTATE_HEADERS,'X-KB-Source':'threads'}});
    expect((await SELF.fetch(url('/api/launch/play'), {method:'POST'})).status).toBe(403);
    expect((await count('other')).status).toBe(400);
    for (const event of ['visit','visit','play']) expect((await count(event)).status).toBe(204);
    const res = await call('GET','/api/admin/overview?city=lviv',admin);
    expect(await res.json()).toMatchObject({launch:{visits:2,plays:1},channels:[{channel:'threads',visits:2,plays:1}]});
  });
  it('aggregates bounded actions by channel and rejects unknown or repeated keys', async()=>{
    await env.DB.prepare('DELETE FROM launch_channels').run();
    const send=(actions:string)=>SELF.fetch(url('/api/launch/batch'),{method:'POST',headers:{...MUTATE_HEADERS,'X-KB-Source':'telegram','X-KB-Actions':actions}});
    for(const bad of ['visit,visit','url','create,','']) expect((await send(bad)).status).toBe(400);
    expect((await send('visit,place,near,create,join,return')).status).toBe(204);
    expect((await send('play')).status).toBe(204);
    const res=await call('GET','/api/admin/overview?city=lviv',admin);
    const totals={visits:1,plays:1,opens:1,nearby:1,creates:1,joins:1,returns_next:1};
    expect(await res.json()).toMatchObject({launch:totals,channels:[{channel:'telegram',...totals}]});
  });
  it('summarises a city with numbers taken straight from the data', async () => {
    const res = await call('GET', '/api/admin/overview?city=lviv', admin);
    expect(res.status).toBe(200);
    const b = (await res.json()) as {
      city: { slug: string; name: string };
      places: Record<'total' | 'open' | 'closedTemp' | 'dead' | 'hidden' | 'unrated' | 'deadCandidates', number>;
      reviews: Record<'published' | 'pending' | 'held' | 'google' | 'threads', number>;
      lastSyncAt: string | null;
    };
    const n = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;
    expect(b.city).toEqual({ slug: 'lviv', name: 'Львів' });
    expect(b.places).toEqual({
      total: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1`),
      open: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'open'`),
      closedTemp: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'closed_temp'`),
      dead: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'dead'`),
      hidden: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'hidden'`),
      unrated: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status != 'hidden' AND google_rating IS NULL`),
      deadCandidates: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND dead_candidate = 1`),
    });
    expect(b.reviews.published).toBe(await n(`SELECT COUNT(*) AS n FROM ratings r JOIN places p ON p.id = r.place_id WHERE p.city_id = 1 AND r.status = 'published'`));
    expect(b.reviews.google).toBe(await n(`SELECT COUNT(*) AS n FROM external_reviews WHERE city_id = 1 AND source = 'google'`));
    expect(b.places.total).toBeGreaterThan(0);
  });

  it('is for admins only and knows only real cities', async () => {
    expect((await call('GET', '/api/admin/overview?city=lviv', user)).status).toBe(403);
    expect((await call('GET', '/api/admin/overview?city=atlantis', admin)).status).toBe(404);
  });
});

describe('places & chains', () => {
  it('lists and filters places', async () => {
    const res = await call('GET', '/api/admin/places?city=lviv&status=dead', admin);
    const body = (await res.json()) as { items: { id: number }[]; total: number };
    expect(body).toMatchObject({ total: 1, items: [{ id: 12 }] });
    const q = (await (await call('GET', '/api/admin/places?city=lviv&q=кебаб', admin)).json()) as { total: number };
    expect(q.total).toBe(2);
  });

  it('sorts places by Google reviews, rating or newest, and refuses unknown sorts', async () => {
    type Row = { id: number; googleRating: number | null; googleRatingCount: number | null };
    const list = async (sort: string) => ((await (await call('GET', `/api/admin/places?city=lviv&sort=${sort}`, admin)).json()) as { items: Row[] }).items;
    const desc = (xs: (number | null)[]) => xs.every((x, i) => i === 0 || (x ?? -1) <= (xs[i - 1] ?? -1));
    expect(desc((await list('reviews')).map((r) => r.googleRatingCount))).toBe(true);
    expect(desc((await list('rating')).map((r) => r.googleRating))).toBe(true);
    const newest = (await list('newest')).map((r) => r.id);
    expect(newest).toEqual([...newest].sort((a, b) => b - a));
    expect((await call('GET', '/api/admin/places?city=lviv&sort=nope', admin)).status).toBe(400);
  });

  it('edits a place', async () => {
    const res = await call('PATCH', '/api/admin/places/9', admin, { logoUrl: 'https://example.com/l.png', district: 'Шевченківський' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 9, logoUrl: 'https://example.com/l.png' });
  });

  it('moves a place: the old one dies and links to the new one', async () => {
    const res = await call('POST', '/api/admin/places/7/move-to/5', admin);
    expect(res.status).toBe(200);
    const old = await env.DB.prepare('SELECT status, dead_reason AS r, moved_to_place_id AS m FROM places WHERE id = 7').first();
    expect(old).toEqual({ status: 'dead', r: 'moved', m: 5 });
    expect((await call('POST', '/api/admin/places/5/move-to/5', admin)).status).toBe(400);
  });

  it('creates a chain and assigns a place to it', async () => {
    const c = await call('POST', '/api/admin/chains', admin, { name: 'Doner Point', cityId: 1 });
    const chain = (await c.json()) as { id: number };
    expect(c.status).toBe(201);
    await call('PATCH', '/api/admin/places/10', admin, { chainId: chain.id });
    const list = (await (await call('GET', '/api/admin/chains?city=lviv', admin)).json()) as { name: string; spots: number }[];
    expect(list.find((x) => x.name === 'Doner Point')).toMatchObject({ spots: 1 });
    expect((await call('DELETE', `/api/admin/chains/${chain.id}`, admin)).status).toBe(204);
    expect((await env.DB.prepare('SELECT chain_id AS c FROM places WHERE id = 10').first())!.c).toBeNull();
  });
});

describe('moderation', () => {
  const insert = (ip: string, dev: string, status: string) =>
    env.DB.prepare(
      `INSERT INTO ratings (place_id, stars, is_anonymous, weight, status, ip_hash, ip_prefix_hash, device_id, hold_reasons)
       VALUES (2, 1, 1, 0.5, ?, ?, 'pfx-mod', ?, 'hater') RETURNING id`,
    )
      .bind(status, ip, dev)
      .first<{ id: number }>();

  it('lists held reviews with hashed identity hints only', async () => {
    const r = await insert('iph-a', 'dev-a', 'held');
    const body = (await (await call('GET', '/api/admin/reviews?status=held', admin)).json()) as {
      items: { id: number; reasons: string[]; identity: { device: string } }[];
    };
    const item = body.items.find((i) => i.id === r!.id)!;
    expect(item.reasons).toEqual(['hater']);
    expect(item.identity.device).toBe('dev-a'.slice(0, 8));
  });

  it('approves a held review', async () => {
    const r = await insert('iph-b', 'dev-b', 'held');
    expect((await call('POST', `/api/admin/reviews/${r!.id}/approve`, admin)).status).toBe(200);
    expect((await env.DB.prepare('SELECT status FROM ratings WHERE id = ?').bind(r!.id).first())!.status).toBe('published');
  });

  it('hides everything from one identity', async () => {
    const a = await insert('iph-c', 'dev-c1', 'published');
    const b = await insert('iph-c', 'dev-c2', 'pending');
    const c = await insert('iph-x', 'dev-c1', 'held');
    const res = await call('POST', '/api/admin/reviews/hide-identity', admin, { ratingId: a!.id });
    expect(await res.json()).toEqual({ hidden: 3 });
    for (const r of [a, b, c]) expect((await env.DB.prepare('SELECT status FROM ratings WHERE id = ?').bind(r!.id).first())!.status).toBe('hidden');
  });

  it('bans by a rating identity and unbans', async () => {
    const r = await insert('iph-d', 'dev-d', 'held');
    const res = await call('POST', '/api/admin/bans', admin, { ratingId: r!.id, kind: 'device', days: 7, reason: 'spam' });
    expect(res.status).toBe(201);
    const ban = (await res.json()) as { id: number; valueHash: string; until: string };
    expect(ban.valueHash).toBe('dev-d');
    expect(Date.parse(ban.until)).toBeGreaterThan(Date.now() + 6 * 86400e3);
    expect((await call('DELETE', `/api/admin/bans/${ban.id}`, admin)).status).toBe(204);
  });
});

describe('sync & budget', () => {
  it('starts a sync run and lists it', async () => {
    const res = await call('POST', '/api/admin/sync', admin, { kind: 'discovery' });
    expect(res.status).toBe(202);
    const { runId } = (await res.json()) as { runId: number };
    const runs = (await (await call('GET', '/api/admin/sync-runs', admin)).json()) as { id: number; kind: string }[];
    expect(runs[0]).toMatchObject({ id: runId, kind: 'discovery' });
  });

  it('reports budget usage against caps', async () => {
    const body = (await (await call('GET', '/api/admin/budget', admin)).json()) as { usage: { sku: string; used: number; cap: number }[] };
    expect(body.usage.map((u) => u.sku)).toEqual(['places.text_search_ids', 'places.details_pro', 'places.details_enterprise_atmosphere', 'threads.search']);
    expect(body.usage.find((u) => u.sku === 'places.details_pro')).toMatchObject({ cap: 4800 }); // just under Google's 5 000 free Place Details Pro calls;
  });

  it('previews a city plan without running Google and rejects unknown rating scopes',async()=>{
    const url='/api/admin/scan-plan?city=lviv';
    expect((await call('GET',url,user)).status).toBe(403);
    const plan=await (await call('GET',url,admin)).json<any>();
    expect(plan.terms.length*plan.tiles).toBeGreaterThan(400);
    expect(plan.pending).toBeGreaterThanOrEqual(0);
    expect((await call('POST','/api/admin/ratings',admin,{city:'atlantis'})).status).toBe(404);
  });

  it('scans one chunk of a city on demand and reports progress for the next chunk', async () => {
    const res = await call('POST', '/api/admin/scan', admin, { city: 'lviv' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { runId: number; done: number; total: number; cursor: number; placesAdded: number; notes: string[] };
    expect(body).toMatchObject({ done: 0, placesAdded: 0, notes: ['google_not_configured'] }); // the test env has no Places key
    expect(body.total).toBeGreaterThan(400);
    const runs = (await (await call('GET', '/api/admin/sync-runs', admin)).json()) as { id: number; kind: string; finishedAt: string | null }[];
    expect(runs[0]).toMatchObject({ id: body.runId, kind: 'scan' });
    expect(runs[0]!.finishedAt).not.toBeNull();
  });

  it('pulls Google ratings for a chunk of places on demand and says how many are still unrated', async () => {
    const res = await call('POST', '/api/admin/ratings', admin, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { runId: number; done: number; remaining: number; notes: string[] };
    expect(body).toMatchObject({ done: 0, notes: ['google_not_configured'] }); // the test env has no Places key
    expect(body.remaining).toBeGreaterThanOrEqual(0);
    const runs = (await (await call('GET', '/api/admin/sync-runs', admin)).json()) as { id: number; kind: string }[];
    expect(runs[0]).toMatchObject({ id: body.runId, kind: 'ratings' });
    expect((await call('POST', '/api/admin/ratings', user, {})).status).toBe(403);
  });

  it('refuses a scan for regular users and unknown cities', async () => {
    expect((await call('POST', '/api/admin/scan', user, { city: 'lviv' })).status).toBe(403);
    expect((await call('POST', '/api/admin/scan', admin, { city: 'atlantis' })).status).toBe(404);
  });
});

it('deduplicates voluntary city requests and restricts planning to admins',async()=>{
  const vote='/api/me/city-request', review='/api/admin/city-request';
  const list=async()=> (await (await call('GET','/api/admin/overview?city=lviv',admin)).json<any>()).cityRequests;
  const city={country:'CZ',city:' Praha '};
  expect((await call('PUT',vote,'',city)).status).toBe(401);
  expect((await call('PUT',vote,user,{...city,city:'<b>'})).status).toBe(400);
  for(const who of [user,user,admin]) expect((await call('PUT',vote,who,city)).status).toBe(200);
  expect(await list()).toEqual([{country:'CZ',cityKey:'praha',city:'Praha',votes:2,approved:null}]);
  const decision={country:'CZ',cityKey:'praha',approved:true};
  expect((await call('PUT',review,user,decision)).status).toBe(403);
  expect((await call('PUT',review,admin,decision)).status).toBe(204);
  expect((await list())[0].approved).toBe(1);
  expect(await (await call('PUT',vote,user,{country:'UA',city:'Львів'})).json()).toEqual({slug:'lviv'});
  expect((await list())[0].votes).toBe(1);
  expect((await call('DELETE',vote,admin)).status).toBe(204);
  expect(await list()).toEqual([]);
});
