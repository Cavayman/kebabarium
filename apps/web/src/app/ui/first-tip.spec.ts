import {TestBed} from '@angular/core/testing';
import {provideTestI18n} from '../core/testing';
import {FirstTip} from './first-tip';

describe('contextual tips',()=>{
  afterEach(()=>{
    vi.useRealTimers();
    for(const k of ['map','friends','grill'])localStorage.removeItem('kb.tip.1.'+k);
  });
  it('shows each tip once, without consuming future contexts',()=>{
    TestBed.configureTestingModule({providers:[provideTestI18n()]});
    vi.useFakeTimers();
    const mount=(kind:string)=>{
      const f=TestBed.createComponent(FirstTip);
      f.componentRef.setInput('kind',kind);
      f.detectChanges();
      return f.componentInstance;
    };
    const map=mount('map');
    expect(map.visible()).toBe(false);
    vi.advanceTimersByTime(700);
    expect(map.visible()).toBe(true);
    document.dispatchEvent(new Event('wheel'));
    expect(map.visible()).toBe(false);
    expect(mount('friends').visible()).toBe(true);
    expect(mount('friends').visible()).toBe(false);
    const again=mount('map');
    vi.advanceTimersByTime(700);
    expect(again.visible()).toBe(false);
  });
});
