const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "to",
  "for",
  "of",
  "in",
  "on",
  "with",
  "is",
  "are",
  "be",
  "this",
  "that",
  "it"
]);

export function extractKeywords(text: string, maxTerms = 10): string[] {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  for (const word of words) {
    if (STOP_WORDS.has(word)) {
      continue;
    }
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxTerms)
    .map(([word]) => word);
}

