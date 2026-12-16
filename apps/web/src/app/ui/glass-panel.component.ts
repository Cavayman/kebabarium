import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal } from '@angular/core';
import { LayoutStore, type PanelId } from '../state/layout.store';
import { IconComponent, type IconName } from './icon.component';

const MIN_W = 240;
const MIN_H = 180;
/** Edges and corners that resize, like an ordinary window: n/s/e/w and their combinations. */
const EDGES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const;

/** Frosted-glass window: drag by the header and resize by the corner on desktop (both remembered), collapse with "−", bottom sheet on phones. */
@Component({
  selector: 'kb-glass-panel',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'glass',
    '(pointerdown)': 'layout.front.set(panelId())',
    '(focusin)': 'layout.front.set(panelId())',
    '[style.z-index]': 'layout.front()===panelId()?4:null',
    '[class.sheet]': 'layout.mobile()',
    '[class.dragged]': '!!pos()',
    '[class.sized]': '!!size()',
    '[style.width.px]': 'size()?.w',
    '[style.height.px]': 'size()?.h',
    '[style.left.px]': 'pos()?.x',
    '[style.top.px]': 'pos()?.y',
    '[attr.role]': '"region"',
    '[attr.aria-label]': 'title()',
  },
  template: `
    <header class="ph" (pointerdown)="dragStart($event)">
      @if (!layout.mobile()) {
        <kb-icon class="grip" name="grip" [size]="12" />
      }
      <h2><kb-icon [name]="icon()" />{{ title() }}</h2>
      <ng-content select="[panel-extra]" />
      @if (closable()) {
        <button class="mini" type="button" (click)="closed.emit()" [attr.aria-label]="closeLabel()"><kb-icon name="close" [size]="13" /></button>
      } @else {
        <button class="mini" type="button" (click)="layout.collapse(panelId())" [attr.aria-label]="closeLabel()"><kb-icon name="minus" [size]="14" /></button>
      }
    </header>
    <div class="pb"><ng-content /></div>
    @if (!layout.mobile()) {
      @for (d of edges; track d) {
        <span class="rs" [class]="'rs rs-' + d" [attr.data-resize]="d" aria-hidden="true" (pointerdown)="resizeStart($event, d)"></span>
      }
    }
  `,
  styleUrl: './glass-panel.component.scss',
})
export class GlassPanelComponent {
  readonly panelId = input.required<PanelId>();
  readonly title = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly closable = input(false);
  readonly closeLabel = input('');
  readonly closed = output<void>();

  protected readonly layout = inject(LayoutStore);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly bounds = signal<{ x: number; y: number } | null>(null);
  readonly pos = computed(() => {
    const p = this.layout.position(this.panelId());
    const max = this.bounds();
    return p && max ? {
      x: Math.max(6, Math.min(p.x, max.x)),
      y: Math.max(72, Math.min(p.y, max.y)),
    } : p;
  });

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const host = this.el.nativeElement;
      const parent = host.offsetParent;
      if (!parent || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        this.bounds.set({
          x: parent.clientWidth - host.offsetWidth - 6,
          y: parent.clientHeight - host.offsetHeight - 78,
        });
      });
      observer.observe(parent);
      observer.observe(host);
      destroy.onDestroy(() => observer.disconnect());
    });
  }
  readonly size = computed(() => this.layout.size(this.panelId()));
  private get social(){return this.panelId()==='cut'||this.panelId()==='groups'}

  readonly edges = EDGES;

  /** Drag an edge or corner; the opposite edge stays put, so a panel at the screen edge can still grow inwards. */
  resizeStart(e: PointerEvent, dir: string): void {
    if (this.layout.mobile()) return;
    e.preventDefault();
    e.stopPropagation();
    const host = this.el.nativeElement;
    const r = host.getBoundingClientRect();
    const parent = host.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const x0 = Math.round(r.left - parent.left);
    const y0 = Math.round(r.top - parent.top);
    const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)));
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture?.(e.pointerId);
    host.classList.add('dragging');
    let box = { x: x0, y: y0, w: Math.round(r.width), h: Math.round(r.height) };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - e.clientX;
      const dy = ev.clientY - e.clientY;
      const b = { ...box, x: x0, y: y0, w: Math.round(r.width), h: Math.round(r.height) };
      if (dir.includes('e')) b.w = clamp(r.width + dx, this.social?330:MIN_W, parent.width - x0 - 6);
      if (dir.includes('w')) {
        b.w = clamp(r.width - dx, this.social?330:MIN_W, x0 + r.width - 6);
        b.x = Math.round(x0 + r.width - b.w);
      }
      if (dir.includes('s')) b.h = clamp(r.height + dy, this.social?340:MIN_H, parent.height - y0 - 78);
      if (dir.includes('n')) {
        b.h = clamp(r.height - dy, this.social?340:MIN_H, y0 + r.height - 72);
        b.y = Math.round(y0 + r.height - b.h);
      }
      box = b;
      Object.assign(host.style, { left: `${b.x}px`, top: `${b.y}px`, right: 'auto', bottom: 'auto', width: `${b.w}px`, height: `${b.h}px` });
    };
    const up = () => {
      host.classList.remove('dragging');
      // The dragged class anchors the panel until the layout is reset.
      host.style.removeProperty('right');
      host.style.removeProperty('bottom');
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      this.layout.savePosition(this.panelId(), { x: box.x, y: box.y });
      this.layout.saveSize(this.panelId(), { w: box.w, h: box.h });
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }

  dragStart(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button,a,input,select,[data-nodrag],.seg')) return;
    if(this.layout.mobile()){
      if(!this.social)return;
      const host=this.el.nativeElement, handle=e.currentTarget as HTMLElement;
      const initial=host.offsetHeight;
      handle.setPointerCapture?.(e.pointerId);
      const resize=(event:PointerEvent)=>{
        const height=Math.min(innerHeight-150,Math.max(210,initial+e.clientY-event.clientY));
        host.style.setProperty('--sheet-height',height+'px');
      };
      const finish=()=>{
        handle.removeEventListener('pointermove',resize);
        handle.removeEventListener('pointerup',finish);
        handle.removeEventListener('pointercancel',finish);
      };
      handle.addEventListener('pointermove',resize);
      handle.addEventListener('pointerup',finish);
      handle.addEventListener('pointercancel',finish);
      return;
    }
    const host = this.el.nativeElement;
    const r = host.getBoundingClientRect();
    const parent = host.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const ox = e.clientX - r.left;
    const oy = e.clientY - r.top;
    const header = e.currentTarget as HTMLElement;
    header.setPointerCapture?.(e.pointerId);
    host.classList.add('dragging');
    let last = { x: r.left - parent.left, y: r.top - parent.top };
    const move = (ev: PointerEvent) => {
      last = {
        x: Math.round(Math.max(6, Math.min(parent.width - r.width - 6, ev.clientX - parent.left - ox))),
        y: Math.round(Math.max(72, Math.min(parent.height - r.height - 78, ev.clientY - parent.top - oy))),
      };
      host.style.left = `${last.x}px`;
      host.style.top = `${last.y}px`;
      host.style.right = 'auto';
      host.style.bottom = 'auto';
    };
    const up = () => {
      host.classList.remove('dragging');
      // The dragged class anchors the panel until the layout is reset.
      host.style.removeProperty('right');
      host.style.removeProperty('bottom');
      header.removeEventListener('pointermove', move);
      header.removeEventListener('pointerup', up);
      header.removeEventListener('pointercancel', up);
      this.layout.savePosition(this.panelId(), last);
    };
    header.addEventListener('pointermove', move);
    header.addEventListener('pointerup', up);
    header.addEventListener('pointercancel', up);
  }
}
