import { describe, expect, it } from 'vitest';
import { cleanFacts } from '../src/facts';
import { addressTown } from '../src/place-text';

describe('facts from open sources', () => {
  it('normalizes contacts and drops unsafe or unreadable values', () => {
    expect(cleanFacts({ hours: 'Mo-Su 09:00-21:00', phone: '+380 (67) 240-42-55; +380501112233', website: 'example.ua/menu', social: '@doner_land' }))
      .toEqual({ hours: 'Mo-Su 09:00-21:00', phone: '+380672404255', website: 'https://example.ua/menu', social: 'https://www.instagram.com/doner_land/' });
    expect(cleanFacts({ website: 'https://www.facebook.com/kebab' })).toEqual({ social: 'https://www.facebook.com/kebab' });
    expect(cleanFacts({ website: 'javascript:alert(1)', phone: '102', hours: 'by appointment', social: 'https://evil.example/instagram.com' })).toBeUndefined();
    expect(cleanFacts({ website: 'https://user:pass@example.com' })).toBeUndefined();
    expect(cleanFacts({})).toBeUndefined();
  });
  it('names the real town of a suburb', () => {
    expect(addressTown('вулиця Львівська, 17б, Дубляни, Львівська область, Україна, 80381')).toBe('Дубляни');
    expect(addressTown('Targowa 20, 03-731 Warszawa, Польща')).toBe('Warszawa');
    expect(addressTown('Садова, 1')).toBeNull();
    expect(addressTown(null)).toBeNull();
  });
});
