/**
 * Whether the name a seller typed is the name their mobile money number is
 * registered to. Networks store names in capitals, in any order, sometimes with
 * a middle name or initials, so names are compared word by word.
 *
 *   match:    two or more words in common (or every word, when a name has one)
 *   partial:  one word in common (e.g. only the first name)
 *   mismatch: no word in common
 */
export type NameMatch = 'match' | 'partial' | 'mismatch';

function words(name: string): Set<string> {
  return new Set(
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '') // accents
      .toUpperCase()
      .split(/[^A-Z]+/)
      .filter((word) => word.length >= 2), // initials say little
  );
}

export function compareNames(given: string, registered: string): NameMatch {
  const a = words(given);
  const b = words(registered);
  if (a.size === 0 || b.size === 0) return 'mismatch';
  const shared = [...a].filter((word) => b.has(word)).length;
  if (shared >= 2 || (shared === 1 && a.size === 1 && b.size === 1)) return 'match';
  return shared === 1 ? 'partial' : 'mismatch';
}
