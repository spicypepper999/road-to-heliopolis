import { UNIT_BY_ID } from '../../data';
import type { RunState } from '../../types';

export type BivouacAction =
  | { type: 'REPAIR_VEHICLES' }
  | { type: 'REST_CREW' }
  | { type: 'UPGRADE_CARD'; cardInstanceId: string }
  | { type: 'REMOVE_CARD'; cardInstanceId: string };

export const BIVOUAC_HULL_RESTORE = 8;

/**
 * Resolves a safe Oasis / Bivouac rest node action:
 * - (A) REPAIR_VEHICLES: +8 Hull to every alive VEHICLE unit.
 * - (B) REST_CREW: +8 Hull to every alive INFANTRY / CREW unit.
 * - (C) UPGRADE_CARD or REMOVE_CARD from the persistent deck.
 */
export function applyBivouacAction(
  runState: RunState,
  action: BivouacAction,
): RunState {
  switch (action.type) {
    case 'REPAIR_VEHICLES':
      return {
        ...runState,
        phase: 'MAP_NAVIGATION',
        roster: runState.roster.map((unit) => {
          if (unit.current_hull <= 0) {
            return unit;
          }
          const isVehicle = UNIT_BY_ID.get(unit.unit_id)?.tags.includes('VEHICLE');
          if (!isVehicle) {
            return unit;
          }
          return {
            ...unit,
            current_hull: Math.min(
              unit.max_hull,
              unit.current_hull + BIVOUAC_HULL_RESTORE,
            ),
          };
        }),
      };

    case 'REST_CREW':
      return {
        ...runState,
        phase: 'MAP_NAVIGATION',
        roster: runState.roster.map((unit) => {
          if (unit.current_hull <= 0) {
            return unit;
          }
          const def = UNIT_BY_ID.get(unit.unit_id);
          const isCrew =
            def?.tags.includes('INFANTRY') || def?.tags.includes('CREW');
          if (!isCrew) {
            return unit;
          }
          return {
            ...unit,
            current_hull: Math.min(
              unit.max_hull,
              unit.current_hull + BIVOUAC_HULL_RESTORE,
            ),
          };
        }),
      };

    case 'UPGRADE_CARD': {
      const target = runState.deck.find(
        (c) => c.instance_id === action.cardInstanceId,
      );
      if (!target) {
        throw new Error(`Card not found in deck: ${action.cardInstanceId}`);
      }
      if (target.upgraded) {
        throw new Error(`Card is already upgraded: ${action.cardInstanceId}`);
      }
      return {
        ...runState,
        phase: 'MAP_NAVIGATION',
        deck: runState.deck.map((c) =>
          c.instance_id === action.cardInstanceId ? { ...c, upgraded: true } : c,
        ),
      };
    }

    case 'REMOVE_CARD': {
      const exists = runState.deck.some(
        (c) => c.instance_id === action.cardInstanceId,
      );
      if (!exists) {
        throw new Error(`Card not found in deck: ${action.cardInstanceId}`);
      }
      return {
        ...runState,
        phase: 'MAP_NAVIGATION',
        deck: runState.deck.filter(
          (c) => c.instance_id !== action.cardInstanceId,
        ),
      };
    }
  }
}
