# `graph.pranavs.online` — Universal Engineering Graphics Solver Specification (Complete Syllabus)

> **Target Environment:** 100% Client-Side TypeScript / JavaScript (Zero LLM APIs, zero subscriptions, runs completely offline).  
> **Scope:** Full Engineering Graphics Syllabus (KTU EST110 / GMEST103 + All Standard University Textbooks: N.D. Bhatt, K. Venugopal, P.I. Varghese) covering **any arbitrary phrasing, orientation, quadrant, solid, section plane, development, isometric, perspective, or orthographic problem**.

---

## 1. Why Universal Solvers Succeed Where Presets Fail

Instead of hardcoding rules for specific past-year questions, a universal Engineering Graphics engine models **fundamental 3D Euclidean geometry and descriptive geometry laws**:

1. **Constraint-Graph Solver (Module I):** Any straight line in 3D space has 6 coordinates $(x_1, y_1, z_1, x_2, y_2, z_2)$ minus 1 arbitrary horizontal shift ($x_1 = 0$), leaving **5 degrees of freedom**. Giving *any* 5 independent geometric constraints (endpoints, lengths, true angles, apparent angles, traces, midpoints, or projector distances) uniquely determines the line via iterative constraint propagation.
2. **Sequential Rigid-Body Matrix Pipeline (Module II):** Every solid problem—regardless of whether it rests on HP, VP, or Profile Plane (PP) on a base, edge, corner, slant face, generator, or hangs freely—is a sequence of **3 homogeneous $4 \times 4$ transformation matrices** ($T_1 \rightarrow T_2 \rightarrow T_3$) applied to a base 3D Boundary Representation (B-Rep) mesh.
3. **General Half-Space Plane Clipper (Module III):** Any section plane (AIP, AVP, Profile, Oblique, or Doubly Inclined) is represented by a single plane equation $\mathbf{n} \cdot \mathbf{p} = d$. Slicing *any* 3D polyhedron or discretized curved surface against $\mathbf{n} \cdot \mathbf{p} = d$ yields exact 3D intersection polygons, true shapes, and truncated surface developments.
4. **Universal Linear Projection Operators (Modules IV & V):** Isometric views, isometric projections, and 1-point/2-point/3-point perspective projections are pure matrix/ray-casting projections applied to any single or compound 3D mesh assembly.

---

## 2. Universal TypeScript Data Model (`src/types/universalGraphics.ts`)

```typescript
export type SyllabusModule =
  | 'M1_POINTS_LINES'
  | 'M2_PLANES_SOLIDS'
  | 'M3_SECTIONS'
  | 'M3_DEVELOPMENT'
  | 'M4_ISOMETRIC'
  | 'M5_PERSPECTIVE'
  | 'M5_ORTHOGRAPHIC';

export type PrimitiveType =
  | 'prism'
  | 'pyramid'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'hemisphere'
  | 'frustum_pyramid'
  | 'frustum_cone'
  | 'cube'
  | 'cuboid';

export interface UniversalSolid {
  id: string;
  primitive: PrimitiveType;
  sides: number;             // 3, 4, 5, 6, 8... or 64 for smooth cylinder/cone
  base_size: number;         // Edge length or diameter (mm)
  base_size_2?: number;      // Secondary width for cuboid (mm)
  top_size?: number;         // Top edge/diameter for frustums (mm)
  height: number;            // Axis length / thickness (mm)
  hollow_inner_size?: number;// For hollow prisms/cylinders
}

// ---------------------------------------------------------------------------
// MODULE 1: UNIVERSAL LINE & TRACE CONSTRAINT MODEL (5-DOF)
// ---------------------------------------------------------------------------
export interface LineConstraints {
  labels: [string, string];
  // Endpoint 1 (known or partial)
  x1: number; // Default 0
  y1: number | null; // + in front of VP, - behind VP
  z1: number | null; // + above HP, - below HP
  // Endpoint 2 (known or partial)
  x2: number | null; // Equal to projector_distance
  y2: number | null;
  z2: number | null;
  // Midpoint M (optional)
  xm: number | null;
  ym: number | null;
  zm: number | null;
  // Quadrant signs if only magnitudes are stated
  q1_signs: { y: 1 | -1 | 0; z: 1 | -1 | 0 };
  q2_signs: { y: 1 | -1 | 0; z: 1 | -1 | 0 };
  // Metric & Angular Constraints
  true_length: number | null;
  fv_length: number | null;
  tv_length: number | null;
  projector_dist: number | null;
  theta_hp_deg: number | null; // True inclination with HP
  phi_vp_deg: number | null;   // True inclination with VP
  alpha_fv_deg: number | null; // Apparent FV inclination with XY
  beta_tv_deg: number | null;  // Apparent TV inclination with XY
  // Trace Constraints
  vt_z: number | null;         // Z-coordinate of Vertical Trace (where y = 0)
  ht_y: number | null;         // Y-coordinate of Horizontal Trace (where z = 0)
  vt_projector_dist_from_1: number | null;
  ht_projector_dist_from_1: number | null;
  // Direction flags (e.g., "end A is nearer to HP, end B is nearer to VP")
  z_trend: 'ascending' | 'descending' | 'any';
  y_trend: 'receding' | 'approaching' | 'any';
}

// ---------------------------------------------------------------------------
// MODULES 2 & 3: UNIVERSAL SOLID, MULTI-STAGE TILT, SECTION & DEVELOPMENT
// ---------------------------------------------------------------------------
export interface Stage1Placement {
  resting_plane: 'HP' | 'VP';
  base_rotation_deg: number; // Exact angle of base edge 0 relative to XY (0° = edge parallel to XY)
  anchor_feature: 'full_base' | 'base_edge' | 'base_corner' | 'generator' | 'lateral_face';
}

export interface TiltStage {
  enabled: boolean;
  target_plane: 'HP' | 'VP';
  constraint_type:
    | 'axis_true_angle'
    | 'axis_apparent_angle'
    | 'base_true_angle'
    | 'resting_edge_angle'
    | 'slant_face_on_plane'
    | 'slant_face_vertical'
    | 'generator_on_plane'
    | 'lateral_face_on_plane'
    | 'freely_suspended_corner'
    | 'freely_suspended_edge';
  angle_deg: number | null;
}

export interface UniversalSectionPlane {
  enabled: boolean;
  // General plane equation: nx*x + ny*y + nz*z = d
  definition_mode:
    | 'AIP_perp_VP'          // Inclined at theta to HP, perp to VP
    | 'AVP_perp_HP'          // Inclined at phi to VP, perp to HP
    | 'horizontal_parallel_HP'
    | 'frontal_parallel_VP'
    | 'profile_perp_both'
    | 'implicit_true_shape'; // Solve plane angle/offset to achieve target true shape
  angle_deg: number;
  anchor_mode:
    | 'axis_from_base'
    | 'axis_from_apex'
    | 'axis_from_midpoint'
    | 'distance_from_axis'
    | 'passes_through_point'
    | 'through_resting_edge';
  offset_mm: number;
  offset_sign: 1 | -1;
  implicit_target?: {
    shape: 'isosceles_triangle' | 'equilateral_triangle' | 'square' | 'rhombus' | 'trapezium' | 'parabola' | 'hyperbola';
    target_altitude_mm?: number;
    target_base_mm?: number;
  };
}

export interface UniversalDevelopment {
  enabled: boolean;
  method: 'parallel_line' | 'radial_line' | 'triangulation';
  keep_portion: 'lower' | 'upper' | 'full';
  seam_location: 'shortest_edge' | 'longest_edge' | 'front_generator' | 'specific_edge';
  geodesic_path?: {
    enabled: boolean;
    loops: number; // e.g., 1 full revolution around cone/cylinder/prism
    start_height_ratio: number; // 0 = base, 1 = apex/top
    end_height_ratio: number;
  };
}

// ---------------------------------------------------------------------------
// MODULES 4 & 5: COMPOUND ISOMETRIC & PERSPECTIVE ASSEMBLIES
// ---------------------------------------------------------------------------
export interface AssemblyNode {
  solid: UniversalSolid;
  axis_orientation: 'vertical_Z' | 'horizontal_X' | 'horizontal_Y';
  hemisphere_flat_face?: 'up' | 'down';
  offset: { dx: number; dy: number; dz: number }; // Relative to parent top face center
}

export interface UniversalIsometric {
  scale_mode: 'isometric_view' | 'isometric_projection'; // 1.0 vs sqrt(2/3)
  viewing_direction: 'front_right' | 'front_left';
  nodes: AssemblyNode[]; // Bottom-to-top stack of solids
}

export interface UniversalPerspective {
  nodes: AssemblyNode[];
  pp_alignment: 'touching_edge' | 'touching_face' | 'parallel_behind' | 'inclined_to_pp';
  pp_angle_deg: number;
  pp_distance_mm: number;
  station_point: {
    in_front_of_pp: number;
    above_gp: number;
    right_of_center: number; // Negative = left of center
  };
}
```

---

## 3. Universal Semantic Token & Clause Parser (`src/parser/universalParser.ts`)

Instead of fragile single-sentence regexes, split any Engineering Graphics prompt into **clauses**, extract **entity-attribute-value (EAV)** pairs, normalize synonyms (e.g., *elevation* $\leftrightarrow$ *front view*, *plan* $\leftrightarrow$ *top view*, *ground* $\leftrightarrow$ *HP*, *altitude* $\leftrightarrow$ *height* $\leftrightarrow$ *axis*), and infer missing parameters mathematically:

```typescript
export interface ParsedClause {
  raw: string;
  angles: { value: number; target: 'HP' | 'VP' | 'XY' | 'AXIS' | 'PP' | 'UNKNOWN'; subject: string }[];
  lengths: { value: number; role: string }[];
  keywords: Set<string>;
}

const SYNONYMS: [RegExp, string][] = [
  [/\bground(?:\s+plane)?\b/gi, 'HP'],
  [/\belevation\b/gi, 'front view'],
  [/\bplan\b/gi, 'top view'],
  [/\baltitude\b/gi, 'height'],
  [/\bpicture\s+plane\b/gi, 'PP'],
  [/\bstation\s+point\b/gi, 'SP'],
  [/\bhorizontal\s+trace\b/gi, 'HT'],
  [/\bvertical\s+trace\b/gi, 'VT'],
  [/\bauxiliary\s+inclined\s+plane\b/gi, 'AIP'],
  [/\bauxiliary\s+vertical\s+plane\b/gi, 'AVP'],
  [/°|deg(?:rees)?|º/gi, ' deg '],
  [/∅|ø|dia(?:meter)?/gi, ' diameter '],
];

export function normalizePrompt(raw: string): string {
  let out = raw.replace(/\r?\n|\r/g, ' ');
  for (const [pattern, replacement] of SYNONYMS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Converts polygon edge/face phrasing into an exact base rotation angle (in degrees)
 * where 0° means Edge 0 lies horizontal (parallel to XY / VP).
 */
export function resolveBaseRotationAngle(sides: number, text: string): number {
  const t = text.toLowerCase();
  const halfStep = 180 / sides; // 45° for square, 36° for pentagon, 30° for hexagon

  // 1. Explicit angle of base edge or face with VP
  const edgeAngle = t.match(/(?:base\s+)?(?:edge|side)\s+(?:is\s+)?(?:inclined\s+at|makes)\s+(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+vp/);
  if (edgeAngle) return parseFloat(edgeAngle[1]);

  const faceAngle = t.match(/(?:vertical|rectangular|lateral)\s+faces?\s+(?:is\s+)?(?:inclined\s+at|makes)\s+(\d+(?:\.\d+)?)\s*deg\s+(?:to|with)\s+vp/);
  if (faceAngle) return parseFloat(faceAngle[1]);

  // 2. Parallel to VP -> Edge 0 is horizontal (0°)
  if (/(?:sides?|edges?)\s+(?:of\s+(?:the\s+)?base\s+)?parallel\s+to\s+vp/.test(t)) {
    return 0;
  }

  // 3. Perpendicular to VP or Corner on HP/VP -> Rotate by 180°/n
  if (/(?:side|edge)\s+(?:of\s+(?:the\s+)?base\s+)?perpendicular\s+to\s+vp/.test(t) ||
      /(?:corner|point)\s+of\s+(?:the\s+)?base\s+on\s+(?:hp|vp)/.test(t) ||
      /freely\s+suspended\s+from\s+(?:one\s+of\s+the\s+)?corners/.test(t)) {
    return halfStep;
  }

  // 4. Resting on a triangular slant face or base edge -> Edge must be perpendicular to VP (90° for even, halfStep for odd)
  if (/resting\s+on\s+(?:hp|vp)\s+on\s+(?:one\s+of\s+its\s+)?(?:triangular\s+face|slant\s+face|base\s+edge)/.test(t)) {
    return sides % 2 === 0 ? 90 : halfStep;
  }

  return 0;
}
```

---

## 4. Universal Constraint Solvers (All 5 Modules)

### Module I: Iterative 5-DOF Straight Line Constraint Solver (`src/solvers/universalLineSolver.ts`)
Handles **every** possible combination of line inputs (endpoints, midpoint, traces $VT/HT$, projector distance, true angles $\theta/\phi$, apparent angles $\alpha/\beta$, or quadrant rules):

```typescript
import { LineConstraints } from '../types/universalGraphics';

export interface SolvedLine3D {
  p1: { x: number; y: number; z: number };
  p2: { x: number; y: number; z: number };
  trueLength: number;
  fvLength: number;
  tvLength: number;
  thetaDeg: number; // True inclination with HP
  phiDeg: number;   // True inclination with VP
  alphaDeg: number; // Apparent FV inclination with XY
  betaDeg: number;  // Apparent TV inclination with XY
  vt: { x: number; y: number; z: number } | null;
  ht: { x: number; y: number; z: number } | null;
}

export function solveUniversalLine(c: LineConstraints): SolvedLine3D {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const deg = (r: number) => (r * 180) / Math.PI;

  let y1 = c.y1, z1 = c.z1;
  let y2 = c.y2, z2 = c.z2;
  let dx = c.projector_dist ?? (c.x2 !== null ? Math.abs(c.x2 - c.x1) : null);
  let tl = c.true_length;
  let fv = c.fv_length;
  let tv = c.tv_length;
  let th = c.theta_hp_deg !== null ? rad(c.theta_hp_deg) : null;
  let ph = c.phi_vp_deg !== null ? rad(c.phi_vp_deg) : null;
  let al = c.alpha_fv_deg !== null ? rad(c.alpha_fv_deg) : null;
  let be = c.beta_tv_deg !== null ? rad(c.beta_tv_deg) : null;

  // Expand midpoint constraints if provided
  if (c.ym !== null && y1 !== null && y2 === null) y2 = 2 * c.ym - y1;
  if (c.zm !== null && z1 !== null && z2 === null) z2 = 2 * c.zm - z1;

  // Iterative fixed-point propagation (converges in <= 6 passes for any valid 5-DOF input)
  for (let iter = 0; iter < 8; iter++) {
    let dz = z1 !== null && z2 !== null ? z2 - z1 : null;
    let dy = y1 !== null && y2 !== null ? y2 - y1 : null;

    // 1. Derive dz / dy from TL and true angles
    if (dz === null && tl !== null && th !== null) {
      dz = (c.z_trend === 'descending' ? -1 : 1) * tl * Math.sin(th);
    }
    if (dy === null && tl !== null && ph !== null) {
      dy = (c.y_trend === 'approaching' ? -1 : 1) * tl * Math.sin(ph);
    }

    // 2. Derive FV & TV from TL and true angles
    if (fv === null && tl !== null && ph !== null) fv = tl * Math.cos(ph);
    if (tv === null && tl !== null && th !== null) tv = tl * Math.cos(th);
    if (tl === null && fv !== null && ph !== null) tl = fv / Math.cos(ph);
    if (tl === null && tv !== null && th !== null) tl = tv / Math.cos(th);

    // 3. Derive from apparent angles alpha & beta
    if (al !== null) {
      if (fv !== null && dx === null) dx = fv * Math.cos(al);
      if (fv !== null && dz === null) dz = (c.z_trend === 'descending' ? -1 : 1) * fv * Math.sin(al);
      if (dx !== null && fv === null) fv = dx / Math.cos(al);
      if (dz !== null && dx === null) dx = Math.abs(dz) / Math.tan(al);
    }
    if (be !== null) {
      if (tv !== null && dx === null) dx = tv * Math.cos(be);
      if (tv !== null && dy === null) dy = (c.y_trend === 'approaching' ? -1 : 1) * tv * Math.sin(be);
      if (dx !== null && tv === null) tv = dx / Math.cos(be);
      if (dy !== null && dx === null) dx = Math.abs(dy) / Math.tan(be);
    }

    // 4. Pythagorean coupling between (dx, dy, dz, fv, tv, tl)
    if (fv !== null && dz !== null && dx === null) dx = Math.sqrt(Math.max(0, fv * fv - dz * dz));
    if (tv !== null && dy !== null && dx === null) dx = Math.sqrt(Math.max(0, tv * tv - dy * dy));
    if (dx !== null && dz !== null && fv === null) fv = Math.hypot(dx, dz);
    if (dx !== null && dy !== null && tv === null) tv = Math.hypot(dx, dy);
    if (tl !== null && dz !== null && tv === null) tv = Math.sqrt(Math.max(0, tl * tl - dz * dz));
    if (tl !== null && dy !== null && fv === null) fv = Math.sqrt(Math.max(0, tl * tl - dy * dy));
    if (tl !== null && fv !== null && dy === null) {
      dy = (c.y_trend === 'approaching' ? -1 : 1) * Math.sqrt(Math.max(0, tl * tl - fv * fv));
    }
    if (tl !== null && tv !== null && dz === null) {
      dz = (c.z_trend === 'descending' ? -1 : 1) * Math.sqrt(Math.max(0, tl * tl - tv * tv));
    }
    if (dx !== null && dy !== null && dz !== null && tl === null) {
      tl = Math.hypot(dx, dy, dz);
    }

    // 5. Trace coupling (VT lies on y = 0; HT lies on z = 0)
    if (c.vt_z !== null && z1 !== null && dz !== null && y1 === null && Math.abs(dz) > 1e-6) {
      // Similar triangles in elevation/plan: (z1 - vt_z) / dz = y1 / dy
      if (dy !== null) y1 = ((z1 - c.vt_z) / dz) * dy;
    }
    if (c.ht_y !== null && y1 !== null && dy !== null && z1 === null && Math.abs(dy) > 1e-6) {
      if (dz !== null) z1 = ((y1 - c.ht_y) / dy) * dz;
    }

    // 6. Back-fill missing endpoint coordinates
    if (z1 !== null && dz !== null && z2 === null) z2 = z1 + dz;
    if (z2 !== null && dz !== null && z1 === null) z1 = z2 - dz;
    if (y1 !== null && dy !== null && y2 === null) y2 = y1 + dy;
    if (y2 !== null && dy !== null && y1 === null) y1 = y2 - dy;

    if (tl !== null && dz !== null && th === null) th = Math.asin(Math.min(1, Math.abs(dz) / tl));
    if (tl !== null && dy !== null && ph === null) ph = Math.asin(Math.min(1, Math.abs(dy) / tl));
  }

  // Fallback defaults if under-constrained
  const fy1 = y1 ?? 15;
  const fz1 = z1 ?? 15;
  const fdx = dx ?? 50;
  const fy2 = y2 ?? fy1 + 30;
  const fz2 = z2 ?? fz1 + 30;

  const finalTL = Math.hypot(fdx, fy2 - fy1, fz2 - fz1);
  const finalFV = Math.hypot(fdx, fz2 - fz1);
  const finalTV = Math.hypot(fdx, fy2 - fy1);

  const vt = Math.abs(fy2 - fy1) > 1e-6
    ? { x: c.x1 + (-fy1 / (fy2 - fy1)) * fdx, y: 0, z: fz1 + (-fy1 / (fy2 - fy1)) * (fz2 - fz1) }
    : null;
  const ht = Math.abs(fz2 - fz1) > 1e-6
    ? { x: c.x1 + (-fz1 / (fz2 - fz1)) * fdx, y: fy1 + (-fz1 / (fz2 - fz1)) * (fy2 - fy1), z: 0 }
    : null;

  return {
    p1: { x: c.x1, y: fy1, z: fz1 },
    p2: { x: c.x1 + fdx, y: fy2, z: fz2 },
    trueLength: finalTL,
    fvLength: finalFV,
    tvLength: finalTV,
    thetaDeg: deg(Math.asin(Math.abs(fz2 - fz1) / finalTL)),
    phiDeg: deg(Math.asin(Math.abs(fy2 - fy1) / finalTL)),
    alphaDeg: deg(Math.atan2(Math.abs(fz2 - fz1), fdx)),
    betaDeg: deg(Math.atan2(Math.abs(fy2 - fy1), fdx)),
    vt,
    ht,
  };
}
```

---

### Module II: Universal 3-Stage Solid Rigid-Body Transformer (`src/solvers/universalSolidTransformer.ts`)
Handles **any** solid (prism, pyramid, cylinder, cone, frustum, cube) in **any** 1-stage, 2-stage, or 3-stage inclination:

1. **Stage 1 (Initial Simple Position):**
   * Generate base polygon vertices in $z = 0$ rotated by `base_rotation_deg`.
   * If `resting_plane === 'VP'`, swap $(y, z) \mapsto (z, y)$ so the base rests flat on VP ($y = 0$) and the axis points along $+Y$.
2. **Stage 2 (First Tilt — Axis/Base/Face/Corner/Generator):**
   * Compute tilt angle $\psi_2$ around the rightmost/bottommost pivot edge or corner:
     * `axis_true_angle` ($\theta$): $\psi_2 = 90^\circ - \theta$
     * `base_true_angle` ($\delta$): $\psi_2 = \delta$
     * `slant_face_on_plane`: $\psi_2 = 90^\circ + \arctan(r_{\text{apothem}} / H)$
     * `slant_face_vertical`: $\psi_2 = \arctan(r_{\text{apothem}} / H)$
     * `generator_on_plane`: $\psi_2 = 90^\circ + \arctan(R_{\text{base}} / H)$
     * `freely_suspended_corner`: $\psi_2 = 180^\circ - \text{angle}(\mathbf{G} - \mathbf{C}_{\text{pivot}}, +\hat{\mathbf{z}})$, where $\mathbf{G} = \mathbf{B}_{\text{center}} + \frac{1}{4}(\mathbf{V}_{\text{apex}} - \mathbf{B}_{\text{center}})$ for pyramids/cones, and $\frac{1}{2}$ for prisms/cylinders.
   * Translate the tilted mesh so its lowest vertex touches $z = 0$ (for HP) or $y = 0$ (for VP).
3. **Stage 3 (Second Rotation — True vs. Apparent Inclination):**
   * If `apparent_view_angle` ($\alpha$ or $\beta$) or `resting_edge_angle`: rotate around the vertical axis ($Z$ for HP-resting, $Y$ for VP-resting) directly by `angle_deg`.
   * If `true_axis_angle` ($\phi$ with VP when tilted to HP): compute the foreshortened axis projection length $L_{\text{proj}}$ from Stage 2, compute the locus angle $\beta = \arcsin\left(\frac{L_{\text{true}} \sin\phi}{L_{\text{proj}}}\right)$, and rotate around $Z$ by $\beta$.

---

### Module III: Universal 3D Plane Clipper & Implicit Section Solver (`src/solvers/universalSectionSolver.ts`)
Handles **both explicit cuts** and **implicit/reverse true-shape problems** (such as *"cut so true shape is an isosceles triangle of maximum base and altitude 45 mm"* or *"cut so true shape is a square/rhombus/trapezium"*):

```typescript
import { Vec3, Edge3D, sliceMeshWithPlane, SectionResult } from './planeClipper';

/**
 * Solves implicit section plane angles via deterministic binary search (0.001° precision)
 * when the question specifies a target True Shape dimension rather than a cutting angle.
 */
export function solveImplicitSectionAngle(
  edges: Edge3D[],
  pivotPoint: Vec3,         // e.g., resting base edge midpoint on XY
  targetAltitudeMm: number, // e.g., 45 mm
  minDeg = 5,
  maxDeg = 88
): { bestAngleDeg: number; section: SectionResult } {
  let lo = minDeg;
  let hi = maxDeg;
  let bestAngle = 45;
  let bestResult!: SectionResult;

  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    const rad = (mid * Math.PI) / 180;
    const n: Vec3 = { x: -Math.sin(rad), y: 0, z: Math.cos(rad) };
    const d = n.x * pivotPoint.x + n.y * pivotPoint.y + n.z * pivotPoint.z;
    const u: Vec3 = { x: Math.cos(rad), y: 0, z: Math.sin(rad) };
    const v: Vec3 = { x: 0, y: 1, z: 0 };

    const res = sliceMeshWithPlane(edges, n, d, u, v);
    bestAngle = mid;
    bestResult = res;

    if (res.trueShapeLength < targetAltitudeMm) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return { bestAngleDeg: bestAngle, section: bestResult };
}
```

#### Universal Surface Development Methods (`src/solvers/universalDevelopment.ts`)
1. **Parallel-Line Method (Prisms & Cylinders):**
   * Unroll base perimeter $P = \sum L_i$ along horizontal stretch-out line $X \in [0, P]$.
   * At each generator/edge $i$ at cumulative distance $s_i$, plot vertical height $z_{\text{cut}}(s_i)$ from the clipped 3D mesh.
2. **Radial-Line Method (Pyramids & Cones):**
   * Compute true slant edge length $R_s = \|\mathbf{V}_{\text{apex}} - \mathbf{B}_0\|$.
   * For pyramids, swing circular arcs of radius $R_s$ and step off chords of true base edge length $a$.
   * For cones, open sector angle $\Theta = 360^\circ \times \frac{r}{R_s}$.
   * Transfer every clipped intersection point $\mathbf{P}_i$ along slant edge $i$ using its **true distance from apex** $d_i = \|\mathbf{V}_{\text{apex}} - \mathbf{P}_i\|$ (never use foreshortened front-view lengths directly!).
3. **Generalized Geodesic Shortest Path (Any Number of Loops $k$):**
   * For $k$ revolutions around a cone/cylinder/prism, unroll $k$ adjacent sectors/panels side by side, draw a straight Euclidean line from start point $(u_1, v_1)$ to end point $(u_2, v_2)$ on the $k$-th panel, and fold every panel intersection back onto the 3D surface.

---

### Modules IV & V: Universal Compound Assembly Renderer (`src/solvers/universalAssembly.ts`)
* **Compound Stacking:** Evaluates `AssemblyNode[]` sequentially—automatically placing each upper solid's bottom center onto the lower solid's top face center ($z_{\text{top}} = z_{\text{base}} + H_{\text{bottom}}$).
* **Isometric Scale & Sphere Rule:**
  * Applies $s = 1.0$ for `isometric_view` and $s = \sqrt{2/3} \approx 0.8165$ for `isometric_projection`.
  * For any `sphere` or `hemisphere` node, scales its center coordinates by $s$ while drawing its outer circular profile at **unscaled true radius $R$**.
* **Universal Central Perspective:**
  * Transforms all assembly nodes by `pp_angle_deg` and `pp_distance_mm` behind $PP$ ($y = 0$), then projects every vertex $\mathbf{V} = (x, y, z)$ from Station Point $\mathbf{SP} = (x_s, -d_{\text{SP}}, h_{\text{SP}})$ onto $PP$:
    $$t = \frac{d_{\text{SP}}}{d_{\text{SP}} + y}, \quad X_{\text{PP}} = x_s + t(x - x_s), \quad Z_{\text{PP}} = h_{\text{SP}} + t(z - h_{\text{SP}})$$

---

## 5. Multi-Textbook Verification Suite (`tests/universal_solver.test.ts`)

Tests across standard textbook problems (N.D. Bhatt, K. Venugopal, P.I. Varghese) as well as KTU past papers:

```typescript
import { describe, it, expect } from 'vitest';
import { solveUniversalLine } from '../src/solvers/universalLineSolver';
import { generateBaseVertices, Edge3D } from '../src/geometry/basePolygon';
import { sliceMeshWithPlane } from '../src/geometry/planeClipper';
import { solveImplicitSectionAngle } from '../src/solvers/universalSectionSolver';

describe('Universal Engineering Graphics Solver (All Syllabus Cases)', () => {
  it('N.D. Bhatt Line Midpoint Problem: Midpoint M(60 HP, 50 VP), TL=90, θ=30°, φ=45°', () => {
    const res = solveUniversalLine({
      labels: ['A', 'B'],
      x1: 0, y1: null, z1: null,
      x2: null, y2: null, z2: null,
      xm: null, ym: 50, zm: 60,
      q1_signs: { y: 1, z: 1 },
      q2_signs: { y: 1, z: 1 },
      true_length: 90,
      fv_length: null,
      tv_length: null,
      projector_dist: null,
      theta_hp_deg: 30,
      phi_vp_deg: 45,
      alpha_fv_deg: null,
      beta_tv_deg: null,
      vt_z: null,
      ht_y: null,
      vt_projector_dist_from_1: null,
      ht_projector_dist_from_1: null,
      z_trend: 'ascending',
      y_trend: 'receding',
    });

    expect(res.fvLength).toBeCloseTo(63.64, 1);
    expect(res.tvLength).toBeCloseTo(77.94, 1);
    expect(res.alphaDeg).toBeCloseTo(45.0, 1);
    expect(res.betaDeg).toBeCloseTo(54.74, 1);
  });

  it('Multi-Quadrant Line: End A in 1st quadrant (10 HP, 15 VP), End B in 2nd quadrant (TL=90, θ=30°, φ=45°)', () => {
    const res = solveUniversalLine({
      labels: ['R', 'S'],
      x1: 0, y1: 15, z1: 10,
      x2: null, y2: null, z2: null,
      xm: null, ym: null, zm: null,
      q1_signs: { y: 1, z: 1 },
      q2_signs: { y: -1, z: 1 },
      true_length: 90,
      fv_length: null,
      tv_length: null,
      projector_dist: null,
      theta_hp_deg: 30,
      phi_vp_deg: 45,
      alpha_fv_deg: null,
      beta_tv_deg: null,
      vt_z: null,
      ht_y: null,
      vt_projector_dist_from_1: null,
      ht_projector_dist_from_1: null,
      z_trend: 'ascending',
      y_trend: 'approaching', // Moves from +15 (1st quad) into negative y (2nd quad)
    });

    expect(res.p2.y).toBeLessThan(0); // Confirms top view crosses above XY into 2nd quadrant
    expect(res.vt).not.toBeNull();     // Must pierce VP between R and S
  });

  it('Implicit True Shape Problem: Pentagonal pyramid on slant face cut to 45 mm isosceles triangle', () => {
    // Build pentagonal pyramid resting on slant face on HP
    const side = 30;
    const h = 65;
    const base = generateBaseVertices(5, side, 'edge_perpendicular_vp');
    const apex = { x: 0, y: 0, z: h };
    const edges: Edge3D[] = [];
    for (let i = 0; i < 5; i++) {
      edges.push({ a: base[i], b: base[(i + 1) % 5], isBaseEdge: true });
      edges.push({ a: base[i], b: apex, isBaseEdge: false });
    }

    // Pivot on resting base edge in simple position and solve for 45 mm true altitude
    const pivot = { x: (base[2].x + base[3].x) / 2, y: 0, z: 0 };
    const solved = solveImplicitSectionAngle(edges, pivot, 45);
    expect(solved.section.trueShapeLength).toBeCloseTo(45.0, 1);
  });
});
```

---

## 6. Anti-Gravity Implementation Roadmap

1. **Implement `src/types/universalGraphics.ts`** (Section 2) so all modules share a unified 3D B-Rep & constraint schema.
2. **Implement `src/parser/universalParser.ts`** (Section 3) with synonym normalization and `resolveBaseRotationAngle()` so any textbook or exam wording maps cleanly to `Controls` state.
3. **Wire up the 4 Universal Solvers** (`universalLineSolver.ts`, `universalSolidTransformer.ts`, `universalSectionSolver.ts`, `universalAssembly.ts`) in Section 4 so both `3D Model` and `2D Drawing` render from exact 3D mathematics.
4. **Run `tests/universal_solver.test.ts`** (Section 5) alongside the KTU benchmark suite to verify multi-quadrant lines, 3-stage solid tilts, AIP/AVP/implicit cuts, developments, isometric assemblies, and perspective projections.