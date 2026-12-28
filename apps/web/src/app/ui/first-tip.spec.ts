import {TestBed} from '@angular/core/testing';
import {provideTestI18n} from '../core/testing';
import {FirstTip} from './first-tip';

it('shows each tip once and can be closed',()=>{
  localStorage.removeItem('kb.tip.1.grill');
  localStorage.removeItem('kb.tip.1.friends');
  TestBed.configureTestingModule({providers:[provideTestI18n()]});
  const mount=(kind:'grill'|'friends')=>{
    const f=TestBed.createComponent(FirstTip);
    f.componentRef.setInput('kind',kind);
    f.detectChanges();
    return f.componentInstance;
  };
  const tip=mount('grill');
  expect(tip.visible()).toBe(true);
  tip.close();
  expect(tip.visible()).toBe(false);
  expect(mount('grill').visible()).toBe(false);
  expect(mount('friends').visible()).toBe(true);
});
