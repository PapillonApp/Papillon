import { useEffect, useState } from "react";

import { useMagicIndexStore } from "@/stores/magicIndex";
import { isMagicWorking, magicProgress } from "@/utils/magic/progress";

export function useMagicStatus() {
  const phase = useMagicIndexStore(state => state.phase);
  const progress = useMagicIndexStore(state => state.progress);
  const analyzingSince = useMagicIndexStore(state => state.analyzingSince);
  const [now, setNow] = useState(Date.now);
  const working = isMagicWorking(phase);

  useEffect(() => {
    if (!working) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [working]);

  return { phase, working, progress: magicProgress({ phase, progress, analyzingSince }, now) };
}
