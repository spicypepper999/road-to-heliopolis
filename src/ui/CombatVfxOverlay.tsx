import { AnimatePresence, motion } from 'framer-motion';
import type { RefObject } from 'react';
import type { GridSide, RelativeTileCoordinate } from '../types';
import type { ActiveVfx, FloatingPopup, PopupTone } from './playback/types';
import { TargetingArrow, type TargetingPreviewState } from './TargetingArrow';

interface CombatVfxOverlayProps {
  containerRef: RefObject<HTMLElement | null>;
  activeVfx: ActiveVfx[];
  popups: FloatingPopup[];
  targetingPreview?: TargetingPreviewState | null;
}

interface Point {
  x: number;
  y: number;
}

function getTileCenter(
  container: HTMLElement | null,
  side: GridSide,
  coord: RelativeTileCoordinate,
): Point | null {
  if (!container) {
    return null;
  }
  const testId =
    side === 'PLAYER'
      ? `player-tile-${coord.lane}-${coord.row}`
      : `enemy-tile-${coord.lane}-${coord.row}`;
  const el = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (!el) {
    return null;
  }
  const cRect = container.getBoundingClientRect();
  const tRect = el.getBoundingClientRect();
  return {
    x: tRect.left - cRect.left + tRect.width / 2,
    y: tRect.top - cRect.top + tRect.height * 0.48,
  };
}

const POPUP_TONE_CLASSES: Record<PopupTone, string> = {
  hull: 'bg-red-950/95 border-red-500 text-red-100',
  shield: 'bg-sky-950/95 border-sky-400 text-sky-100',
  armor: 'bg-stone-900/95 border-stone-400 text-stone-100',
  status: 'bg-purple-950/95 border-purple-400 text-purple-100',
  cargo: 'bg-amber-950/95 border-amber-400 text-amber-100',
  heal: 'bg-emerald-950/95 border-emerald-400 text-emerald-100',
  destroyed: 'bg-rose-950/95 border-rose-400 text-rose-50',
};

export function CombatVfxOverlay({
  containerRef,
  activeVfx,
  popups,
  targetingPreview = null,
}: CombatVfxOverlayProps) {
  const container = containerRef.current;

  let arrowStart: Point | null = null;
  let arrowEnd: Point | null = null;
  if (targetingPreview) {
    arrowStart = getTileCenter(
      container,
      targetingPreview.originSide,
      targetingPreview.originCoord,
    );
    if (targetingPreview.targetSide && targetingPreview.targetCoord) {
      arrowEnd = getTileCenter(
        container,
        targetingPreview.targetSide,
        targetingPreview.targetCoord,
      );
    } else if (targetingPreview.pointer) {
      arrowEnd = targetingPreview.pointer;
    }
  }

  return (
    <div
      data-testid="combat-vfx-overlay"
      className="pointer-events-none absolute inset-0 z-30 overflow-visible"
      aria-hidden="true"
    >
      {/* SVG Targeting Arrow, Tracers, Flank Arcs, Mortar Parabolas & AoE Blast Rings */}
      <svg className="h-full w-full overflow-visible">
        <defs>
          <filter id="vfx-glow">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Live Unit-Origin Targeting Arrow */}
        {targetingPreview && arrowStart && arrowEnd && (
          <TargetingArrow
            start={arrowStart}
            end={arrowEnd}
            arcStyle={targetingPreview.arcStyle}
          />
        )}

        {activeVfx.map((fx) => {
          const targetSide: GridSide =
            fx.attackerSide === 'PLAYER' ? 'ENEMY' : 'PLAYER';
          const start = getTileCenter(container, fx.attackerSide, fx.from);
          const end = getTileCenter(container, targetSide, fx.to);
          if (!start || !end) {
            return null;
          }

          if (fx.kind === 'tracer') {
            const color = fx.attackerSide === 'PLAYER' ? '#fbbf24' : '#fb7185';
            return (
              <g key={fx.id} filter="url(#vfx-glow)">
                <motion.line
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke={color}
                  strokeWidth={4}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: [1, 1, 0] }}
                  transition={{ duration: 0.32, ease: 'easeOut' }}
                />
                <motion.circle
                  cx={end.x}
                  cy={end.y}
                  r={12}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.8}
                  initial={{ scale: 0.2, opacity: 1 }}
                  animate={{ scale: 1.9, opacity: 0 }}
                  transition={{ duration: 0.35 }}
                />
              </g>
            );
          }

          if (fx.kind === 'flank_arc') {
            const ctrlX = (start.x + end.x) / 2;
            const ctrlY =
              start.y <= end.y
                ? Math.min(start.y, end.y) - 60
                : Math.max(start.y, end.y) + 60;
            const d = `M ${start.x} ${start.y} Q ${ctrlX} ${ctrlY} ${end.x} ${end.y}`;
            return (
              <g key={fx.id} filter="url(#vfx-glow)">
                <motion.path
                  d={d}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={3.8}
                  strokeDasharray="8 5"
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: [1, 1, 0] }}
                  transition={{ duration: 0.45, ease: 'easeInOut' }}
                />
                <motion.circle
                  cx={end.x}
                  cy={end.y}
                  r={15}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={2.5}
                  initial={{ scale: 0.3, opacity: 1 }}
                  animate={{ scale: 2, opacity: 0 }}
                  transition={{ duration: 0.42 }}
                />
              </g>
            );
          }

          const midX = (start.x + end.x) / 2;
          const midY = Math.min(start.y, end.y) - 96;
          const d = `M ${start.x} ${start.y} Q ${midX} ${midY} ${end.x} ${end.y}`;
          const blastPoints =
            fx.kind === 'aoe_cross' && fx.aoeTiles
              ? fx.aoeTiles
                  .map((tile) => getTileCenter(container, targetSide, tile))
                  .filter((p): p is Point => p !== null)
              : [end];

          return (
            <g key={fx.id} filter="url(#vfx-glow)">
              <motion.path
                d={d}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={3.2}
                strokeDasharray="6 4"
                initial={{ pathLength: 0, opacity: 1 }}
                animate={{ pathLength: 1, opacity: [1, 0.9, 0] }}
                transition={{ duration: 0.42, ease: 'easeInOut' }}
              />
              {blastPoints.map((pt, idx) => (
                <motion.circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={20}
                  fill="rgba(249, 115, 22, 0.25)"
                  stroke="#fb923c"
                  strokeWidth={2.5}
                  initial={{ scale: 0.2, opacity: 1 }}
                  animate={{ scale: 2.1, opacity: 0 }}
                  transition={{ duration: 0.45 }}
                />
              ))}
            </g>
          );
        })}
      </svg>

      {/* Floating Combat Popups */}
      <AnimatePresence>
        {popups.map((popup) => {
          const pt = getTileCenter(container, popup.side, popup.coord);
          if (!pt) {
            return null;
          }
          return (
            <motion.div
              key={popup.id}
              data-testid={`vfx-popup-${popup.tone}`}
              initial={{ opacity: 0, y: 6, scale: 0.85 }}
              animate={{ opacity: 1, y: -32, scale: 1 }}
              exit={{ opacity: 0, y: -52, scale: 0.9 }}
              transition={{ duration: 0.48, ease: 'easeOut' }}
              style={{ left: pt.x, top: pt.y }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-xs font-bold shadow-lg ${POPUP_TONE_CLASSES[popup.tone]}`}
            >
              {popup.text}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
