/** Up to two initials of the brand part of a name ("Кебаб-Шеф Сихів" → "ШС"). */
export function monogram(name: string): string {
  const words = name
    .replace(/(?<![\p{L}])(шаурма|шаверма|кебаб|донер|doner|kebab|shawarma|на|біля|у|в)(?![\p{L}])/giu, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return (words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || name.trim()[0]?.toUpperCase()) ?? 'K';
}
