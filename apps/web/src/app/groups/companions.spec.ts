import {describe,it,expect} from 'vitest';
import {companions,visitCheck} from './companions';

describe('passport buddies',()=>{
  const spot={name:'A',city:'lviv',id:1};
  it('requires both milestones at the same three spots',()=>{
    const both={...spot,visited:1,reviewed:1};
    const list=[both,{...both,id:2},{...spot,id:3,visited:1},{...spot,id:4,reviewed:1}];
    expect(companions(list).map(x=>x.open)).toEqual([true,true,true,false]);
    expect(companions([...list,{...both,id:5}])[3]?.open).toBe(true);
    expect(companions([spot]).map(x=>x.open)).toEqual([true,false,false,false]);
  });
  it('requires nearby accurate coordinates',()=>{
    const check=(latitude:number,accuracy:number)=>visitCheck(49,24,{latitude,longitude:24,accuracy});
    expect(check(49.001,10)).toBe('ok');
    expect(check(49.002,10)).toBe('far');
    expect(check(49,101)).toBe('imprecise');
  });
});
