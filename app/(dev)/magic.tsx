import React from "react";

import { useMagicOverviewSections } from "@/components/magic-dev/Overview";
import { DevPage } from "@/components/magic-dev/shared";

export default function MagicBrain() {
  const sections = useMagicOverviewSections();
  return <DevPage>{sections}</DevPage>;
}
