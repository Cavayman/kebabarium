import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTestI18n } from '../core/testing';
import { Launcher } from './launcher';

describe('map launcher',()=>{
  const key='kb.launcher.pins.v1';
  beforeEach(()=>{
    localStorage.removeItem(key);
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting(),provideTestI18n()]});
  });
  afterEach(()=>{
    localStorage.removeItem(key);
    TestBed.inject(HttpTestingController).verify();
  });
  function create(){
    const fixture=TestBed.createComponent(Launcher);
    fixture.componentRef.setInput('city','Львів');
    fixture.componentRef.setInput('places',[
      {id:8,name:'Royal Kebab',district:'Центр',address:'Шевченка 42'},
      {id:10,name:'Кебаб',address:null,district:null}
    ]);
    fixture.detectChanges();
    return fixture.componentInstance;
  }
  it('starts with six shortcuts and keeps the full directory available',()=>{
    const launcher=create();
    expect(launcher.expanded()).toBe(false);
    expect(launcher.shortcuts.map(([id])=>id)).toEqual(['near','lb','feed','cook','groups','friends']);
    launcher.toggleDirectory();
    expect(launcher.expanded()).toBe(true);
    expect(launcher.apps.length).toBe(20);
    launcher.editing.set(true);
    launcher.toggleDirectory();
    expect(launcher.editing()).toBe(false);
  });
  it('searches across fields in the current city without any API call',()=>{
    const launcher=create();
    launcher.query.set('  ШЕВЧЕНКА   royal ');
    expect(launcher.results().map(p=>p.id)).toEqual([8]);
    launcher.query.set('центр');
    expect(launcher.results().length).toBe(1);
    launcher.query.set('відсутнє');
    expect(launcher.results()).toEqual([]);
  });
  it('restores only valid unique destinations and limits map pins to three',()=>{
    localStorage.setItem(key,JSON.stringify(['plans','x','book','plans']));
    const launcher=create();
    launcher.editing.set(true);
    launcher.choose('hero');
    launcher.choose('race');
    expect(launcher.pins()).toEqual(['plans','book','hero']);
    launcher.choose('book');
    expect(create().pinned().map(item=>item[0])).toEqual(['plans','hero']);
  });
  it('tolerates a broken preference and has a unique ID per tile',()=>{
    localStorage.setItem(key,'{');
    const launcher=create();
    expect(launcher.pins()).toEqual([]);
    expect(new Set(launcher.apps.map(([id])=>id)).size).toBe(launcher.apps.length);
  });
});
