import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTestI18n } from '../core/testing';
import { grillPending } from '../groups/player';
import { comparePeers, LauncherActivity } from './launcher-activity';
import { idleCap } from '@kebabarium/shared';

describe('launcher activity',()=>{
  it('limits passive income and counts only the paid part of a shift',()=>{
    const state={paidAt:100,cuts:0,auto:1,line:1,solar:1,rookie:110,sauce:2};
    expect(grillPending(state,95)).toBe(0);
    expect(grillPending(state,112)).toBe(12*6+10*3);
    expect(grillPending(state,110+idleCap)).toBe(idleCap*6+30);
  });
  it('ignores ties, existing leaders, newcomers and rivals we caught up with',()=>{
    const peers=[12,10,8,7].map((cuts,id)=>({id,nick:null,skin:0,cuts}));
    const first=comparePeers(10,peers,{behind:[],passed:[]});
    expect(first.passed).toEqual([]);
    peers[2]!.cuts=11;
    peers.push({id:9,nick:null,skin:0,cuts:120});
    const second=comparePeers(10,peers,first);
    expect(second.passed).toEqual([2]);
    expect(comparePeers(11,peers,second).passed).toEqual([]);
  });
  it('reuses the snapshot, advances the grill locally and acknowledges each badge separately',async()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting(),provideTestI18n()]});
    const api=TestBed.inject(HttpTestingController);
    const store=TestBed.inject(LauncherActivity);
    const time=vi.spyOn(Date,'now').mockReturnValue(1_000_000);
    const key='kb.activity.123';
    localStorage.removeItem(key);
    const refresh=async(ids:number[],cuts:number)=>{
      const done=store.tick();
      api.expectOne('/api/player/launcher').flush({id:123,
        game:{auto:2,paidAt:10,serverTime:20,cuts:10},
        rooms:[{room:'a',ids}],peers:[{id:2,nick:'Test',skin:0,cuts}]});
      await done;
    };
    try{
      await refresh([3],9);
      expect(store.unread()).toBe(0);
      expect(store.income()).toBe(20);
      time.mockReturnValue(1_119_000);
      await store.tick();
      api.expectNone('/api/player/launcher');
      expect(store.income()).toBe(258);
      time.mockReturnValue(1_120_000);
      await refresh([6,5,3],11);
      expect(store.unread()).toBe(2);
      store.seen(123,'a',6);
      expect(store.unread()).toBe(0);
      expect(store.overtaker()).toBe('Test');
      store.acknowledge();
      expect(store.overtaker()).toBe('');
      expect(localStorage.getItem(key)).not.toContain('Test');
      api.verify();
    }finally{
      time.mockRestore();
      localStorage.removeItem(key);
    }
  });
});
