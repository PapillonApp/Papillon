import { router } from "expo-router";
import React, { useEffect, useState } from "react";

import { DevPage } from "@/components/magic-dev/shared";
import { searchMagic } from "@/database/useMagicIndex";
import List from "@/ui/new/List";
import TextInput from "@/ui/new/TextInput";
import Typography from "@/ui/new/Typography";
import { warn } from "@/utils/logger/logger";
import { SearchResult } from "@/utils/magic/index/search";

export default function MagicSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [duration, setDuration] = useState<number | undefined>();

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      const startedAt = Date.now();
      searchMagic(query)
        .then(found => {
          if (!cancelled) {
            setResults(found);
            setDuration(Date.now() - startedAt);
          }
        })
        .catch(e => warn(String(e)));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <DevPage>
      <List.View style={{ gap: 8, marginBottom: 12 }}>
        <TextInput color={undefined} placeholder="« DS de maths », « sortie », « fonctions »…" value={query} onChangeText={setQuery} autoFocus height={48} />
        <Typography variant="body2" color="textSecondary">
          {query.trim().length < 2 ? "Recherche hybride : mots-clés et sens (si les vecteurs sont disponibles)." : `${results.length} résultat(s) en ${duration ?? 0} ms`}
        </Typography>
      </List.View>
      <List.Section>
        {results.map(result => (
          <List.Item key={result.nodeKey} id={result.nodeKey} onPress={() => router.push({ pathname: "/(dev)/magic-node", params: { key: result.nodeKey } })}>
            <Typography variant="action" numberOfLines={2}>
              {result.title}
            </Typography>
            <Typography variant="body2" color="textSecondary" numberOfLines={2}>
              {[
                result.subtitle,
                `score ${result.score.toFixed(2)}`,
                `mots ${result.lexical.toFixed(2)}`,
                result.semantic !== undefined ? `sens ${result.semantic.toFixed(2)}` : undefined,
                result.exact ? "exact" : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
          </List.Item>
        ))}
      </List.Section>
    </DevPage>
  );
}
