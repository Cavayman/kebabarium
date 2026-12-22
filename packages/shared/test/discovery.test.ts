import { describe, expect, it } from 'vitest';
import {
  catalogMatches,
  branchTerms,
  extraSignal,
  validReviewLink,
  comparePoint,
  discoveryRows,
  houseNumber,
  type DiscoveryHit,
} from '../src/discovery';

const point: DiscoveryHit = {
  name: 'King Kebab',
  address: 'Symona Petliury St, 11',
  lat: 49.8,
  lng: 24,
  ref: 'node/1',
  source: 'osm',
  category: 'kebab',
};
const place = {
  ...point,
  name: 'King kebab / Кінг Кебаб',
  address: 'вулиця Симона Петлюри, 11, Львів, 79000',
  id: 2,
  sourceKey: null,
  status: 'hidden' as const,
};

describe('discovery matches', () => {
  it('prevents city names, generic prefixes and embedded fragments from generating branches', () => {
    const terms = branchTerms(['ХАН'], [{name:'Луцьк Кебаб'}, {name:'Файна шаурма'}, {name:'Султан Кебаб'}],
      {name:'Луцьк',nameEn:null,slug:'lutsk'});
    expect(terms).toEqual(['ХАН','Султан']);
    expect(extraSignal('Механік','',terms)).toBeUndefined();
    expect(extraSignal('Суші Хан','',terms)).toBeUndefined();
    expect(extraSignal('Хан №2','',terms)).toBe('brand');
    expect(extraSignal('Кафе СУЛТАН','',terms)).toBe('brand');
  });
  it('only accepts HTTPS verification links from the supported aggregators',()=>{
    expect(validReviewLink('https://kebab.choiceqr.com/menu')).toBe(true);
    for(const input of ['http://wolt.com','https://glovoapp.com.example.org','https://example.org@top20.ua','javascript:alert(0)']) {
      expect(validReviewLink(input)).toBe(false);
    }
  });
  it('recognizes translated addresses and bilingual names across a coordinate shift', () => {
    const shifted = { ...place, lat: point.lat + 0.0009 };
    expect(catalogMatches(point, [shifted])[0]).toMatchObject({ kind: 'sameAddress', duplicate: true });
    expect(comparePoint(point, { ...shifted, address: null }).kind).toBe('brand');
    expect(comparePoint(point, { ...shifted, lat: point.lat + 0.002 }).kind).toBe('far');
    expect(houseNumber('проспект Червоної Калини 91-А')).toBe(houseNumber('91A Chervonoi Kalyny Ave'));
    expect(houseNumber('площа Міцкевича, 6/7')).toBe('6/7');
    expect(houseNumber('Княгині Ольги 100-Л')).toBe(houseNumber('вулиця Княгині Ольги, 100 Л, Львів'));
    expect(houseNumber('Main St 12-14')).not.toBe(houseNumber('Main St 1214'));
  });
  it.each([
    ['проспект Вʼячеслава Чорновола 16-І', "проспект В'ячеслава Чорновола, 16і"],
    ['вул. Гетьмана Івана Мазепи 11', 'вулиця Гетьмана Мазепи, 11'],
    ['Vasylya Symonenka St, 10', 'вулиця Василя Симоненка, 10'],
    ['площа Євгена Петрушевича, 5', 'Yevhena Petrushevycha Square, 5'],
  ])('compares %s with %s', (a, b) => {
    expect(comparePoint({ ...point, address: a }, { ...place, address: b }).kind).toBe('sameAddress');
  });
  it.each([
    ['Я love kebab', 'I love kebab / Я люблю кебаб'],
    ['Gallery KEBAB ЛЬВІВ', 'GALLERY Kebab'],
    ['Кебаб АджапСандал', 'АджапСандалКебаб'],
    ['Kebab Hub', 'Кебаб Хаб / Kebab Hub'],
    ['На Мангал Kebab House', 'Kebab House на мангал'],
  ])('recognizes %s and %s', (a, b) => {
    expect(comparePoint({ ...point, name: a, address: null }, { ...place, name: b }).kind).toBe('match');
  });
  it('never blocks based only on proximity, generic labels or a conflicting branch', () => {
    for (const address of ['Symona Petliury St 11Б', 'Symona Petliury St 11/2', 'Інша вулиця 11']) {
      expect(catalogMatches(point, [{ ...place, address }])[0]?.duplicate).toBe(false);
    }
    for (const name of ['Кебаб', 'Шаурма', 'Kebab House', '']) {
      expect(catalogMatches({ ...point, name }, [{ ...place, name }])[0]?.duplicate).toBe(false);
    }
    expect(catalogMatches({ ...point, name: 'Royal Kebab' }, [place])[0]?.duplicate).toBe(false);
    expect(catalogMatches(point, [{ ...place, lng: 25, sourceKey: 'osm:node/1' }])[0]?.duplicate).toBe(true);
  });
  it('requires manual review for a bare house number or a generic name', () => {
    expect(discoveryRows([{ ...point, name: 'Timmy', category:'burger;coffee_shop;kebab' }], [])[0]?.status).toBe('check');
    expect(discoveryRows([{ ...point, address: '4' }], [])[0]?.status).toBe('check');
    expect(discoveryRows([{ ...point, name: 'Kebab' }], [])[0]?.status).toBe('check');
  });
  it('flags cross-source duplicates even in an empty city', () => {
    const other = { ...point, ...place, source: 'overture' as const, ref: 'abc', lat: point.lat + 0.00089 };
    const rows = discoveryRows([point, other], []);
    expect(rows.map((r) => r.status)).toEqual(['check', 'check']);
    expect(rows[0]?.related[0]?.kind).toBe('sameAddress');
    expect(discoveryRows([point, other], [place]).every((r) => r.status === 'known')).toBe(true);
  });
});
