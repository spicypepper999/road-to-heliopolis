import { ENCOUNTERS, EVENTS } from '../../data';
import type { RunState } from '../../types';
import type { Rng } from '../combat/rng';
import {
  SECTOR_CONFIGS,
  TERRAIN_CONFIGS,
  type MapEdge,
  type MapNode,
  type NodeEntryResolution,
} from './types';

/**
 * Computes Bounty Hunter ambush probability on NODE_UNKNOWN:
 * Base = bounty * 15%, modified by incoming edge terrain (DEEP_DUNES -10%, RAIDER_PASS +15%),
 * clamped to [0, 1]. Returns 0 if bounty <= 0.
 */
export function calculateBountyAmbushChance(
  bounty: number,
  incomingEdge?: MapEdge,
): number {
  if (bounty <= 0) {
    return 0;
  }
  const baseChance = bounty * 0.15;
  const terrainDelta = incomingEdge
    ? TERRAIN_CONFIGS[incomingEdge.terrain].ambush_delta
    : 0;
  return Math.max(0, Math.min(1, baseChance + terrainDelta));
}

/**
 * Resolves entering a map node:
 * - NODE_UNKNOWN: checks Bounty Hunter Ambush override first; otherwise picks a non-repeating sector event.
 * - NODE_SKIRMISH / NODE_ELITE / NODE_BOSS: picks a matching encounter for the sector.
 * - NODE_SETTLEMENT / NODE_BIVOUAC: routes to settlement or bivouac phase.
 */
export function resolveNodeEntry(
  runState: RunState,
  node: MapNode,
  rng: Rng,
  options: {
    incomingEdge?: MapEdge;
    visitedEventIds?: readonly string[];
    lastEncounterId?: string | null;
  } = {},
): NodeEntryResolution {
  const { incomingEdge, visitedEventIds = [], lastEncounterId = null } = options;

  switch (node.type) {
    case 'NODE_SETTLEMENT':
      return {
        node_id: node.id,
        node_type: node.type,
        next_phase: 'SETTLEMENT_STATE',
        bounty_ambush_triggered: false,
        bounty_ambush_chance: 0,
      };

    case 'NODE_BIVOUAC':
      return {
        node_id: node.id,
        node_type: node.type,
        next_phase: 'BIVOUAC_STATE',
        bounty_ambush_triggered: false,
        bounty_ambush_chance: 0,
      };

    case 'NODE_BOSS':
      return {
        node_id: node.id,
        node_type: node.type,
        next_phase: 'COMBAT_STATE',
        encounter_id: SECTOR_CONFIGS[runState.sector].boss_encounter_id,
        bounty_ambush_triggered: false,
        bounty_ambush_chance: 0,
      };

    case 'NODE_SKIRMISH': {
      // Bounty Hunter ambush check on RAIDER_PASS approaches when bounty > 0
      if (incomingEdge?.terrain === 'RAIDER_PASS' && runState.resources.bounty > 0) {
        const ambushChance = calculateBountyAmbushChance(
          runState.resources.bounty,
          incomingEdge,
        );
        if (ambushChance > 0 && rng.next() < ambushChance) {
          return {
            node_id: node.id,
            node_type: node.type,
            next_phase: 'COMBAT_STATE',
            encounter_id: 'enc_el_bounty',
            bounty_ambush_triggered: true,
            bounty_ambush_chance: ambushChance,
          };
        }
      }

      const basePool = ENCOUNTERS.filter(
        (e) =>
          e.node_type === 'NODE_SKIRMISH' &&
          !e.special_trigger &&
          e.sectors.includes(runState.sector),
      );
      const nonRepeat = lastEncounterId
        ? basePool.filter((e) => e.id !== lastEncounterId)
        : basePool;
      const pool = nonRepeat.length > 0 ? nonRepeat : basePool;
      const chosen =
        pool[Math.floor(rng.next() * pool.length)] ?? pool[0];
      return {
        node_id: node.id,
        node_type: node.type,
        next_phase: 'COMBAT_STATE',
        encounter_id: chosen?.id,
        bounty_ambush_triggered: false,
        bounty_ambush_chance: 0,
      };
    }

    case 'NODE_ELITE': {
      const basePool = ENCOUNTERS.filter(
        (e) =>
          e.node_type === 'NODE_ELITE' &&
          !e.special_trigger &&
          e.sectors.includes(runState.sector),
      );
      const nonRepeat = lastEncounterId
        ? basePool.filter((e) => e.id !== lastEncounterId)
        : basePool;
      const pool = nonRepeat.length > 0 ? nonRepeat : basePool;
      const chosen =
        pool[Math.floor(rng.next() * pool.length)] ?? pool[0];
      return {
        node_id: node.id,
        node_type: node.type,
        next_phase: 'COMBAT_STATE',
        encounter_id: chosen?.id,
        bounty_ambush_triggered: false,
        bounty_ambush_chance: 0,
      };
    }

    case 'NODE_UNKNOWN': {
      const ambushChance = calculateBountyAmbushChance(
        runState.resources.bounty,
        incomingEdge,
      );
      if (ambushChance > 0 && rng.next() < ambushChance) {
        return {
          node_id: node.id,
          node_type: node.type,
          next_phase: 'COMBAT_STATE',
          encounter_id: 'enc_el_bounty',
          bounty_ambush_triggered: true,
          bounty_ambush_chance: ambushChance,
        };
      }

      const visited = new Set(visitedEventIds);
      const sectorEvents = EVENTS.filter((evt) =>
        evt.sectors.includes(runState.sector),
      );
      const unvisited = sectorEvents.filter((evt) => !visited.has(evt.id));
      const pool = unvisited.length > 0 ? unvisited : sectorEvents;
      const chosen =
        pool[Math.floor(rng.next() * pool.length)] ?? pool[0];

      return {
        node_id: node.id,
        node_type: node.type,
        next_phase: 'EVENT_STATE',
        event_id: chosen?.id,
        bounty_ambush_triggered: false,
        bounty_ambush_chance: ambushChance,
      };
    }
  }
}
