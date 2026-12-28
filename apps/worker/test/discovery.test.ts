import { env, SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../src/index';
import { pageInfo, renderPage, sitemap } from '../src/discovery';

const cities=[{slug:'lviv',name:'Львів',nameEn:'Lviv',country:'UA'},{slug:'sumy',name:'Суми',nameEn:'Sumy',country:'UA'},{slug:'warszawa',name:'Варшава',nameEn:'Warszawa',country:'PL'}];
const row={id:5,slug:'sumy' as const,name:'Кебаб "Люкс" & </script><img src=x>',address:'Садова, 1',status:'open'};
const html='<html><head><title>old</title><meta name="description"><meta property="og:image"></head><body><kb-root></kb-root></body></html>';
const render=(path:string)=>renderPage(new Response(html,{headers:{'Content-Type':'text/html','ETag':'old'}}),pageInfo(path,[row],cities));

describe('public landing pages',()=>{
  it('routes the agent catalogue before the SPA fallback',async()=>{
    const result=await SELF.fetch('https://kb.test/.well-known/ard.json');
    expect(result.status).toBe(200);
    expect(result.headers.get('content-type')).toContain('application/json');
    const {entries}=await result.json<{entries:{url:string}[]}>();
    expect(entries.map(e=>e.url)).toEqual(['https://kebabarium.com/llms.txt','https://kebabarium.com/sitemap.xml']);
  });
  it('links only open places and removes private data from the sitemap',async()=>{
    const xml=sitemap([row,{...row,id:6,status:'dead'}],cities);
    expect(xml).toContain('https://kebabarium.com/sumy/place/5');
    expect(xml).not.toMatch(/place\/6|\/admin|\/groups|\/r\//);
    const res=await SELF.fetch('https://kb.test/sitemap.xml');
    expect(res.headers.get('content-type')).toContain('application/xml');
  });
  it('serves distinct cards and crawlable content with escaped names',async()=>{
    const city=await render('/sumy').text();
    expect(city).toContain('/sumy/place/5');
    expect(city).toContain('share-sumy.png');
    expect(city).toContain('city-sumy-v1.webp');
    expect(city).toContain('type="search"');
    expect(city.indexOf('id="city-start"')).toBeLessThan(city.indexOf('<kb-root'));
    expect(await render('/cut').text()).not.toContain('city-start');
    expect(city).not.toContain('<img src=x>');
    const res=render('/sumy/place/5');
    const detail=await res.text();
    expect(res.headers.has('etag')).toBe(false);
    expect(detail).toContain('FoodEstablishment');
    expect(detail).not.toContain('</script><img');
    expect(detail).toContain('rel="canonical" href="https://kebabarium.com/sumy/place/5"');
    expect(await render('/cut').text()).toContain('share-cut.png');
  });
  it('renders active cities and places in their local language without leaking Lviv metadata',async()=>{
    const spot={...row,slug:'warszawa',name:'Kebab & Grill'};
    const renderCity=(route:string)=>renderPage(new Response('<html lang="uk"><head><title></title><meta property="og:title"><meta property="og:image"><meta property="og:locale"></head><body><kb-root></kb-root></body></html>'),pageInfo(route,[spot],cities)).text();
    const city=await renderCity('/warszawa');
    expect(city).toContain('Mapa kebabów · Warszawa');
    expect(city).toContain('share-warszawa.png');
    expect(city).toContain('pl_PL');
    expect(city).toContain('href="/warszawa/place/5"');
    const place=await renderCity('/warszawa/place/5');
    expect(place).toContain('"addressCountry":"PL"');
    expect(place).toContain('https://kebabarium.com/warszawa/place/5');
    expect(sitemap([],cities)).toContain('/warszawa</loc>');
    expect(pageInfo('/warszawa/place/5',[row],cities).status).toBe(404);
  });
  it('never returns a cached SPA shell for missing module requests',async()=>{
    for(const path of ['/chunk-missing1.js','/admin/missing.js','/lviv/place/missing.css','/r/chunk-absent.mjs']){
      const res=await SELF.fetch('https://kb.test'+path);
      expect(res.status).toBe(404);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('content-type')).not.toContain('html');
    }
  });
  it('never indexes private or missing pages',async()=>{
    for(const path of ['/groups','/r/friends','/admin','/me','/lviv/place/5']){
      const res=render(path);
      expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
      expect(await res.text()).not.toContain('rel="canonical"');
    }
    expect(render('/lviv/place/5').status).toBe(404);
  });
  it('gives a searcher the whole card: street, hours, contacts, neighbours and other branches',async()=>{
    const facts={hours:'Mo-Fr 10:00-22:00; Sa-Su 11:00-20:00',phone:'+380671112233',website:'https://example.ua/',social:null,
      sources:[{source:'osm' as const,url:null,checkedAt:'2026-12-20T10:00:00.000Z'}]};
    const branch=(id:number,address:string,lat:number,more={})=>({id,slug:'lviv',name:'Кебабця',address:address+', Львівська область, Україна, 79000',status:'open',lat,lng:24.02,chainId:3,ours:null,ratings:0,...more});
    const rows=[branch(1,'вулиця Городоцька, 5, Львів',49.84,{facts,ours:4.5,ratings:2,ratedAt:'2026-12-21T09:00:00Z',district:'Галицький'}),
      branch(2,'вулиця Стрийська, 45, Львів',49.80),branch(3,'вулиця Львівська, 17б, Дубляни',49.90),
      branch(4,'вулиця Зелена, 1, Львів',49.8401,{name:'Сусід',chainId:null}),branch(5,'вулиця Зелена, 3, Львів',49.8402,{name:'Привид',status:'dead',chainId:null})];
    const page=(path:string)=>renderPage(new Response(html),pageInfo(path,rows,cities)).text();
    const text=await page('/lviv/place/1');
    expect(text).toContain('<title>Кебабця, вулиця Городоцька, 5 · Львів | Кебабаріум</title>');
    expect(text).toContain('<h1>Кебабця, вулиця Городоцька, 5</h1>');
    for(const part of ['Пн–Пт: 10:00–22:00','Сб–Нд: 11:00–20:00','tel:+380671112233','4.5 / 5 (2)','Поруч','Інші філії','/lviv/place/2','destination=49.84,24.02','BreadcrumbList','"telephone":"+380671112233"'])
      expect(text).toContain(part);
    expect(text.indexOf('/lviv/place/4')).toBeLessThan(text.indexOf('/lviv/place/2'));
    expect(text).not.toContain('Привид');
    // Google's rating must never reach structured data, and our own few votes are not claimed as an aggregate either.
    expect(text).not.toContain('aggregateRating');
    expect(await page('/lviv/place/3')).toContain('<title>Кебабця, вулиця Львівська, 17б · Дубляни | Кебабаріум</title>');
    const xml=sitemap(rows,cities);
    expect(xml).toContain('/lviv/place/1</loc><lastmod>2026-12-21</lastmod>');
    expect(xml).toContain('/lviv/place/2</loc></url>');
  });
  it('keeps one address per page and lets crawlers read only the public data',async()=>{
    const res=await SELF.fetch('https://kb.test/lviv/place/5/?utm_source=x',{redirect:'manual'});
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('/lviv/place/5?utm_source=x');
    const insecure=await app.request('http://kebabarium.com/lviv?x=1',{},{...env,ENVIRONMENT:'production'});
    expect([insecure.status,insecure.headers.get('location')]).toEqual([301,'https://kebabarium.com/lviv?x=1']);
    expect((await SELF.fetch('https://kb.test/api/cities')).headers.get('X-Robots-Tag')).toBe('noindex');
  });
});
