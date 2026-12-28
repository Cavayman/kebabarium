import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { spotsText } from './count';
import { matchesPlace, routeUrl, shortAddress } from '@kebabarium/shared';

describe('short place addresses', () => {
  it.each([
    ['вулиця Січових Стрільців, 11, Львів, Львівська область, Україна, 79000', 'вулиця Січових Стрільців, 11'],
    ['вулиця Торговиця, 15 А, Тернопіль, Тернопільська область, Україна, 46002', 'вулиця Торговиця, 15 А'],
    ['ЖК Helga, вулиця Княгині Ольги, 120, Львів, Львівська область, Україна, 79060', 'ЖК Helga, вулиця Княгині Ольги, 120'],
    ['Olszynki Grochowskiej 2A, 04-217 Warszawa, Польща', 'Olszynki Grochowskiej 2A'],
    ['C.H. WOLA PARK, Górczewska 124, 01-460 Warszawa, Польща', 'C.H. WOLA PARK, Górczewska 124'],
    ['просп. 1', 'просп. 1'],
  ])('keeps the street of %s', (full, short) => expect(shortAddress(full)).toBe(short));

  it.each([['Суми, Сумська область, Україна, 40000'], ['03-741 Варшава, Польща'], [''], [null], [undefined]])(
    'has nothing useful to show for %s', (full) => expect(shortAddress(full)).toBe(''));
});

describe('place search', () => {
  const place = { name: 'На Мангал Kebab House', address: 'вулиця Галицька, 15, Львів', district: 'Галицький' } as PlaceSummary;
  it('finds a branch by brand and street in any order', () => {
    expect(matchesPlace(place, ' галицька  мангал ')).toBe(true);
    expect(matchesPlace(place, 'мангал зелена')).toBe(false);
  });
});

it('opens directions to the exact spot', () => {
  expect(routeUrl({ lat: 49.84, lng: 24.02 })).toBe('https://www.google.com/maps/dir/?api=1&destination=49.84,24.02');
});

it('uses the plural form of the language for branch counts', () => {
  TestBed.configureTestingModule({ providers: [provideTestI18n()] });
  const t = TestBed.inject(TranslocoService);
  expect([1, 2, 5, 23].map((n) => spotsText(t, n))).toEqual(['1 точка', '2 точки', '5 точок', '23 точки']);
});
