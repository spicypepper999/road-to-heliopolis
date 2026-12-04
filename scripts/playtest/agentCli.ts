import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  CARD_BY_ID,
  ENEMY_BY_ID,
  EVENT_BY_ID,
  MOD_BY_ID,
  RELIC_BY_ID,
  UNIT_BY_ID,
} from '../../src/data';
import { getEffectiveCardDef } from '../../src/engine/combat';
import { calculateFinalScore, calculateTravelUpkeep } from '../../src/engine/economy';
import { getMapNode } from '../../src/engine/map';
import { useGameStore, type GameStoreState } from '../../src/store/useGameStore';
import { applyPlaytestAction, detectPlaytestPhase, enumerateLegalActions } from './actionEnumerator';
import { verifyStateInvariants } from './invariants';
import type { InvariantViolation, SerializedStoreSlice } from './types';

interface CliSessionFile {
  seed: number;
  step: number;
  store: SerializedStoreSlice;
  history: Array<{ step: number; phase: string; action: string; banner: string | null }>;
  violations: InvariantViolation[];
}

function extractSerializableSlice(state: GameStoreState): SerializedStoreSlice {
  return {
    seed: state.seed,
    rngStep: state.rngStep,
    run: state.run,
    sectorMap: state.sectorMap,
    visitedNodeIds: state.visitedNodeIds,
    visitedEdgeIds: state.visitedEdgeIds,
    visitedEventIds: state.visitedEventIds,
    lastEncounterId: state.lastEncounterId,
    lastEdge: state.lastEdge,
    combat: state.combat,
    combatEventBatchId: state.combatEventBatchId,
    selectedCardInstanceId: state.selectedCardInstanceId,
    settlement: state.settlement,
    activeEventId: state.activeEventId,
    lastEventSummary: state.lastEventSummary,
    pendingModDraftIds: state.pendingModDraftIds,
    pendingRewards: state.pendingRewards,
    pendingDoubleScrapAndFuel: state.pendingDoubleScrapAndFuel,
    stats: state.stats,
    statusBanner: state.statusBanner,
  };
}

function loadSession(sessionPath: string): CliSessionFile {
  const abs = resolve(process.cwd(), sessionPath);
  if (!existsSync(abs)) {
    throw new Error(`Session file not found: ${abs}`);
  }
  const raw = JSON.parse(readFileSync(abs, 'utf-8')) as CliSessionFile;
  useGameStore.setState(raw.store);
  return raw;
}

function saveSession(sessionPath: string, session: CliSessionFile): void {
  const abs = resolve(process.cwd(), sessionPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, JSON.stringify(session, null, 2));
}

function formatStateSummary(session: CliSessionFile): string {
  const state = useGameStore.getState();
  const { phase, actions } = enumerateLegalActions(state);
  const lines: string[] = [];

  const curNode =
    state.run.current_node_id === 's1_start'
      ? null
      : getMapNode(state.sectorMap, state.run.current_node_id);
  const res = state.combat?.resources ?? state.run.resources;

  lines.push(
    `=== SEED ${session.seed} | STEP ${session.step} | PHASE: ${phase} | SECTOR ${state.run.sector} | NODE: ${state.run.current_node_id} (Row ${curNode?.row ?? 0} ${curNode?.type ?? 'START'}) ===`,
  );
  if (state.statusBanner) {
    lines.push(`Banner: ${state.statusBanner}`);
  }
  lines.push(
    `Resources: Scrap=${res.scrap} | Fuel=${res.fuel} | Supplies=${res.supplies} | Ammo=${res.ammo}${state.combat && state.combat.temp_ammo > 0 ? ` (+${state.combat.temp_ammo} temp)` : ''} | Cargo=${res.cargo}/${res.max_cargo} | Bounty=${res.bounty}/3`,
  );
  lines.push(
    `Relics: ${state.run.relics.map((id) => RELIC_BY_ID.get(id)?.name ?? id).join(', ') || 'None'} | Deck: ${state.run.deck.length} cards`,
  );

  if (phase === 'GAME_OVER' || phase === 'ACT1_VICTORY') {
    const bonusScore = state.run.score_log.reduce((s, e) => s + e.points, 0);
    const totalScore = calculateFinalScore({
      is_victory: phase === 'ACT1_VICTORY',
      cargo_remaining: state.run.resources.cargo,
      sectors_cleared: state.stats.sectors_cleared,
      skirmishes_won: state.stats.skirmishes_won,
      elites_won: state.stats.elites_won,
      bosses_won: state.stats.bosses_won,
      remaining_scrap: state.run.resources.scrap,
      escapes_used: state.stats.escapes_used,
      difficulty_multiplier: 1,
      bonus_score_points: bonusScore,
    });
    lines.push(
      `FINAL RESULT: ${phase} | Total Score: ${totalScore} | Stats: Skirmishes=${state.stats.skirmishes_won}, Elites=${state.stats.elites_won}, Bosses=${state.stats.bosses_won}, Escapes=${state.stats.escapes_used}`,
    );
    lines.push(`Violations logged: ${session.violations.length}`);
    return lines.join('\n');
  }

  // Roster overview (out of combat)
  if (!state.combat || state.run.phase !== 'COMBAT_STATE') {
    lines.push('\nRoster:');
    for (const u of state.run.roster) {
      const def = UNIT_BY_ID.get(u.unit_id);
      const mod = u.mod_id ? MOD_BY_ID.get(u.mod_id)?.name ?? u.mod_id : 'none';
      lines.push(
        `  - ${def?.name ?? u.unit_id} (${u.instance_id}) @ L${u.position.lane}${u.position.row === 0 ? 'F' : 'R'}: HP ${u.current_hull}/${u.max_hull} | Armor ${u.armor} | Mod: ${mod}${u.cargo_assigned ? ` | Cargo:${u.cargo_assigned}` : ''}`,
      );
    }
  }

  // Map view with 2-row lookahead
  if (phase === 'MAP_NAVIGATION') {
    lines.push('\nNext Routes (with upkeep & 1-step lookahead):');
    const edges = state.getAvailableEdges();
    for (const edge of edges) {
      const dest = getMapNode(state.sectorMap, edge.to_node_id);
      const upkeep = calculateTravelUpkeep(state.run.roster, edge.terrain);
      const nextTypes = (dest?.outgoing_edges ?? [])
        .map((ne) => {
          const nn = getMapNode(state.sectorMap, ne.to_node_id);
          return `${nn?.type.replace('NODE_', '') ?? '?'}(${ne.terrain.slice(0, 4)})`;
        })
        .join(', ');
      lines.push(
        `  - ${edge.to_node_id} [Row ${dest?.row} ${dest?.type}] via ${edge.terrain} (-${upkeep.fuel_cost} Fuel, -${upkeep.supply_cost} Sup) -> leads to: [${nextTypes}]`,
      );
    }
  }

  // Combat board
  if (state.combat && state.run.phase === 'COMBAT_STATE') {
    const c = state.combat;
    lines.push(
      `\nCOMBAT: ${c.encounter_id} | Turn ${c.turn} | CP: ${c.cp}/${c.max_cp} | LaneFire: [${c.lane_fire_count.join(',')}] | Escape: ${c.escape_progress}/${c.escape_target ?? 'LOCKED'}`,
    );
    if (c.pending_enemy_ambush) {
      lines.push('  WARNING: AMBUSH! Enemies act BEFORE Player Turn 1!');
    }
    if (c.active_powers.length > 0) {
      lines.push(`  Active Powers: ${c.active_powers.join(', ')}`);
    }
    if (c.tile_statuses.length > 0) {
      lines.push(
        `  Tile Statuses: ${c.tile_statuses.map((ts) => `${ts.side}@L${ts.lane}${ts.row === 0 ? 'F' : 'R'}:${ts.status_id}(${ts.duration})`).join(', ')}`,
      );
    }

    lines.push('  PLAYER UNITS:');
    for (const u of c.player_units) {
      if (u.current_hull <= 0) continue;
      const def = UNIT_BY_ID.get(u.unit_id);
      const statuses = u.status_effects.map((s) => `${s.id}(${s.stacks})`).join(',');
      const modDef = u.mod_id ? MOD_BY_ID.get(u.mod_id) : undefined;
      const effArmor = u.armor + u.temp_armor + (modDef?.armor_bonus ?? 0);
      const mod = modDef ? ` Mod:${modDef.name}` : '';
      lines.push(
        `    L${u.position.lane}${u.position.row === 0 ? 'F' : 'R'} ${def?.name ?? u.unit_id} [${u.instance_id}]: HP ${u.current_hull}/${u.max_hull} Arm ${effArmor} Shd ${u.shield}${statuses ? ` [${statuses}]` : ''}${mod}${u.cargo_assigned ? ` Cargo:${u.cargo_assigned}` : ''}`,
      );
    }

    lines.push('  ENEMY UNITS & INTENTS:');
    for (const e of c.enemy_units) {
      if (e.current_hull <= 0) continue;
      const def = ENEMY_BY_ID.get(e.enemy_id);
      const statuses = e.status_effects.map((s) => `${s.id}(${s.stacks})`).join(',');
      const intent = e.current_intent;
      let intentDesc = 'none';
      if (intent) {
        const tgt = intent.locked_target ?? intent.preview_target;
        const tgtStr = tgt ? `-> L${tgt.lane}${tgt.row === 0 ? 'F' : 'R'}` : '';
        const flank = intent.isFlanking ? ' [ENFILADE FLANK +3!]' : '';
        const kind = intent.action.targeting ?? (intent.action.move_to_empty_lane ? 'MOVE_AND_FIRE' : 'ACTION');
        const extras = [
          intent.action.armor_pierce ? `AP${intent.action.armor_pierce}` : '',
          intent.action.status_id ? `+${intent.action.status_id}` : '',
          intent.action.shield ? `+${intent.action.shield}Shd` : '',
          intent.action.summon_enemy_id ? `+SUMMON` : '',
          intent.action.telegraphed ? 'LOCKED' : '',
        ]
          .filter(Boolean)
          .join(' ');
        intentDesc = `${kind} dmg=${intent.action.damage ?? 0}${extras ? ` ${extras}` : ''} ${tgtStr}${flank}`;
      }
      lines.push(
        `    L${e.position.lane}${e.position.row === 0 ? 'F' : 'R'} ${def?.name ?? e.enemy_id} [${e.instance_id}]: HP ${e.current_hull}/${e.max_hull} Arm ${e.armor} Shd ${e.shield}${statuses ? ` [${statuses}]` : ''} | Intent: ${intentDesc}`,
      );
    }

    lines.push(`  HAND (${c.hand.length}) | Draw:${c.draw_pile.length} Discard:${c.discard_pile.length} Exhaust:${c.exhaust_pile.length}:`);
    for (const h of c.hand) {
      const baseDef = CARD_BY_ID.get(h.card_id);
      const def = baseDef ? getEffectiveCardDef(baseDef, h.upgraded) : undefined;
      lines.push(
        `    - ${def?.name ?? h.card_id}${h.upgraded ? '+' : ''} [${h.card_id}] (${def?.cp_cost ?? 'X'}CP, ${def?.targeting}): ${def?.description ?? ''}`,
      );
    }

    const recentLog = c.log.slice(-6);
    if (recentLog.length > 0) {
      lines.push('  RECENT COMBAT LOG:');
      for (const l of recentLog) lines.push(`    > ${l}`);
    }
  }

  // Event details
  if (state.activeEventId) {
    const evt = EVENT_BY_ID.get(state.activeEventId);
    if (evt) {
      lines.push(`\nEVENT: ${evt.name} (${evt.id})`);
      lines.push(`  ${evt.description}`);
      if (state.lastEventSummary) {
        lines.push(`  Outcome: ${state.lastEventSummary}`);
      }
    }
  }

  // Settlement details
  if (phase === 'SETTLEMENT_STATE' && state.settlement) {
    const s = state.settlement;
    lines.push(
      `\nSETTLEMENT (Trade ${s.trade_locked ? 'LOCKED — bounty>=2' : 'OPEN'}):`,
    );
    if (s.recruitable_unit && !s.recruitable_unit.sold) {
      const u = UNIT_BY_ID.get(s.recruitable_unit.unit_id);
      lines.push(`  Recruit: ${u?.name ?? s.recruitable_unit.unit_id} (${s.recruitable_unit.price} Scrap)`);
    }
    lines.push(
      `  Cards: ${s.cards.filter((c) => !c.sold).map((c) => `${CARD_BY_ID.get(c.card_id)?.name ?? c.card_id}(${c.price})`).join(', ') || 'none'}`,
    );
    lines.push(
      `  Mods: ${s.mods.filter((m) => !m.sold).map((m) => `${MOD_BY_ID.get(m.mod_id)?.name ?? m.mod_id}(${m.price})`).join(', ') || 'none'}`,
    );
  }

  // Rewards details
  if (phase === 'POST_NODE_REWARDS' && state.pendingRewards) {
    const pr = state.pendingRewards;
    lines.push(
      `\nREWARDS: +${pr.scrap} Scrap, +${pr.fuel} Fuel, +${pr.supplies} Sup, +${pr.ammo} Ammo${pr.relic_id ? ` | Relic: ${RELIC_BY_ID.get(pr.relic_id)?.name}` : ''}${pr.mod_id ? ` | Mod: ${MOD_BY_ID.get(pr.mod_id)?.name}` : ''}`,
    );
  }

  lines.push(`\nLEGAL ACTIONS (${actions.length}):`);
  actions.forEach((a, idx) => {
    lines.push(`  [${idx}] ${a.label}`);
  });

  if (session.violations.length > 0) {
    lines.push(`\n!!! INVARIANT VIOLATIONS (${session.violations.length}) !!!`);
    for (const v of session.violations.slice(-3)) {
      lines.push(`  [${v.severity}] ${v.code}: ${v.message}`);
    }
  }

  return lines.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  const getArg = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };

  const sessionPath = getArg('--session');
  if (!cmd || !sessionPath) {
    console.error(
      'Usage:\n' +
        '  node scripts/playtest/run.mjs cli init --session <file> --seed <n>\n' +
        '  node scripts/playtest/run.mjs cli state --session <file>\n' +
        '  node scripts/playtest/run.mjs cli act --session <file> --action <idx[,idx2,...]>\n' +
        '  node scripts/playtest/run.mjs cli map --session <file>',
    );
    process.exit(1);
  }

  if (cmd === 'init') {
    const seed = Number(getArg('--seed') ?? 1001);
    useGameStore.getState().resetRun(seed);
    const session: CliSessionFile = {
      seed,
      step: 0,
      store: extractSerializableSlice(useGameStore.getState()),
      history: [],
      violations: [],
    };
    saveSession(sessionPath, session);
    console.log(formatStateSummary(session));
    return;
  }

  const session = loadSession(sessionPath);

  if (cmd === 'state') {
    console.log(formatStateSummary(session));
    return;
  }

  if (cmd === 'map') {
    const state = useGameStore.getState();
    console.log(`=== FULL SECTOR ${state.sectorMap.sector} MAP (${state.sectorMap.name}, seed=${session.seed}) ===`);
    const maxRow = state.sectorMap.boss_row;
    for (let row = 1; row <= maxRow; row++) {
      const rowNodes = state.sectorMap.nodes.filter((n) => n.row === row);
      const desc = rowNodes
        .map((n) => {
          const outs = n.outgoing_edges
            .map((e) => `${e.to_node_id}(${e.terrain.slice(0, 4)})`)
            .join(',');
          const mark = n.id === state.run.current_node_id ? '*' : '';
          return `${mark}${n.id}[${n.type.replace('NODE_', '')}]->{${outs}}`;
        })
        .join(' | ');
      console.log(`Row ${String(row).padStart(2, '0')}: ${desc}`);
    }
    return;
  }

  if (cmd === 'act') {
    const actionStr = getArg('--action');
    if (actionStr === undefined) {
      console.error('Missing --action <index>');
      process.exit(1);
    }
    const indices = actionStr.split(',').map((x) => Number(x.trim()));
    for (const idx of indices) {
      const state = useGameStore.getState();
      const { phase, actions } = enumerateLegalActions(state);
      if (phase === 'GAME_OVER' || phase === 'ACT1_VICTORY') {
        break;
      }
      const chosen = actions[idx];
      if (!chosen) {
        console.error(`Invalid action index ${idx} (valid: 0..${actions.length - 1}) in phase ${phase}`);
        process.exit(1);
      }
      applyPlaytestAction(state, chosen);
      session.step += 1;
      const nextState = useGameStore.getState();
      const nextPhase = detectPlaytestPhase(nextState);
      const vios = verifyStateInvariants(
        nextState,
        nextPhase,
        session.seed,
        session.step,
        chosen.label,
      );
      session.violations.push(...vios);
      session.history.push({
        step: session.step,
        phase,
        action: chosen.label,
        banner: nextState.statusBanner,
      });
    }
    session.store = extractSerializableSlice(useGameStore.getState());
    saveSession(sessionPath, session);
    console.log(formatStateSummary(session));
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}

main();
