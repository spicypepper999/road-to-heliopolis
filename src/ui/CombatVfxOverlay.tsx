import { AnimatePresence, motion } from 'framer-motion';
import type { RefObject } from 'react';
import type { GridSide, RelativeTileCoordinate } from '../types';
import type { ActiveVfx, FloatingPopup, PopupTone } from './playback/types';

interface CombatVfxOverlayProps {
  containerRef: RefObject<HTMLElement | null>;
  activeVfx: ActiveVfx[];
  popups: FloatingPopup[];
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
    y: tRect.top - cRect.top + tRect.height / 2,
  };
}

const POPUP_TONE_CLASSES: Record<PopupTone, string> = {
  hull: 'bg-red-950/95 border-red-500 text-red-200',
  shield: 'bg-sky-950/95 border-sky-400 text-sky-200',
  armor: 'bg-stone-900/95 border-stone-400 text-stone-200',
  status: 'bg-purple-950/95 border-purple-400 text-purple-200',
  cargo: 'bg-amber-950/95 border-amber-400 text-amber-200',
  heal: 'bg-emerald-950/95 border-emerald-400 text-emerald-200',
  destroyed: 'bg-rose-950/95 border-rose-400 text-rose-100',
};

export function CombatVfxOverlay({
  containerRef,
  activeVfx,
  popups,
}: CombatVfxOverlayProps) {
  const container = containerRef.current;

  return (
    <div
      data-testid="combat-vfx-overlay"
      className="pointer-events-none absolute inset-0 z-30 overflow-visible"
      aria-hidden="true"
    >
      {/* SVG Tracers, Flank Arcs, Mortar Parabolas & AoE Blast Rings */}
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
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: [1, 1, 0] }}
                  transition={{ duration: 0.32, ease: 'easeOut' }}
                />
                <motion.circle
                  cx={end.x}
                  cy={end.y}
                  r={10}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.5}
                  initial={{ scale: 0.2, opacity: 1 }}
                  animate={{ scale: 1.8, opacity: 0 }}
                  transition={{ duration: 0.35 }}
                />
              </g>
            );
          }

          if (fx.kind === 'flank_arc') {
            // Sweeping Enfilade Flank Shot arc curving horizontally around ROW_FRONT into ROW_REAR
            const ctrlX =
              start.x < end.x
                ? Math.min(start.x, end.x) - 55
                : Math.max(start.x, end.x) + 55;
            const ctrlY = (start.y + end.y) / 2;
            const d = `M ${start.x} ${start.y} Q ${ctrlX} ${ctrlY} ${end.x} ${end.y}`;
            return (
              <g key={fx.id} filter="url(#vfx-glow)">
                <motion.path
                  d={d}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={3.5}
                  strokeDasharray="8 5"
                  initial={{ pathLength: 0, opacity: 1 }}
                  animate={{ pathLength: 1, opacity: [1, 1, 0] }}
                  transition={{ duration: 0.45, ease: 'easeInOut' }}
                />
                <motion.circle
                  cx={end.x}
                  cy={end.y}
                  r={14}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={2.5}
                  initial={{ scale: 0.3, opacity: 1 }}
                  animate={{ scale: 1.9, opacity: 0 }}
                  transition={{ duration: 0.42 }}
                />
              </g>
            );
          }

          // Parabolic mortar trajectory + optional cross AoE blast rings
          const midX = (start.x + end.x) / 2;
          const midY = Math.min(start.y, end.y) - 90;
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
                strokeWidth={3}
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
                  r={18}
                  fill="rgba(249, 115, 22, 0.22)"
                  stroke="#fb923c"
                  strokeWidth={2.5}
                  initial={{ scale: 0.2, opacity: 0.9 }}
                  animate={{ scale: 1.7, opacity: 0 }}
                  transition={{ duration: 0.45, delay: 0.14 }}
                />
              ))}
            </g>
          );
        })}
      </svg>

      {/* Floating Damage / Shield / Armor / Cargo / Status Popups */}
      <AnimatePresence>
        {popups.map((popup, idx) => {
          const pt = getTileCenter(container, popup.side, popup.coord);
          if (!pt) {
            return null;
          }
          return (
            <motion.div
              key={popup.id}
              data-testid={`floating-popup-${popup.tone}`}
              initial={{ opacity: 0, y: 6, scale: 0.85 }}
              animate={{ opacity: 1, y: -26 - (idx % 3) * 14, scale: 1 }}
              exit={{ opacity: 0, y: -48 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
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
