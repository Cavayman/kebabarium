import { detectLang } from './i18n';

import en from '../../../public/i18n/en.json';
import pl from '../../../public/i18n/pl.json';

it('keeps Polish keys and dynamic placeholders in sync with English',()=>{
  function shape(tree:unknown):unknown{
    if(typeof tree==='string')return tree.match(/{{[^}]+}}/g)?.sort()??[];
    return Object.fromEntries(Object.entries(tree as object).map(([key,value])=>[key,shape(value)]));
  }
  expect(shape(pl)).toEqual(shape(en));
});

describe('detectLang', () => {
  it('uses English for English browsers', () => expect(detectLang('en-US', null)).toBe('en'));
  it('uses Polish for Polish browsers and honors saved Polish',()=>{
    expect(detectLang('pl-PL',null)).toBe('pl');
    expect(detectLang('uk-UA','pl')).toBe('pl');
  });
  it('defaults to Ukrainian for unsupported languages', () => {
    expect(detectLang('uk-UA', null)).toBe('uk');
    expect(detectLang('de-DE', null)).toBe('uk');
    expect(detectLang(undefined, null)).toBe('uk');
  });
  it('prefers a remembered choice', () => expect(detectLang('en-US', 'uk')).toBe('uk'));
  it('ignores garbage in storage', () => expect(detectLang('en-GB', 'de')).toBe('en'));
});
