import * as PapillonKit from "@getpapillon/papillonkit";
import type { JSONSchema } from "@getpapillon/papillonkit";

import { normalize } from "../text";
import { ACTION_TYPES, ActionType, BagThing, FactsBySource, MagicAction, Quoted, SourceItem, SourceType } from "../types";

export const PROMPT_BUDGET = 6000;
export const MODEL_TIMEOUT_MS = 45_000;

const SPLITTABLE = /ERR_INTELLIGENCE_(GUARDRAIL|REFUSAL|CONTEXT_SIZE|INVALID_OUTPUT)|SensitiveContentAnalysis|guardrail/i;

export const isContentError = (error: unknown): boolean =>
  SPLITTABLE.test(`${(error as { code?: string } | undefined)?.code ?? ""} ${String(error)}`);

export function withModelTimeout<T>(task: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Le modèle n'a pas répondu après ${MODEL_TIMEOUT_MS / 1000} s`)), MODEL_TIMEOUT_MS);
    task.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      reason => {
        clearTimeout(timer);
        reject(reason);
      }
    );
  });
}

export const BASE_INSTRUCTIONS = [
  "Tu analyses les données scolaires d'un élève français, entièrement sur son téléphone.",
  "N'invente rien : appuie-toi uniquement sur le texte fourni.",
  "Quand un champ quote est demandé, recopie mot pour mot une phrase ou un morceau du texte.",
  "Si une information n'est pas dans le texte, laisse la liste vide ou choisis la valeur la plus neutre.",
  "Réponds en français.",
].join(" ");

export type CallRecord = {
  items: number;
  promptChars: number;
  durationMs: number;
  ok: boolean;
  returned?: number;
  error?: string;
  prompt?: string;
  response?: string;
};

export type AnalyzerContext = {
  examples: string[];
  record?: (call: CallRecord) => void;
  keepTranscript?: boolean;
};

export type AnalyzerSpec<T extends SourceType> = {
  type: T;
  batchSize: number;
  instructions: string;
  properties: Record<string, JSONSchema>;
  required: string[];
  describe: (item: SourceItem<T>) => string;
  modelWorthy?: (item: SourceItem<T>, now: Date) => boolean;
  sanitize: (raw: Record<string, unknown>, item: SourceItem<T>) => FactsBySource[T];
  fallback: (item: SourceItem<T>) => FactsBySource[T];
};

export const isModelReady = (): boolean => {
  try {
    const availability = PapillonKit.intelligence.getAvailability();
    return availability.status === "available" && availability.supportsLocale;
  } catch {
    return false;
  }
};

export const quoteIsIn = (quote: unknown, source: string): quote is string => {
  if (typeof quote !== "string") {
    return false;
  }
  const needle = normalize(quote);
  return needle.length >= 3 && normalize(source).includes(needle);
};

export const pickEnum = <T extends string>(value: unknown, values: readonly T[], fallback: T): T =>
  typeof value === "string" && (values as readonly string[]).includes(value) ? (value as T) : fallback;

export const int = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

export const num = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export const bool = (value: unknown, fallback = false): boolean => (typeof value === "boolean" ? value : fallback);

export const str = (value: unknown, max = 160): string =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";

export const strings = (value: unknown, maxItems: number, maxLength = 60): string[] =>
  Array.isArray(value)
    ? [...new Set(value.map(entry => str(entry, maxLength)).filter(entry => entry.length > 0))].slice(0, maxItems)
    : [];

const objects = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null) : [];

export const quotedList = (value: unknown, source: string, maxItems: number): Quoted[] =>
  objects(value)
    .filter(entry => quoteIsIn(entry.quote, source) && str(entry.label).length > 0)
    .slice(0, maxItems)
    .map(entry => ({ label: str(entry.label, 80), quote: str(entry.quote, 240) }));

export const bagList = (value: unknown, source: string): BagThing[] =>
  objects(value)
    .filter(entry => quoteIsIn(entry.quote, source) && str(entry.label).length > 0)
    .slice(0, 4)
    .map(entry => ({ emoji: str(entry.emoji, 8) || "🎒", label: str(entry.label, 60), quote: str(entry.quote, 240) }));

export const actionList = (value: unknown, source: string): MagicAction[] =>
  objects(value)
    .filter(entry => quoteIsIn(entry.quote, source) && str(entry.label).length > 0)
    .slice(0, 4)
    .map(entry => {
      const deadline = str(entry.deadline, 60);
      const amount = str(entry.amount, 30);
      return {
        type: pickEnum<ActionType>(entry.type, ACTION_TYPES, "document"),
        label: str(entry.label, 80),
        quote: str(entry.quote, 240),
        ...(deadline && quoteIsIn(deadline, source) ? { deadline } : {}),
        ...(amount && quoteIsIn(amount, source) ? { amount } : {}),
      };
    });

export const enumSchema = (values: readonly string[], description?: string): JSONSchema => ({
  type: "string",
  enum: [...values],
  ...(description ? { description } : {}),
});

export const intSchema = (minimum: number, maximum: number, description: string): JSONSchema => ({
  type: "integer",
  minimum,
  maximum,
  description,
});

export const stringList = (maxItems: number, description: string): JSONSchema => ({
  type: "array",
  maxItems,
  items: { type: "string" },
  description,
});

export const quotedSchema = (maxItems: number, description: string): JSONSchema => ({
  type: "array",
  maxItems,
  description,
  items: {
    type: "object",
    properties: {
      label: { type: "string" },
      quote: { type: "string", description: "Le passage du texte, recopié mot pour mot." },
    },
    required: ["label", "quote"],
  },
});

export const actionsSchema: JSONSchema = {
  type: "array",
  maxItems: 4,
  description: "Ce que l'élève ou ses parents doivent faire concrètement. Vide si rien n'est demandé.",
  items: {
    type: "object",
    properties: {
      type: enumSchema(ACTION_TYPES),
      label: { type: "string", description: "L'action, à l'infinitif, en moins de 8 mots." },
      quote: { type: "string", description: "La phrase qui demande cette action, recopiée mot pour mot." },
      deadline: { type: "string", nullable: true, description: "La date limite recopiée mot pour mot, ou null." },
      amount: { type: "string", nullable: true, description: "Le montant recopié mot pour mot, ou null." },
    },
    required: ["type", "label", "quote"],
  },
};

export const confidenceSchema: JSONSchema = {
  type: "number",
  minimum: 0,
  maximum: 1,
  description: "Ta confiance dans cette analyse, de 0 à 1.",
};

export const summarySchema: JSONSchema = {
  type: "string",
  description: "Résumé en une phrase de 15 mots maximum, en tutoyant l'élève.",
};

export function batches<T extends SourceType>(
  items: SourceItem<T>[],
  spec: AnalyzerSpec<T>
): SourceItem<T>[][] {
  const result: SourceItem<T>[][] = [];
  let current: SourceItem<T>[] = [];
  let size = 0;

  for (const entry of items) {
    const length = spec.describe(entry).length;
    if (current.length > 0 && (current.length >= spec.batchSize || size + length > PROMPT_BUDGET)) {
      result.push(current);
      current = [];
      size = 0;
    }
    current.push(entry);
    size += length;
  }

  if (current.length > 0) {
    result.push(current);
  }
  return result;
}

export async function runBatch<T extends SourceType>(
  spec: AnalyzerSpec<T>,
  batch: SourceItem<T>[],
  context: AnalyzerContext
): Promise<Map<string, FactsBySource[T]>> {
  const prompt = batch.map((entry, index) => `### Élément ${index + 1}\n${spec.describe(entry)}`).join("\n\n");
  const instructions = [BASE_INSTRUCTIONS, spec.instructions, ...context.examples].join("\n");

  const schema: JSONSchema = {
    type: "object",
    properties: {
      items: {
        type: "array",
        maxItems: batch.length,
        items: {
          type: "object",
          properties: {
            index: intSchema(1, batch.length, "Le numéro de l'élément analysé."),
            ...spec.properties,
          },
          required: ["index", ...spec.required],
        },
      },
    },
    required: ["items"],
  };

  const startedAt = Date.now();
  let result: { items: Record<string, unknown>[] };
  try {
    result = await withModelTimeout(
      PapillonKit.intelligence.generateObject<{ items: Record<string, unknown>[] }>(prompt, {
        instructions,
        schema,
        temperature: 0,
      })
    );
  } catch (e) {
    context.record?.({
      items: batch.length,
      promptChars: prompt.length + instructions.length,
      durationMs: Date.now() - startedAt,
      ok: false,
      error: String(e),
      ...(context.keepTranscript ? { prompt } : {}),
    });
    throw e;
  }

  context.record?.({
    items: batch.length,
    promptChars: prompt.length + instructions.length,
    durationMs: Date.now() - startedAt,
    ok: true,
    returned: Array.isArray(result?.items) ? result.items.length : 0,
    ...(context.keepTranscript ? { prompt, response: JSON.stringify(result).slice(0, 4000) } : {}),
  });

  const facts = new Map<string, FactsBySource[T]>();
  for (const raw of objects(result?.items)) {
    const entry = batch[int(raw.index, 1, batch.length, 0) - 1];
    if (entry && !facts.has(entry.nodeKey)) {
      facts.set(entry.nodeKey, spec.sanitize(raw, entry));
    }
  }
  return facts;
}
