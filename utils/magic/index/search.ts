import { normalize } from "./text";

import { denseCosine, LexicalIndex, sparseCosine } from "./lexical";

export type SearchDocument = {
  nodeKey: string;
  title: string;
  subtitle?: string;
  text: string;
  priority?: number;
};

export type SearchResult = SearchDocument & {
  score: number;
  lexical: number;
  semantic?: number;
  exact: boolean;
};

const MIN_SCORE = 0.08;

export function searchDocuments(
  query: string,
  documents: SearchDocument[],
  options: { vectors?: Map<string, number[]>; queryVector?: number[]; limit?: number } = {}
): SearchResult[] {
  const needle = normalize(query);
  if (needle.length < 2) {
    return [];
  }

  const index = new LexicalIndex(new Map(documents.map(doc => [doc.nodeKey, `${doc.title} ${doc.subtitle ?? ""} ${doc.text}`])));
  const queryVector = index.query(query);

  return documents
    .map(doc => {
      const own = index.vectorOf(doc.nodeKey);
      const lexical = own ? sparseCosine(queryVector, own) : 0;
      const dense = options.queryVector && options.vectors?.get(doc.nodeKey);
      const semantic = dense ? Math.max(0, denseCosine(options.queryVector!, dense)) : undefined;
      const exact = normalize(`${doc.title} ${doc.subtitle ?? ""} ${doc.text}`).includes(needle);
      const base = semantic === undefined ? lexical : 0.55 * lexical + 0.45 * semantic;
      const score = base + (exact ? 0.2 : 0) + ((doc.priority ?? 0) / 100) * 0.05;
      return { ...doc, score: Number(score.toFixed(4)), lexical: Number(lexical.toFixed(4)), semantic, exact };
    })
    .filter(result => result.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit ?? 30);
}
