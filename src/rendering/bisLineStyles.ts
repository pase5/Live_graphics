/**
 * BIS SP:46-1988 & IS:10714-1983 Line Hierarchy, Coincidence Priority &
 * 2D Text Label Collision Avoidance Engine.
 *
 * Strict BIS Order of Coincidence Priority (highest painted LAST / on top):
 *   1. Type A  (Continuous Thick, 2.0px)            : Visible outlines & edges
 *   2. Type E/F (Dashed Medium/Thin, 1.2px)         : Hidden outlines & edges
 *   3. Type H  (Chain Thin, Thick Ends, 1.0/2.5px)  : Cutting plane traces (VT/HT)
 *   4. Type G  (Chain Thin Dot-Dash, 0.9px)         : Axis, center & locus lines
 *   5. Type K  (Chain Thin Double-Dash, 0.9px)      : Alternative/removed positions
 *   6. Type B  (Continuous Thin, 0.7px)             : Projectors, dims & hatching
 */

export type BisLineType = 'A' | 'E' | 'H' | 'G' | 'K' | 'B';

export interface BisLineStyle {
  type: BisLineType;
  label: string;
  strokeWidth: number;
  dashArray: string;
  opacity: number;
  priority: number; // Higher wins when two lines coincide
}

export const BIS_LINE_STYLES: Record<BisLineType, BisLineStyle> = {
  A: { type: 'A', label: 'Visible Outline', strokeWidth: 2.0, dashArray: '', opacity: 1.0, priority: 6 },
  E: { type: 'E', label: 'Hidden Edge', strokeWidth: 1.2, dashArray: '4.5 2.25', opacity: 0.95, priority: 5 },
  H: { type: 'H', label: 'Cutting Plane', strokeWidth: 1.05, dashArray: '11 2.4 1.8 2.4', opacity: 1.0, priority: 4 },
  G: { type: 'G', label: 'Axis / Center', strokeWidth: 0.9, dashArray: '9 2.2 1.6 2.2', opacity: 0.95, priority: 3 },
  K: { type: 'K', label: 'Alternative / Ghost', strokeWidth: 0.9, dashArray: '7 2 1.2 2 1.2 2', opacity: 0.65, priority: 2 },
  B: { type: 'B', label: 'Projector / Dim / Hatch', strokeWidth: 0.7, dashArray: '', opacity: 0.78, priority: 1 },
};

/**
 * Sorts an array of draw commands strictly in BIS coincidence order
 * (lowest priority B drawn first, highest priority Type A drawn on top).
 */
export function sortByBisPriority<T extends { bisType: BisLineType }>(items: T[]): T[] {
  return [...items].sort((a, b) => BIS_LINE_STYLES[a.bisType].priority - BIS_LINE_STYLES[b.bisType].priority);
}

export interface LabelPlacement {
  x: number;
  y: number;
  text: string;
  w?: number;
  h?: number;
}

/**
 * Lightweight greedy collision-avoidance pass for 2D SVG text labels so vertex
 * names, dimension values, and XY markers never overlap on dense drawings.
 */
export function deoverlapLabels(labels: LabelPlacement[], pad = 1.6): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];

  for (const lbl of labels) {
    const w = lbl.w ?? Math.max(8, lbl.text.length * 3.1);
    const h = lbl.h ?? 6.2;
    let cx = lbl.x;
    let cy = lbl.y;

    for (let attempt = 0; attempt < 8; attempt++) {
      const box = { x0: cx - w / 2 - pad, y0: cy - h / 2 - pad, x1: cx + w / 2 + pad, y1: cy + h / 2 + pad };
      const collides = boxes.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1),
      );
      if (!collides) {
        boxes.push(box);
        break;
      }
      // Alternate nudging up/down/right gently to preserve proximity to vertex
      const dir = attempt % 2 === 0 ? -1 : 1;
      cy += dir * (h * 0.85);
      if (attempt >= 4) cx += w * 0.35;
    }

    placed.push({ ...lbl, x: cx, y: cy });
  }

  return placed;
}
