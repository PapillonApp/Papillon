import { describe, expect, it } from "@jest/globals";

import { bounds, fitTransform, ForceLayout } from "./layout";

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("ForceLayout", () => {
  const nodes = [
    { id: "maths", mass: 3 },
    { id: "francais", mass: 3 },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, anchor: "maths" })),
    ...Array.from({ length: 8 }, (_, i) => ({ id: `f${i}`, anchor: "francais" })),
  ];
  const edges = [
    ...Array.from({ length: 8 }, (_, i) => ({ from: `m${i}`, to: "maths" })),
    ...Array.from({ length: 8 }, (_, i) => ({ from: `f${i}`, to: "francais" })),
  ];

  it("keeps linked nodes closer than unrelated ones and is deterministic", () => {
    const layout = new ForceLayout(nodes, edges, 200);
    while (!layout.done) {
      layout.step(25);
    }
    const result = layout.result();
    const linked = distance(result.get("m0")!, result.get("maths")!);
    const unrelated = distance(result.get("m0")!, result.get("francais")!);
    expect(linked).toBeLessThan(unrelated);

    const again = new ForceLayout(nodes, edges, 200);
    while (!again.done) {
      again.step(50);
    }
    expect(again.result().get("f3")).toEqual(result.get("f3"));
    expect([...result.values()].every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });

  it("fits the graph in the screen", () => {
    const box = bounds([{ x: -100, y: -50 }, { x: 100, y: 50 }]);
    const fit = fitTransform(box, 400, 800, 40);
    expect(fit.scale).toBeCloseTo(1.6);
    expect(fit.x).toBeCloseTo(200);
    expect(fit.y).toBeCloseTo(400);
  });
});
