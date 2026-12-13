import * as PapillonKit from "@getpapillon/papillonkit";

type Embedder = (texts: string[]) => Promise<number[][]>;

const BATCH = 64;

const embedder = (): Embedder | undefined => {
  const candidate = (PapillonKit.intelligence as unknown as { embed?: Embedder }).embed;
  return typeof candidate === "function" ? candidate : undefined;
};

export const canEmbed = (): boolean => embedder() !== undefined;

export const embeddingDimension = (): number | null => {
  const candidate = (PapillonKit.intelligence as unknown as { embeddingDimension?: () => number | null }).embeddingDimension;
  try {
    return typeof candidate === "function" ? candidate() : null;
  } catch {
    return null;
  }
};

export async function embedTexts(texts: string[]): Promise<number[][] | undefined> {
  const embed = embedder();
  if (!embed) {
    return undefined;
  }
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += BATCH) {
    vectors.push(...(await embed(texts.slice(start, start + BATCH))));
  }
  return vectors;
}
