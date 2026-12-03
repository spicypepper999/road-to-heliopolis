import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import type { CombatEvent } from '../../engine/combat';
import type { ActiveVfx, FloatingPopup, PlaybackSpeed } from './types';

const SPEED_STORAGE_KEY = 'rth_playback_speed_v1';

function loadPlaybackSpeed(): PlaybackSpeed {
  if (typeof window === 'undefined' || !window.localStorage) {
    return '1x';
  }
  const saved = window.localStorage.getItem(SPEED_STORAGE_KEY);
  if (saved === '1x' || saved === '2x' || saved === 'INSTANT') {
    return saved;
  }
  return '1x';
}

export function getEventDurationMs(
  event: CombatEvent,
  speed: PlaybackSpeed,
): number {
  if (speed === 'INSTANT') {
    return 0;
  }
  const mult = speed === '2x' ? 0.5 : 1;
  switch (event.type) {
    case 'ATTACK_FIRED':
      return Math.round((event.isFlanking ? 340 : 260) * mult);
    case 'DAMAGE_RESOLVED':
      return Math.round(240 * mult);
    case 'CARGO_LOST':
    case 'UNIT_DESTROYED':
      return Math.round(300 * mult);
    case 'UNIT_MOVED':
    case 'UNITS_SWAPPED':
      return Math.round(200 * mult);
    case 'STATUS_APPLIED':
    case 'SHIELD_GAINED':
    case 'UNIT_HEALED':
      return Math.round(180 * mult);
    case 'TURN_STARTED':
      return Math.round(140 * mult);
    default:
      return Math.round(80 * mult);
  }
}

export interface CombatPlaybackController {
  isPlaying: boolean;
  speed: PlaybackSpeed;
  setSpeed: (next: PlaybackSpeed) => void;
  activeVfx: ActiveVfx[];
  popups: FloatingPopup[];
  hitUnitIds: string[];
  enqueueEvents: (events: readonly CombatEvent[], batchId: number) => void;
  clear: () => void;
}

export function useCombatPlayback(): CombatPlaybackController {
  const [speed, setSpeedState] = useState<PlaybackSpeed>(loadPlaybackSpeed);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeVfx, setActiveVfx] = useState<ActiveVfx[]>([]);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [hitUnitIds, setHitUnitIds] = useState<string[]>([]);

  const speedRef = useRef<PlaybackSpeed>(speed);
  const timersRef = useRef<number[]>([]);
  const serialRef = useRef(1);
  const lastBatchRef = useRef(0);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const clear = useCallback(() => {
    clearTimers();
    setIsPlaying(false);
    setActiveVfx([]);
    setPopups([]);
    setHitUnitIds([]);
  }, [clearTimers]);

  useEffect(() => clear, [clear]);

  const setSpeed = useCallback((next: PlaybackSpeed) => {
    setSpeedState(next);
    speedRef.current = next;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(SPEED_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const triggerEventVisuals = useCallback(
    (event: CombatEvent, currentSpeed: PlaybackSpeed) => {
      soundManager.playForCombatEvent(event);
      const id = `fx_${serialRef.current++}`;
      const fxLifetime = currentSpeed === '2x' ? 420 : 720;

      if (event.type === 'ATTACK_FIRED') {
        const kind = event.isFlanking
          ? 'flank_arc'
          : event.targeting === 'INDIRECT_AOE_CROSS'
            ? 'aoe_cross'
            : event.targeting === 'INDIRECT_ANY'
              ? 'mortar_arc'
              : 'tracer';
        const vfx: ActiveVfx = {
          id,
          kind,
          attackerSide: event.attackerSide,
          from: event.from,
          to: event.to,
          aoeTiles: event.aoeTiles,
        };
        setActiveVfx((prev) => [...prev, vfx]);
        const t = window.setTimeout(() => {
          setActiveVfx((prev) => prev.filter((item) => item.id !== id));
        }, fxLifetime);
        timersRef.current.push(t);
      } else if (event.type === 'DAMAGE_RESOLVED') {
        const newPopups: FloatingPopup[] = [];
        if (event.hullDamage > 0) {
          newPopups.push({
            id: `${id}_hull`,
            side: event.targetSide,
            coord: event.coord,
            text: `-${event.hullDamage} HEALTH`,
            tone: 'hull',
          });
        }
        if (event.shieldAbsorbed > 0) {
          newPopups.push({
            id: `${id}_shd`,
            side: event.targetSide,
            coord: event.coord,
            text: `SHD -${event.shieldAbsorbed}`,
            tone: 'shield',
          });
        }
        if (
          event.hullDamage === 0 &&
          event.shieldAbsorbed === 0 &&
          event.armorBlocked > 0
        ) {
          newPopups.push({
            id: `${id}_arm`,
            side: event.targetSide,
            coord: event.coord,
            text: `BLOCKED (${event.armorBlocked} ARM)`,
            tone: 'armor',
          });
        }

        if (newPopups.length > 0) {
          const popupIds = new Set(newPopups.map((p) => p.id));
          setPopups((prev) => [...prev, ...newPopups]);
          const t = window.setTimeout(() => {
            setPopups((prev) => prev.filter((p) => !popupIds.has(p.id)));
          }, fxLifetime + 240);
          timersRef.current.push(t);
        }

        if (event.hullDamage > 0 || event.shieldAbsorbed > 0) {
          const targetId = event.targetInstanceId;
          setHitUnitIds((prev) =>
            prev.includes(targetId) ? prev : [...prev, targetId],
          );
          const tHit = window.setTimeout(() => {
            setHitUnitIds((prev) => prev.filter((u) => u !== targetId));
          }, 340);
          timersRef.current.push(tHit);
        }
      } else if (event.type === 'CARGO_LOST') {
        const popup: FloatingPopup = {
          id,
          side: 'PLAYER',
          coord: event.coord,
          text: `-${event.amount} CARGO!`,
          tone: 'cargo',
        };
        setPopups((prev) => [...prev, popup]);
        const t = window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.id !== id));
        }, fxLifetime + 320);
        timersRef.current.push(t);
      } else if (event.type === 'STATUS_APPLIED') {
        const popup: FloatingPopup = {
          id,
          side: event.targetSide,
          coord: event.coord,
          text: `+${event.statusId}`,
          tone: 'status',
        };
        setPopups((prev) => [...prev, popup]);
        const t = window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.id !== id));
        }, fxLifetime + 180);
        timersRef.current.push(t);
      } else if (event.type === 'SHIELD_GAINED') {
        const popup: FloatingPopup = {
          id,
          side: event.targetSide,
          coord: event.coord,
          text: `+${event.amount} SHD`,
          tone: 'shield',
        };
        setPopups((prev) => [...prev, popup]);
        const t = window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.id !== id));
        }, fxLifetime + 180);
        timersRef.current.push(t);
      } else if (event.type === 'UNIT_DESTROYED') {
        const popup: FloatingPopup = {
          id,
          side: event.targetSide,
          coord: event.coord,
          text: 'DESTROYED',
          tone: 'destroyed',
        };
        setPopups((prev) => [...prev, popup]);
        const t = window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.id !== id));
        }, fxLifetime + 360);
        timersRef.current.push(t);
      }
    },
    [],
  );

  const enqueueEvents = useCallback(
    (events: readonly CombatEvent[], batchId: number) => {
      if (batchId === lastBatchRef.current || events.length === 0) {
        return;
      }
      lastBatchRef.current = batchId;

      const currentSpeed = speedRef.current;
      if (currentSpeed === 'INSTANT') {
        for (const ev of events) {
          soundManager.playForCombatEvent(ev);
        }
        return;
      }

      setIsPlaying(true);
      let elapsed = 0;
      for (const ev of events) {
        const delay = elapsed;
        const t = window.setTimeout(() => {
          triggerEventVisuals(ev, speedRef.current);
        }, delay);
        timersRef.current.push(t);
        elapsed += getEventDurationMs(ev, currentSpeed);
      }

      const endTimer = window.setTimeout(() => {
        setIsPlaying(false);
      }, elapsed + 60);
      timersRef.current.push(endTimer);
    },
    [triggerEventVisuals],
  );

  return useMemo(
    () => ({
      isPlaying,
      speed,
      setSpeed,
      activeVfx,
      popups,
      hitUnitIds,
      enqueueEvents,
      clear,
    }),
    [
      isPlaying,
      speed,
      setSpeed,
      activeVfx,
      popups,
      hitUnitIds,
      enqueueEvents,
      clear,
    ],
  );
}
