import { expect, it } from 'vitest';
import { placeHeading, placeTown } from '../src';

const lviv = { name: 'Львів', nameEn: 'Lviv' };

it('keeps a suburb out of the city it is mapped in', () => {
  expect(placeTown('вулиця Шевченка, 1, Винники, Львівська область, Україна', lviv, 'Львів')).toBe('Винники');
  expect(placeTown('вулиця Шевченка, 1, Lviv, Львівська область, Україна', lviv, 'Львів')).toBe('Львів');
  expect(placeTown(null, lviv, 'Lwów')).toBe('Lwów');
});

it('tells branches apart by street and survives a missing address', () => {
  expect(placeHeading({ name: 'Кебаб', address: 'вулиця Городоцька, 5, Львів, Львівська область, Україна' })).toBe('Кебаб, вулиця Городоцька, 5');
  expect(placeHeading({ name: 'Кебаб', address: null })).toBe('Кебаб');
});
