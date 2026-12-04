import { CARD_BY_ID, ENEMY_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../data';
import type { CombatPhase } from '../engine/combat';
import type { RelicTrigger, TargetingMode } from '../types';

const TARGETING_LABELS: Record<TargetingMode, string> = {
  DIRECT_SAME_LANE: 'Direct (Same Lane)',
  DIRECT_ADJACENT_LANE: 'Direct (Same / Adj Lane)',
  INDIRECT_ANY: 'Indirect (Any Enemy)',
  INDIRECT_AOE_CROSS: 'Indirect (Cross AoE)',
  SELF: 'Self',
  ALLY_ANY: 'Any Ally',
  ALLY_ADJACENT: 'Adjacent Ally',
  ALLY_ALL: 'All Allies',
  ENEMY_ANY: 'Any Enemy',
  LANE_SELECT: 'Select Lane',
  TILE_ANY: 'Any Player Tile',
};

const COMBAT_PHASE_LABELS: Record<CombatPhase, string> = {
  DEPLOYMENT: 'Deployment',
  PLAYER_TURN: 'Your Turn',
  ENEMY_TURN: 'Enemy Turn',
  VICTORY_ELIMINATION: 'Victory',
  VICTORY_ESCAPED: 'Escaped',
  DEFEAT: 'Defeat',
};

const RELIC_TRIGGER_LABELS: Record<RelicTrigger, string> = {
  ON_COMBAT_START_TURN_1: 'Turn 1 Start',
  ON_COMBAT_VICTORY: 'After Combat',
  ON_CARD_PLAY: 'On Card Play',
  ON_DAMAGE_CALC: 'On Attack',
  ON_REWARD_CALC: 'On Salvage',
};

export function formatTargetingMode(mode: TargetingMode | null): string {
  if (!mode) {
    return 'Status / Self';
  }
  return TARGETING_LABELS[mode] ?? mode;
}

export function formatCombatPhase(phase: CombatPhase): string {
  return COMBAT_PHASE_LABELS[phase] ?? phase;
}

export function formatRelicTrigger(trigger: RelicTrigger): string {
  return RELIC_TRIGGER_LABELS[trigger] ?? trigger;
}

export function formatValidationReason(reason: string | undefined): string | undefined {
  if (!reason) {
    return undefined;
  }
  let text = reason;
  for (const [id, u] of UNIT_BY_ID.entries()) {
    if (text.includes(id)) {
      text = text.replaceAll(id, u.name);
    }
  }
  for (const [mode, label] of Object.entries(TARGETING_LABELS)) {
    if (text.includes(mode)) {
      text = text.replaceAll(mode, label);
    }
  }
  return text;
}

/**
 * Replaces raw internal entity IDs (`en_rammer`, `unit_lg_halftrack`, `card_lg_hemortar`, etc.)
 * with human-readable display names for Combat Log presentation while keeping engine logs intact
 * for `inspection.ts` entity resolution.
 */
export function formatCombatLogEntry(entry: string): string {
  let out = entry;
  // Strip parenthesized raw card ID like "Played Autocannon Burst (card_lg_autocannon)."
  out = out.replace(/\s*\(card_[a-z0-9_]+\)/gi, '');

  for (const [id, enemy] of ENEMY_BY_ID.entries()) {
    if (out.includes(id)) {
      out = out.replaceAll(id, enemy.name);
    }
  }
  for (const [id, unit] of UNIT_BY_ID.entries()) {
    if (out.includes(id)) {
      out = out.replaceAll(id, unit.name);
    }
  }
  for (const [id, card] of CARD_BY_ID.entries()) {
    if (out.includes(id)) {
      out = out.replaceAll(id, card.name);
    }
  }
  for (const [id, mod] of MOD_BY_ID.entries()) {
    if (out.includes(id)) {
      out = out.replaceAll(id, mod.name);
    }
  }
  return out;
}
