import { Box3, Mesh, Vector3 } from 'three';
import type { PlaceSummary } from '@kebabarium/shared';
import { costume } from './ninja';
import { figurine } from './figurine';

describe('Miniature ninja rig', () => {
  it('keeps four different outfits at the same rating and settles after greeting',()=>{
    const shapes=new Set<number>();
    for(const id of [500,501,502,503]){
      const rig=figurine(costume({id,name:'Doner',score:4} as PlaceSummary),false,'eco');
      let count=0;
      rig.root.traverse(o=>{if(o instanceof Mesh) count+=o.geometry.attributes.position.count;});
      shapes.add(count);
      const height=(greeting:number)=>{
        rig.pose(0,0,0,false,0,0,greeting);
        return new Box3().setFromObject(rig.root,true).max.y;
      };
      const resting=height(0);
      expect(height(1)).toBeGreaterThan(resting);
      expect(height(0)).toBeCloseTo(resting);
      rig.destroy();
    }
    expect(shapes.size).toBe(4);
  });
  it('changes geometry across ratings even for the same branch', () => {
    const counts=[2.9,3,4,4.7,4.9].map(score=>{
      const rig=figurine(costume({id:118,name:'Fermali Tantuni',score} as PlaceSummary),false,'eco');
      rig.pose(0,0,0);
      let count=0;
      rig.root.traverse(obj=>{if(obj instanceof Mesh) count+=obj.geometry.attributes.position.count;});
      rig.destroy();
      return count;
    });
    expect(new Set(counts).size).toBe(5);
  });

  it('keeps the feet grounded, moves the silhouette and frees the rig', () => {
    const rig = figurine(costume({name:'Fermali Tantuni',reviewCount:500,id:118} as PlaceSummary),false);
    const bounds = () => new Box3().setFromObject(rig.root,true);
    rig.pose(0,0,0);
    const front=bounds();
    expect(front.min.y).toBeCloseTo(0,1);
    expect(front.max.y).toBeGreaterThan(4.95);
    let disposed=0;
    rig.root.traverse(obj=>{
      if(obj instanceof Mesh) obj.geometry.addEventListener('dispose',()=>disposed++);
    });
    rig.pose(1,Math.PI/2,1);
    const side=bounds().getSize(new Vector3());
    expect(side.z).toBeGreaterThan(front.getSize(new Vector3()).z);
    expect(side.y).toBeLessThan(6.3);
    rig.destroy();
    expect(disposed).toBeGreaterThan(5);
  });
});
it('grows at review milestones independently of the rating',()=>{
  const looks=[0,9,10,99,100,499,500].map(reviewCount=>costume({id:118,name:'Test',reviewCount,score:4} as PlaceSummary));
  expect(looks.map(c=>c.age)).toEqual([0,0,1,1,2,2,3]);
  expect(new Set(looks.map(c=>c.tier)).size).toBe(1);
});
it('animates a sob from the feet up, with falling tears only on the lowest tier',()=>{
  const looks=[2.8,3.4,4.3,4.7,5].map(score=>costume({id:500,name:'Test',reviewCount:150,score} as PlaceSummary));
  expect(new Set(looks.map(c=>c.dough)).size).toBe(5);
  for(const look of looks){
    const rig=figurine(look,false,'eco');
    const tear=rig.root.getObjectByName('tear');
    if(look.tier==='zombie'){
      rig.pose(0,0,0);
      const start=tear!.position.y;
      const bounds=()=>new Box3().setFromObject(rig.root,true);
      const before=bounds();
      rig.pose(Math.PI/9.2,0,0);
      expect(tear!.position.y).toBeLessThan(start);
      expect(bounds().min.y).toBeCloseTo(before.min.y);
      expect(bounds().max.y).toBeLessThan(before.max.y);
    }else expect(tear).toBeUndefined();
    rig.destroy();
  }
});
