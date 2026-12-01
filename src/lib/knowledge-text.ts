/** Pure text and vector helpers for the knowledge base. */

/**
 * Splits text into overlapping chunks of roughly `size` characters, preferring to break at a
 * paragraph, sentence or line boundary in the second half of each window.
 */
export function chunkText(text: string, size = 1200, overlap = 150): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const window = clean.slice(start, end);
      const boundary = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf("\n"));
      if (boundary > size / 2) end = start + boundary + 1;
    }
    const chunk = clean.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}

/** Returns the `limit` items most similar to `query`, best first. */
export function rankBySimilarity<T>(query: number[], items: T[], vectorOf: (item: T) => number[], limit: number): Array<{ item: T; score: number }> {
  return items
    .map(item => ({ item, score: cosineSimilarity(query, vectorOf(item)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
