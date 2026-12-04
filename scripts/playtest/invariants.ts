import { CARD_BY_ID, MOD_BY_ID, UNIT_BY_ID } from '../../src/data';
import { doesUnitMatchCard } from '../../src/engine/combat';
import type { GameStoreState } from '../../src/store/useGameStore';
import type { InvariantViolation, PlaytestPhase } from './types';

function checkNonNegativeFinite(
  value: number,
  name: string,
  ctx: {
    seed: number;
    step: number;
    phase: PlaytestPhase;
    nodeId: string;
    encounterId?: string;
    lastAction?: string;
  },
  out: InvariantViolation[],
) {
  if (!Number.isFinite(value) || value < 0) {
    out.push({
      code: 'NEGATIVE_OR_NAN_VALUE',
      severity: 'P0',
      message: `${name} is invalid (${value})`,
      ...ctx,
    });
  }
}

export function verifyStateInvariants(
  state: GameStoreState,
  phase: PlaytestPhase,
  seed: number,
  step: number,
  lastAction?: string,
): InvariantViolation[] {
  const out: InvariantViolation[] = [];
  const ctx = {
    seed,
    step,
    phase,
    nodeId: state.run.current_node_id,
    encounterId: state.combat?.encounter_id,
    lastAction,
  };

  // 1. Run resources valid & non-negative
  const r = state.run.resources;
  checkNonNegativeFinite(r.scrap, 'run.resources.scrap', ctx, out);
  checkNonNegativeFinite(r.fuel, 'run.resources.fuel', ctx, out);
  checkNonNegativeFinite(r.supplies, 'run.resources.supplies', ctx, out);
  checkNonNegativeFinite(r.ammo, 'run.resources.ammo', ctx, out);
  checkNonNegativeFinite(r.cargo, 'run.resources.cargo', ctx, out);
  checkNonNegativeFinite(r.max_cargo, 'run.resources.max_cargo', ctx, out);
  checkNonNegativeFinite(r.bounty, 'run.resources.bounty', ctx, out);

  if (r.bounty > 3) {
    out.push({
      code: 'BOUNTY_EXCEEDS_MAX',
      severity: 'P1',
      message: `bounty ${r.bounty} exceeds max 3`,
      ...ctx,
    });
  }
  if (r.cargo > r.max_cargo) {
    out.push({
      code: 'CARGO_EXCEEDS_MAX',
      severity: 'P1',
      message: `cargo ${r.cargo} exceeds max_cargo ${r.max_cargo}`,
      ...ctx,
    });
  }

  // 2. Alive roster grid occupancy & hull bounds
  const aliveRunUnits = state.run.roster.filter((u) => u.current_hull > 0);
  const runTiles = new Set<string>();
  for (const u of state.run.roster) {
    if (!Number.isFinite(u.current_hull) || u.current_hull < 0 || u.current_hull > u.max_hull) {
      out.push({
        code: 'RUN_UNIT_HULL_OOB',
        severity: 'P0',
        message: `Run unit ${u.instance_id} hull ${u.current_hull} out of [0, ${u.max_hull}]`,
        ...ctx,
      });
    }
    if (u.current_hull > 0) {
      const key = `${u.position.lane},${u.position.row}`;
      if (runTiles.has(key)) {
        out.push({
          code: 'RUN_ROSTER_OVERLAP',
          severity: 'P0',
          message: `Overlapping alive player units in RunState at tile (${key})`,
          ...ctx,
        });
      }
      runTiles.add(key);
    }
  }

  // 3. Dead Unit Rule on RunState.deck (when not mid-combat)
  if (state.run.phase !== 'COMBAT_STATE' && state.run.phase !== 'GAME_OVER') {
    for (const c of state.run.deck) {
      const def = CARD_BY_ID.get(c.card_id);
      if (!def || def.unit_tag === 'UNIVERSAL' || def.unit_tag === 'STATUS') {
        continue;
      }
      const hasOwner = aliveRunUnits.some((u) => doesUnitMatchCard(u, def));
      if (!hasOwner) {
        out.push({
          code: 'DEAD_UNIT_CARD_LEAK_RUN',
          severity: 'P1',
          message: `Card ${c.card_id} (${c.instance_id}) still in RunState.deck despite no surviving eligible owner`,
          ...ctx,
        });
        break;
      }
    }
  }

  // 4. Cargo == 0 or all units dead outside combat must be GAME_OVER
  if (
    state.run.phase !== 'COMBAT_STATE' &&
    state.run.phase !== 'GAME_OVER' &&
    (r.cargo <= 0 || aliveRunUnits.length === 0)
  ) {
    out.push({
      code: 'MISSED_GAME_OVER',
      severity: 'P0',
      message: `Run should be GAME_OVER (cargo=${r.cargo}, aliveUnits=${aliveRunUnits.length}) but phase is ${state.run.phase}`,
      ...ctx,
    });
  }

  // 5. Out-of-combat Supply Truck dead -> cargo integrity check!
  if (state.run.phase !== 'COMBAT_STATE' && state.run.phase !== 'GAME_OVER') {
    const aliveSupplyCapacity = aliveRunUnits.reduce((sum, u) => {
      const def = UNIT_BY_ID.get(u.unit_id);
      if (def?.tags.includes('SUPPLY')) {
        return sum + (u.cargo_assigned ?? 0);
      }
      return sum;
    }, 0);
    const anySupplyTruck = state.run.roster.some((u) =>
      UNIT_BY_ID.get(u.unit_id)?.tags.includes('SUPPLY'),
    );
    const anyAliveSupplyTruck = aliveRunUnits.some((u) =>
      UNIT_BY_ID.get(u.unit_id)?.tags.includes('SUPPLY'),
    );
    if (anySupplyTruck && !anyAliveSupplyTruck && r.cargo > 0) {
      out.push({
        code: 'DEAD_SUPPLY_TRUCK_WITH_CARGO',
        severity: 'P1',
        message: `All SUPPLY trucks are dead out of combat, yet run.resources.cargo is still ${r.cargo} (aliveSupplyCapacity=${aliveSupplyCapacity})`,
        ...ctx,
      });
    }
  }

  // 6. Combat-specific invariants
  if (state.combat && state.run.phase === 'COMBAT_STATE') {
    const c = state.combat;
    checkNonNegativeFinite(c.cp, 'combat.cp', ctx, out);
    checkNonNegativeFinite(c.temp_ammo, 'combat.temp_ammo', ctx, out);
    checkNonNegativeFinite(c.resources.ammo, 'combat.resources.ammo', ctx, out);
    checkNonNegativeFinite(c.resources.fuel, 'combat.resources.fuel', ctx, out);
    checkNonNegativeFinite(c.resources.supplies, 'combat.resources.supplies', ctx, out);
    checkNonNegativeFinite(c.resources.cargo, 'combat.resources.cargo', ctx, out);

    // Player grid overlap & bounds
    const pTiles = new Set<string>();
    const aliveCombatPlayers = c.player_units.filter((u) => u.current_hull > 0);
    for (const u of c.player_units) {
      if (u.current_hull < 0 || u.current_hull > u.max_hull || !Number.isFinite(u.current_hull)) {
        out.push({
          code: 'COMBAT_PLAYER_HULL_OOB',
          severity: 'P0',
          message: `Combat unit ${u.instance_id} hull ${u.current_hull} out of [0, ${u.max_hull}]`,
          ...ctx,
        });
      }
      if (u.shield < 0 || !Number.isFinite(u.shield)) {
        out.push({
          code: 'COMBAT_NEGATIVE_SHIELD',
          severity: 'P0',
          message: `Combat unit ${u.instance_id} shield invalid: ${u.shield}`,
          ...ctx,
        });
      }
      if (u.current_hull > 0) {
        if (
          u.position.lane < 0 ||
          u.position.lane > 2 ||
          u.position.row < 0 ||
          u.position.row > 1
        ) {
          out.push({
            code: 'COMBAT_PLAYER_OOB',
            severity: 'P0',
            message: `Combat unit ${u.instance_id} out of bounds (${u.position.lane},${u.position.row})`,
            ...ctx,
          });
        }
        const key = `${u.position.lane},${u.position.row}`;
        if (pTiles.has(key)) {
          out.push({
            code: 'COMBAT_PLAYER_OVERLAP',
            severity: 'P0',
            message: `Overlapping alive combat player units at (${key})`,
            ...ctx,
          });
        }
        pTiles.add(key);
      }
    }

    // Enemy grid overlap & bounds
    const eTiles = new Set<string>();
    for (const e of c.enemy_units) {
      if (e.current_hull < 0 || e.current_hull > e.max_hull || !Number.isFinite(e.current_hull)) {
        out.push({
          code: 'COMBAT_ENEMY_HULL_OOB',
          severity: 'P0',
          message: `Enemy ${e.instance_id} hull ${e.current_hull} out of [0, ${e.max_hull}]`,
          ...ctx,
        });
      }
      if (e.current_hull > 0) {
        const lanes = e.occupied_lanes ?? [e.position.lane];
        for (const lane of lanes) {
          const key = `${lane},${e.position.row}`;
          if (eTiles.has(key)) {
            out.push({
              code: 'COMBAT_ENEMY_OVERLAP',
              severity: 'P0',
              message: `Overlapping alive enemies at (${key})`,
              ...ctx,
            });
          }
          eTiles.add(key);
        }
      }
    }

    // Dead Unit Rule mid-combat across all 4 piles
    if (c.phase === 'PLAYER_TURN' || c.phase === 'DEPLOYMENT') {
      const allCards = [...c.hand, ...c.draw_pile, ...c.discard_pile, ...c.exhaust_pile];
      for (const cardInst of allCards) {
        const def = CARD_BY_ID.get(cardInst.card_id);
        if (!def || def.unit_tag === 'UNIVERSAL' || def.unit_tag === 'STATUS') {
          continue;
        }
        if (!aliveCombatPlayers.some((u) => doesUnitMatchCard(u, def))) {
          out.push({
            code: 'DEAD_UNIT_CARD_LEAK_COMBAT',
            severity: 'P1',
            message: `Card ${cardInst.card_id} (${cardInst.instance_id}) survived mid-combat after all eligible owners died`,
            ...ctx,
          });
          break;
        }
      }
    }

    // Supply truck cargo threshold check
    for (const u of c.player_units) {
      const def = UNIT_BY_ID.get(u.unit_id);
      if (def?.tags.includes('SUPPLY') && u.cargo_assigned > 0) {
        const mod = u.mod_id ? MOD_BY_ID.get(u.mod_id) : undefined;
        const ratio = mod?.cargo_threshold_ratio ?? def.cargo_threshold_ratio ?? 0.5;
        if (u.current_hull === 0 && u.cargo_assigned > 0) {
          out.push({
            code: 'DEAD_SUPPLY_STILL_HAS_ASSIGNED_CARGO',
            severity: 'P1',
            message: `Dead supply unit ${u.instance_id} still has cargo_assigned=${u.cargo_assigned}`,
            ...ctx,
          });
        } else if (
          u.current_hull > 0 &&
          u.current_hull < u.max_hull * ratio &&
          !u.cargo_threshold_triggered &&
          u.damaged_this_combat
        ) {
          out.push({
            code: 'CARGO_THRESHOLD_NOT_TRIGGERED',
            severity: 'P1',
            message: `Supply unit ${u.instance_id} hull ${u.current_hull}/${u.max_hull} below threshold ${ratio} without triggering cargo loss`,
            ...ctx,
          });
        }
      }
    }
  }

  // 7. Stuck phase detection
  if (phase === 'UNKNOWN_STUCK') {
    out.push({
      code: 'STUCK_PHASE',
      severity: 'P0',
      message: `Unrecognized/stuck phase: run.phase=${state.run.phase}, combat=${state.combat?.phase ?? 'null'}, activeEvent=${state.activeEventId ?? 'null'}`,
      ...ctx,
    });
  }

  return out;
}
