import { router } from "expo-router";
import React, { useMemo, useState } from "react";

import { Chips, devIntro, DevPage, formatDay, KIND_LABELS } from "@/components/magic-dev/shared";
import { useMagicEntities, useMagicEntries } from "@/database/useMagicIndex";
import List from "@/ui/new/List";
import TextInput from "@/ui/new/TextInput";
import Typography from "@/ui/new/Typography";
import { normalize } from "@/utils/magic/index/text";
import { EntityKind, SourceType } from "@/utils/magic/index/types";

const ENTRY_TYPES: SourceType[] = ["homework", "grade", "news", "message", "absence", "punishment", "observation"];
const ENTITY_KINDS: EntityKind[] = ["subject", "evaluation", "topic", "teacher", "day", "plan", "student"];
type Kind = SourceType | EntityKind;


const open = (key: string) => router.push({ pathname: "/(dev)/magic-node", params: { key } });

export default function MagicExplorer() {
  const [kind, setKind] = useState<Kind>("homework");
  const [filter, setFilter] = useState("");
  const isEntry = (ENTRY_TYPES as string[]).includes(kind);
  const entries = useMagicEntries(isEntry ? { type: kind as SourceType } : { type: "homework", dueFrom: 0, dueTo: 0 });
  const entities = useMagicEntities(isEntry ? "student" : (kind as EntityKind));

  const rows = useMemo(() => {
    const list = isEntry
      ? entries.map(entry => {
        const facts = entry.payload.facts as { summary?: string };
        return {
          key: entry.nodeKey,
          title: entry.payload.title || facts.summary || entry.payload.text?.slice(0, 70) || entry.nodeKey,
          detail: [
            `P${entry.priority}`,
            entry.category,
            `imp. ${entry.importance}`,
            entry.engine,
            entry.payload.subject,
            entry.dueAt ? `pour ${formatDay(entry.dueAt)}` : entry.payload.date ? formatDay(entry.payload.date) : undefined,
          ]
            .filter(Boolean)
            .join(" · "),
        };
      })
      : [...entities]
        .sort((a, b) => (a.date ?? 0) - (b.date ?? 0) || a.title.localeCompare(b.title))
        .map(entity => ({
          key: entity.nodeKey,
          title: entity.kind === "day" || entity.kind === "plan" ? formatDay(entity.date) : entity.title,
          detail: [entity.status, entity.subjectKey !== "autre" ? entity.subjectKey : undefined, entity.date && entity.kind === "evaluation" ? formatDay(entity.date) : undefined]
            .filter(Boolean)
            .join(" · "),
        }));
    const needle = normalize(filter);
    return needle ? list.filter(row => normalize(`${row.title} ${row.detail}`).includes(needle)) : list;
  }, [isEntry, entries, entities, filter]);

  return (
    <DevPage>
      {devIntro("Tout ce que le cerveau a indexé. Choisis un type, filtre, puis touche un élément pour voir ses propriétés et ses liens.")}
      <List.View style={{ gap: 10, marginBottom: 12 }}>
        <Chips values={[...ENTRY_TYPES, ...ENTITY_KINDS] as Kind[]} selected={kind} onSelect={setKind} labels={KIND_LABELS} />
        <TextInput color={undefined} placeholder="Filtrer" value={filter} onChangeText={setFilter} height={44} />
        <Typography variant="body2" color="textSecondary">{`${rows.length} élément(s)`}</Typography>
      </List.View>
      <List.Section>
        {rows.map(row => (
          <List.Item key={row.key} id={row.key} onPress={() => open(row.key)}>
            <Typography variant="action" numberOfLines={2}>
              {row.title}
            </Typography>
            <Typography variant="body2" color="textSecondary" numberOfLines={2}>
              {row.detail}
            </Typography>
          </List.Item>
        ))}
      </List.Section>
    </DevPage>
  );
}
