import type { Context } from 'hono';
import type { AppEnv } from './env';

const host = 'https://kebabarium.com';
const cities = { lviv: 'Львів', sumy: 'Суми' } as const;
type City = keyof typeof cities;
type Spot = { id: number; slug: City; name: string; address: string | null; status: string };
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const path = (p: Spot) => '/' + p.slug + '/place/' + p.id;

// One short-lived public catalogue per edge, independent of cookies and UTM values.
async function catalogue(c: Context<AppEnv>): Promise<Spot[]> {
  const key = new Request(new URL('/api/__discovery/v1', c.req.url));
  const cached = await caches.default.match(key).catch(() => undefined);
  if (cached) return cached.json<Spot[]>();
  const {results} = await c.env.DB.prepare(
    "SELECT p.id,c.slug,p.name,p.address,p.status FROM places p JOIN cities c ON c.id=p.city_id WHERE c.active=1 AND c.slug IN ('lviv','sumy') AND p.status!='hidden' ORDER BY c.slug,p.name,p.id"
  ).all<Spot>();
  c.executionCtx.waitUntil(caches.default.put(key, Response.json(results, {
    headers: {'Cache-Control':'public, max-age=120'}
  })).catch(() => {}));
  return results;
}

export function sitemap(rows: Spot[]) {
  const urls = ['/lviv','/sumy','/cut',...rows.filter(p=>p.status==='open').map(path)];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(u=>'<url><loc>'+host+u+'</loc></url>').join('\n')+'</urlset>';
}

const nav = '<nav><a href="/lviv">Львів</a> · <a href="/sumy">Суми</a> · <a href="/cut">Cut Kebab</a></nav>';
export function pageInfo(route: string, rows: Spot[]) {
  const [,slug,,id] = route.split('/');
  const city: City = slug==='sumy'?'sumy':'lviv';
  const name = cities[city];
  const image = city==='sumy' ? '/share-sumy.png' : '/share-v1.png';
  const link = '/' + city;
  const map = 'Шаурма та кебаб · ' + name;
  if (route==='/cut') return {
    title:'Cut Kebab — гра про шаурму | Кебабаріум', image:'/share-cut.png',
    description:'Нарізай шаурму, збирай комбо й відкривай автогрилі. Виконуй замовлення дня та змагайся з друзями в рейтингу Cut Kebab.',
    url:'/cut', schema:{'@type':'VideoGame',name:'Cut Kebab',gamePlatform:'Web browser',genre:'Incremental game'},
    body:'<p>Натисни й утримуй вертел, щоб нарізати безперервно. За зароблені монети покращуй гриль. У замовленнях дня додавай начинку в потрібному порядку.</p>',
  };
  if (route.includes('/place/')) {
    const spot=rows.find(p=>p.slug===city && String(p.id)===id && route===path(p));
    if(!spot) return {title:'Заклад не знайдено | Кебабаріум', description:'Вибери іншу точку на мапі.',body:'',image,status:404,private:true};
    const title=[spot.name,name].join(' · ')+' | Кебабаріум';
    return { title, image, url:path(spot),private:spot.status!=='open',
      description:[spot.name,spot.address,name].filter(Boolean).join(', ')+'. Відгуки, оцінки та розташування на мапі Кебабаріуму.',
      body:'<p><a href="'+link+'">Інші заклади міста</a></p>',
      schema:{'@type':'FoodEstablishment',name:spot.name,address:{'@type':'PostalAddress',addressLocality:name,addressCountry:'UA',streetAddress:spot.address??undefined}} };
  }
  if (route!==link && route!=='/') return {
    title:'Кебабаріум',description:'Мапа шаурми, гра й кімнати друзів.',image,private:true,body:'',
  };
  const places=rows.filter(p=>p.slug===city && p.status==='open');
  return { title:map+' | Кебабаріум', image, url:link,
    description:'Знайди шаурму поруч, порівняй оцінки та прочитай відгуки. На 3D-мапі міста '+name+' кожен заклад має власну шаурму. Шукай корону або стеж за кольором лаваша.',
    body:'<h2>Заклади на мапі · '+places.length+'</h2><ul>'+places.map(p=>'<li><a href="'+path(p)+'">'+escape(p.name)+'</a> '+escape(p.address??'')+'</li>').join('')+'</ul>',
    schema:{'@type':'ItemList',name:map,itemListElement:places.map((p,i)=>({'@type':'ListItem',position:i+1,name:p.name,url:host+path(p)}))} };
}

export function renderPage(asset: Response, page: ReturnType<typeof pageInfo>) {
  const headers=new Headers(asset.headers);
  for (const k of ['etag','content-length','last-modified','content-encoding']) headers.delete(k);
  headers.set('Cache-Control','no-cache, no-transform');
  const status=page.status??200;
  if (page.private) headers.set('X-Robots-Tag','noindex, nofollow');
  const url=page.url && host+page.url;
  const canonical=url && !page.private ? '<link rel="canonical" href="'+url+'"><meta property="og:url" content="'+url+'">' : '';
  const schema=page.schema && !page.private ? '<script type="application/ld+json">'+
    JSON.stringify({'@context':'https://schema.org',...page.schema,url}).replaceAll('<','\\u003c')+'</script>' : '';
  const writer=new HTMLRewriter()
    .on('noscript',{element:e=>{e.setInnerContent('Увімкни JavaScript для інтерактивної мапи та гри.');}})
    .on('title',{element:e=>{e.setInnerContent(page.title);}})
    .on('head',{element:e=>{e.append('<style>.kb-directory a{color:#ffbc67}.kb-directory li{margin:8px 0}.kb-directory{line-height:1.5}</style>'+canonical+schema,{html:true});}})
    .on('kb-root',{element:e=>{e.setInnerContent('<main class="kb-directory" style="padding:24px;max-height:100dvh;overflow:auto;background:#17141b;color:#fff">'+
      '<h1>'+escape(page.title)+'</h1><p>'+escape(page.description)+'</p>'+nav+page.body+'</main>',{html:true});}});
  for(const [selector,value] of Object.entries({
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
  const route=c.req.path;
  if(route==='/sitemap.xml') return c.body(sitemap(await catalogue(c)),200,{
    'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=120'
  });
  if (!c.env.ASSETS) return c.notFound();
  const asset=await c.env.ASSETS.fetch(new URL('/',c.req.url));
  if (!asset.ok) return asset;
  let rows: Spot[]=[];
  if(route==='/' || /^\/(lviv|sumy)(\/|$)/.test(route)) {
    try { rows=await catalogue(c); }
    catch { return asset; } // Never take down the map for a metadata query.
  }
  return renderPage(asset,pageInfo(route,rows));
}
