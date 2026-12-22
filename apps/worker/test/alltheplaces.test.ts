import { describe, it, expect, vi } from 'vitest';
import { selectAllThePlaces, findAllThePlaces } from '../src/sync/alltheplaces';

describe('AllThePlaces',()=>{
  it('merges tile copies, preserves distinct branches and rejects non-food matches',async()=>{
    const version='2026-12-05-13-32-33';
    const make=(ref:string, amenity='fast_food',name='ХАН')=>({lat:50.71,lng:25.3,props:{'@spider':'eat_ua',ref,brand:name,amenity,'addr:street_address':'Test 5'}});
    const rows=[make('1'),make('1'),make('2'),make('3','bank'),make('4','restaurant','King Kebab')];
    const hits=await selectAllThePlaces({rows,version},['Хан']);
    expect(hits).toHaveLength(3);
    expect(new Set(hits.map(h=>h.ref)).size).toBe(3);
    expect(hits[0]).toMatchObject({source:'alltheplaces',version,datasets:['eat_ua'],extra:'brand',address:'Test 5'});
    expect(hits[0]!.ref).toMatch(/^[0-9a-f]{64}$/);
    expect(await selectAllThePlaces({rows,version})).toHaveLength(1);
  });
  it('refuses full archives and ignores third-party URLs returned by the index',async()=>{
    const mock=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(Response.json({run_id:'2026-12-05-13-32-33',pmtiles_url:'https://example.org'})).mockResolvedValueOnce(new Response('not a range'));
    try{
      await expect(findAllThePlaces([25.23,50.69,25.43,50.8])).rejects.toThrow();
      expect(mock.mock.calls[1]![0]).toBe('https://alltheplaces-data.openaddresses.io/runs/2026-12-05-13-32-33/output.pmtiles');
    }finally{mock.mockRestore();}
  });
});
