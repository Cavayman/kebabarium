import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { pageInfo, renderPage, sitemap } from '../src/discovery';

const row={id:5,slug:'sumy' as const,name:'Кебаб "Люкс" & </script><img src=x>',address:'Садова, 1',status:'open'};
const html='<html><head><title>old</title><meta name="description"><meta property="og:image"></head><body><kb-root></kb-root></body></html>';
const render=(path:string)=>renderPage(new Response(html,{headers:{'Content-Type':'text/html','ETag':'old'}}),pageInfo(path,[row]));

describe('public landing pages',()=>{
  it('routes the agent catalogue before the SPA fallback',async()=>{
    const result=await SELF.fetch('https://kb.test/.well-known/ard.json');
    expect(result.status).toBe(200);
    expect(result.headers.get('content-type')).toContain('application/json');
    const {entries}=await result.json<{entries:{url:string}[]}>();
    expect(entries.map(e=>e.url)).toEqual(['https://kebabarium.com/llms.txt','https://kebabarium.com/sitemap.xml']);
  });
  it('links only open places and removes private data from the sitemap',async()=>{
    const xml=sitemap([row,{...row,id:6,status:'dead'}]);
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
  it('never indexes private or missing pages',async()=>{
    for(const path of ['/groups','/r/friends','/admin','/me','/lviv/place/5']){
      const res=render(path);
      expect(res.headers.get('X-Robots-Tag')).toContain('noindex');
      expect(await res.text()).not.toContain('rel="canonical"');
    }
    expect(render('/lviv/place/5').status).toBe(404);
  });
});
