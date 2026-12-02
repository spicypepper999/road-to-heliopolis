import type { GridSide, RelativeTileCoordinate } from '../types';

export type TargetingArcStyle = 'direct' | 'indirect' | 'flank' | 'move';

export interface TargetingPreviewState {
  originSide: GridSide;
  originCoord: RelativeTileCoordinate;
  targetSide?: GridSide;
  targetCoord?: RelativeTileCoordinate;
  pointer?: { x: number; y: number } | null;
  arcStyle: TargetingArcStyle;
}

interface Point {
  x: number;
  y: number;
}

function quadPoint(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function quadTangentAngle(p0: Point, p1: Point, p2: Point, t: number): number {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

interface TargetingArrowProps {
  start: Point;
  end: Point;
  arcStyle: TargetingArcStyle;
}

/**
 * Renders the signature diesel-punk segmented chevron targeting arrow curving
 * from the active firing/source unit on the battlefield to the hovered target
 * or cursor.
 */
export function TargetingArrow({ start, end, arcStyle }: TargetingArrowProps) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 16) {
    return null;
  }

  const lift =
    arcStyle === 'indirect'
      ? Math.max(95, dist * 0.36)
      : arcStyle === 'flank'
        ? Math.max(70, dist * 0.28)
        : arcStyle === 'move'
          ? Math.max(36, dist * 0.18)
          : Math.max(48, dist * 0.22);

  const ctrl: Point = {
    x: (start.x + end.x) / 2,
    y: Math.min(start.y, end.y) - lift,
  };

  const palette =
    arcStyle === 'move'
      ? { fill: '#f59e0b', stroke: '#451a03', glow: 'rgba(245,158,11,0.55)' }
      : arcStyle === 'indirect'
        ? { fill: '#ea580c', stroke: '#431407', glow: 'rgba(234,88,12,0.6)' }
        : arcStyle === 'flank'
          ? { fill: '#e11d48', stroke: '#4c0519', glow: 'rgba(244,63,94,0.65)' }
          : { fill: '#c82828', stroke: '#2b0909', glow: 'rgba(200,40,40,0.6)' };

  const segmentCount = Math.max(6, Math.min(15, Math.round(dist / 36)));
  const segments: { pt: Point; angle: number; scale: number }[] = [];

  for (let i = 1; i < segmentCount; i++) {
    const t = i / segmentCount;
    const pt = quadPoint(start, ctrl, end, t);
    const angle = quadTangentAngle(start, ctrl, end, t);
    const scale = 0.72 + t * 0.42;
    segments.push({ pt, angle, scale });
  }

  const tipAngle = quadTangentAngle(start, ctrl, end, 0.98);

  return (
    <g
      data-testid="unit-targeting-arrow"
      style={{ filter: `drop-shadow(0 3px 6px ${palette.glow})` }}
    >
      {/* Origin firing anchor ring on the source unit */}
      <circle
        cx={start.x}
        cy={start.y}
        r={9}
        fill={palette.fill}
        fillOpacity={0.28}
        stroke={palette.fill}
        strokeWidth={2}
      />
      <circle cx={start.x} cy={start.y} r={3.5} fill="#fef3c7" />

      {/* Segmented chevron plates along the Bezier curve */}
      {segments.map((seg, idx) => (
        <polygon
          key={idx}
          points="-9,-7 4,-7 10,0 4,7 -9,7 -4,0"
          fill={palette.fill}
          stroke={palette.stroke}
          strokeWidth={1.6}
          strokeLinejoin="round"
          transform={`translate(${seg.pt.x.toFixed(1)}, ${seg.pt.y.toFixed(1)}) rotate(${seg.angle.toFixed(1)}) scale(${seg.scale.toFixed(2)})`}
        />
      ))}

      {/* Heavy riveted arrowhead at the destination */}
      <polygon
        points="-12,-14 16,0 -12,14 -6,0"
        fill={palette.fill}
        stroke={palette.stroke}
        strokeWidth={2}
        strokeLinejoin="round"
        transform={`translate(${end.x.toFixed(1)}, ${end.y.toFixed(1)}) rotate(${tipAngle.toFixed(1)})`}
      />
    </g>
  );
}
