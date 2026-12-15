import { TestBed } from '@angular/core/testing';
import { provideTestI18n } from '../core/testing';
import { Encounter } from './encounter';
import { costume } from './ninja';
import type { PlaceSummary } from '@kebabarium/shared';

describe('Ninja encounters', () => {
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
      expect(el.querySelector('h2').textContent).toContain(lang === 'uk' ? 'Акі' : 'Aki');
      const line = el.querySelector('p').textContent;
      el.querySelectorAll('section button')[1].click();
      f.detectChanges();
      expect(el.querySelector('p').textContent).not.toBe(line);
      expect(el.textContent).not.toContain('npc.');
      expect(el.querySelector('svg.casting')).toBeTruthy();
    });
  }
});
