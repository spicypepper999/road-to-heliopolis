import { useEffect, useRef, useState } from 'react';
import {
  getEnemyUnitAt,
  getPlayerUnitAt,
  hasSmokeOnTile,
  type CombatState,
} from '../engine/combat';
import {
  BattlefieldStage,
  computeBattlefieldLayout,
  type BattlefieldLayout,
  type StageInteractionState,
} from '../renderer';
import type { LaneIndex, RowIndex } from '../types';
import type { PlaybackSpeed } from './playback/types';
import { StatusBadge } from './StatusBadge';

interface BattlefieldCanvasProps {
  combat: CombatState;
  combatEventBatchId: number;
  playbackSpeed: PlaybackSpeed;
  interaction: StageInteractionState;
  onPlayerTileClick: (lane: LaneIndex, row: RowIndex) => void;
  onEnemyTileClick: (lane: LaneIndex, row: RowIndex) => void;
  onPlaybackChange: (isPlaying: boolean) => void;
}

/**
 * Thin React wrapper mounting the PixiJS v8 WebGL BattlefieldStage,
 * plus a pointer-pass-through DOM StatusBadge tooltip layer so status tooltips
 * remain rich HTML popovers without blocking WebGL tile clicks.
 */
export function BattlefieldCanvas({
  combat,
  combatEventBatchId,
  playbackSpeed,
  interaction,
  onPlayerTileClick,
  onEnemyTileClick,
  onPlaybackChange,
}: BattlefieldCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<BattlefieldStage | null>(null);
  const lastBatchRef = useRef<number>(0);

  const callbacksRef = useRef({
    onPlayerTileClick,
    onEnemyTileClick,
    onPlaybackChange,
  });
  callbacksRef.current = {
    onPlayerTileClick,
    onEnemyTileClick,
    onPlaybackChange,
  };

  const [layout, setLayout] = useState<BattlefieldLayout>(() =>
    computeBattlefieldLayout(900, 560),
  );

  // Mount / unmount PixiJS v8 stage safely under React 19 StrictMode
  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }

    const stage = new BattlefieldStage({
      onPlayerTileClick: (lane, row) =>
        callbacksRef.current.onPlayerTileClick(lane, row),
      onEnemyTileClick: (lane, row) =>
        callbacksRef.current.onEnemyTileClick(lane, row),
      onPlaybackChange: (playing) =>
        callbacksRef.current.onPlaybackChange(playing),
    });
    stageRef.current = stage;

    void stage.mount(host).then(() => {
      if (stageRef.current === stage) {
        setLayout(stage.getLayout());
      }
    });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        setLayout(computeBattlefieldLayout(width, height));
      }
    });
    resizeObserver.observe(host);

    return () => {
      resizeObserver.disconnect();
      stage.destroy();
      if (stageRef.current === stage) {
        stageRef.current = null;
      }
    };
  }, []);

  // Sync combat & interaction state to PixiJS stage
  useEffect(() => {
    stageRef.current?.syncState(combat, interaction);
  }, [combat, interaction]);

  // Play deterministic CombatEvent[] batches on the WebGL stage
  useEffect(() => {
    if (
      combatEventBatchId > 0 &&
      combatEventBatchId !== lastBatchRef.current &&
      combat.last_events.length > 0
    ) {
      lastBatchRef.current = combatEventBatchId;
      stageRef.current?.playEvents(combat.last_events, playbackSpeed);
    }
  }, [combat.last_events, combatEventBatchId, playbackSpeed]);

  return (
    <div
      data-testid="battlefield-canvas-wrapper"
      className="relative h-[540px] w-full overflow-hidden rounded-lg border border-amber-900/60 bg-stone-950 shadow-2xl"
    >
      {/* Dedicated PixiJS v8 WebGL Canvas Host */}
      <div ref={hostRef} className="h-full w-full" />

      {/* Pointer-pass-through DOM StatusBadge Tooltip Overlay */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        aria-label="Status Effect Tooltips"
      >
        {layout.tiles.map((tile) => {
          const unit =
            tile.side === 'PLAYER'
              ? getPlayerUnitAt(combat, tile.lane, tile.row)
              : getEnemyUnitAt(combat, tile.lane, tile.row);
          const smoked = hasSmokeOnTile(combat, tile.side, tile.lane, tile.row);
          const statuses = unit?.status_effects ?? [];
          const hasShield = unit !== null && unit.shield > 0;

          if (!smoked && statuses.length === 0 && !hasShield) {
            return null;
          }

          return (
            <div
              key={`${tile.side}-${tile.lane}-${tile.row}`}
              style={{
                left: tile.x + 8,
                top: tile.y + tile.height - 42,
              }}
              className="pointer-events-none absolute flex flex-wrap gap-1"
            >
              {hasShield && unit && (
                <span className="pointer-events-auto">
                  <StatusBadge
                    statusId="SHIELD"
                    value={unit.shield}
                    labelOverride={`SHD ${unit.shield}`}
                  />
                </span>
              )}
              {smoked && (
                <span className="pointer-events-auto">
                  <StatusBadge statusId="SMOKE" />
                </span>
              )}
              {statuses.map((st) => (
                <span key={st.id} className="pointer-events-auto">
                  <StatusBadge statusId={st.id} value={st.stacks} />
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
