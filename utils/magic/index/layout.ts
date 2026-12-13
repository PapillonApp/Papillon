export type LayoutNode = { id: string; anchor?: string; mass?: number };
export type LayoutEdge = { from: string; to: string; weight?: number };
export type Point = { x: number; y: number };

const random = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export class ForceLayout {
  readonly positions: Point[];
  private readonly ids: string[];
  private readonly masses: number[];
  private readonly links: { a: number; b: number; weight: number }[];
  private readonly k: number;
  private temperature: number;
  private iteration = 0;

  constructor(nodes: LayoutNode[], edges: LayoutEdge[], private readonly total = 220, seed = 42) {
    const next = random(seed);
    const index = new Map(nodes.map((node, i) => [node.id, i]));
    this.ids = nodes.map(node => node.id);
    this.masses = nodes.map(node => (node.mass !== undefined && node.mass > 0 ? node.mass : 1));
    this.links = edges.flatMap(edge => {
      const a = index.get(edge.from);
      const b = index.get(edge.to);
      return a === undefined || b === undefined || a === b ? [] : [{ a, b, weight: edge.weight ?? 1 }];
    });

    const side = Math.sqrt(Math.max(1, nodes.length)) * 55;
    this.k = 50;
    this.temperature = side / 6;

    const anchors = nodes.filter(node => !node.anchor);
    const anchorAngle = new Map(anchors.map((node, i) => [node.id, (i / Math.max(1, anchors.length)) * Math.PI * 2]));
    this.positions = nodes.map(node => {
      const angle = anchorAngle.get(node.anchor ?? node.id) ?? next() * Math.PI * 2;
      const radius = node.anchor ? side * 0.35 + next() * side * 0.15 : side * 0.25;
      return {
        x: Math.cos(angle) * radius + (next() - 0.5) * this.k,
        y: Math.sin(angle) * radius + (next() - 0.5) * this.k,
      };
    });
  }

  get done(): boolean {
    return this.iteration >= this.total;
  }

  get progress(): number {
    return Math.min(1, this.iteration / this.total);
  }

  step(count = 1): void {
    const n = this.positions.length;
    const k2 = this.k * this.k;
    const cutoff2 = (this.k * 5) ** 2;

    for (let round = 0; round < count && !this.done; round++) {
      const dx = new Float64Array(n);
      const dy = new Float64Array(n);

      for (let i = 0; i < n; i++) {
        const p = this.positions[i];
        for (let j = i + 1; j < n; j++) {
          const q = this.positions[j];
          let x = p.x - q.x;
          let y = p.y - q.y;
          let d2 = x * x + y * y;
          if (d2 > cutoff2) {
            continue;
          }
          if (d2 < 0.01) {
            x = 0.1 * (i - j);
            y = 0.1;
            d2 = x * x + y * y;
          }
          const force = (k2 / d2) * this.masses[i] * this.masses[j];
          dx[i] += x * force;
          dy[i] += y * force;
          dx[j] -= x * force;
          dy[j] -= y * force;
        }
      }

      for (const { a, b, weight } of this.links) {
        const p = this.positions[a];
        const q = this.positions[b];
        const x = p.x - q.x;
        const y = p.y - q.y;
        const d = Math.sqrt(x * x + y * y) || 0.01;
        const force = (d / this.k) * weight;
        dx[a] -= x * force / this.masses[a];
        dy[a] -= y * force / this.masses[a];
        dx[b] += x * force / this.masses[b];
        dy[b] += y * force / this.masses[b];
      }

      for (let i = 0; i < n; i++) {
        const p = this.positions[i];
        dx[i] -= p.x * 0.06;
        dy[i] -= p.y * 0.06;
        const length = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) || 1;
        const move = Math.min(length, this.temperature);
        p.x += (dx[i] / length) * move;
        p.y += (dy[i] / length) * move;
      }

      this.temperature = Math.max(0.5, this.temperature * 0.975);
      this.iteration++;
    }
  }

  result(): Map<string, Point> {
    return new Map(this.ids.map((id, i) => [id, { ...this.positions[i] }]));
  }
}

export function bounds(points: Iterable<Point>): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 1, maxY: 1 };
}

export function fitTransform(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  width: number,
  height: number,
  padding = 40
): { scale: number; x: number; y: number } {
  const scale = Math.min(
    (width - padding * 2) / Math.max(1, box.maxX - box.minX),
    (height - padding * 2) / Math.max(1, box.maxY - box.minY),
    3
  );
  return {
    scale,
    x: width / 2 - ((box.minX + box.maxX) / 2) * scale,
    y: height / 2 - ((box.minY + box.maxY) / 2) * scale,
  };
}
