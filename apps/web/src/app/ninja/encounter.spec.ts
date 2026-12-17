import { TestBed } from '@angular/core/testing';
import { provideTestI18n } from '../core/testing';
import { Encounter } from './encounter';
import { costume } from './ninja';
import type { PlaceSummary } from '@kebabarium/shared';

describe('Ninja encounters', () => {
  beforeEach(()=>{
    if(!HTMLDialogElement.prototype.showModal)
      Object.defineProperty(HTMLDialogElement.prototype,'showModal',{value:vi.fn(),configurable:true});
  });
  afterEach(()=>{
    if(vi.isMockFunction(HTMLDialogElement.prototype.showModal))
      Reflect.deleteProperty(HTMLDialogElement.prototype,'showModal');
  });
  it('keeps the brand name and switches dialogue with the character and rating',()=>{
    TestBed.configureTestingModule({providers:[provideTestI18n()]});
    const f=TestBed.createComponent(Encounter);
    for(const [id,score,action] of [[116,4,'recipe'],[49,4,'train'],[49,2,'feed'],[116,5,'challenge']] as const) {
      f.componentRef.setInput('place',{id,name:'На Мангал Kebab House',score,status:'open'});
      f.detectChanges();
      expect(f.nativeElement.querySelector('h2').textContent).toContain('Манґал-');
      expect(f.componentInstance.action()).toBe(action);
      f.componentInstance.reply.set('answers');
      f.detectChanges();
      expect(f.nativeElement.querySelector('p').textContent).not.toContain('npc.');
      f.componentInstance.reply.set('lines');
    }
  });
  it('waits for the return to the current marker before closing, even on a double tap', () => {
    TestBed.configureTestingModule({providers:[provideTestI18n()]});
    const f=TestBed.createComponent(Encounter);
    f.componentRef.setInput('place',{id:45,name:'Doner',score:null,rank:null,status:'open'});
    f.detectChanges();
    expect(f.nativeElement.querySelector('p').textContent).toContain('новенька');
    const art=f.nativeElement.querySelector('.art');
    const anim={onfinish:vi.fn(),cancel:vi.fn()};
    art.animate=vi.fn(()=>anim);
    vi.stubGlobal('matchMedia',()=>({matches:false}));
    try {
      f.componentRef.setInput('origin',{x:120,y:100,height:50});
      const done=vi.fn();
      f.componentInstance.closed.subscribe(done);
      f.componentInstance.leave();
      f.componentInstance.leave();
      expect(art.animate).toHaveBeenCalledTimes(1);
      expect(art.animate.mock.calls[0][0][1].transform).toContain('translate(');
      expect(done).not.toHaveBeenCalled();
      anim.onfinish();
      expect(done).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
  });

  it('keeps the dialogue for closed locations without offering a review',()=>{
    TestBed.configureTestingModule({providers:[provideTestI18n()]});
    const f=TestBed.createComponent(Encounter);
    f.componentRef.setInput('place',{id:45,name:'Doner',score:4,rank:null,status:'dead'});
    f.detectChanges();
    expect(f.nativeElement.querySelector('p').textContent).toContain('погас');
    expect(f.nativeElement.textContent).not.toContain('Залишити відгук');
  });
  it('keeps the clan colours and different looks for four branches', () => {
    const looks = [116,49,48,144].map(id => costume({id, name:'На Мангал Kebab House'} as PlaceSummary));
    expect(new Set(looks.map(c => c.color)).size).toBe(1);
    expect(new Set(looks.map(c => c.variant)).size).toBe(4);
  });

  for (const lang of ['uk','en'] as const) {
    it('renders translated dialogue and a technique in ' + lang, () => {
      TestBed.configureTestingModule({providers:[provideTestI18n(lang)]});
      const f = TestBed.createComponent(Encounter);
      f.componentRef.setInput('place',{name:'Fermali Tantuni', rank:1, id:118, score:4.9});
      f.detectChanges();
      const el = f.nativeElement;
      expect(el.querySelector('h2').textContent).toContain(lang === 'uk' ? 'Ферма-ро' : 'Ferma-ro');
      const line = el.querySelector('p').textContent;
      el.querySelectorAll('section button')[1].click();
      f.detectChanges();
      expect(el.querySelector('p').textContent).not.toBe(line);
      expect(el.textContent).not.toContain('npc.');
      expect(el.querySelector('svg.casting')).toBeTruthy();
    });
  }
});
