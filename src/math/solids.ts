/**
 * Parametric Solid Geometry Engine (GMEST103 Module 2).
 *
 * Single source of truth for BOTH Three.js 3D meshes and 2D SVG orthographic views.
 * Supports:
 *   - Prism (triangular, square, rectangular, pentagonal, hexagonal)
 *   - Pyramid (triangular, square, rectangular, pentagonal, hexagonal)
 *   - Cylinder (smooth curved surface modeled with high-res polygonal approximation
 *               plus exact silhouette generator detection for SVG)
 *   - Cone (smooth curved surface + exact silhouette generator detection for SVG)
 *
 * Two-stage Engineering Graphics inclination ("Change of Position"):
 *   Stage 1 (Simple): Base resting on HP, base rotated by `baseAngleDeg` (e.g. edge/corner to VP).
 *   Stage 2 (Axis inclined to HP by θ): Solid tilts about a line perpendicular to VP
 *            (so the axis inclines at θ to HP, keeping base resting on HP at the lowest edge/corner).
 *            Here axis angle to HP is θ = 90° - tiltFromVertical.
 *   Stage 3 (Apparent inclination β / Axis turn φ about Z): Solid rotates around vertical axis
 *            by `turnDeg` so the axis becomes inclined to VP as well.
 */

import {
  centroid,
  degToRad,
  dot3,
  EPS,
  faceNormal,
  projectFV,
  projectLSV,
  projectTV,
  rotateY,
  rotateZ,
  scale3,
  sub3,
  type Vec2,
  type Vec3,
} from './projection.ts';

export type SolidKind = 'prism' | 'pyramid' | 'cylinder' | 'cone';

export interface SolidParams {
  kind: SolidKind;
  sides: number;          // 3, 4, 5, 6 (used for prism/pyramid)
  rectangular?: boolean;  // true for rectangular prism/pyramid when sides === 4
  baseSize: number;       // edge length (prism/pyramid) or diameter (cylinder/cone) in mm
  baseWidth?: number;     // secondary width for rectangular base in mm
  height: number;         // axis height in mm
  baseAngleDeg: number;   // initial rotation of base in HP (deg)
  tiltDeg: number;        // tilt of axis from vertical (0° = axis ⊥ HP, 90° = axis ∥ HP)
  turnDeg: number;        // rotation of tilted solid around vertical axis (inclination to VP)
  elevationZ: number;     // extra clearance above HP (mm)
  distanceY: number;      // center distance in front of VP (mm)
}

export interface SolidVertex {
  id: string;
  label: string;          // e.g. 'a', 'b', 'a1', 'o'
  pos: Vec3;
  isTop: boolean;
  isApex: boolean;
  isCenter: boolean;
}

export interface SolidFace {
  id: string;
  vertexIndices: number[];
  normal: Vec3;           // outward unit normal in final world coordinates
  isCurved?: boolean;
  isBase?: boolean;
  isTop?: boolean;
}

export interface SolidEdge {
  a: number;
  b: number;
  adjacentFaces: number[];
  isGenerator?: boolean;  // lateral generator on curved solid (drawn only as silhouette in ortho)
  isBaseEdge?: boolean;
}

export type EdgeVisibility = 'silhouette' | 'visible' | 'hidden' | 'axis';

export interface ProjectedEdge2D {
  p1: Vec2;
  p2: Vec2;
  visibility: EdgeVisibility;
  aLabel: string;
  bLabel: string;
}

export interface ProjectedVertex2D {
  id: string;
  label: string;
  pos: Vec2;
  visible: boolean;
}

export interface ProjectedView2D {
  edges: ProjectedEdge2D[];
  vertices: ProjectedVertex2D[];
  axis: { p1: Vec2; p2: Vec2 };
}

export interface SolidModel {
  params: SolidParams;
  vertices: SolidVertex[];
  faces: SolidFace[];
  edges: SolidEdge[];
  axisStart: Vec3;        // base center O1
  axisEnd: Vec3;          // top center O2 or apex O
  isCurved: boolean;
  axisAngleHP: number;    // true angle of axis with HP (deg), 90 - tiltDeg
  axisApparentVP: number; // angle of top-view axis with XY line (deg)
  axisTrueVP: number;     // true angle of axis with VP (deg)
  bounds: { min: Vec3; max: Vec3 };
  /** Intermediate Stage 1 (simple position) for step-by-step construction */
  stage1Vertices: Vec3[];
  /** Intermediate Stage 2 (inclined to HP only, before turnDeg) */
  stage2Vertices: Vec3[];
  frontView: ProjectedView2D;
  topView: ProjectedView2D;
  leftSideView: ProjectedView2D;
  ppX: number;
}

const BASE_LETTERS = 'abcdefghijkl';

export function buildSolid(params: SolidParams): SolidModel {
  const isCurved = params.kind === 'cylinder' || params.kind === 'cone';
  const isPyramidLike = params.kind === 'pyramid' || params.kind === 'cone';
  const n = isCurved ? 48 : Math.max(3, Math.min(8, Math.round(params.sides)));

  // 1. Build base polygon in local XY plane (z = 0), centered at origin
  const localBase: Vec3[] = [];
  if (!isCurved && params.rectangular && n === 4) {
    const hw = params.baseSize / 2;
    const hd = (params.baseWidth ?? params.baseSize * 0.65) / 2;
    localBase.push(
      { x: -hw, y: -hd, z: 0 },
      { x: hw, y: -hd, z: 0 },
      { x: hw, y: hd, z: 0 },
      { x: -hw, y: hd, z: 0 },
    );
  } else {
    const R = isCurved
      ? params.baseSize / 2
      : params.baseSize / (2 * Math.sin(Math.PI / n));
    for (let i = 0; i < n; i++) {
      // Align first edge roughly parallel to XY or angled by baseAngleDeg
      const angle = (2 * Math.PI * i) / n + (isCurved ? 0 : -Math.PI / 2 - Math.PI / n);
      localBase.push({ x: R * Math.cos(angle), y: R * Math.sin(angle), z: 0 });
    }
  }

  // Apply base rotation in HP
  const baseStage1 = localBase.map((p) => rotateZ(p, params.baseAngleDeg));

  const vertices: SolidVertex[] = [];
  const faces: SolidFace[] = [];

  // Bottom vertices: indices 0..n-1
  for (let i = 0; i < n; i++) {
    const label = isCurved ? (i % 12 === 0 ? `${Math.round(i / 12) + 1}` : '') : BASE_LETTERS[i] ?? `p${i + 1}`;
    vertices.push({
      id: `b${i}`,
      label,
      pos: { ...baseStage1[i] },
      isTop: false,
      isApex: false,
      isCenter: false,
    });
  }

  // Top vertices or Apex
  let apexIndex = -1;
  if (isPyramidLike) {
    apexIndex = vertices.length;
    vertices.push({
      id: 'o',
      label: 'o',
      pos: { x: 0, y: 0, z: params.height },
      isTop: true,
      isApex: true,
      isCenter: false,
    });
  } else {
    for (let i = 0; i < n; i++) {
      const label = isCurved ? (i % 12 === 0 ? `${Math.round(i / 12) + 1}₁` : '') : `${BASE_LETTERS[i] ?? `p${i + 1}`}₁`;
      vertices.push({
        id: `t${i}`,
        label,
        pos: { x: baseStage1[i].x, y: baseStage1[i].y, z: params.height },
        isTop: true,
        isApex: false,
        isCenter: false,
      });
    }
  }

  // Build faces with outward CCW normals
  // Base face (normal pointing -Z)
  const baseFaceIdx: number[] = [];
  for (let i = n - 1; i >= 0; i--) baseFaceIdx.push(i);
  faces.push({
    id: 'base',
    vertexIndices: baseFaceIdx,
    normal: { x: 0, y: 0, z: -1 },
    isBase: true,
  });

  if (isPyramidLike) {
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      faces.push({
        id: `side${i}`,
        vertexIndices: [i, next, apexIndex],
        normal: { x: 0, y: 0, z: 0 },
        isCurved,
      });
    }
  } else {
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      faces.push({
        id: `side${i}`,
        vertexIndices: [i, next, n + next, n + i],
        normal: { x: 0, y: 0, z: 0 },
        isCurved,
      });
    }
    // Top face (normal pointing +Z)
    const topFaceIdx: number[] = [];
    for (let i = 0; i < n; i++) topFaceIdx.push(n + i);
    faces.push({
      id: 'top',
      vertexIndices: topFaceIdx,
      normal: { x: 0, y: 0, z: 1 },
      isTop: true,
    });
  }

  // Build unique edge-to-face adjacency map
  const edgeMap = new Map<string, SolidEdge>();
  faces.forEach((face, fIdx) => {
    const m = face.vertexIndices.length;
    for (let i = 0; i < m; i++) {
      const u = face.vertexIndices[i];
      const v = face.vertexIndices[(i + 1) % m];
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      const existing = edgeMap.get(key);
      if (existing) {
        existing.adjacentFaces.push(fIdx);
      } else {
        const bothBase = u < n && v < n;
        const bothTop = !isPyramidLike && u >= n && v >= n;
        edgeMap.set(key, {
          a: Math.min(u, v),
          b: Math.max(u, v),
          adjacentFaces: [fIdx],
          isGenerator: isCurved && !bothBase && !bothTop,
          isBaseEdge: bothBase || bothTop,
        });
      }
    }
  });
  const edges = Array.from(edgeMap.values());

  // Shift Stage 1 to sit in front of VP at y = distanceY
  const stage1OffsetY = params.distanceY;
  const stage1OffsetZ = params.elevationZ;

  // Store Stage 1 positions (simple position: resting on HP)
  const stage1Vertices: Vec3[] = vertices.map((v) => ({
    x: v.pos.x,
    y: v.pos.y + stage1OffsetY,
    z: v.pos.z + stage1OffsetZ,
  }));

  // Stage 2: Tilt about Y axis by tiltDeg (tilting axis toward +X, inclining to HP by 90 - tiltDeg)
  // After tilting, shift vertically so lowest vertex sits cleanly on z = elevationZ (resting on HP!)
  const tiltedPts = vertices.map((v) => rotateY(v.pos, params.tiltDeg));
  const tiltedAxisStart = rotateY({ x: 0, y: 0, z: 0 }, params.tiltDeg);
  const tiltedAxisEnd = rotateY({ x: 0, y: 0, z: params.height }, params.tiltDeg);

  let minZ = Infinity;
  for (const p of tiltedPts) {
    if (p.z < minZ) minZ = p.z;
  }
  const liftZ = params.elevationZ - minZ;
  const stage2Vertices: Vec3[] = tiltedPts.map((p) => ({
    x: p.x,
    y: p.y + stage1OffsetY,
    z: p.z + liftZ,
  }));

  // Stage 3: Turn around vertical axis through (0, 0) by turnDeg (inclining axis to VP)
  const finalPts = tiltedPts.map((p) => {
    const r = rotateZ({ x: p.x, y: p.y, z: p.z + liftZ }, params.turnDeg);
    return { x: r.x, y: r.y + params.distanceY, z: r.z };
  });

  // Update vertices with final world coordinates
  for (let i = 0; i < vertices.length; i++) {
    vertices[i].pos = finalPts[i];
  }

  const axisStartR = rotateZ({ x: tiltedAxisStart.x, y: tiltedAxisStart.y, z: tiltedAxisStart.z + liftZ }, params.turnDeg);
  const axisEndR = rotateZ({ x: tiltedAxisEnd.x, y: tiltedAxisEnd.y, z: tiltedAxisEnd.z + liftZ }, params.turnDeg);
  const axisStart: Vec3 = { x: axisStartR.x, y: axisStartR.y + params.distanceY, z: axisStartR.z };
  const axisEnd: Vec3 = { x: axisEndR.x, y: axisEndR.y + params.distanceY, z: axisEndR.z };

  // Compute exact outward face normals (ensuring they point away from solid center)
  const solidCenter = centroid(finalPts);
  for (const face of faces) {
    const fVerts = face.vertexIndices.map((idx) => vertices[idx].pos);
    let nrm = faceNormal(fVerts);
    const fc = centroid(fVerts);
    if (dot3(nrm, sub3(fc, solidCenter)) < 0) {
      nrm = scale3(nrm, -1);
    }
    face.normal = nrm;
  }

  // Axis true angle to HP & VP
  const axisVec = sub3(axisEnd, axisStart);
  const axisLen = Math.hypot(axisVec.x, axisVec.y, axisVec.z) || 1;
  const axisAngleHP = Math.asin(Math.min(1, Math.abs(axisVec.z) / axisLen)) * (180 / Math.PI);
  const axisTrueVP = Math.asin(Math.min(1, Math.abs(axisVec.y) / axisLen)) * (180 / Math.PI);
  const axisApparentVP = Math.atan2(Math.abs(axisVec.y), Math.abs(axisVec.x)) * (180 / Math.PI);

  // Bounds
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
  for (const p of finalPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < bMinZ) bMinZ = p.z;
    if (p.z > bMaxZ) bMaxZ = p.z;
  }

  const ppX = Math.max(maxX + 26, 62);

  // Compute orthographic views with exact backface-culling hidden line classification
  // FV observer looks along -Y (so faces with dot(normal, (0, +1, 0)) > 0 face the observer!)
  const frontView = buildProjectedView(
    vertices,
    faces,
    edges,
    axisStart,
    axisEnd,
    { x: 0, y: 1, z: 0 },
    projectFV,
    isCurved,
  );
  // TV observer looks along -Z (so faces with dot(normal, (0, 0, +1)) > 0 face the observer!)
  const topView = buildProjectedView(
    vertices,
    faces,
    edges,
    axisStart,
    axisEnd,
    { x: 0, y: 0, z: 1 },
    projectTV,
    isCurved,
  );
  // Left Side View observer looks from -X toward +X (faces with dot(normal, (-1, 0, 0)) > 0 face observer!)
  const leftSideView = buildProjectedView(
    vertices,
    faces,
    edges,
    axisStart,
    axisEnd,
    { x: -1, y: 0, z: 0 },
    (p) => projectLSV(p, ppX),
    isCurved,
  );

  return {
    params,
    vertices,
    faces,
    edges,
    axisStart,
    axisEnd,
    isCurved,
    axisAngleHP,
    axisApparentVP,
    axisTrueVP,
    bounds: {
      min: { x: minX, y: minY, z: bMinZ },
      max: { x: maxX, y: maxY, z: bMaxZ },
    },
    stage1Vertices,
    stage2Vertices,
    frontView,
    topView,
    leftSideView,
    ppX,
  };
}

function buildProjectedView(
  vertices: SolidVertex[],
  faces: SolidFace[],
  edges: SolidEdge[],
  axisStart: Vec3,
  axisEnd: Vec3,
  toObserver: Vec3,
  proj: (p: Vec3) => Vec2,
  isCurved: boolean,
): ProjectedView2D {
  const faceFront = faces.map((f) => dot3(f.normal, toObserver) > EPS);
  const projectedEdges: ProjectedEdge2D[] = [];

  for (const e of edges) {
    const f1 = e.adjacentFaces[0] !== undefined ? faceFront[e.adjacentFaces[0]] : false;
    const f2 = e.adjacentFaces[1] !== undefined ? faceFront[e.adjacentFaces[1]] : false;

    const isSilhouette = f1 !== f2;
    const isBothFront = f1 && f2;

    if (e.isGenerator) {
      // On smooth cylinders/cones, only draw the outer silhouette generators!
      if (!isSilhouette) continue;
    }

    let visibility: EdgeVisibility;
    if (isSilhouette) visibility = 'silhouette';
    else if (isBothFront) visibility = 'visible';
    else visibility = 'hidden';

    // Skip co-planar internal seam clutter on curved base rims if almost zero length
    const p1 = proj(vertices[e.a].pos);
    const p2 = proj(vertices[e.b].pos);
    if (Math.hypot(p2.u - p1.u, p2.v - p1.v) < 0.05) continue;

    projectedEdges.push({
      p1,
      p2,
      visibility,
      aLabel: vertices[e.a].label,
      bLabel: vertices[e.b].label,
    });
  }

  // Vertex visibility: visible if ANY adjacent face is front-facing
  const vertFront = new Array(vertices.length).fill(false);
  faces.forEach((f, idx) => {
    if (faceFront[idx]) {
      for (const vIdx of f.vertexIndices) vertFront[vIdx] = true;
    }
  });

  const projectedVertices: ProjectedVertex2D[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i];
    if (!v.label) continue;
    if (isCurved && !v.isApex && i % 12 !== 0) continue;
    projectedVertices.push({
      id: v.id,
      label: v.label,
      pos: proj(v.pos),
      visible: vertFront[i],
    });
  }

  return {
    edges: projectedEdges,
    vertices: projectedVertices,
    axis: { p1: proj(axisStart), p2: proj(axisEnd) },
  };
}

/**
 * Helper: compute the true angle in HP (base resting edge/corner) description
 */
export function getSolidTitle(p: SolidParams): string {
  const shapeNames: Record<SolidKind, string> = {
    prism: 'Prism',
    pyramid: 'Pyramid',
    cylinder: 'Cylinder',
    cone: 'Cone',
  };
  if (p.kind === 'cylinder' || p.kind === 'cone') {
    return shapeNames[p.kind];
  }
  const polyNames: Record<number, string> = {
    3: 'Triangular',
    4: p.rectangular ? 'Rectangular' : 'Square',
    5: 'Pentagonal',
    6: 'Hexagonal',
  };
  return `${polyNames[p.sides] ?? `${p.sides}-sided`} ${shapeNames[p.kind]}`;
}

/** Helper used by Three.js to smoothly interpolate inclination angle. */
export function solidKeyPointCoords(params: SolidParams): { baseRadius: number; tiltRad: number } {
  const R = params.kind === 'cylinder' || params.kind === 'cone'
    ? params.baseSize / 2
    : params.baseSize / (2 * Math.sin(Math.PI / Math.max(3, params.sides)));
  return { baseRadius: R, tiltRad: degToRad(params.tiltDeg) };
}
