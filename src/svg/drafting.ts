/**
 * Shared BIS SP:46 / ISO SVG Drafting primitives, markers, patterns, and dimension helpers.
 */

import type { Vec2 } from '../math/projection.ts';

export const DRAFT_COLORS = {
  paper: '#fcfcf9',
  gridMinor: '#ecebe4',
  gridMajor: '#deddd5',
  visible: '#181a1b',
  active: '#455b4e',
  hidden: '#525955',
  axis: '#946b3c',
  projector: '#787e7a',
  vp: '#2d5864',
  hp: '#4e6d5b',
  dim: '#8a6537',
  section: '#b54a45',
  hatch: '#587162',
  mistake: '#b54a45',
  textMuted: '#787e7a',
};

export interface SvgBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function createBounds(): SvgBounds {
  return { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
}

export function includePoint(b: SvgBounds, u: number, v: number): void {
  const sx = u;
  const sy = -v;
  if (sx < b.minX) b.minX = sx;
  if (sx > b.maxX) b.maxX = sx;
  if (sy < b.minY) b.minY = sy;
  if (sy > b.maxY) b.maxY = sy;
}

/** Convert EG 2D sheet coords (+v up) to SVG coords (+y down). */
export function sx(u: number): number {
  return Number(u.toFixed(2));
}

export function sy(v: number): number {
  return Number((-v).toFixed(2));
}

export function svgDefs(): string {
  return `<defs>
    <pattern id="grid-minor" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M 10 0 L 0 0 0 10" fill="none" stroke="${DRAFT_COLORS.gridMinor}" stroke-width="0.45"/>
    </pattern>
    <pattern id="grid-major" width="50" height="50" patternUnits="userSpaceOnUse">
      <rect width="50" height="50" fill="url(#grid-minor)"/>
      <path d="M 50 0 L 0 0 0 50" fill="none" stroke="${DRAFT_COLORS.gridMajor}" stroke-width="0.75"/>
    </pattern>
    <pattern id="section-hatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
      <line x1="0" y1="0" x2="0" y2="6" stroke="${DRAFT_COLORS.hatch}" stroke-width="0.85"/>
    </pattern>
    <pattern id="section-hatch-red" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
      <line x1="0" y1="0" x2="0" y2="6" stroke="${DRAFT_COLORS.mistake}" stroke-width="0.8"/>
    </pattern>
    <marker id="arrow-end" viewBox="0 0 10 6" refX="9" refY="3" markerWidth="6" markerHeight="4" orient="auto">
      <path d="M 0 0.6 L 9.5 3 L 0 5.4 z" fill="${DRAFT_COLORS.dim}"/>
    </marker>
    <marker id="arrow-start" viewBox="0 0 10 6" refX="1" refY="3" markerWidth="6" markerHeight="4" orient="auto">
      <path d="M 10 0.6 L 0.5 3 L 10 5.4 z" fill="${DRAFT_COLORS.dim}"/>
    </marker>
    <marker id="arrow-blue" viewBox="0 0 10 6" refX="9" refY="3" markerWidth="6" markerHeight="4" orient="auto">
      <path d="M 0 0.6 L 9.5 3 L 0 5.4 z" fill="${DRAFT_COLORS.active}"/>
    </marker>
    <marker id="arrow-cut" viewBox="0 0 10 8" refX="5" refY="4" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 4 L 0 7 z" fill="${DRAFT_COLORS.section}"/>
    </marker>
  </defs>`;
}

export function svgLine(
  p1: Vec2,
  p2: Vec2,
  stroke: string,
  width: number,
  dash = '',
  opacity = 1,
  extra = '',
): string {
  const dAttr = dash ? ` stroke-dasharray="${dash}"` : '';
  const oAttr = opacity < 1 ? ` opacity="${opacity}"` : '';
  return `<line x1="${sx(p1.u)}" y1="${sy(p1.v)}" x2="${sx(p2.u)}" y2="${sy(p2.v)}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"${dAttr}${oAttr} ${extra}/>`;
}

export function svgPoint(
  p: Vec2,
  label: string,
  color = DRAFT_COLORS.visible,
  dx = 4,
  dy = -4,
  r = 2.1,
  fontSize = 6.2,
): string {
  const lbl = label
    ? `<text x="${sx(p.u) + dx}" y="${sy(p.v) + dy}" font-family="JetBrains Mono, monospace" font-size="${fontSize}" font-weight="600" fill="${color}">${escapeXml(label)}</text>`
    : '';
  return `<circle cx="${sx(p.u)}" cy="${sy(p.v)}" r="${r}" fill="${color}"/>${lbl}`;
}

export function svgText(
  u: number,
  v: number,
  text: string,
  color = DRAFT_COLORS.visible,
  size = 6.2,
  weight = '500',
  anchor: 'start' | 'middle' | 'end' = 'middle',
  mono = false,
): string {
  const family = mono ? 'JetBrains Mono, monospace' : 'Inter, system-ui, sans-serif';
  return `<text x="${sx(u)}" y="${sy(v)}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" dominant-baseline="central">${escapeXml(text)}</text>`;
}

export function svgLinearDimension(
  p1: Vec2,
  p2: Vec2,
  offset: number,
  label: string,
  color = DRAFT_COLORS.dim,
): string {
  const dx = p2.u - p1.u;
  const dy = p2.v - p1.v;
  const len = Math.hypot(dx, dy);
  if (len < 1) return '';
  // Normal direction (+90° CCW in EG coords)
  const nx = -dy / len;
  const ny = dx / len;
  const sign = offset >= 0 ? 1 : -1;

  const d1: Vec2 = { u: p1.u + nx * offset, v: p1.v + ny * offset };
  const d2: Vec2 = { u: p2.u + nx * offset, v: p2.v + ny * offset };

  // Extension lines with small gap and 2mm overshoot
  const e1a: Vec2 = { u: p1.u + nx * sign * 1.8, v: p1.v + ny * sign * 1.8 };
  const e1b: Vec2 = { u: d1.u + nx * sign * 2.5, v: d1.v + ny * sign * 2.5 };
  const e2a: Vec2 = { u: p2.u + nx * sign * 1.8, v: p2.v + ny * sign * 1.8 };
  const e2b: Vec2 = { u: d2.u + nx * sign * 2.5, v: d2.v + ny * sign * 2.5 };

  const mid: Vec2 = { u: (d1.u + d2.u) / 2, v: (d1.v + d2.v) / 2 };
  const textPos: Vec2 = { u: mid.u + nx * sign * 4.5, v: mid.v + ny * sign * 4.5 };

  return [
    svgLine(e1a, e1b, color, 0.55, '', 0.8),
    svgLine(e2a, e2b, color, 0.55, '', 0.8),
    `<line x1="${sx(d1.u)}" y1="${sy(d1.v)}" x2="${sx(d2.u)}" y2="${sy(d2.v)}" stroke="${color}" stroke-width="0.7" marker-start="url(#arrow-start)" marker-end="url(#arrow-end)"/>`,
    `<rect x="${sx(textPos.u) - label.length * 2.1}" y="${sy(textPos.v) - 3.8}" width="${label.length * 4.2}" height="7.6" rx="1.2" fill="${DRAFT_COLORS.paper}" fill-opacity="0.9"/>`,
    svgText(textPos.u, textPos.v, label, color, 5.6, '600', 'middle', true),
  ].join('');
}

export function svgAngleArc(
  origin: Vec2,
  radius: number,
  startDeg: number,
  endDeg: number,
  label: string,
  color = DRAFT_COLORS.active,
): string {
  const a1 = (startDeg * Math.PI) / 180;
  const a2 = (endDeg * Math.PI) / 180;
  const x1 = origin.u + radius * Math.cos(a1);
  const y1 = origin.v + radius * Math.sin(a1);
  const x2 = origin.u + radius * Math.cos(a2);
  const y2 = origin.v + radius * Math.sin(a2);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg > startDeg ? 0 : 1; // inverted because SVG +y is down
  const midA = ((startDeg + endDeg) / 2) * (Math.PI / 180);
  const tx = origin.u + (radius + 6.5) * Math.cos(midA);
  const ty = origin.v + (radius + 6.5) * Math.sin(midA);

  return [
    `<path d="M ${sx(x1)} ${sy(y1)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} ${sweep} ${sx(x2)} ${sy(y2)}" fill="none" stroke="${color}" stroke-width="0.8"/>`,
    svgText(tx, ty, label, color, 5.4, '600', 'middle', true),
  ].join('');
}

export function wrapSvg(
  bounds: SvgBounds,
  body: string,
  showGrid: boolean,
  title: string,
  subtitle = '',
  padding = 22,
): string {
  const titleWidth = title ? title.length * 3.85 + 22 : 0;
  const subWidth = subtitle ? subtitle.length * 3.1 + 22 : 0;
  const minWForText = Math.max(120, titleWidth, subWidth);
  const w = Math.max(minWForText, bounds.maxX - bounds.minX + padding * 2);
  const x = bounds.minX - padding - Math.max(0, (w - (bounds.maxX - bounds.minX + padding * 2)) / 2);
  const y = bounds.minY - padding - (subtitle ? 12 : 4);
  const h = Math.max(95, bounds.maxY - bounds.minY + padding * 2 + (subtitle ? 16 : 6));

  const grid = showGrid
    ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="url(#grid-major)"/>`
    : `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${DRAFT_COLORS.paper}"/>`;

  const badge = title
    ? `<g class="svg-title-badge">
        <text x="${(x + 8).toFixed(1)}" y="${(y + 10).toFixed(1)}" font-family="Inter, system-ui, sans-serif" font-size="6.4" font-weight="700" fill="${DRAFT_COLORS.visible}" letter-spacing="0.03em">${escapeXml(title)}</text>
        ${subtitle ? `<text x="${(x + 8).toFixed(1)}" y="${(y + 18).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="5" fill="${DRAFT_COLORS.textMuted}">${escapeXml(subtitle)}</text>` : ''}
      </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" class="drafting-svg" role="img" aria-label="${escapeXml(title)}">
    ${svgDefs()}
    ${grid}
    ${body}
    ${badge}
  </svg>`;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
