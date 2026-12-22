import { describe, it, expect } from 'vitest';
import type { PlaceSummary } from '@kebabarium/shared';
import { ClusterMotion } from './cluster-motion';

const actor=(id:number,x:number,size=100)=>({place:{id} as PlaceSummary,x,y:100,size});
const solo=(id:number,x:number)=>({...actor(id,x),ids:[id],preview:[]});
const pair=(x:number)=>({...actor(1,x),ids:[1,2],preview:[actor(1,x-20,70),actor(2,x+20,70)]});
describe('cluster transitions',()=>{
  it('follows pan immediately while easing only the change in slot',()=>{
    const motion=new ClusterMotion();
    motion.layout([pair(100)],()=>undefined,0);
    const split=(x:number,now:number)=>motion.layout([solo(1,x),solo(2,x+100)],id=>({x:id===1?x:x+100,y:100}),now);
    expect(split(100,50)[1]?.x).toBeCloseTo(120);
    expect(split(300,150)[1]?.x).toBeCloseTo(360);
    expect(motion.sample(250)[1]?.x).toBeCloseTo(400);
    expect(motion.active).toBe(false);
  });
  it('shrinks a hidden member and smoothly reverses a merge',()=>{
    const motion=new ClusterMotion();
    const project=(id:number)=>({x:id*100,y:100});
    const single=[solo(1,100),solo(2,200)];
    const merged=[{...solo(1,100),ids:[1,2]}];
    motion.layout(single,project,0);
    motion.layout(merged,project,20);
    const mid=motion.sample(120)[1]!;
    expect(mid.size).toBeCloseTo(50);
    const reversed=motion.layout(single,project,120)[1]!;
    expect(reversed.x).toBeCloseTo(mid.x);
    expect(reversed.size).toBeCloseTo(mid.size);
    expect(motion.sample(330)[1]?.size).toBe(100);
    motion.layout(merged,project,400);
    expect(motion.sample(600)).toHaveLength(1);
  });
});
