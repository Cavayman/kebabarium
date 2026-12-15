import { Graphics, modes, profiles, zoomMagic } from './graphics';
import { figurine } from './figurine';
import { costume } from './ninja';
import { Mesh } from 'three';
import type { PlaceSummary } from '@kebabarium/shared';

describe('3D preferences',()=>{
  afterEach(()=>localStorage.removeItem('kb.graphics.v1'));
  it('clamps proximity and smoothly increases the spell at street level',()=>{
    expect([10,12.8,13.9,15,18].map(z=>+zoomMagic(z).toFixed(3))).toEqual([0,0,.5,1,1]);
  });
  it('keeps preferences but starts each visit without measuring',()=>{
    const g=new Graphics();
    g.quality.set('eco');
    g.monitor.set(true);
    g.setMagic(-1);
    g.save();
    const next=new Graphics();
    expect(next.settings()).toEqual({quality:'eco',magic:0});
    expect(next.monitor()).toBe(false);
    localStorage.setItem('kb.graphics.v1','{"quality":"bogus","magic":500}');
    expect(new Graphics().settings()).toEqual({quality:'normal',magic:100});
  });
  it('scales actual mesh density and hides magic when turned off',()=>{
    let previous=0;
    for(const mode of modes){
      const rig=figurine(costume({id:118,name:'Fermali Tantuni'} as PlaceSummary),false,mode);
      let vertices=0;
      rig.root.traverse(obj=>{if(obj instanceof Mesh) vertices+=obj.geometry.attributes.position.count;});
      expect(vertices).toBeGreaterThan(previous);
      previous=vertices;
      rig.pose(1,0,0,false,0,1);
      const visible=()=>{let n=0;rig.root.traverseVisible(obj=>{if(obj instanceof Mesh)n++;});return n;};
      const without=visible();
      rig.pose(1,0,0,false,1,1);
      expect(visible()).toBeGreaterThan(without);
      expect(profiles[mode].fps).toBeGreaterThan(0);
      rig.destroy();
    }
  });
});
