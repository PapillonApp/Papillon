import type { ColumnSchema } from "@nozbe/watermelondb";

export const MAGIC_TABLES: { name: string; columns: ColumnSchema[] }[] = [
  {
    name: "magic_entries",
    columns: [
      { name: "nodeKey", type: "string", isIndexed: true },
      { name: "sourceType", type: "string", isIndexed: true },
      { name: "sourceId", type: "string" },
      { name: "subjectKey", type: "string", isIndexed: true },
      { name: "contentHash", type: "string" },
      { name: "engine", type: "string" },
      { name: "version", type: "number" },
      { name: "category", type: "string" },
      { name: "importance", type: "number" },
      { name: "priority", type: "number", isIndexed: true },
      { name: "dueAt", type: "number", isOptional: true, isIndexed: true },
      { name: "payload", type: "string" },
      { name: "attempts", type: "number" },
      { name: "indexedAt", type: "number" },
    ],
  },
  {
    name: "magic_entities",
    columns: [
      { name: "nodeKey", type: "string", isIndexed: true },
      { name: "kind", type: "string", isIndexed: true },
      { name: "subjectKey", type: "string", isIndexed: true },
      { name: "title", type: "string" },
      { name: "date", type: "number", isOptional: true },
      { name: "status", type: "string" },
      { name: "payload", type: "string" },
    ],
  },
  {
    name: "magic_links",
    columns: [
      { name: "fromKey", type: "string", isIndexed: true },
      { name: "toKey", type: "string", isIndexed: true },
      { name: "relation", type: "string", isIndexed: true },
      { name: "confidence", type: "number" },
      { name: "method", type: "string" },
      { name: "quote", type: "string", isOptional: true },
      { name: "reason", type: "string", isOptional: true },
    ],
  },
  {
    name: "magic_overrides",
    columns: [
      { name: "nodeKey", type: "string", isIndexed: true },
      { name: "property", type: "string" },
      { name: "value", type: "string" },
      { name: "createdAt", type: "number" },
    ],
  },
  {
    name: "magic_vectors",
    columns: [
      { name: "nodeKey", type: "string", isIndexed: true },
      { name: "contentHash", type: "string" },
      { name: "vector", type: "string" },
      { name: "dim", type: "number" },
    ],
  },
];
