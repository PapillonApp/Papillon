import { normalize } from "./text";

const STOP_WORDS = new Set(
  "a au aux avec ce ces dans de des du elle en et eux il je la le les leur lui ma mais me meme mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous c d j l m n s t y ete etre fait faire faites est sont page p pour le la les ex exercice exercices".split(" ")
);

export type SparseVector = Map<string, number>;

const stem = (word: string) => (word.length > 4 ? word.replace(/(ement|ment|tion|sion|eurs|euse|eux|es|s|x|e)$/, "") : word);

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter(word => word.length > 1 && !STOP_WORDS.has(word) && !/^\d+$/.test(word))
    .map(stem);
}

export class LexicalIndex {
  private readonly idf = new Map<string, number>();
  private readonly vectors = new Map<string, SparseVector>();

  constructor(documents: Map<string, string>) {
    const tokens = new Map<string, string[]>();
    const frequency = new Map<string, number>();
    for (const [key, text] of documents) {
      const words = tokenize(text);
      tokens.set(key, words);
      for (const word of new Set(words)) {
        frequency.set(word, (frequency.get(word) ?? 0) + 1);
      }
    }
    const total = Math.max(1, documents.size);
    for (const [word, count] of frequency) {
      this.idf.set(word, Math.log(1 + total / count));
    }
    for (const [key, words] of tokens) {
      this.vectors.set(key, this.weigh(words));
    }
  }

  private weigh(words: string[]): SparseVector {
    const counts = new Map<string, number>();
    for (const word of words) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    const vector: SparseVector = new Map();
    let norm = 0;
    for (const [word, count] of counts) {
      const weight = (1 + Math.log(count)) * (this.idf.get(word) ?? Math.log(2));
      vector.set(word, weight);
      norm += weight * weight;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [word, weight] of vector) {
      vector.set(word, weight / norm);
    }
    return vector;
  }

  vectorOf(key: string): SparseVector | undefined {
    return this.vectors.get(key);
  }

  query(text: string): SparseVector {
    return this.weigh(tokenize(text));
  }

  similarity(a: string, b: string): number {
    const first = this.vectors.get(a);
    const second = this.vectors.get(b);
    return first && second ? sparseCosine(first, second) : 0;
  }

  get size(): number {
    return this.vectors.size;
  }
}

export function sparseCosine(a: SparseVector, b: SparseVector): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [word, weight] of small) {
    dot += weight * (large.get(word) ?? 0);
  }
  return dot;
}

export function denseCosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}
