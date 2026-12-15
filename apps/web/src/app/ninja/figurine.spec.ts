import { Box3, Mesh, Vector3 } from 'three';
import type { PlaceSummary } from '@kebabarium/shared';
import { costume } from './ninja';
import { figurine } from './figurine';

describe('Miniature ninja rig', () => {
  it('keeps the feet grounded, moves the silhouette and frees the rig', () => {
    const rig = figurine(costume({name:'Fermali Tantuni',id:118} as PlaceSummary),false);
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
