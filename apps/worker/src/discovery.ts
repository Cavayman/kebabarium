import type { Context } from 'hono';
import { addressTown, routeUrl, shortAddress, parseHours, weekRows, type PlaceFacts } from '@kebabarium/shared';
import type { AppEnv } from './env';
import { mergeFacts, SOURCE_SELECT, type SourceRow } from './services/facts';
import { haversineM } from './services/geo';

const host = 'https://kebabarium.com';
type CityMeta={slug:string;name:string;nameEn:string|null;country:string};
type Spot = {
  id: number; slug: string; name: string; address: string | null; status: string;
  lat?: number; lng?: number; district?: string | null; chainId?: number | null;
  /** Published Kebabarium ratings only. Google's rating never goes into the page source. */
  ours?: number | null; ratings?: number; ratedAt?: string | null;
  facts?: PlaceFacts | null;
};
type Catalogue={cities:CityMeta[];spots:Spot[]};
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const path = (p: Spot) => '/' + p.slug + '/place/' + p.id;
const label=(c:CityMeta)=>c.country==='UA'?c.name:c.nameEn||c.name;

// One public catalogue per edge, independent of cookies and tracking parameters.
async function catalogue(c: Context<AppEnv>): Promise<Catalogue> {
  const key = new Request(new URL('/api/__discovery/v3', c.req.url));
  const cached = await caches.default.match(key).catch(() => undefined);
  if (cached) return cached.json<Catalogue>();
  const [cities,spots,sources]=await c.env.DB.batch([
    c.env.DB.prepare("SELECT slug,name,name_en AS nameEn,country FROM cities WHERE active=1 ORDER BY id"),
    c.env.DB.prepare(`SELECT p.id,c.slug,p.name,p.address,p.status,p.lat,p.lng,p.district,p.chain_id AS chainId,
      r.score AS ours,COALESCE(r.n,0) AS ratings,r.at AS ratedAt
      FROM places p JOIN cities c ON c.id=p.city_id
      LEFT JOIN (SELECT place_id,SUM(stars*weight)/SUM(weight) AS score,COUNT(*) AS n,MAX(created_at) AS at
        FROM ratings WHERE status='published' GROUP BY place_id HAVING SUM(weight)>0) r ON r.place_id=p.id
      WHERE c.active=1 AND p.status!='hidden' ORDER BY c.slug,p.name,p.id`),
    c.env.DB.prepare(SOURCE_SELECT)
  ]);
  const bySpot=new Map<number,SourceRow[]>();
  for(const row of sources!.results as SourceRow[]) bySpot.set(row.placeId,[...(bySpot.get(row.placeId)??[]),row]);
  const data={cities:cities!.results as CityMeta[],spots:(spots!.results as Spot[]).map(p=>({...p,facts:mergeFacts(bySpot.get(p.id)??[])}))};
  c.executionCtx.waitUntil(caches.default.put(key, Response.json(data, {
    headers: {'Cache-Control':'public, max-age=120'}
  })).catch(() => {}));
  return data;
}

export function sitemap(rows: Spot[], cities:CityMeta[]) {
  const urls = [...['/cut',...cities.map(c=>'/'+c.slug)].map(url=>({url,changed:undefined as string|undefined})),
    // A date appears only when something on the page really changed: a review or a confirmed detail.
    ...rows.filter(p=>p.status==='open').map(p=>({url:path(p),
      changed:[p.ratedAt,...(p.facts?.sources.map(x=>x.checkedAt)??[])].filter((d):d is string=>!!d).sort().at(-1)?.slice(0,10)}))];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(u=>'<url><loc>'+host+u.url+'</loc>'+(u.changed?'<lastmod>'+u.changed+'</lastmod>':'')+'</url>').join('\n')+'</urlset>';
}

const manifest = {
  specVersion:'1.0',
  entries:[
    {identifier:'urn:air:kebabarium.com:guide',displayName:'Кебабаріум · довідник',
      type:'text/plain',url:host+'/llms.txt',description:'Публічні мапи шаурми та кебабу в містах України й Польщі та правила Cut Kebab.',
      representativeQueries:['Де знайти мапу шаурми Львова?','Як грати в Cut Kebab?']},
    {identifier:'urn:air:kebabarium.com:places',displayName:'Кебабаріум · публічні сторінки',
      type:'application/xml',url:host+'/sitemap.xml',description:'Список сторінок міст, відкритих закладів та гри.',
      representativeQueries:['Де знайти картки кебабних у Сумах?','Які заклади є на мапі Львова?']}
  ]
};

interface PageInfo {
  title:string; description:string; image:string; body:string;
  /** The h1 when it differs from the browser title. */
  heading?:string;
  language?:'uk'|'pl'; url?:string; private?:boolean; status?:200|404; cover?:string;
  schema?:Record<string,unknown>; crumbs?:Record<string,unknown>;
}
export function pageInfo(route: string, rows: Spot[], cities:CityMeta[]):PageInfo {
  const [,slug,,id] = route.split('/');
  const current=cities.find(c=>c.slug===(route==='/'?'lviv':slug));
  const city=current?.slug??'';
  const pl=current?.country==='PL';
  const name=current?label(current):'';
  const image=city==='lviv'?'/share-v1.png':city==='sumy'?'/share-sumy.png':city==='warszawa'?'/share-warszawa.png':'/share-map.png';
  const link = '/' + city;
  const map = (pl?'Mapa kebabów · ':'Шаурма та кебаб · ') + name;
  const nav='<nav>'+cities.map(c=>'<a href="/'+escape(c.slug)+'">'+escape(label(c))+'</a>').join(' · ')+' · <a href="/cut">Cut Kebab</a></nav>';
  const address=(s:string|null)=>pl?s?.replace(/, Польща$/,', Polska'):s;
  const language=pl?'pl':'uk';
  if (route==='/cut') return {
    title:'Cut Kebab — гра про шаурму | Кебабаріум', image:'/share-cut.png',
    description:'Нарізай шаурму, збирай комбо й відкривай автогрилі. Виконуй замовлення дня та змагайся з друзями в рейтингу Cut Kebab.',
    url:'/cut', schema:{'@type':'VideoGame',name:'Cut Kebab',gamePlatform:'Web browser',genre:'Incremental game'},
    body:'<p>Натисни й утримуй вертел, щоб нарізати безперервно. За зароблені монети покращуй гриль. У замовленнях дня додавай начинку в потрібному порядку.</p>',
  };
  if (!current) return {
    title:'Kebabarium',description:'Мапа шаурми, гра й кімнати друзів.',image,private:true,body:'',
    status:route.startsWith('/r/')||['/me','/admin','/admin/groups','/groups','/privacy'].includes(route)?200:404,
  };
  if (route.includes('/place/')) {
    const spot=rows.find(p=>p.slug===city && String(p.id)===id && route===path(p));
    if(!spot) return {language,title:pl?'Nie znaleziono lokalu | Kebabarium':'Заклад не знайдено | Кебабаріум', description:pl?'Wybierz inny lokal na mapie.':'Вибери іншу точку на мапі.',body:'',image,status:404,private:true};
    return placePage(spot,rows,current,language,image,nav);
  }
  const places=rows.filter(p=>p.slug===city && p.status==='open');
  const cover='/city-'+(['lviv','sumy','warszawa'].includes(city)?city:'map')+'-v1.webp';
  const search=pl?'Znajdź lokal lub ulicę':'Знайти заклад або вулицю';
  return { language,cover, title:map+(pl?' | Kebabarium':' | Кебабаріум'), image, url:link,
    description:pl?'Gdzie na kebab? '+name+' na mapie 3D. Porównaj oceny, przeczytaj opinie i znajdź lokal w pobliżu.':'Знайди шаурму поруч, порівняй оцінки та прочитай відгуки. На 3D-мапі міста '+name+' кожен заклад має власну шаурму. Шукай корону або стеж за кольором лаваша.',
    body:`<section id="city-start" data-city="${escape(current.nameEn||name)}" data-uk="${escape(current.name)}" data-pl="${escape(city==='lviv'?'Lwów':current.nameEn||name)}">
      <img src="${cover}" width="720" height="378" fetchpriority="high" alt="${escape(map)} · Cut Kebab">
      <div class="city-head">
        <div class="city-row"><h1>${escape(name)}</h1><small>${pl?'Wczytywanie mapy 3D…':'Завантажуємо 3D-мапу…'}</small><button type="button">${pl?'Otwórz mapę':'До мапи'}</button></div>
        <input type="search" placeholder="${search}" aria-label="${search}" autocomplete="off">
      </div>
      <output>${pl?'Lokale':'Заклади'} · ${places.length}</output>
      <ul>${places.map(p=>'<li><a href="'+path(p)+'"><b>'+escape(p.name)+'</b> <span>'+escape(address(p.address)??'')+'</span></a></li>').join('')}</ul>
      <p>${escape(map)}</p>${nav}</section>`,
    schema:{'@type':'ItemList',name:map,itemListElement:places.map((p,i)=>({'@type':'ListItem',position:i+1,name:p.name,url:host+path(p)}))} };
}

const words={
  uk:{closed:'Тимчасово зачинено',dead:'Заклад більше не працює',route:'Маршрут',hours:'Години роботи',ours:'Оцінка відвідувачів Кебабаріуму',none:'Ще немає оцінок відвідувачів Кебабаріуму.',
    near:'Поруч',branches:'Інші філії',all:'Усі заклади міста',site:'Сайт',phone:'Телефон',m:'м',days:['Пн','Вт','Ср','Чт','Пт','Сб','Нд'],off:'зачинено',district:'район',
    text:'адреса, відгуки, маршрут і заклади поруч на мапі Кебабаріуму.',brand:'Кебабаріум'},
  pl:{closed:'Tymczasowo zamknięte',dead:'Lokal już nie działa',route:'Trasa',hours:'Godziny otwarcia',ours:'Ocena gości Kebabarium',none:'Goście Kebabarium jeszcze nie ocenili tego lokalu.',
    near:'W pobliżu',branches:'Inne lokale sieci',all:'Wszystkie lokale w mieście',site:'Strona',phone:'Telefon',m:'m',days:['pon.','wt.','śr.','czw.','pt.','sob.','niedz.'],off:'zamknięte',district:'dzielnica',
    text:'adres, opinie, trasa i lokale w pobliżu na mapie Kebabarium.',brand:'Kebabarium'},
};

/** The whole place card without scripts: what a visitor needs first, then ways to continue. */
function placePage(spot:Spot,rows:Spot[],city:CityMeta,language:'uk'|'pl',image:string,nav:string):PageInfo{
  const w=words[language];
  const street=shortAddress(spot.address);
  // A suburb on the Lviv map must not be presented as Lviv.
  const written=addressTown(spot.address);
  const same=(a:string|null)=>a?.replace(/['’ʼ]/g,'').toLowerCase()===written?.replace(/['’ʼ]/g,'').toLowerCase();
  const town=!written||same(city.name)||same(city.nameEn)?label(city):written;
  const place=[street,town].filter(Boolean).join(', ');
  const heading=spot.name+(street?', '+street:'');
  const at=spot.lat!=null&&spot.lng!=null?{lat:spot.lat,lng:spot.lng}:null;
  const others=!at?[]:rows.filter(p=>p.slug===spot.slug&&p.status==='open'&&p.id!==spot.id&&p.lat!=null&&p.lng!=null)
    .map(p=>({p,distance:Math.round(haversineM(at,{lat:p.lat!,lng:p.lng!}))})).sort((a,b)=>a.distance-b.distance);
  const list=(title:string,items:typeof others)=>items.length?'<h2>'+title+'</h2><ul>'+items.map(({p,distance})=>
    '<li><a href="'+path(p)+'">'+escape([p.name,shortAddress(p.address)].filter(Boolean).join(', '))+'</a> · '+distance+' '+w.m+'</li>').join('')+'</ul>':'';
  const week=parseHours(spot.facts?.hours);
  const day=(from:number,to:number)=>w.days[from]+(to>from?'–'+w.days[to]:'');
  const {phone,website,social}=spot.facts??{};
  const body='<p>'+escape([place,spot.district?spot.district+' '+w.district:''].filter(Boolean).join(' · '))+'</p>'+
    (spot.status==='closed_temp'?'<p>'+w.closed+'</p>':spot.status==='dead'?'<p>'+w.dead+'</p>':'')+
    (at?'<p><a href="'+escape(routeUrl(at))+'" rel="noopener">'+w.route+'</a></p>':'')+
    '<p>'+(spot.ours!=null&&spot.ratings?w.ours+': '+spot.ours.toFixed(1)+' / 5 ('+spot.ratings+')':w.none)+'</p>'+
    (week?'<h2>'+w.hours+'</h2><ul>'+weekRows(week).map(r=>'<li>'+day(r.from,r.to)+': '+(r.hours||w.off)+'</li>').join('')+'</ul>':'')+
    (phone?'<p>'+w.phone+': <a href="tel:'+escape(phone)+'">'+escape(phone)+'</a></p>':'')+
    (website?'<p><a href="'+escape(website)+'" rel="nofollow noopener">'+w.site+'</a></p>':'')+
    list(w.near,others.slice(0,4))+
    list(w.branches,spot.chainId?others.filter(({p})=>p.chainId===spot.chainId).slice(0,6):[])+
    '<p><a href="/'+spot.slug+'">'+w.all+'</a></p>'+nav;
  return {language,title:heading+' · '+town+' | '+w.brand,heading,image,url:path(spot),private:spot.status!=='open',
    description:[spot.name,place].filter(Boolean).join(', ')+': '+w.text,body,
    schema:{'@type':'FoodEstablishment',name:spot.name,
      address:{'@type':'PostalAddress',addressLocality:town,addressCountry:city.country,streetAddress:street||undefined},
      telephone:phone??undefined,openingHours:week&&!/PH|off|closed/.test(spot.facts!.hours!)?spot.facts!.hours!.split(/;\s*/):undefined,
      sameAs:[website,social].filter(Boolean).length?[website,social].filter(Boolean):undefined},
    crumbs:{'@type':'BreadcrumbList',itemListElement:[
      {'@type':'ListItem',position:1,name:label(city),item:host+'/'+spot.slug},
      {'@type':'ListItem',position:2,name:heading}]}};
}

export function renderPage(asset: Response, page: PageInfo) {
  const headers=new Headers(asset.headers);
  for (const k of ['etag','content-length','last-modified','content-encoding']) headers.delete(k);
  headers.set('Cache-Control','no-cache, no-transform');
  const status=page.status??200;
  if (page.private) headers.set('X-Robots-Tag','noindex, nofollow');
  const url=page.url && host+page.url;
  const canonical=url && !page.private ? '<link rel="canonical" href="'+url+'"><meta property="og:url" content="'+url+'">' : '';
  const schema=page.schema && !page.private ? '<script type="application/ld+json">'+
    JSON.stringify({'@context':'https://schema.org',...page.schema,url}).replaceAll('<','\\u003c')+'</script>' : '';
  const crumbs=page.crumbs && !page.private ? '<script type="application/ld+json">'+
    JSON.stringify({'@context':'https://schema.org',...page.crumbs}).replaceAll('<','\\u003c')+'</script>' : '';
  const heading=page.heading??page.title;
  const start=page.cover ? `<link rel="preload" as="image" media="(max-width:800px)" href="${page.cover}" fetchpriority="high">
    <script defer src="/city-start-v2.js"></script>` : '';
  const writer=new HTMLRewriter()
    .on('html',{element:e=>{e.setAttribute('lang',page.language??'uk');}})
    .on('noscript',{element:e=>{e.setInnerContent(page.language==='pl'?'Włącz JavaScript, aby korzystać z mapy i gry.':'Увімкни JavaScript для інтерактивної мапи та гри.');}})
    .on('title',{element:e=>{e.setInnerContent(page.title);}})
    .on('head',{element:e=>{e.prepend(start,{html:true});e.append('<style>.kb-directory a{color:#ffbc67}.kb-directory li{margin:8px 0}.kb-directory{line-height:1.5}</style>'+canonical,{html:true});}})
    .on('body',{element:e=>{e.append(schema+crumbs,{html:true});}})
    .on('kb-root',{element:e=>{
      if(page.cover) { e.before(page.body,{html:true}); return; }
      e.setInnerContent('<main class="kb-directory" style="padding:24px;max-height:100dvh;overflow:auto;background:#17141b;color:#fff">'+
      '<h1>'+escape(heading)+'</h1>'+(page.heading?'':'<p>'+escape(page.description)+'</p>')+page.body+'</main>',{html:true});}});
  for(const [selector,value] of Object.entries({
    'meta[property="og:locale"]':page.language==='pl'?'pl_PL':'uk_UA',
    'meta[property="og:site_name"]':page.language==='pl'?'Kebabarium':'Кебабаріум',
    'meta[name="description"]':page.description,
    'meta[property="og:title"]':page.title,
    'meta[property="og:description"]':page.description,
    'meta[property="og:image"]':host+page.image,
    'meta[name="twitter:image"]':host+page.image,
    'meta[property="og:image:alt"]':page.title,
  })) writer.on(selector,{element:e=>{e.setAttribute('content',escape(value));}});
  return writer.transform(new Response(asset.body,{headers,status}));
}

export async function discovery(c: Context<AppEnv>) {
  const route=c.req.path.replace(/\/+$/,'')||'/';
  if(route==='/.well-known/ard.json') return c.json(manifest,200,{'Cache-Control':'public, max-age=3600'});
  if(route==='/sitemap.xml'){
    const data=await catalogue(c);
    return c.body(sitemap(data.spots,data.cities),200,{
      'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=120'
    });
  }
  // One address per page: the same card with a trailing slash is a duplicate for search engines.
  if(route!==c.req.path) return c.redirect(route+new URL(c.req.url).search,301);
  if (!c.env.ASSETS) return c.notFound();
  const asset=await c.env.ASSETS.fetch(new URL('/',c.req.url));
  if (!asset.ok) return asset;
  let data:Catalogue={cities:[],spots:[]};
  if(!['/admin','/admin/groups','/cut','/me','/groups','/privacy','/not-found'].includes(route)&&!route.startsWith('/r/')) {
    try { data=await catalogue(c); }
    catch { return asset; } // Never take down the map for a metadata query.
  }
  const page=renderPage(asset,pageInfo(route,data.spots,data.cities));
  // Retain no-transform and let the Worker compress the rewritten HTML on the wire.
  if (route==='/' || /^\/[a-z][a-z0-9-]*$/.test(route)) {
    page.headers.append('Vary','Accept-Encoding');
    const accepted=c.req.raw.cf?.clientAcceptEncoding ?? c.req.header('Accept-Encoding') ?? '';
    if(typeof accepted==='string' && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(accepted))
      page.headers.set('Content-Encoding','gzip');
  }
  return page;
}
