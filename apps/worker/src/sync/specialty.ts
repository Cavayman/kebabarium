import { normalizeName } from './chains';

// A menu mention alone doesn't make a restaurant a dedicated kebab shop.
const specialty = /[шщ]аурм|шаверм|шавух|шаурням|кебаб|кебап|кевав|д(?:ьо|о|ө|ё)нер|keba[bp]|d[oö]ner|shaw[ae]rma|shaurma|шаварм/u;
const unrelated = /(?:^| )(?:офіс|офис|office|напівфабрикати|обладнання|equipment|вакансії|склад|виробництво|піцерія|ресторан|restaurant|pub|паб)(?: |$)/u;

export function specialist(name: string, city: string): boolean {
  const norm = normalizeName(name.replace(/ʼ/g, ' '));
  if (unrelated.test(norm)) return false;
  return specialty.test(norm) || (city === 'lviv' && /^(?:м ясо лаваш|fermali tantuni)$/.test(norm));
}

export function mentionsWrap(text: string): boolean {
  return specialty.test(normalizeName(text));
}
