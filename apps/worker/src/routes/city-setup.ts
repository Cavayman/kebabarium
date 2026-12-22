import { Hono } from 'hono';
import { z } from 'zod';
import { countryCodes, validCity } from '@kebabarium/shared';
import type { AppEnv, Env } from '../env';
import { ApiError } from '../errors';
import { body } from '../validate';
import { googlePlaces, SKU_SEARCH, SKU_BASICS, type Rect } from '../sync/google';
import { loadSettings } from '../sync/settings';
import { takeBudget } from '../sync/budget';
import { normalizeName } from '../sync/chains';
import { specialist } from '../sync/specialty';

// Mounted under requireAdmin. No catalogue writes until explicit confirmation.
export const citySetup=new Hono<AppEnv>();
const name=z.string().trim().regex(validCity);
const country=z.string().refine(v=>countryCodes.includes(v));
const center=z.object({lat:z.number().min(-80).max(80),lng:z.number().min(-178).max(178)});
const area=center.extend({km:z.number().int().min(1).max(25)});
function bounds({lat,lng,km}:z.infer<typeof area>) {
  const dy=km/111.32,dx=dy/Math.cos(lat*Math.PI/180);
  return {west:lng-dx,east:lng+dx,south:lat-dy,north:lat+dy};
}
const term=z.string().trim().min(1).max(48);
const place=center.extend({id:z.string().min(1).max(256),name:z.string().trim().min(1).max(250),address:z.string().max(500)});
const reserved=new Set(['admin','api','cut','groups','r','me','privacy','not-found','assets','i18n','fonts','login','auth']);
const input=area.extend({
  name,country,nameEn:name,slug:z.string().max(50).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).refine(s=>!reserved.has(s)),
  terms:z.array(term).min(1).max(8),places:z.array(place).min(1).max(5),
});
async function lookup(env:Env,query:string,rect?:Rect) {
  if (!env.GOOGLE_PLACES_KEY) throw new ApiError(503,'google_not_configured');
  const cfg=await loadSettings(env.DB);
  const service=googlePlaces(env.GOOGLE_PLACES_KEY);
  async function spend(sku:string) {
    if(!await takeBudget(env.DB,sku,cfg.caps[sku]??0)) throw new ApiError(429,'budget_exhausted');
  }
  try {
    await spend(SKU_SEARCH);
    const {ids}=await service.searchIds(query,rect);
    const found:z.infer<typeof place>[]=[];
    for(const id of [...new Set(ids)].slice(0,rect?5:1)) {
      await spend(SKU_BASICS);
      const p=await service.basics(id);
      if(!p.location || !p.displayName?.text || (p.businessStatus && p.businessStatus!=='OPERATIONAL')) continue;
      found.push({id,name:p.displayName.text,address:p.formattedAddress??'',lat:p.location.latitude,lng:p.location.longitude});
    }
    return found;
  } catch(e) {
    if(e instanceof ApiError) throw e;
    throw new ApiError(503,'scanner_unavailable');
  }
}
citySetup.post('/locate',async c=>{
  const q=await body(c,z.object({name,country}));
  const region=new Intl.DisplayNames(['en'],{type:'region'}).of(q.country);
  const [hit]=await lookup(c.env,q.name+', '+region);
  if(!hit) throw new ApiError(404,'not_found');
  return c.json(hit);
});
citySetup.post('/preview',async c=>{
  const q=await body(c,area.extend({term}));
  const b=bounds(q);
  const rows=await lookup(c.env,q.term,{low:{latitude:b.south,longitude:b.west},high:{latitude:b.north,longitude:b.east}});
  const ids=rows.map(p=>p.id);
  const existing=ids.length ? (await c.env.DB.prepare('SELECT google_place_id AS id FROM places WHERE google_place_id IN ('+ids.map(()=>'?').join(',')+')').bind(...ids).all<{id:string}>()).results : [];
  return c.json(rows.filter(p=>p.lat>=b.south&&p.lat<=b.north&&p.lng>=b.west&&p.lng<=b.east&&!existing.some(e=>e.id===p.id))
    .map(p=>({...p,suggested:specialist(p.name,'')})));
});
citySetup.post('/',async c=>{
  const q=await body(c,input);
  const b=bounds(q);
  if(q.places.some(p=>p.lat<b.south||p.lat>b.north||p.lng<b.west||p.lng>b.east))
    throw new ApiError(400,'outside_city');
  const db=c.env.DB;
  const names=await db.prepare('SELECT name,name_en FROM cities WHERE country=?').bind(q.country).all<{name:string;name_en:string|null}>();
  if(names.results.some(r=>r.name.toLowerCase()===q.name.toLowerCase() || r.name_en?.toLowerCase()===q.nameEn.toLowerCase()))
    throw new ApiError(409,'duplicate');
  const zoom=Math.max(10,Math.min(14,12.4+Math.log2(8/q.km)));
  try {
    await db.batch([
      db.prepare('INSERT INTO cities(slug,name,name_en,country,center_lat,center_lng,zoom,bbox_json,search_terms) VALUES(?,?,?,?,?,?,?,?,?)')
        .bind(q.slug,q.name,q.nameEn,q.country,q.lat,q.lng,zoom,JSON.stringify([b.west,b.south,b.east,b.north]),JSON.stringify([...new Set(q.terms)])),
      ...q.places.map(p=>db.prepare(`INSERT INTO places(city_id,google_place_id,name,norm_name,address,lat,lng,last_seen_at)
        VALUES((SELECT id FROM cities WHERE slug=?),?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
        .bind(q.slug,p.id,p.name,normalizeName(p.name),p.address,p.lat,p.lng))
    ]);
  } catch(e) {
    if(String(e).includes('UNIQUE')) throw new ApiError(409,'duplicate');
    throw e;
  }
  return c.json({slug:q.slug,spots:q.places.length},201);
});
