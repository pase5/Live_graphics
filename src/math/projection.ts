/**
 * Core 3D Engineering Graphics coordinate system & First-Angle Projection engine.
 *
 * World coordinate convention (Right-handed, Engineering Graphics standard):
 *   +X : along the XY reference line to the RIGHT
 *   +Y : in front of the VP (depth toward the observer in Front View)
 *   +Z : above the HP (height above the horizontal plane)
 *
 * Reference Planes:
 *   HP (Horizontal Plane) : z = 0
 *   VP (Vertical Plane)   : y = 0
 *   PP (Left Profile Plane, viewed from Left): x = +xPP (right of solid)
 *   XY Line               : y = 0, z = 0
 *
 * First-Angle Projection (BIS SP:46 / KTU GMEST103 standard):
 *   Observer looks along -Y for Front View (onto VP, y = 0):
 *     FV(x, y, z) -> (u = x, v = z)         [above XY when z > 0]
 *   Observer looks along -Z for Top View (onto HP, z = 0):
 *     TV(x, y, z) -> (u = x, v = -y)        [below XY when y > 0, after rotating HP 90° CW]
 *   Observer looks along +X from left for Left Side View (onto PP, x = xPP):
 *     SV(x, y, z) -> (u = xPP + y, v = z)   [right of VP, after rotating PP 90° outward]
 *
 * Note: In Three.js we use Y-up visually, so we map EG(x, y, z) -> Three(x, z, y).
 * That keeps +X right, +Z up (EG height), and +Y toward the viewer (EG depth in front of VP).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  u: number;
  v: number;
}

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const EPS = 1e-6;

export function degToRad(deg: number): number {
  return deg * DEG;
}

export function radToDeg(rad: number): number {
  return rad * RAD;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function len3(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function norm3(a: Vec3): Vec3 {
  const l = len3(a);
  if (l < EPS) return { x: 0, y: 0, z: 0 };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

export function dist3(a: Vec3, b: Vec3): number {
  return len3(sub3(a, b));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Rotate around EG Z-axis (vertical axis) by angleDeg (counter-clockwise in XY plane from above). */
export function rotateZ(p: Vec3, angleDeg: number): Vec3 {
  const r = degToRad(angleDeg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c, z: p.z };
}

/** Rotate around EG Y-axis (front-back axis) by angleDeg: tilts +Z axis toward +X. */
export function rotateY(p: Vec3, angleDeg: number): Vec3 {
  const r = degToRad(angleDeg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
}

/** Rotate around EG X-axis (left-right axis) by angleDeg. */
export function rotateX(p: Vec3, angleDeg: number): Vec3 {
  const r = degToRad(angleDeg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c };
}

/** Project a 3D EG point to First-Angle Front View (on VP, unfolded onto sheet). */
export function projectFV(p: Vec3): Vec2 {
  return { u: p.x, v: p.z };
}

/** Project a 3D EG point to First-Angle Top View (on HP, rotated 90° CW about XY). */
export function projectTV(p: Vec3): Vec2 {
  return { u: p.x, v: -p.y };
}

/** Project a 3D EG point to First-Angle Left Side View (on right PP, rotated 90° outward). */
export function projectLSV(p: Vec3, ppX = 60): Vec2 {
  return { u: ppX + p.y, v: p.z };
}

/** Convert EG (x, y, z) to Three.js (x, y_up, z_front). */
export function egToThree(p: Vec3): [number, number, number] {
  return [p.x, p.z, p.y];
}

/** Compute outward normal of a convex polygon face (ordered CCW from outside). */
export function faceNormal(verts: Vec3[]): Vec3 {
  if (verts.length < 3) return { x: 0, y: 0, z: 1 };
  // Newell's method for numerical stability across n-gons
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < verts.length; i++) {
    const c = verts[i];
    const n = verts[(i + 1) % verts.length];
    nx += (c.y - n.y) * (c.z + n.z);
    ny += (c.z - n.z) * (c.x + n.x);
    nz += (c.x - n.x) * (c.y + n.y);
  }
  return norm3({ x: nx, y: ny, z: nz });
}

export function centroid(verts: Vec3[]): Vec3 {
  if (verts.length === 0) return { x: 0, y: 0, z: 0 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const v of verts) {
    x += v.x;
    y += v.y;
    z += v.z;
  }
  const n = verts.length;
  return { x: x / n, y: y / n, z: z / n };
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function formatDeg(v: number): string {
  return `${round1(v)}°`;
}

export function formatMm(v: number): string {
  const r = round1(v);
  return Number.isInteger(r) ? `${r}` : `${r.toFixed(1)}`;
}

/** Determine engineering quadrant string for a point (y = in front of VP, z = above HP). */
export function getQuadrant(y: number, z: number): string {
  const nearY = Math.abs(y) < EPS;
  const nearZ = Math.abs(z) < EPS;
  if (nearY && nearZ) return 'On XY line';
  if (nearY && z > 0) return 'On VP, above HP';
  if (nearY && z < 0) return 'On VP, below HP';
  if (nearZ && y > 0) return 'On HP, in front of VP';
  if (nearZ && y < 0) return 'On HP, behind VP';
  if (y > 0 && z > 0) return '1st Quadrant';
  if (y < 0 && z > 0) return '2nd Quadrant';
  if (y < 0 && z < 0) return '3rd Quadrant';
  return '4th Quadrant';
}

export function describePointPosition(y: number, z: number): string {
  const parts: string[] = [];
  if (Math.abs(z) < EPS) parts.push('On HP');
  else if (z > 0) parts.push(`${formatMm(z)} mm above HP`);
  else parts.push(`${formatMm(Math.abs(z))} mm below HP`);

  if (Math.abs(y) < EPS) parts.push('on VP');
  else if (y > 0) parts.push(`${formatMm(y)} mm in front of VP`);
  else parts.push(`${formatMm(Math.abs(y))} mm behind VP`);

  return parts.join(', ');
}
