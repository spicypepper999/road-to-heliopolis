import { CARDS, MODS, MOD_BY_ID, RELICS, UNIT_BY_ID } from '../../data';
import type {
  EncounterDefinition,
  RunState,
  TerrainType,
  UnitInstance,
} from '../../types';
import type { EnemyKillRecord } from '../combat/types';
import { doesUnitMatchCard } from '../combat/cardResolver';
import { isOrthogonallyAdjacent } from '../combat/grid';
import { pickWeighted, shuffleArray, type Rng } from '../combat/rng';
import { TERRAIN_CONFIGS } from '../map/types';

export const CARD_DRAFT_SKIP_SCRAP = 10;
export const INFANTRY_POST_COMBAT_HEAL_RATIO = 0.2;
export const ENGINEER_POST_COMBAT_REPAIR = 2;
export const COMBAT_REWARD_RESOURCE_MULTIPLIER = 2;

/**
 * Applies post-encounter unit passives to surviving roster units:
 * - INFANTRY units heal 20% of their max Hull (rounded up, capped at max_hull) after every encounter.
 * - PASSIVE_POST_COMBAT_REPAIR (Combat Engineers) repairs +2 Hull on all orthogonally adjacent VEHICLE units.
 */
export function applyPostCombatUnitPassives(
  roster: readonly UnitInstance[],
): UnitInstance[] {
  const repairEngineers = roster.filter((unit) => {
    if (unit.current_hull <= 0) {
      return false;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    return def?.passive_id === 'PASSIVE_POST_COMBAT_REPAIR';
  });

  return roster.map((unit) => {
    if (unit.current_hull <= 0) {
      return unit;
    }
    const def = UNIT_BY_ID.get(unit.unit_id);
    if (!def) {
      return unit;
    }

    let healTotal = 0;

    if (def.tags.includes('INFANTRY')) {
      healTotal += Math.ceil(unit.max_hull * INFANTRY_POST_COMBAT_HEAL_RATIO);
    }

    if (def.tags.includes('VEHICLE') && repairEngineers.length > 0) {
      const adjacentEngineerCount = repairEngineers.filter(
        (eng) =>
          eng.instance_id !== unit.instance_id &&
          isOrthogonallyAdjacent(eng.position, unit.position),
      ).length;
      healTotal += adjacentEngineerCount * ENGINEER_POST_COMBAT_REPAIR;
    }

    if (healTotal > 0) {
      return {
        ...unit,
        current_hull: Math.min(unit.max_hull, unit.current_hull + healTotal),
      };
    }

    return unit;
  });
}

export interface CombatRewardBundle {
  scrap: number;
  fuel: number;
  supplies: number;
  ammo: number;
  card_draft_ids: string[];
  relic_id: string | null;
  mod_id: string | null;
  advances_sector: boolean;
}

export interface CombatRewardOptions {
  incomingTerrain?: TerrainType;
  doubleScrapAndFuel?: boolean;
}

function rollIntInclusive(min: number, max: number, rng: Rng): number {
  if (max <= min) {
    return min;
  }
  return min + Math.floor(rng.next() * (max - min + 1));
}

function isCardEligibleForRoster(
  card: (typeof CARDS)[number],
  roster?: readonly UnitInstance[],
): boolean {
  if (!roster) {
    return true;
  }
  if (card.unit_tag === 'UNIVERSAL' || card.unit_tag === 'STATUS') {
    return true;
  }
  return roster.some((u) => u.current_hull > 0 && doesUnitMatchCard(u, card));
}

function rollCardDraft(
  factionId: RunState['faction_id'],
  rareWeighted: boolean,
  rng: Rng,
  roster?: readonly UnitInstance[],
): string[] {
  const pool = CARDS.filter(
    (c) =>
      c.faction_id === factionId &&
      (c.rarity === 'COMMON' || c.rarity === 'UNCOMMON' || c.rarity === 'RARE') &&
      isCardEligibleForRoster(c, roster),
  );

  const chosen: string[] = [];
  const available = [...pool];

  for (let i = 0; i < 3 && available.length > 0; i += 1) {
    const weighted = available.map((card) => ({
      card,
      weight:
        card.rarity === 'RARE'
          ? rareWeighted
            ? 35
            : 12
          : card.rarity === 'UNCOMMON'
            ? rareWeighted
              ? 40
              : 33
            : rareWeighted
              ? 25
              : 55,
    }));
    const picked = pickWeighted(weighted, rng).card;
    chosen.push(picked.id);
    const idx = available.findIndex((c) => c.id === picked.id);
    if (idx >= 0) {
      available.splice(idx, 1);
    }
  }

  return chosen;
}

/**
 * Rolls 3 non-duplicate faction cards for event rewards:
 * - STANDARD: Common / Uncommon / Rare standard draft weights.
 * - UNCOMMON_OR_RARE: Restricted strictly to UNCOMMON and RARE cards.
 */
export function rollEventCardDraft(
  factionId: RunState['faction_id'],
  mode: 'STANDARD' | 'UNCOMMON_OR_RARE',
  rng: Rng,
  roster?: readonly UnitInstance[],
): string[] {
  if (mode === 'STANDARD') {
    return rollCardDraft(factionId, false, rng, roster);
  }
  const pool = CARDS.filter(
    (c) =>
      c.faction_id === factionId &&
      (c.rarity === 'UNCOMMON' || c.rarity === 'RARE') &&
      isCardEligibleForRoster(c, roster),
  );
  return shuffleArray(pool, rng)
    .slice(0, 3)
    .map((c) => c.id);
}

/**
 * Rolls up to 3 distinct unit mods for event mod drafts (e.g., Desert Arms Dealer),
 * preferring mods compatible with at least one alive unit in the player's roster.
 */
export function rollEventModDraft(
  roster: readonly UnitInstance[],
  rng: Rng,
): string[] {
  const aliveRoster = roster.filter((u) => u.current_hull > 0);
  const compatible = MODS.filter((mod) =>
    aliveRoster.some((u) => {
      const def = UNIT_BY_ID.get(u.unit_id);
      return def?.tags.some((t) => mod.allowed_tags.includes(t)) ?? false;
    }),
  );
  const pool = compatible.length > 0 ? compatible : MODS;
  return shuffleArray(pool, rng)
    .slice(0, 3)
    .map((m) => m.id);
}

/**
 * Installs a unit mod onto a specific alive compatible unit in the run roster.
 */
export function installModOnUnit(
  runState: RunState,
  modId: string,
  targetUnitInstanceId: string,
): RunState {
  const modDef = MOD_BY_ID.get(modId);
  if (!modDef) {
    throw new Error(`Unknown mod: ${modId}`);
  }
  const unit = runState.roster.find(
    (u) => u.instance_id === targetUnitInstanceId && u.current_hull > 0,
  );
  if (!unit) {
    throw new Error(`Alive unit not found: ${targetUnitInstanceId}`);
  }
  const unitDef = UNIT_BY_ID.get(unit.unit_id);
  if (!unitDef || !unitDef.tags.some((t) => modDef.allowed_tags.includes(t))) {
    throw new Error(
      `Mod ${modDef.name} is not compatible with ${unitDef?.name ?? unit.unit_id}.`,
    );
  }
  return {
    ...runState,
    roster: runState.roster.map((u) =>
      u.instance_id === targetUnitInstanceId ? { ...u, mod_id: modId } : u,
    ),
  };
}

/**
 * Calculates Combat Rewards:
 * - VICTORY_ESCAPED: 0 Scrap, 0 Salvage, 0 Card Draft.
 * - VICTORY_ELIMINATION:
 *   - Scrap: base roll * terrain scrap_mult * (1 + bullion_escort bonus) * (double ? 2 : 1)
 *   - Fuel: 1-2 per non-INCENDIARY enemy VEHICLE destroyed + boss fuel_bonus (* 2 if double)
 *   - Supplies: 1-2 per enemy INFANTRY or SUPPLY destroyed + boss supplies_bonus
 *   - Ammo: encounter [ammo_min, ammo_max] + 1 if relic_brass_casings on Skirmish/Elite
 *   - Card Draft: 3 faction cards (rare-weighted on Elite)
 *   - Relic/Mod drop on Elite or guaranteed Relic on Boss
 */
export function calculateCombatRewards(
  runState: RunState,
  encounter: EncounterDefinition,
  outcome: 'VICTORY_ELIMINATION' | 'VICTORY_ESCAPED',
  enemyKillLog: readonly EnemyKillRecord[],
  rng: Rng,
  options: CombatRewardOptions = {},
): CombatRewardBundle {
  if (outcome === 'VICTORY_ESCAPED') {
    return {
      scrap: 0,
      fuel: 0,
      supplies: 0,
      ammo: 0,
      card_draft_ids: [],
      relic_id: null,
      mod_id: null,
      advances_sector: false,
    };
  }

  let scrap = rollIntInclusive(
    encounter.rewards.scrap_min,
    encounter.rewards.scrap_max,
    rng,
  );

  // Terrain bonus (e.g. RAIDER_PASS +20% Scrap)
  if (options.incomingTerrain) {
    const mult = TERRAIN_CONFIGS[options.incomingTerrain].scrap_mult;
    scrap = Math.floor(scrap * mult);
  }

  // relic_bullion_escort: +15% Scrap for every 2 Cargo Crates intact
  if (runState.relics.includes('relic_bullion_escort')) {
    const pairs = Math.floor(runState.resources.cargo / 2);
    if (pairs > 0) {
      scrap = Math.floor(scrap * (1 + pairs * 0.15));
    }
  }

  // Salvage Fuel: 1-2 Fuel per enemy VEHICLE destroyed by non-INCENDIARY damage
  let fuel = 0;
  for (const kill of enemyKillLog) {
    if (kill.tags.includes('VEHICLE') && !kill.killed_by_incendiary) {
      fuel += rollIntInclusive(1, 2, rng);
    }
  }
  fuel += encounter.rewards.fuel_bonus ?? 0;

  if (options.doubleScrapAndFuel) {
    scrap *= 2;
    fuel *= 2;
  }

  // Salvage Supplies: 1-2 Supplies per enemy INFANTRY or SUPPLY destroyed
  let supplies = 0;
  for (const kill of enemyKillLog) {
    if (kill.tags.includes('INFANTRY') || kill.tags.includes('SUPPLY')) {
      supplies += rollIntInclusive(1, 2, rng);
    }
  }
  supplies += encounter.rewards.supplies_bonus ?? 0;

  // Ammo
  let ammo = rollIntInclusive(
    encounter.rewards.ammo_min,
    encounter.rewards.ammo_max,
    rng,
  );
  if (
    runState.relics.includes('relic_brass_casings') &&
    (encounter.node_type === 'NODE_SKIRMISH' ||
      encounter.node_type === 'NODE_ELITE')
  ) {
    ammo += 1;
  }

  // Apply global reward resource multiplier (2x)
  scrap *= COMBAT_REWARD_RESOURCE_MULTIPLIER;
  fuel *= COMBAT_REWARD_RESOURCE_MULTIPLIER;
  supplies *= COMBAT_REWARD_RESOURCE_MULTIPLIER;
  ammo *= COMBAT_REWARD_RESOURCE_MULTIPLIER;

  // Card Draft
  const cardDraftIds = encounter.rewards.card_draft
    ? rollCardDraft(
        runState.faction_id,
        encounter.rewards.rare_weighted_draft ?? false,
        rng,
        runState.roster,
      )
    : [];

  // Relic / Mod drops
  let relicId: string | null = null;
  let modId: string | null = null;

  const unownedRelics = RELICS.filter(
    (r) =>
      r.faction_id === runState.faction_id &&
      !r.is_starter &&
      !runState.relics.includes(r.id),
  );

  if (encounter.rewards.guaranteed_relic && unownedRelics.length > 0) {
    relicId = shuffleArray(unownedRelics, rng)[0]?.id ?? null;
  } else if (encounter.rewards.relic_or_mod_drop) {
    if (unownedRelics.length > 0 && rng.next() < 0.5) {
      relicId = shuffleArray(unownedRelics, rng)[0]?.id ?? null;
    } else {
      modId = shuffleArray(MODS, rng)[0]?.id ?? null;
    }
  }

  return {
    scrap,
    fuel,
    supplies,
    ammo,
    card_draft_ids: cardDraftIds,
    relic_id: relicId,
    mod_id: modId,
    advances_sector: encounter.node_type === 'NODE_BOSS',
  };
}

export function applyCombatRewards(
  runState: RunState,
  rewards: CombatRewardBundle,
  selectedCardId: string | 'SKIP' = 'SKIP',
  modTargetUnitId?: string | 'SKIP',
): RunState {
  const skipBonus =
    selectedCardId === 'SKIP' && rewards.card_draft_ids.length > 0
      ? CARD_DRAFT_SKIP_SCRAP
      : 0;

  const nextDeck =
    selectedCardId !== 'SKIP' && rewards.card_draft_ids.includes(selectedCardId)
      ? [
          ...runState.deck,
          {
            instance_id: `${selectedCardId}_draft_${runState.deck.length + 1}`,
            card_id: selectedCardId,
            upgraded: false,
          },
        ]
      : runState.deck;

  const nextRelics =
    rewards.relic_id && !runState.relics.includes(rewards.relic_id)
      ? [...runState.relics, rewards.relic_id]
      : runState.relics;

  let nextRun: RunState = {
    ...runState,
    resources: {
      ...runState.resources,
      scrap: runState.resources.scrap + rewards.scrap + skipBonus,
      fuel: runState.resources.fuel + rewards.fuel,
      supplies: runState.resources.supplies + rewards.supplies,
      ammo: runState.resources.ammo + rewards.ammo,
    },
    deck: nextDeck,
    relics: nextRelics,
  };

  // Install Elite Mod reward onto selected (or first compatible unmodded alive) unit
  if (rewards.mod_id && modTargetUnitId !== 'SKIP') {
    const modDef = MOD_BY_ID.get(rewards.mod_id);
    if (modDef) {
      const compatibleAlive = nextRun.roster.filter((u) => {
        if (u.current_hull <= 0) return false;
        const uDef = UNIT_BY_ID.get(u.unit_id);
        return Boolean(
          uDef && uDef.tags.some((t) => modDef.allowed_tags.includes(t)),
        );
      });
      const targetUnit =
        (modTargetUnitId
          ? compatibleAlive.find((u) => u.instance_id === modTargetUnitId)
          : undefined) ??
        compatibleAlive.find((u) => !u.mod_id) ??
        compatibleAlive[0];
      if (targetUnit) {
        nextRun = installModOnUnit(nextRun, rewards.mod_id, targetUnit.instance_id);
      }
    }
  }

  return nextRun;
}

export interface FinalScoreInput {
  is_victory: boolean;
  cargo_remaining: number;
  sectors_cleared: number;
  skirmishes_won: number;
  elites_won: number;
  bosses_won: number;
  remaining_scrap: number;
  escapes_used: number;
  difficulty_multiplier: number;
  bonus_score_points?: number;
}

/**
 * Exact Final Score calculation from core_game_mechanics.md §8:
 * Total Score = ((Cargo_Delivered * 250)
 *             + (Sectors_Cleared * 300)
 *             + (Skirmishes_Won * 50)
 *             + (Elites_Won * 150)
 *             + (Bosses_Won * 400)
 *             + (Remaining_Scrap * 1)
 *             - (Escapes_Used * 25)
 *             + Bonus_Score_Points)
 *             * Difficulty_Multiplier
 * Defeat sets Cargo_Delivered = 0.
 */
export function calculateFinalScore(input: FinalScoreInput): number {
  const cargoDelivered = input.is_victory ? input.cargo_remaining : 0;
  const rawScore =
    cargoDelivered * 250 +
    input.sectors_cleared * 300 +
    input.skirmishes_won * 50 +
    input.elites_won * 150 +
    input.bosses_won * 400 +
    input.remaining_scrap * 1 -
    input.escapes_used * 25 +
    (input.bonus_score_points ?? 0);

  return Math.max(0, Math.floor(rawScore * input.difficulty_multiplier));
}
