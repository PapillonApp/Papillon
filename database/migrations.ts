import { createTable, schemaMigrations } from "@nozbe/watermelondb/Schema/migrations";

import { MAGIC_TABLES } from "./magicTables";

export const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 38,
      steps: MAGIC_TABLES.map(table => createTable(table)),
    },
  ],
});
