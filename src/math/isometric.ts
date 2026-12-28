/**
 * Module 4 Engine: Isometric Projection & Isometric View (GMEST103).
 *
 * Exact Isometric scale factor = sqrt(2/3) ≈ 0.8165 (used in Isometric Projection).
 * Isometric View uses true lengths (scale = 1.0).
 *
 * Isometric axes:
 *   +X recedes right-up at 30°
 *   +Y recedes left-up at 30°
 *   +Z goes straight vertically up (90°)
 */

import { type Vec2, type Vec3 } from './projection.ts';

export const ISO_SCALE = Math.sqrt(2 / 3); // 0.81649658...
export const COS30 = Math.sqrt(3) / 2;
export const SIN30 = 0.5;

export type IsoShapeKind =
  | 'cube'
  | 'prism-square'
  | 'prism-pentagonal'
  | 'prism-hexagonal'
  | 'prism-horizontal'
  | 'pyramid-square'
  | 'pyramid-pentagonal'
  | 'pyramid-hexagonal'
  | 'frustum-cone'
  | 'frustum-pyramid'
  | 'cylinder'
  | 'cylinder-horizontal'
  | 'cone'
  | 'sphere'
  | 'hemisphere'
  | 'hemisphere-down'
  | 'prism-sphere'
  | 'prism-cylinder';

export interface IsoParams {
  shape: IsoShapeKind;
  useIsoScale: boolean; // true = Isometric Projection (0.8165x), false = Isometric View (1.0x)
  size: number;         // base edge / diameter (mm)
  height: number;       // height (mm)
}

export interface IsoSegment {
  p1: Vec2;
  p2: Vec2;
  style: 'visible' | 'hidden' | 'construction' | 'axis';
}

export interface IsoEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  style: 'visible' | 'hidden' | 'construction';
}

export interface IsoPrimitive3D {
  kind: 'box' | 'pyramid' | 'cylinder' | 'cone' | 'sphere' | 'hemisphere';
  size: number;
  height: number;
  zOffset: number;
  color: string;
}

export interface IsoModel {
  params: IsoParams;
  scaleFactor: number;
  segments: IsoSegment[];
  ellipses: IsoEllipse[];
  circles: { cx: number; cy: number; r: number; style: 'visible' }[];
  arcs: { d: string; style: 'visible' | 'hidden' }[];
  primitives3D: IsoPrimitive3D[];
  effectiveSize: number;
  effectiveHeight: number;
}

/** Project a 3D point (x, y, z) onto the 2D isometric drawing plane. */
export function projectIso(p: Vec3, scaleFactor: number): Vec2 {
  const x = p.x * scaleFactor;
  const y = p.y * scaleFactor;
  const z = p.z * scaleFactor;
  return {
    u: (x - y) * COS30,
    v: z + (x + y) * SIN30,
  };
}

function buildIsoBox(
  w: number,
  d: number,
  h: number,
  z0: number,
  sf: number,
  includeHidden = true,
): IsoSegment[] {
  const hw = w / 2;
  const hd = d / 2;
  const corners = [
    { x: -hw, y: -hd, z: z0 },       // 0 front-most
    { x: hw, y: -hd, z: z0 },        // 1 right
    { x: hw, y: hd, z: z0 },         // 2 back
    { x: -hw, y: hd, z: z0 },        // 3 left
    { x: -hw, y: -hd, z: z0 + h },   // 4 top front
    { x: hw, y: -hd, z: z0 + h },    // 5 top right
    { x: hw, y: hd, z: z0 + h },     // 6 top back
    { x: -hw, y: hd, z: z0 + h },    // 7 top left
  ].map((p) => projectIso(p, sf));

  const visibleEdges: [number, number][] = [
    [0, 1], [0, 3],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [3, 7],
  ];
  const hiddenEdges: [number, number][] = [
    [1, 2], [2, 3], [2, 6],
  ];

  const segs: IsoSegment[] = visibleEdges.map(([a, b]) => ({
    p1: corners[a], p2: corners[b], style: 'visible',
  }));
  if (includeHidden) {
    for (const [a, b] of hiddenEdges) {
      segs.push({ p1: corners[a], p2: corners[b], style: 'hidden' });
    }
  }
  return segs;
}

function isoEllipseFromPoints(pts: Vec2[], style: 'visible' | 'hidden' = 'visible'): IsoSegment[] {
  const out: IsoSegment[] = [];
  for (let i = 0; i < pts.length; i++) {
    out.push({ p1: pts[i], p2: pts[(i + 1) % pts.length], style });
  }
  return out;
}

function buildIsoCirclePoints(cx: number, cy: number, z: number, radius: number, sf: number, count = 48): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / count;
    pts.push(projectIso({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a), z }, sf));
  }
  return pts;
}

export function buildIsoModel(params: IsoParams): IsoModel {
  const sf = params.useIsoScale ? ISO_SCALE : 1.0;
  const s = params.size;
  const h = params.height;
  const segments: IsoSegment[] = [];
  const ellipses: IsoEllipse[] = [];
  const circles: { cx: number; cy: number; r: number; style: 'visible' }[] = [];
  const arcs: { d: string; style: 'visible' | 'hidden' }[] = [];
  const primitives3D: IsoPrimitive3D[] = [];

  // Helper to add a cylinder visually
  const addIsoCylinder = (r: number, height: number, z0: number) => {
    const bot = buildIsoCirclePoints(0, 0, z0, r, sf, 48);
    const top = buildIsoCirclePoints(0, 0, z0 + height, r, sf, 48);
    // Find left-most and right-most tangent points in 2D
    let minI = 0, maxI = 0;
    for (let i = 1; i < bot.length; i++) {
      if (bot[i].u < bot[minI].u) minI = i;
      if (bot[i].u > bot[maxI].u) maxI = i;
    }
    // Top ellipse fully visible
    segments.push(...isoEllipseFromPoints(top, 'visible'));
    // Split bottom ellipse into front visible arc and back hidden arc
    for (let i = 0; i < bot.length; i++) {
      const next = (i + 1) % bot.length;
      const midV = (bot[i].v + bot[next].v) / 2;
      const centerV = projectIso({ x: 0, y: 0, z: z0 }, sf).v;
      segments.push({ p1: bot[i], p2: bot[next], style: midV <= centerV ? 'visible' : 'hidden' });
    }
    // Outer tangent generators
    segments.push({ p1: bot[minI], p2: top[minI], style: 'visible' });
    segments.push({ p1: bot[maxI], p2: top[maxI], style: 'visible' });
    // Center axis
    segments.push({
      p1: projectIso({ x: 0, y: 0, z: z0 }, sf),
      p2: projectIso({ x: 0, y: 0, z: z0 + height + 6 }, sf),
      style: 'axis',
    });
  };

  const addIsoCone = (r: number, height: number, z0: number) => {
    const bot = buildIsoCirclePoints(0, 0, z0, r, sf, 48);
    const apex = projectIso({ x: 0, y: 0, z: z0 + height }, sf);
    let minI = 0, maxI = 0;
    for (let i = 1; i < bot.length; i++) {
      if (bot[i].u < bot[minI].u) minI = i;
      if (bot[i].u > bot[maxI].u) maxI = i;
    }
    const centerV = projectIso({ x: 0, y: 0, z: z0 }, sf).v;
    for (let i = 0; i < bot.length; i++) {
      const next = (i + 1) % bot.length;
      const midV = (bot[i].v + bot[next].v) / 2;
      segments.push({ p1: bot[i], p2: bot[next], style: midV <= centerV ? 'visible' : 'hidden' });
    }
    segments.push({ p1: bot[minI], p2: apex, style: 'visible' });
    segments.push({ p1: bot[maxI], p2: apex, style: 'visible' });
    segments.push({
      p1: projectIso({ x: 0, y: 0, z: z0 }, sf),
      p2: apex,
      style: 'axis',
    });
  };

  switch (params.shape) {
    case 'cube':
      segments.push(...buildIsoBox(s, s, s, 0, sf));
      primitives3D.push({ kind: 'box', size: s, height: s, zOffset: 0, color: '#587162' });
      break;

    case 'prism-square':
      segments.push(...buildIsoBox(s, s, h, 0, sf));
      primitives3D.push({ kind: 'box', size: s, height: h, zOffset: 0, color: '#587162' });
      break;

    case 'pyramid-square': {
      // Show construction box in thin dashed construction style
      segments.push(...buildIsoBox(s, s, h, 0, sf, false).map((sg) => ({ ...sg, style: 'construction' as const })));
      const hw = s / 2;
      const b = [
        projectIso({ x: -hw, y: -hw, z: 0 }, sf),
        projectIso({ x: hw, y: -hw, z: 0 }, sf),
        projectIso({ x: hw, y: hw, z: 0 }, sf),
        projectIso({ x: -hw, y: hw, z: 0 }, sf),
      ];
      const apex = projectIso({ x: 0, y: 0, z: h }, sf);
      segments.push(
        { p1: b[0], p2: b[1], style: 'visible' },
        { p1: b[0], p2: b[3], style: 'visible' },
        { p1: b[1], p2: b[2], style: 'hidden' },
        { p1: b[2], p2: b[3], style: 'hidden' },
        { p1: b[0], p2: apex, style: 'visible' },
        { p1: b[1], p2: apex, style: 'visible' },
        { p1: b[3], p2: apex, style: 'visible' },
        { p1: b[2], p2: apex, style: 'hidden' },
        { p1: projectIso({ x: 0, y: 0, z: 0 }, sf), p2: apex, style: 'axis' },
      );
      primitives3D.push({ kind: 'pyramid', size: s, height: h, zOffset: 0, color: '#6b8375' });
      break;
    }

    case 'cylinder':
      addIsoCylinder(s / 2, h, 0);
      primitives3D.push({ kind: 'cylinder', size: s, height: h, zOffset: 0, color: '#4c6758' });
      break;

    case 'cone':
      addIsoCone(s / 2, h, 0);
      primitives3D.push({ kind: 'cone', size: s, height: h, zOffset: 0, color: '#c09863' });
      break;

    case 'sphere': {
      // Famous KTU GMEST103 rule:
      // In Isometric Projection, a sphere's true visual radius IS R (NOT 0.8165 R!),
      // while the center sits at height R * 0.8165 above the ground!
      const R = s / 2;
      const center = projectIso({ x: 0, y: 0, z: R }, sf);
      circles.push({ cx: center.u, cy: center.v, r: R, style: 'visible' });
      // Subtle isometric meridian ellipse
      const eq = buildIsoCirclePoints(0, 0, R, R, sf, 48);
      for (let i = 0; i < eq.length; i++) {
        const next = (i + 1) % eq.length;
        const midV = (eq[i].v + eq[next].v) / 2;
        if (midV <= center.v) {
          segments.push({ p1: eq[i], p2: eq[next], style: 'construction' });
        }
      }
      segments.push({
        p1: projectIso({ x: 0, y: 0, z: 0 }, sf),
        p2: center,
        style: 'axis',
      });
      primitives3D.push({ kind: 'sphere', size: s, height: s, zOffset: 0, color: '#3b5861' });
      break;
    }

    case 'hemisphere': {
      const R = s / 2;
      const topPts = buildIsoCirclePoints(0, 0, R, R, sf, 48);
      segments.push(...isoEllipseFromPoints(topPts, 'visible'));
      const center = projectIso({ x: 0, y: 0, z: R }, sf);
      // Bottom curved bowl arc uses TRUE radius R (classic isometric hemisphere rule!)
      // Remember SVG Y points down, so sy(v) = -v and sweep-flag=0 curves downward
      const d = `M ${(center.u - R).toFixed(2)} ${(-center.v).toFixed(2)} A ${R.toFixed(2)} ${R.toFixed(2)} 0 0 0 ${(center.u + R).toFixed(2)} ${(-center.v).toFixed(2)}`;
      arcs.push({ d, style: 'visible' });
      segments.push({
        p1: projectIso({ x: 0, y: 0, z: 0 }, sf),
        p2: center,
        style: 'axis',
      });
      primitives3D.push({ kind: 'hemisphere', size: s, height: R, zOffset: 0, color: '#6e7e75' });
      break;
    }

    case 'prism-sphere': {
      // Classic GMEST103 combination: Sphere resting centrally on top of a square prism slab
      const slabH = Math.round(h * 0.45);
      const R = s * 0.34;
      segments.push(...buildIsoBox(s, s, slabH, 0, sf));
      const c = projectIso({ x: 0, y: 0, z: slabH + R }, sf);
      circles.push({ cx: c.u, cy: c.v, r: R, style: 'visible' });
      segments.push({
        p1: projectIso({ x: 0, y: 0, z: slabH }, sf),
        p2: c,
        style: 'axis',
      });
      primitives3D.push(
        { kind: 'box', size: s, height: slabH, zOffset: 0, color: '#587162' },
        { kind: 'sphere', size: R * 2, height: R * 2, zOffset: slabH, color: '#c49a62' },
      );
      break;
    }

    case 'prism-cylinder': {
      // Classic GMEST103 combination: Vertical cylinder resting centrally on a square prism
      const slabH = Math.round(h * 0.38);
      const cylH = Math.round(h * 0.62);
      const cylD = s * 0.64;
      segments.push(...buildIsoBox(s, s, slabH, 0, sf));
      addIsoCylinder(cylD / 2, cylH, slabH);
      primitives3D.push(
        { kind: 'box', size: s, height: slabH, zOffset: 0, color: '#587162' },
        { kind: 'cylinder', size: cylD, height: cylH, zOffset: slabH, color: '#36545d' },
      );
      break;
    }

    case 'prism-pentagonal':
    case 'prism-hexagonal': {
      const n = params.shape === 'prism-hexagonal' ? 6 : 5;
      const R = s / (2 * Math.sin(Math.PI / n));
      const bot3 = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n;
        return { x: R * Math.cos(a), y: R * Math.sin(a), z: 0 };
      });
      const top3 = bot3.map((p) => ({ x: p.x, y: p.y, z: h }));
      const b2 = bot3.map((p) => projectIso(p, sf));
      const t2 = top3.map((p) => projectIso(p, sf));
      for (let i = 0; i < n; i++) {
        const nx = (i + 1) % n;
        segments.push({ p1: t2[i], p2: t2[nx], style: 'visible' });
        segments.push({ p1: b2[i], p2: b2[nx], style: (bot3[i].y + bot3[nx].y) <= 0 ? 'visible' : 'hidden' });
        segments.push({ p1: b2[i], p2: t2[i], style: bot3[i].y <= R * 0.25 ? 'visible' : 'hidden' });
      }
      segments.push({ p1: projectIso({ x: 0, y: 0, z: 0 }, sf), p2: projectIso({ x: 0, y: 0, z: h + 5 }, sf), style: 'axis' });
      primitives3D.push({ kind: 'cylinder', size: R * 2, height: h, zOffset: 0, color: '#587162' });
      break;
    }

    case 'pyramid-pentagonal':
    case 'pyramid-hexagonal': {
      const n = params.shape === 'pyramid-hexagonal' ? 6 : 5;
      const R = s / (2 * Math.sin(Math.PI / n));
      const bot3 = Array.from({ length: n }, (_, i) => {
        const a = (2 * Math.PI * i) / n;
        return { x: R * Math.cos(a), y: R * Math.sin(a), z: 0 };
      });
      const b2 = bot3.map((p) => projectIso(p, sf));
      const ap2 = projectIso({ x: 0, y: 0, z: h }, sf);
      for (let i = 0; i < n; i++) {
        const nx = (i + 1) % n;
        segments.push({ p1: b2[i], p2: b2[nx], style: (bot3[i].y + bot3[nx].y) <= 0 ? 'visible' : 'hidden' });
        segments.push({ p1: b2[i], p2: ap2, style: bot3[i].y <= R * 0.35 ? 'visible' : 'hidden' });
      }
      segments.push({ p1: projectIso({ x: 0, y: 0, z: 0 }, sf), p2: ap2, style: 'axis' });
      primitives3D.push({ kind: 'cone', size: R * 2, height: h, zOffset: 0, color: '#6b8375' });
      break;
    }

    case 'frustum-cone': {
      const rB = s / 2;
      const rT = rB * 0.55;
      const bot = buildIsoCirclePoints(0, 0, 0, rB, sf, 36);
      const top = buildIsoCirclePoints(0, 0, h, rT, sf, 36);
      segments.push(...isoEllipseFromPoints(top, 'visible'));
      const cV = projectIso({ x: 0, y: 0, z: 0 }, sf).v;
      for (let i = 0; i < bot.length; i++) {
        const nx = (i + 1) % bot.length;
        segments.push({ p1: bot[i], p2: bot[nx], style: (bot[i].v + bot[nx].v) / 2 <= cV ? 'visible' : 'hidden' });
      }
      let minI = 0, maxI = 0;
      for (let i = 1; i < bot.length; i++) {
        if (bot[i].u < bot[minI].u) minI = i;
        if (bot[i].u > bot[maxI].u) maxI = i;
      }
      segments.push({ p1: bot[minI], p2: top[minI], style: 'visible' });
      segments.push({ p1: bot[maxI], p2: top[maxI], style: 'visible' });
      segments.push({ p1: projectIso({ x: 0, y: 0, z: 0 }, sf), p2: projectIso({ x: 0, y: 0, z: h + 4 }, sf), style: 'axis' });
      primitives3D.push({ kind: 'cone', size: s, height: h, zOffset: 0, color: '#c09863' });
      break;
    }

    case 'frustum-pyramid': {
      const hwB = s / 2;
      const hwT = hwB * 0.55;
      const b3 = [{ x: -hwB, y: -hwB, z: 0 }, { x: hwB, y: -hwB, z: 0 }, { x: hwB, y: hwB, z: 0 }, { x: -hwB, y: hwB, z: 0 }].map((p) => projectIso(p, sf));
      const t3 = [{ x: -hwT, y: -hwT, z: h }, { x: hwT, y: -hwT, z: h }, { x: hwT, y: hwT, z: h }, { x: -hwT, y: hwT, z: h }].map((p) => projectIso(p, sf));
      segments.push(
        { p1: b3[0], p2: b3[1], style: 'visible' }, { p1: b3[0], p2: b3[3], style: 'visible' },
        { p1: b3[1], p2: b3[2], style: 'hidden' }, { p1: b3[2], p2: b3[3], style: 'hidden' },
        { p1: t3[0], p2: t3[1], style: 'visible' }, { p1: t3[1], p2: t3[2], style: 'visible' },
        { p1: t3[2], p2: t3[3], style: 'visible' }, { p1: t3[3], p2: t3[0], style: 'visible' },
        { p1: b3[0], p2: t3[0], style: 'visible' }, { p1: b3[1], p2: t3[1], style: 'visible' },
        { p1: b3[3], p2: t3[3], style: 'visible' }, { p1: b3[2], p2: t3[2], style: 'hidden' },
      );
      primitives3D.push({ kind: 'pyramid', size: s, height: h, zOffset: 0, color: '#6b8375' });
      break;
    }

    case 'prism-horizontal': {
      // Horizontal rectangular prism lying on its rectangular face on HP
      segments.push(...buildIsoBox(h, s * 0.72, s * 0.72, 0, sf));
      primitives3D.push({ kind: 'box', size: s * 0.72, height: s * 0.72, zOffset: 0, color: '#587162' });
      break;
    }

    case 'cylinder-horizontal': {
      // Cylinder lying horizontally along X axis on a generator on HP
      const r = s / 2;
      const halfL = h / 2;
      const leftPts = Array.from({ length: 36 }, (_, i) => {
        const a = (2 * Math.PI * i) / 36;
        return projectIso({ x: -halfL, y: r * Math.cos(a), z: r + r * Math.sin(a) }, sf);
      });
      const rightPts = Array.from({ length: 36 }, (_, i) => {
        const a = (2 * Math.PI * i) / 36;
        return projectIso({ x: halfL, y: r * Math.cos(a), z: r + r * Math.sin(a) }, sf);
      });
      segments.push(...isoEllipseFromPoints(rightPts, 'visible'));
      segments.push(...isoEllipseFromPoints(leftPts, 'hidden'));
      segments.push(
        { p1: projectIso({ x: -halfL, y: 0, z: 2 * r }, sf), p2: projectIso({ x: halfL, y: 0, z: 2 * r }, sf), style: 'visible' },
        { p1: projectIso({ x: -halfL, y: 0, z: 0 }, sf), p2: projectIso({ x: halfL, y: 0, z: 0 }, sf), style: 'visible' },
        { p1: projectIso({ x: -halfL - 4, y: 0, z: r }, sf), p2: projectIso({ x: halfL + 4, y: 0, z: r }, sf), style: 'axis' },
      );
      primitives3D.push({ kind: 'cylinder', size: s, height: h, zOffset: 0, color: '#4c6758' });
      break;
    }

    case 'hemisphere-down': {
      // Hemisphere with flat circular face resting ON HP (dome pointing UP)
      const R = s / 2;
      const botPts = buildIsoCirclePoints(0, 0, 0, R, sf, 36);
      const cV = projectIso({ x: 0, y: 0, z: 0 }, sf).v;
      for (let i = 0; i < botPts.length; i++) {
        const nx = (i + 1) % botPts.length;
        segments.push({ p1: botPts[i], p2: botPts[nx], style: (botPts[i].v + botPts[nx].v) / 2 <= cV ? 'visible' : 'hidden' });
      }
      const center = projectIso({ x: 0, y: 0, z: 0 }, sf);
      const d = `M ${(center.u - R).toFixed(2)} ${(-center.v).toFixed(2)} A ${R.toFixed(2)} ${R.toFixed(2)} 0 0 1 ${(center.u + R).toFixed(2)} ${(-center.v).toFixed(2)}`;
      arcs.push({ d, style: 'visible' });
      primitives3D.push({ kind: 'hemisphere', size: s, height: R, zOffset: 0, color: '#6e7e75' });
      break;
    }
  }

  return {
    params,
    scaleFactor: sf,
    segments,
    ellipses,
    circles,
    arcs,
    primitives3D,
    effectiveSize: s * sf,
    effectiveHeight: h * sf,
  };
}
