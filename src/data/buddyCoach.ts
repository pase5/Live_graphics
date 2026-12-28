/**
 * Study Buddy Coach — Contextual tips, memory tricks & quick MCQs for GMEST103.
 * Pure TypeScript, zero backend/API keys, instant offline coaching.
 */

export interface BuddyQuizItem {
  q: string;
  options: string[];
  correct: number;
  explain: string;
}

export interface BuddyLessonContent {
  name: string;
  tips: string[];
  quiz: BuddyQuizItem[];
}

export const BUDDY_CONTENT: Record<string, BuddyLessonContent> = {
  'm1-points': {
    name: 'Points',
    tips: [
      'Quick memory hack: 1st (FV↑ TV↓), 2nd (both↑), 3rd (TV↑ FV↓), 4th (both↓).',
      'Always keep p′ and p on ONE exact vertical projector perpendicular to XY!',
      'Lowercase letters with prime (p′) = Front View on VP. Plain lowercase (p) = Top View on HP.',
      'Why does "in front of VP" go BELOW XY? Because HP hinges 90° clockwise downward in First-Angle!',
    ],
    quiz: [
      {
        q: 'In First-Angle Projection, where do the views of a 3rd Quadrant point sit?',
        options: ['FV above, TV below', 'TV above, FV below', 'Both above XY'],
        correct: 1,
        explain: 'Below HP puts FV below XY, and behind VP rotates HP UP so TV sits above XY!',
      },
      {
        q: 'In which two quadrants do FV and TV appear on the SAME side of XY?',
        options: ['1st & 3rd', '2nd & 4th', '1st & 2nd'],
        correct: 1,
        explain: 'In 2nd both sit above XY; in 4th both sit below XY!',
      },
    ],
  },
  'm1-lines': {
    name: 'Lines',
    tips: [
      'Never draw the apparent FV at true angle θ! True angle belongs to True Length (a′b₁′).',
      'Golden rule: θ + φ can NEVER exceed 90° for any straight line in 3D space.',
      'When both θ > 0 and φ > 0, apparent angles α and β are ALWAYS bigger than θ and φ.',
      'To find HT: extend FV to hit XY (h), then drop a vertical line to meet extended TV!',
    ],
    quiz: [
      {
        q: 'If a line is inclined at θ = 30° to HP and φ = 45° to VP, how does FVL compare to TL?',
        options: ['FVL is shorter than TL', 'FVL equals TL', 'FVL is longer than TL'],
        correct: 0,
        explain: 'Foreshortening always makes FVL ≤ TL (equality happens only when φ = 0°).',
      },
      {
        q: 'What is the maximum possible sum of true inclinations θ + φ?',
        options: ['60°', '90°', '180°'],
        correct: 1,
        explain: 'A line’s unit vector satisfies sin²θ + sin²φ ≤ 1, which means θ + φ ≤ 90°.',
      },
    ],
  },
  'm2-solids': {
    name: 'Solids',
    tips: [
      'Always start simple! Draw the true base shape resting flat on HP before tilting.',
      'Remember our tilt slider: Axis ∠HP (θ) = 90° − Tilt from vertical.',
      'Edges behind only back-facing surfaces MUST be dashed (hidden). Hidden vertices go in (brackets).',
      'On cylinders & cones, only draw the two outermost silhouette generators — skip internal mesh lines!',
    ],
    quiz: [
      {
        q: 'In First-Angle Projection, where is the Front View drawn relative to XY?',
        options: ['Below XY', 'Above XY', 'To the right of X₁Y₁'],
        correct: 1,
        explain: 'VP is above XY in First-Angle Projection, so Front View always sits above XY.',
      },
      {
        q: 'How are hidden edges drawn according to BIS SP:46?',
        options: ['Continuous thick', 'Short dashed thin', 'Chain thin dot-dash'],
        correct: 1,
        explain: 'Short dashed lines mark invisible edges behind front surfaces.',
      },
    ],
  },
  'm3-sections': {
    name: 'Sections',
    tips: [
      'The hatched Top View is NOT the True Shape — it is foreshortened by cos θ!',
      'Project True Shape onto an auxiliary line parallel to the cutting plane line VT.',
      'Draw section hatching lines thin, evenly spaced, at 45° to the base axis.',
      'Fun cone rule: when cut angle θ < generator angle, the true shape is a clean ellipse!',
    ],
    quiz: [
      {
        q: 'Which view shows the cutting plane perpendicular to VP as a single straight line VT?',
        options: ['Front View', 'Top View', 'True Shape'],
        correct: 0,
        explain: 'A plane perpendicular to VP appears edge-on as a single straight line (VT) in Front View.',
      },
      {
        q: 'What standard angle is used for section hatching lines?',
        options: ['30°', '45°', '60°'],
        correct: 1,
        explain: 'BIS recommends 45° thin continuous evenly spaced lines for hatching.',
      },
    ],
  },
  'm3-dev': {
    name: 'Development',
    tips: [
      'Prisms & cylinders → Parallel-line method (width = base perimeter, πD for cylinder).',
      'Pyramids & cones → Radial-line method using TRUE slant length L = √(R² + H²).',
      'Cone sector angle formula: θ = (R / L) × 360°.',
      'GMEST103 2024 scheme excludes through-hole development problems — focus on cut solids!',
    ],
    quiz: [
      {
        q: 'Which development method is used for a hexagonal prism?',
        options: ['Radial-line method', 'Parallel-line method', 'Triangulation method'],
        correct: 1,
        explain: 'All prisms and cylinders have parallel lateral edges, so they unroll via parallel-line method.',
      },
      {
        q: 'For a cone of base radius R and slant height L, the unrolled sector angle is:',
        options: ['(R / L) × 360°', '(L / R) × 360°', '(R / H) × 180°'],
        correct: 0,
        explain: 'Base circumference 2πR equals arc length L·θ, so θ = (R/L) × 360°.',
      },
    ],
  },
  'm4-iso': {
    name: 'Isometric',
    tips: [
      'Huge exam trap: spheres KEEP their TRUE radius R in Isometric Projection (never ×0.8165)!',
      'Isometric Projection uses ×0.8165 (√2/3); Isometric View uses true 1:1 lengths.',
      'Width & depth axes sit at 30° above the horizontal line; vertical heights stay 90°.',
      'Remember: GMEST103 dropped perspective from ESE — master Isometric + combos like Prism + Sphere!',
    ],
    quiz: [
      {
        q: 'What is the isometric scale factor used in Isometric Projection?',
        options: ['0.7071 (1/√2)', '0.8165 (√2/3)', '0.8660 (√3/2)'],
        correct: 1,
        explain: 'Isometric length / True length = cos 45° / cos 30° = √(2/3) ≈ 0.8165.',
      },
      {
        q: 'In Isometric Projection, what radius is drawn for a sphere of true radius 25 mm?',
        options: ['20.4 mm', '25 mm (true radius)', '21.7 mm'],
        correct: 1,
        explain: 'Spheres never foreshorten visually — keep radius R = 25 mm, center height = 25 × 0.8165 mm!',
      },
    ],
  },
};

export interface LiveBuddyState {
  lessonId: string;
  stage: string;
  solidTiltDeg: number;
  solidTurnDeg: number;
  pointY: number;
  pointZ: number;
  isoUseScale: boolean;
  isoShape: string;
  hasCustomQ: boolean;
}

export function getLiveBuddyTip(s: LiveBuddyState): string {
  if (s.hasCustomQ) {
    return 'Nice custom question! Switch to "2. Watch" to unfold the planes or "3. Draw" to copy it step by step.';
  }
  if (s.stage === 'watch') {
    return 'Drag the HP slider slowly — watch the Top View swing 90° down below XY right into the 2D sheet!';
  }
  if (s.stage === 'draw') {
    return 'Draw along in your sketchbook! Hit "Auto" if you want me to pace the construction steps for you.';
  }
  if (s.stage === 'try') {
    return 'Try tweaking the sliders to match the challenge first — tap "Hint" only if you get stuck!';
  }
  if (s.stage === 'check') {
    return 'Spot the red overlay? Checking common exam mistakes is the fastest way to save marks!';
  }

  if (s.lessonId === 'm1-points') {
    if (s.pointY < 0 && s.pointZ > 0) return '2nd Quadrant! Both FV and TV sit above XY — double-check labels so they don’t mix!';
    if (s.pointY > 0 && s.pointZ < 0) return '4th Quadrant! Both FV and TV sit below XY — neat little overlap trap in exams.';
    if (s.pointY < 0 && s.pointZ < 0) return '3rd Quadrant! TV sits above XY while FV sits below XY.';
  }
  if (s.lessonId === 'm2-solids' && s.solidTiltDeg > 5) {
    return `Axis is at ${90 - s.solidTiltDeg}° to HP — notice those dashed back edges? Those are the hidden edges examiners grade!`;
  }
  if (s.lessonId === 'm4-iso' && (s.isoShape === 'sphere' || s.isoShape === 'prism-sphere') && s.isoUseScale) {
    return 'Watch the sphere closely: its circle keeps TRUE radius R even while the prism shrinks by ×0.8165!';
  }

  const content = BUDDY_CONTENT[s.lessonId];
  return content?.tips[0] ?? 'Tap any lesson on the left and orbit the 3D shape to build spatial intuition!';
}
