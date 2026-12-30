/**
 * Curated KTU Engineering Graphics (EST 110 / GMEST103) Exam-Pattern Question Bank.
 * Used by Mew's interactive PYQ Practice tab with progressive hints, instant 3D/2D
 * loading, and live Gemini AI hint coaching.
 */

import type { IsoParams } from '../math/isometric.ts';
import type { LineParams, PointParams } from '../math/pointsLines.ts';
import type { SectionParams } from '../math/sections.ts';
import type { SolidParams } from '../math/solids.ts';

export type PyqModule = 'M1' | 'M2' | 'M3' | 'M4';

export interface PyqItem {
  id: string;
  module: PyqModule;
  lessonId: 'm1-points' | 'm1-lines' | 'm2-solids' | 'm3-sections' | 'm3-dev' | 'm4-iso';
  tag: string;
  marks: string;
  difficulty: 'Easy' | 'Medium' | 'Exam';
  question: string;
  hints: [string, string, string];
  expectedSummary: string;
  pointParams?: PointParams;
  lineParams?: LineParams;
  solidParams?: SolidParams;
  sectionParams?: SectionParams;
  isoParams?: IsoParams;
}

export const PYQ_BANK: PyqItem[] = [
  // ── MODULE 1: Points & Straight Lines ──
  {
    id: 'pyq-m1-point-q3',
    module: 'M1',
    lessonId: 'm1-points',
    tag: 'EST110 / GMEST103 · Pattern',
    marks: '4 marks',
    difficulty: 'Easy',
    question:
      'A point P is 25 mm below HP and 30 mm behind VP. Draw its projections and state the quadrant.',
    hints: [
      'Identify the quadrant first: "below HP" means z = −25 mm and "behind VP" means y = −30 mm → 3rd Quadrant.',
      'In First-Angle Projection, rotate HP 90° clockwise: below HP stays BELOW XY (p′ at −25 mm), while behind VP flips ABOVE XY (p at +30 mm).',
      'Draw one thin continuous projector (Type B) perpendicular to XY joining p′ (lower) and p (upper).',
    ],
    expectedSummary: '3rd Quadrant · p′ 25 mm below XY, p 30 mm above XY',
    pointParams: { label: 'P', x: 0, y: -30, z: -25 },
  },
  {
    id: 'pyq-m1-line-75',
    module: 'M1',
    lessonId: 'm1-lines',
    tag: 'EST110 · Classic',
    marks: '14 marks',
    difficulty: 'Medium',
    question:
      'A line AB, 75 mm long, has its end A 15 mm above HP and 20 mm in front of VP. The line is inclined at 30° to HP and 45° to VP (B further above HP and in front of VP). Draw projections and find FVL, TVL, α, β.',
    hints: [
      'Start by plotting a′ 15 mm above XY and a 20 mm below XY on the same vertical projector.',
      'Draw true length lines of 75 mm: a′b₁′ at θ = 30° to XY (gives TVL = 75·cos 30° ≈ 64.95 mm) and ab₂ at φ = 45° to XY (gives FVL = 75·cos 45° ≈ 53.03 mm).',
      'Drop b₁′ and b₂ onto the horizontal loci through a and a′, then swing arcs around a and a′ to cut the opposite loci for b′ and b.',
    ],
    expectedSummary: 'FVL = 53.03 mm · TVL = 64.95 mm · α = 45.0° · β = 54.7°',
    lineParams: { trueLength: 75, thetaDeg: 30, phiDeg: 45, hA: 15, dA: 20, startX: -19 },
  },
  {
    id: 'pyq-m1-line-fvl',
    module: 'M1',
    lessonId: 'm1-lines',
    tag: 'KTU Benchmark · Pattern',
    marks: '14 marks',
    difficulty: 'Exam',
    question:
      'End A of line AB is 12 mm above HP and 15 mm in front of VP. End B is 50 mm above HP and 42 mm in front of VP. If its elevation (front view) measures 70 mm, find True Length, θ, and φ.',
    hints: [
      'Plot a′ (+12 mm) and a (−15 mm), and draw horizontal loci at +50 mm (b′) and −42 mm (b).',
      'Strike a 70 mm arc from a′ to intersect the b′ locus! That directly fixes the Front View a′b′ and apparent angle α.',
      'Drop a vertical projector from b′ to the b locus to locate b (TVL ≈ 64.69 mm), then rotate to horizontal to read exact TL = 75.03 mm.',
    ],
    expectedSummary: 'TL = 75.03 mm · TVL = 64.69 mm · θ = 30.4° · φ = 21.1°',
    lineParams: { trueLength: 75.03, thetaDeg: 30.43, phiDeg: 21.09, hA: 12, dA: 15, startX: -28 },
  },

  // ── MODULE 2: Projections of Solids ──
  {
    id: 'pyq-m2-hex-prism',
    module: 'M2',
    lessonId: 'm2-solids',
    tag: 'GMEST103 Model · M2',
    marks: '14 marks',
    difficulty: 'Exam',
    question:
      'A hexagonal prism of base edge 25 mm and axis height 60 mm rests on a base edge on HP with its axis inclined at 45° to HP. The resting base edge makes 30° to VP with the top base closer to VP. Draw its projections.',
    hints: [
      'Stage 1: Place two base edges perpendicular to XY (rot = 30° in our CAD frame) so TWO vertices sit on the right tilt hinge.',
      'Stage 2: Tilt the Front View so the axis makes θ = 45° to XY — highest corner rises to (60 + 25√3)·sin 45° = 73.05 mm.',
      'Stage 3: Since the RESTING EDGE makes 30° to VP (true angle on HP!), turn the Top View axis to β = 90° − 30° = 60° (NO locus formula!). Add +180° so the top base faces upward toward XY.',
    ],
    expectedSummary: 'rot = 30° · β = 60° · Top closer to XY · Z ∈ [0, 73.05 mm]',
    solidParams: {
      kind: 'prism', sides: 6, rectangular: false,
      baseSize: 25, height: 60,
      baseAngleDeg: 30, tiltDeg: 45, turnDeg: 240,
      elevationZ: 0, distanceY: 28,
    },
  },
  {
    id: 'pyq-m2-sq-pyr',
    module: 'M2',
    lessonId: 'm2-solids',
    tag: 'EST110 · Classic',
    marks: '14 marks',
    difficulty: 'Medium',
    question:
      'A square pyramid of base side 30 mm and axis height 60 mm rests on a base edge on HP with its axis inclined at 45° to HP. The plan (top view) of the axis is inclined at 30° to VP with the apex closer to VP.',
    hints: [
      'Stage 1: Keep a regular square (NOT rectangular!) with two base edges perpendicular to XY (base rotation = 0°).',
      'Stage 2: Tilt the axis at θ = 45° to HP. The raised opposite base edge sits at z = 30·sin 45° = 21.21 mm.',
      'Stage 3: "Plan of axis inclined at 30°" gives apparent β = 30° directly. Orient the apex o upward toward XY (turn = 210°).',
    ],
    expectedSummary: 'Square 30×30 · β = 30° · Apex closer to XY · Raised edge 21.21 mm',
    solidParams: {
      kind: 'pyramid', sides: 4, rectangular: false,
      baseSize: 30, height: 60,
      baseAngleDeg: 0, tiltDeg: 45, turnDeg: 210,
      elevationZ: 0, distanceY: 28,
    },
  },
  {
    id: 'pyq-m2-pent-pyr-locus',
    module: 'M2',
    lessonId: 'm2-solids',
    tag: 'GMEST103 · Locus',
    marks: '14 marks',
    difficulty: 'Exam',
    question:
      'A pentagonal pyramid of base edge 28 mm and axis 60 mm rests on a base edge on HP with axis inclined at 40° to HP and TRUE inclination 30° to VP. Draw its projections.',
    hints: [
      'Stage 1: Draw the pentagon in Top View with one edge perpendicular to XY so it hinges cleanly on HP.',
      'Stage 2: Tilt Front View so axis makes θ = 40° to HP (tilt from vertical = 50°).',
      'Stage 3: Because φ = 30° is the TRUE inclination of the axis to VP, use the locus formula β = arcsin(sin 30° / cos 40°) ≈ 40.7°!',
    ],
    expectedSummary: 'True θ = 40°, φ = 30° → Apparent locus β ≈ 40.7°',
    solidParams: {
      kind: 'pyramid', sides: 5, rectangular: false,
      baseSize: 28, height: 60,
      baseAngleDeg: 36, tiltDeg: 50, turnDeg: 40.7,
      elevationZ: 0, distanceY: 28,
    },
  },

  // ── MODULE 3: Sections of Solids & Development ──
  {
    id: 'pyq-m3-hex-heptagon',
    module: 'M3',
    lessonId: 'm3-sections',
    tag: 'KTU Classic · Heptagon',
    marks: '14 marks',
    difficulty: 'Exam',
    question:
      'A hexagonal pyramid of base edge 25 mm and axis height 70 mm rests on HP with two base sides parallel to VP. An AIP inclined at 45° to HP passes 15 mm above the base on the axis. Find True Shape.',
    hints: [
      'Base orientation is CRITICAL: two sides parallel to VP means baseAngleDeg = 0° (corners on extreme left/right).',
      'At h = 15 mm and θ = 45°, the rising VT cuts 5 slant edges AND drops low enough on the left to clip the base edge itself — producing 7 intersection points!',
      'Project perpendicular to VT onto X₁Y₁: you must get a 7-sided HEPTAGON (41.68 × 41.42 mm), not a 6-sided hexagon.',
    ],
    expectedSummary: '7-sided Heptagon · 41.68 × 41.42 mm (base edge is clipped!)',
    sectionParams: {
      kind: 'pyramid', sides: 6, baseSize: 25, height: 70,
      baseAngleDeg: 0, cutHeight: 15, cutPlaneOffset: 0,
      cutAngleDeg: 45, distanceY: 28, cutPlaneMode: 'AIP', restingMode: 'base_on_hp',
    },
  },
  {
    id: 'pyq-m3-pent-face-iso',
    module: 'M3',
    lessonId: 'm3-sections',
    tag: 'EST110 · Reverse Cut',
    marks: '14 marks',
    difficulty: 'Exam',
    question:
      'A pentagonal pyramid (a = 30 mm, H = 65 mm) rests on one of its triangular faces on HP. An AIP passes through the resting base edge so the True Shape is an isosceles triangle of altitude 45 mm.',
    hints: [
      'First perform Stage-2 tilt so the resting triangular face lies completely flat on XY (z = 0).',
      'Anchor the cutting plane VT directly on the resting base edge on XY so the true base stays 30 mm wide.',
      'Solve the reverse inclination θ ≈ 33.7° so the slanted cut from the resting edge to the opposite slant edge has true length 45 mm!',
    ],
    expectedSummary: 'Face-resting · θ ≈ 33.7° · Isosceles Triangle 30 × 45 mm',
    sectionParams: {
      kind: 'pyramid', sides: 5, baseSize: 30, height: 65,
      baseAngleDeg: 0, cutHeight: 0, cutPlaneOffset: 0,
      cutAngleDeg: 33.7, distanceY: 28, cutPlaneMode: 'AIP',
      restingMode: 'resting_on_triangular_face', targetIsoscelesAltitude: 45,
    },
  },
  {
    id: 'pyq-m3-cone-avp',
    module: 'M3',
    lessonId: 'm3-sections',
    tag: 'GMEST103 · AVP Conic',
    marks: '14 marks',
    difficulty: 'Exam',
    question:
      'A cone of base diameter 50 mm and height 65 mm rests on HP. It is cut by an AVP inclined at 45° to VP, perpendicular to HP, passing at a perpendicular distance of 12 mm in front of the axis.',
    hints: [
      'In AVP mode, draw the cutting plane trace HT (Type H) in the TOP VIEW tangent to a circle of radius d = 12 mm around the axis o.',
      'Because the vertical plane is parallel to the cone axis and misses the apex (0 < |d| < R), the true conic section MUST be a HYPERBOLA.',
      'Hatch the Sectional FRONT VIEW (not Top View!). Base chord = 2·√(25² − 12²) = 43.86 mm; height = 65·(1 − 12/25) = 33.80 mm.',
    ],
    expectedSummary: 'Hyperbola · 43.86 mm chord × 33.80 mm height (hatch FV!)',
    sectionParams: {
      kind: 'cone', sides: 4, baseSize: 50, height: 65,
      baseAngleDeg: 0, cutHeight: 32.5, cutPlaneOffset: 12,
      cutAngleDeg: 45, distanceY: 28, cutPlaneMode: 'AVP', restingMode: 'base_on_hp',
    },
  },
  {
    id: 'pyq-m3-cone-dev',
    module: 'M3',
    lessonId: 'm3-dev',
    tag: 'EST110 · Radial Dev',
    marks: '12 marks',
    difficulty: 'Easy',
    question:
      'A cone of base diameter 50 mm and axis height 70 mm rests on HP. Draw the development of its lateral surface using 12 equal divisions when cut by an AIP at 40° bisecting the axis.',
    hints: [
      'Compute the true slant length first: L = √(R² + H²) = √(25² + 70²) = 74.33 mm.',
      'Calculate the exact sector angle: Φ = (R / L) × 360° = (25 / 74.33) × 360° = 121.1°.',
      'Divide both the base circle and the sector arc into 12 equal divisions, project true generator cut distances horizontally to the extreme generator, then transfer arcs onto the sector.',
    ],
    expectedSummary: 'Radial-Line · L = 74.33 mm · Sector Φ = 121.1° (12 divisions)',
    sectionParams: {
      kind: 'cone', sides: 4, baseSize: 50, height: 70,
      baseAngleDeg: 0, cutHeight: 35, cutPlaneOffset: 0,
      cutAngleDeg: 40, distanceY: 28, cutPlaneMode: 'AIP', restingMode: 'base_on_hp',
    },
  },

  // ── MODULE 4: Isometric Projection ──
  {
    id: 'pyq-m4-cone-iso',
    module: 'M4',
    lessonId: 'm4-iso',
    tag: 'EST110 · Iso Scale',
    marks: '10 marks',
    difficulty: 'Easy',
    question:
      'Draw the isometric projection of a cone of base diameter 50 mm and height 70 mm resting on its base on HP.',
    hints: [
      '"Isometric PROJECTION" (not View!) requires scaling every edge and height by √(2/3) ≈ 0.8165.',
      'Construct the enclosing isometric rhombus of side 50 × 0.8165 = 40.82 mm at 30° to the horizontal, then draw the ellipse via the 4-center method.',
      'Locate the apex vertically above the rhombus center at height 70 × 0.8165 = 57.15 mm and draw outer tangent generators.',
    ],
    expectedSummary: 'Scale ×0.8165 · Base 40.8 mm · Height 57.2 mm',
    isoParams: { shape: 'cone', useIsoScale: true, size: 50, height: 70 },
  },
  {
    id: 'pyq-m4-prism-sphere',
    module: 'M4',
    lessonId: 'm4-iso',
    tag: 'KTU Classic · Sphere Trap',
    marks: '14 marks',
    difficulty: 'Medium',
    question:
      'A sphere rests centrally on top of a square prism (base 44 mm, height 50 mm). Draw the isometric projection of the combined solid.',
    hints: [
      'Exam trap alert! Scale the PRISM edges & height by √(2/3) ≈ 0.8165.',
      'The SPHERE center sits at isometric height (H + R) × 0.8165 above the base plane — that distance IS foreshortened.',
      'When you draw the sphere circle with your compass, ALWAYS use its TRUE UNSCALED radius R (NEVER multiply radius by 0.8165!).',
    ],
    expectedSummary: 'Prism scaled ×0.8165 · Sphere circle drawn at TRUE radius R',
    isoParams: { shape: 'prism-sphere', useIsoScale: true, size: 44, height: 50 },
  },
];
