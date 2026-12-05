/**
 * Última sílaba de una palabra en español (aproximada, suficiente para la palabra encadenada).
 * Devuelve la sílaba sin tildes: «camión» → «mion», «paella» → «lla», «perro» → «ro», «leer» → «er».
 */
const VOWELS = 'aeiouáéíóúü';
const STRONG = 'aeoáéóíú'; // las débiles con tilde (í, ú) rompen el diptongo
const ONSETS = new Set(['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'kl', 'kr', 'pl', 'pr', 'tr', 'ch', 'll', 'rr']);

export function cleanWord(w: string) {
  return w
    .toLowerCase()
    .trim()
    .replace(/[^a-záéíóúüñ]/g, '');
}

export function stripAccents(s: string) {
  return s
    .replace(/[áä]/g, 'a')
    .replace(/[éë]/g, 'e')
    .replace(/[íï]/g, 'i')
    .replace(/[óö]/g, 'o')
    .replace(/[úü]/g, 'u');
}

export function lastSyllable(word: string): string {
  const s = cleanWord(word);
  let i = s.length - 1;
  while (i >= 0 && !VOWELS.includes(s[i])) i--;
  if (i < 0) return stripAccents(s);
  let j = i;
  while (j - 1 >= 0 && VOWELS.includes(s[j - 1])) {
    if (STRONG.includes(s[j - 1]) && STRONG.includes(s[j])) break;
    j--;
  }
  let k = j;
  if (j - 1 >= 0 && !VOWELS.includes(s[j - 1])) {
    k = j - 1;
    if (j - 2 >= 0 && !VOWELS.includes(s[j - 2]) && ONSETS.has(s[j - 2] + s[j - 1])) k = j - 2;
  }
  let syl = stripAccents(s.slice(k));
  if (syl.startsWith('rr')) syl = syl.slice(1);
  return syl;
}

/** ¿Vale esta palabra para seguir la cadena? */
export function checkChain(word: string, need: string, used: string[]): string | null {
  const w = stripAccents(cleanWord(word));
  if (w.length < 2) return 'Escribe una palabra';
  if (!w.startsWith(need)) return `Tiene que empezar por «${need.toUpperCase()}»`;
  if (w === need && need.length < 3) return 'Esa es la sílaba, no una palabra';
  if (used.some((u) => stripAccents(cleanWord(u)) === w)) return 'Esa palabra ya ha salido';
  return null;
}
