import { fastWebGL2 } from '../map/webgl';
import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import type { PlaceSummary } from '@kebabarium/shared';
import type { stage } from './stage';
import { Graphics } from './graphics';

export interface Actor { place:PlaceSummary; x:number; y:number; size:number }

@Component({
  selector:'kb-stage',
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<canvas #canvas aria-hidden="true" (webglcontextlost)="lost($event)" (webglcontextrestored)="start()"></canvas>`,
  styles:`:host,canvas { display:block; position:absolute; inset:0; width:100%; height:100%; pointer-events:none }`,
})
export class StageComponent {
  readonly actors = input.required<Actor[]>();
  readonly portrait = input(false);
  readonly proximity = input(1);
  private readonly graphics=inject(Graphics);
  readonly yaw = input(0);
  readonly dimmed = input<Set<number>>(new Set());
  readonly casting = input(false);
  // Loading the 3D chunk is distinct from running in compatibility mode.
  readonly lightweight = signal(false);
  readonly active = output<boolean>();
  readonly failed = output<void>();
  react(id:number) { this.engine()?.react(id); }
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly engine = signal<ReturnType<typeof stage>|null>(null);
  private readonly life=inject(DestroyRef);
  private synced?:Actor[];

  // Project and paint in the map's own frame, without waiting for Angular
  // to bind the new positions and then waiting another frame for Three.
  syncCamera(actors:Actor[],near:number,dimmed:Set<number>) {
    const engine=this.engine();
    if(!engine) return;
    try {
      engine.update(actors,0,false,dimmed,near,this.graphics.settings());
      engine.paintCamera();
      this.synced=actors;
    } catch(error) {
      this.fallback(error);
    }
  }

  private fallback(error:unknown) {
    console.warn('Could not build 3D models',error);
    this.engine()?.destroy();
    this.engine.set(null);
    this.active.emit(false);
    this.lightweight.set(true);
    this.failed.emit();
  }

  constructor() {
    afterNextRender(()=>void this.start());
    effect(()=>{
      const engine = this.engine();
      if (!engine) return;
      try {
        const actors=this.actors(), yaw=this.yaw(), cast=this.casting(), muted=this.dimmed(), near=this.proximity(), settings=this.graphics.settings();
        const synced=this.synced;
        this.synced=undefined;
        if(actors!==synced) engine.update(actors,yaw,cast,muted,near,settings);
      } catch(error) {
        this.fallback(error);
      }
    });
    this.life.onDestroy(()=>this.engine()?.destroy());
  }

  async start() {
    this.active.emit(false);
    if(typeof WebGL2RenderingContext==='undefined' || (!this.portrait() && !fastWebGL2())) {
      this.lightweight.set(true);
      return;
    }
    this.lightweight.set(false);
    try {
      const {stage}=await import('./stage');
      if(this.life.destroyed || this.engine()) return;
      this.engine.set(stage(this.canvas().nativeElement,this.portrait(),this.graphics.frames, () => this.active.emit(true)));
    } catch(error) {
      console.warn('3D figures unavailable',error);
      if(this.life.destroyed) return;
      this.lightweight.set(true);
      this.failed.emit();
    }
  }

  lost(e:Event) {
    e.preventDefault();
    this.engine()?.destroy();
    this.engine.set(null);
    this.active.emit(false);
    this.lightweight.set(true);
    this.failed.emit();
  }
}
