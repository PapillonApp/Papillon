import { Model, Q } from "@nozbe/watermelondb";
import { useEffect, useState } from "react";

import { useMagicIndexStore } from "@/stores/magicIndex";
import { canEmbed, embedTexts } from "@/utils/magic/index/embeddings";
import { SearchDocument, searchDocuments, SearchResult } from "@/utils/magic/index/search";
import { getMagicFlags, getRunReports } from "@/utils/magic/index/telemetry";
import { EntityData, EntryData, LinkData, OverrideData, SourceType } from "@/utils/magic/index/types";
import { warn } from "@/utils/logger/logger";

import { getDatabaseInstance } from "./DatabaseProvider";
import { MagicEntity, MagicEntry, MagicLink, MagicOverride, MagicVector } from "./models/Magic";
import { safeWrite } from "./utils/safeTransaction";

const parse = <T>(value: string | undefined, fallback: T): T => {
  if (!value) {
    return fallback;
  }
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const toEntryData = (record: MagicEntry): EntryData => ({
  nodeKey: record.nodeKey,
  sourceType: record.sourceType as SourceType,
  sourceId: record.sourceId,
  subjectKey: record.subjectKey,
  contentHash: record.contentHash,
  engine: record.engine as EntryData["engine"],
  version: record.version,
  category: record.category,
  importance: record.importance,
  priority: record.priority,
  dueAt: record.dueAt ?? undefined,
  payload: parse(record.payload, { facts: {}, computed: {} } as unknown as EntryData["payload"]),
  attempts: record.attempts,
  indexedAt: record.indexedAt,
});

const toEntityData = (record: MagicEntity): EntityData => ({
  nodeKey: record.nodeKey,
  kind: record.kind as EntityData["kind"],
  subjectKey: record.subjectKey,
  title: record.title,
  date: record.date ?? undefined,
  status: record.status,
  payload: parse(record.payload, {}),
});

const toLinkData = (record: MagicLink): LinkData => ({
  fromKey: record.fromKey,
  toKey: record.toKey,
  relation: record.relation as LinkData["relation"],
  confidence: record.confidence,
  method: record.method as LinkData["method"],
  quote: record.quote ?? undefined,
  reason: record.reason ?? undefined,
});

const assignEntry = (record: MagicEntry, entry: EntryData) => {
  Object.assign(record, {
    nodeKey: entry.nodeKey,
    sourceType: entry.sourceType,
    sourceId: entry.sourceId,
    subjectKey: entry.subjectKey,
    contentHash: entry.contentHash,
    engine: entry.engine,
    version: entry.version,
    category: entry.category,
    importance: entry.importance,
    priority: entry.priority,
    dueAt: entry.dueAt ?? null,
    payload: JSON.stringify(entry.payload),
    attempts: entry.attempts,
    indexedAt: entry.indexedAt,
  });
};

export async function readEntries(): Promise<EntryData[]> {
  const records = await getDatabaseInstance().get<MagicEntry>("magic_entries").query().fetch();
  return records.map(toEntryData);
}

export async function readEntities(kind?: EntityData["kind"]): Promise<EntityData[]> {
  const collection = getDatabaseInstance().get<MagicEntity>("magic_entities");
  const records = await (kind ? collection.query(Q.where("kind", kind)) : collection.query()).fetch();
  return records.map(toEntityData);
}

export async function readLinks(nodeKeys?: string[]): Promise<LinkData[]> {
  const collection = getDatabaseInstance().get<MagicLink>("magic_links");
  const records = await (nodeKeys
    ? collection.query(Q.or(Q.where("fromKey", Q.oneOf(nodeKeys)), Q.where("toKey", Q.oneOf(nodeKeys))))
    : collection.query()
  ).fetch();
  return records.map(toLinkData);
}

export async function writeEntries(entries: EntryData[], removed: string[] = []): Promise<void> {
  if (entries.length === 0 && removed.length === 0) {
    return;
  }
  const db = getDatabaseInstance();
  const collection = db.get<MagicEntry>("magic_entries");
  const keys = [...entries.map(entry => entry.nodeKey), ...removed];
  const existing = await collection.query(Q.where("nodeKey", Q.oneOf(keys))).fetch();
  const byKey = new Map(existing.map(record => [record.nodeKey, record]));
  const removedSet = new Set(removed);

  await safeWrite(
    db,
    async () => {
      const operations: Model[] = [];
      for (const record of existing) {
        if (removedSet.has(record.nodeKey)) {
          operations.push(record.prepareDestroyPermanently());
        }
      }
      for (const entry of entries) {
        const record = byKey.get(entry.nodeKey);
        operations.push(
          record && !removedSet.has(entry.nodeKey)
            ? record.prepareUpdate(target => assignEntry(target as MagicEntry, entry))
            : collection.prepareCreate(target => assignEntry(target as MagicEntry, entry))
        );
      }
      await db.batch(operations);
    },
    20000,
    "magic_writeEntries"
  );
}

export async function replaceGraph(
  entities: EntityData[],
  links: LinkData[],
  priorities: Map<string, number>
): Promise<void> {
  const db = getDatabaseInstance();
  const [oldEntities, oldLinks, entries] = await Promise.all([
    db.get<MagicEntity>("magic_entities").query().fetch(),
    db.get<MagicLink>("magic_links").query().fetch(),
    db.get<MagicEntry>("magic_entries").query().fetch(),
  ]);

  await safeWrite(
    db,
    async () => {
      const operations: Model[] = [
        ...oldEntities.map(record => record.prepareDestroyPermanently()),
        ...oldLinks.map(record => record.prepareDestroyPermanently()),
        ...entities.map(entity =>
          db.get<MagicEntity>("magic_entities").prepareCreate(record => {
            Object.assign(record, {
              nodeKey: entity.nodeKey,
              kind: entity.kind,
              subjectKey: entity.subjectKey,
              title: entity.title,
              date: entity.date ?? null,
              status: entity.status,
              payload: JSON.stringify(entity.payload),
            });
          })
        ),
        ...links.map(item =>
          db.get<MagicLink>("magic_links").prepareCreate(record => {
            Object.assign(record, {
              fromKey: item.fromKey,
              toKey: item.toKey,
              relation: item.relation,
              confidence: item.confidence,
              method: item.method,
              quote: item.quote ?? null,
              reason: item.reason ?? null,
            });
          })
        ),
      ];
      for (const record of entries) {
        const priority = priorities.get(record.nodeKey);
        if (priority !== undefined && priority !== record.priority) {
          operations.push(record.prepareUpdate(target => Object.assign(target, { priority })));
        }
      }
      await db.batch(operations);
    },
    30000,
    "magic_replaceGraph"
  );
}

export async function readOverrides(): Promise<OverrideData[]> {
  const records = await getDatabaseInstance().get<MagicOverride>("magic_overrides").query().fetch();
  return records.map(record => ({
    nodeKey: record.nodeKey,
    property: record.property,
    value: parse(record.value, null),
    createdAt: record.createdAt,
  }));
}

export async function saveOverride(nodeKey: string, property: string, value: unknown): Promise<void> {
  const db = getDatabaseInstance();
  const collection = db.get<MagicOverride>("magic_overrides");
  const existing = await collection.query(Q.where("nodeKey", nodeKey), Q.where("property", property)).fetch();
  await safeWrite(
    db,
    async () => {
      await db.batch([
        ...existing.map(record => record.prepareDestroyPermanently()),
        collection.prepareCreate(record => {
          Object.assign(record, { nodeKey, property, value: JSON.stringify(value), createdAt: Date.now() });
        }),
      ]);
    },
    10000,
    "magic_saveOverride"
  );
  useMagicIndexStore.getState().committed();
}

export async function readVectors(): Promise<Map<string, { hash: string; vector: number[] }>> {
  const records = await getDatabaseInstance().get<MagicVector>("magic_vectors").query().fetch();
  return new Map(records.map(record => [record.nodeKey, { hash: record.contentHash, vector: parse<number[]>(record.vector, []) }]));
}

export async function writeVectors(vectors: { nodeKey: string; hash: string; vector: number[] }[], removed: string[]): Promise<void> {
  if (vectors.length === 0 && removed.length === 0) {
    return;
  }
  const db = getDatabaseInstance();
  const collection = db.get<MagicVector>("magic_vectors");
  const keys = [...vectors.map(vector => vector.nodeKey), ...removed];
  const existing = await collection.query(Q.where("nodeKey", Q.oneOf(keys))).fetch();
  await safeWrite(
    db,
    async () => {
      await db.batch([
        ...existing.map(record => record.prepareDestroyPermanently()),
        ...vectors.map(vector =>
          collection.prepareCreate(record => {
            Object.assign(record, {
              nodeKey: vector.nodeKey,
              contentHash: vector.hash,
              vector: JSON.stringify(vector.vector.map(value => Number(value.toFixed(5)))),
              dim: vector.vector.length,
            });
          })
        ),
      ]);
    },
    20000,
    "magic_writeVectors"
  );
}

export async function clearMagicIndex(includeOverrides = false): Promise<void> {
  const db = getDatabaseInstance();
  const tables = ["magic_entries", "magic_entities", "magic_links", "magic_vectors", ...(includeOverrides ? ["magic_overrides"] : [])];
  await safeWrite(
    db,
    async () => {
      for (const table of tables) {
        const records = await db.get(table).query().fetch();
        await db.batch(records.map(record => record.prepareDestroyPermanently()));
      }
    },
    30000,
    "magic_clear"
  );
  useMagicIndexStore.getState().committed(0);
}

const useMagicRead = <T>(read: () => Promise<T>, initial: T, deps: unknown[]): T => {
  const revision = useMagicIndexStore(state => state.revision);
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    let cancelled = false;
    read()
      .then(result => !cancelled && setValue(result))
      .catch(e => warn(String(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, ...deps]);

  return value;
};

export type EntryFilter = {
  type?: SourceType;
  category?: string;
  minImportance?: number;
  subjectKey?: string;
  dueFrom?: number;
  dueTo?: number;
};

export function useMagicEntries(filter: EntryFilter = {}): EntryData[] {
  const key = JSON.stringify(filter);
  return useMagicRead(
    async () => {
      const conditions = [
        filter.type && Q.where("sourceType", filter.type),
        filter.category && Q.where("category", filter.category),
        filter.minImportance !== undefined && Q.where("importance", Q.gte(filter.minImportance)),
        filter.subjectKey && Q.where("subjectKey", filter.subjectKey),
        filter.dueFrom !== undefined && Q.where("dueAt", Q.gte(filter.dueFrom)),
        filter.dueTo !== undefined && Q.where("dueAt", Q.lte(filter.dueTo)),
      ].filter(Boolean) as Q.Clause[];
      const records = await getDatabaseInstance()
        .get<MagicEntry>("magic_entries")
        .query(...conditions, Q.sortBy("priority", Q.desc))
        .fetch();
      return records.map(toEntryData);
    },
    [],
    [key]
  );
}

export function useMagicEntities(kind: EntityData["kind"]): EntityData[] {
  return useMagicRead(() => readEntities(kind), [], [kind]);
}

export type NodeContext = {
  node?: EntityData | EntryData;
  links: LinkData[];
  entries: EntryData[];
  entities: EntityData[];
};

export async function readNodeContext(nodeKey: string): Promise<NodeContext> {
  const db = getDatabaseInstance();
  const links = await readLinks([nodeKey]);
  const neighbours = [...new Set([nodeKey, ...links.flatMap(item => [item.fromKey, item.toKey])])];
  const [entries, entities] = await Promise.all([
    db.get<MagicEntry>("magic_entries").query(Q.where("nodeKey", Q.oneOf(neighbours))).fetch(),
    db.get<MagicEntity>("magic_entities").query(Q.where("nodeKey", Q.oneOf(neighbours))).fetch(),
  ]);
  const entryData = entries.map(toEntryData);
  const entityData = entities.map(toEntityData);
  return {
    node: [...entryData, ...entityData].find(item => item.nodeKey === nodeKey),
    links,
    entries: entryData.filter(item => item.nodeKey !== nodeKey),
    entities: entityData.filter(item => item.nodeKey !== nodeKey),
  };
}

export function useNodeContext(nodeKey: string | undefined): NodeContext | undefined {
  return useMagicRead(
    async () => (nodeKey ? readNodeContext(nodeKey) : undefined),
    undefined,
    [nodeKey]
  );
}

export const useSubjectGraph = (subjectKey: string | undefined) =>
  useNodeContext(subjectKey ? `subject:${subjectKey}` : undefined);

export const useEvaluationContext = (evaluationKey: string | undefined) => useNodeContext(evaluationKey);

export type MagicCounts = { entries: number; links: number; subjects: number; evaluations: number };

export function useMagicCounts(): MagicCounts {
  return useMagicRead(
    async () => {
      const db = getDatabaseInstance();
      const [entries, links, subjects, evaluations] = await Promise.all([
        db.get("magic_entries").query().fetchCount(),
        db.get("magic_links").query().fetchCount(),
        db.get("magic_entities").query(Q.where("kind", "subject")).fetchCount(),
        db.get("magic_entities").query(Q.where("kind", "evaluation")).fetchCount(),
      ]);
      return { entries, links, subjects, evaluations };
    },
    { entries: 0, links: 0, subjects: 0, evaluations: 0 },
    []
  );
}

const entryTitle = (entry: EntryData) => {
  const facts = entry.payload.facts as { summary?: string };
  return entry.payload.title || facts.summary || entry.payload.text?.slice(0, 60) || entry.nodeKey;
};

const searchDocumentsFrom = (entries: EntryData[], entities: EntityData[]): SearchDocument[] => [
  ...entries.map(entry => {
    const facts = entry.payload.facts as { summary?: string; topics?: string[] };
    return {
      nodeKey: entry.nodeKey,
      title: entryTitle(entry),
      subtitle: [entry.sourceType, entry.payload.subject, entry.category].filter(Boolean).join(" · "),
      text: [entry.payload.text, facts.summary, ...(facts.topics ?? [])].filter(Boolean).join(" "),
      priority: entry.priority,
    };
  }),
  ...entities
    .filter(entity => ["subject", "evaluation", "topic", "teacher"].includes(entity.kind))
    .map(entity => {
      const payload = entity.payload as { topics?: string[]; subjects?: string[] };
      return {
        nodeKey: entity.nodeKey,
        title: entity.title,
        subtitle: `${entity.kind} · ${entity.subjectKey}`,
        text: [...(payload.topics ?? []), ...(payload.subjects ?? [])].join(" "),
      };
    }),
];

export async function searchMagic(query: string): Promise<SearchResult[]> {
  const [entries, entities, stored] = await Promise.all([readEntries(), readEntities(), readVectors()]);
  let queryVector: number[] | undefined;
  if (canEmbed() && !getMagicFlags().skipEmbeddings) {
    try {
      queryVector = (await embedTexts([query]))?.[0];
    } catch (e) {
      warn(String(e));
    }
  }
  const vectors = new Map([...stored.entries()].map(([key, value]) => [key, value.vector]));
  return searchDocuments(query, searchDocumentsFrom(entries, entities), { vectors, queryVector });
}

export async function exportMagicIndex(): Promise<string> {
  const [entries, entities, links, overrides] = await Promise.all([readEntries(), readEntities(), readLinks(), readOverrides()]);
  return JSON.stringify({ exportedAt: new Date().toISOString(), entries, entities, links, overrides, runs: getRunReports() }, null, 1);
}

export async function resetMagicEntries(sourceType?: SourceType): Promise<void> {
  const db = getDatabaseInstance();
  const collection = db.get<MagicEntry>("magic_entries");
  const records = await (sourceType ? collection.query(Q.where("sourceType", sourceType)) : collection.query()).fetch();
  await safeWrite(db, async () => {
    await db.batch(records.map(record => record.prepareDestroyPermanently()));
  }, 30000, "magic_resetEntries");
  useMagicIndexStore.getState().committed();
}

export async function applyOverrideNow(nodeKey: string, property: string, value: unknown): Promise<void> {
  await saveOverride(nodeKey, property, value);
  const db = getDatabaseInstance();
  const [record] = await db.get<MagicEntry>("magic_entries").query(Q.where("nodeKey", nodeKey)).fetch();
  if (!record) {
    return;
  }
  const entry = toEntryData(record);
  const facts = { ...(entry.payload.facts as Record<string, unknown>), [property]: value };
  const next: EntryData = {
    ...entry,
    importance: property === "importance" && typeof value === "number" ? value : entry.importance,
    category: property === "category" && typeof value === "string" ? value : entry.category,
    payload: { ...entry.payload, facts: facts as EntryData["payload"]["facts"] },
  };
  await safeWrite(db, async () => {
    await record.update(target => assignEntry(target as MagicEntry, next));
  }, 10000, "magic_applyOverride");
  useMagicIndexStore.getState().committed();
}
