import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createSeededRng } from '../../src/engine/combat';
import { calculateFinalScore } from '../../src/engine/economy';
import { getMapNode } from '../../src/engine/map';
import { useGameStore } from '../../src/store/useGameStore';
import { applyPlaytestAction, detectPlaytestPhase } from './actionEnumerator';
import { verifyStateInvariants } from './invariants';
import { selectPolicyAction, type PolicyContext, type PolicyTierId } from './policies';
import type {
  EncounterTelemetry,
  EventTelemetry,
  InvariantViolation,
  RowSnapshot,
  RunTelemetry,
  SettlementTelemetry,
} from './types';

const MAX_STEPS_PER_RUN = 1200;
const MAX_TURNS_PER_COMBAT = 45;

export function simulateAct1Run(seed: number, tier: PolicyTierId): RunTelemetry {
  useGameStore.getState().resetRun(seed);

  const ctx: PolicyContext = {
    tier,
    rng: createSeededRng(seed * 7919 + tier.length * 131),
    deploymentStepsTaken: 0,
    settlementStepsTaken: 0,
    combatTurnStartAmmo: 0,
  };

  const violations: InvariantViolation[] = [];
  const encounters: EncounterTelemetry[] = [];
  const events: EventTelemetry[] = [];
  const settlements: SettlementTelemetry[] = [];
  const rowSnapshots: RowSnapshot[] = [];
  const cardsDrafted: string[] = [];
  const bivouacActions: string[] = [];
  let draftsSkipped = 0;
  let fuelDeficitTravels = 0;
  let supplyDeficitTravels = 0;
  let bountyAmbushes = 0;
  let maxRowReached = 0;
  let reachedBoss = false;
  let bossOutcome: string | null = null;
  let deathCause: string | null = null;
  let deathEncounterId: string | null = null;

  let activeEnc: {
    row: number;
    nodeId: string;
    encounterId: string;
    nodeType: string;
    terrain: EncounterTelemetry['terrain'];
    startHullSum: number;
    startAliveCount: number;
    startCargo: number;
    startAmmo: number;
    startFuel: number;
    cardsPlayed: number;
    cardIdsPlayed: string[];
    hadExhaustion: boolean;
    hadZeroFuel: boolean;
  } | null = null;

  let activeSettlement: SettlementTelemetry | null = null;
  let activeSettlementScrapStart = 0;

  let step = 0;
  let outcome: RunTelemetry['outcome'] = 'STALLED';
  let errorMessage: string | undefined;

  try {
    while (step < MAX_STEPS_PER_RUN) {
      const state = useGameStore.getState();
      const phase = detectPlaytestPhase(state);

      if (phase === 'ACT1_VICTORY') {
        outcome = 'ACT1_VICTORY';
        break;
      }
      if (phase === 'GAME_OVER') {
        outcome = 'DEFEAT';
        if (!deathCause) {
          if (state.run.resources.cargo <= 0) {
            deathCause = 'CARGO_LOST';
          } else if (state.run.roster.every((u) => u.current_hull <= 0)) {
            deathCause = 'ROSTER_WIPED';
          } else {
            deathCause = state.statusBanner ?? 'UNKNOWN_DEFEAT';
          }
        }
        break;
      }

      // Check combat stall guard
      if (state.combat && state.combat.turn > MAX_TURNS_PER_COMBAT) {
        if (activeEnc) {
          const endHull = state.combat.player_units.reduce((s, u) => s + u.current_hull, 0);
          const endAlive = state.combat.player_units.filter((u) => u.current_hull > 0).length;
          encounters.push({
            seed,
            tier,
            row: activeEnc.row,
            nodeId: activeEnc.nodeId,
            encounterId: activeEnc.encounterId,
            nodeType: activeEnc.nodeType,
            terrain: activeEnc.terrain,
            outcome: 'STALLED',
            turns: state.combat.turn,
            hullLost: Math.max(0, activeEnc.startHullSum - endHull),
            startingHullSum: activeEnc.startHullSum,
            endingHullSum: endHull,
            unitsLost: Math.max(0, activeEnc.startAliveCount - endAlive),
            cargoLost: Math.max(0, activeEnc.startCargo - state.combat.resources.cargo),
            ammoSpent: Math.max(0, activeEnc.startAmmo - state.combat.resources.ammo),
            fuelSpent: Math.max(0, activeEnc.startFuel - state.combat.resources.fuel),
            cardsPlayed: activeEnc.cardsPlayed,
            cardIdsPlayed: activeEnc.cardIdsPlayed,
            hadZeroSuppliesExhaustion: activeEnc.hadExhaustion,
            hadZeroFuelLock: activeEnc.hadZeroFuel,
          });
        }
        violations.push({
          code: 'COMBAT_TURN_CAP_STALL',
          severity: 'P1',
          message: `Combat ${state.combat.encounter_id} exceeded ${MAX_TURNS_PER_COMBAT} turns`,
          seed,
          step,
          phase,
          nodeId: state.run.current_node_id,
          encounterId: state.combat.encounter_id,
        });
        outcome = 'STALLED';
        deathCause = `STALLED_IN_${state.combat.encounter_id}`;
        break;
      }

      const { action } = selectPolicyAction(state, ctx);
      if (!action) {
        violations.push({
          code: 'NO_LEGAL_ACTIONS',
          severity: 'P0',
          message: `No legal actions available in non-terminal phase ${phase}`,
          seed,
          step,
          phase,
          nodeId: state.run.current_node_id,
          encounterId: state.combat?.encounter_id,
        });
        outcome = 'STALLED';
        break;
      }

      const prevState = state;

      // Track pre-action context
      if (action.type === 'REPOSITION_UNIT') {
        ctx.deploymentStepsTaken += 1;
      } else if (phase !== 'DEPLOYMENT') {
        ctx.deploymentStepsTaken = 0;
      }

      if (phase === 'SETTLEMENT_STATE') {
        ctx.settlementStepsTaken += 1;
        if (!activeSettlement) {
          const curNode = getMapNode(state.sectorMap, state.run.current_node_id);
          activeSettlement = {
            row: curNode?.row ?? maxRowReached,
            tradeLocked: Boolean(state.settlement?.trade_locked),
            raided: false,
            militiaAmbush: false,
            scrapSpent: 0,
            boughtFuel: 0,
            boughtSupplies: 0,
            boughtAmmo: 0,
            repairedSteps: 0,
            cardsBought: [],
            modsBought: [],
            unitHired: null,
            cargoSold: 0,
          };
          activeSettlementScrapStart = state.run.resources.scrap;
        }
      } else {
        ctx.settlementStepsTaken = 0;
      }

      if (action.type === 'PLAY_CARD' && activeEnc) {
        activeEnc.cardsPlayed += 1;
        activeEnc.cardIdsPlayed.push(action.cardId);
      }

      // Execute action
      applyPlaytestAction(useGameStore.getState(), action);
      step += 1;

      const nextState = useGameStore.getState();
      const nextPhase = detectPlaytestPhase(nextState);

      // Post-action invariant verification
      const stepViolations = verifyStateInvariants(
        nextState,
        nextPhase,
        seed,
        step,
        action.label,
      );
      if (stepViolations.length > 0) {
        violations.push(...stepViolations);
      }

      // Telemetry updates
      if (action.type === 'TRAVEL_EDGE') {
        const dest = getMapNode(nextState.sectorMap, action.edge.to_node_id);
        const destRow = dest?.row ?? maxRowReached;
        if (destRow > maxRowReached) maxRowReached = destRow;
        if (dest?.type === 'NODE_BOSS') reachedBoss = true;

        if (nextState.statusBanner?.includes('Deficit hull damage')) {
          if (prevState.run.resources.fuel <= 0 || nextState.run.resources.fuel === 0) {
            fuelDeficitTravels += 1;
          }
          if (prevState.run.resources.supplies <= 0 || nextState.run.resources.supplies === 0) {
            supplyDeficitTravels += 1;
          }
        }
        if (nextState.statusBanner?.includes('BOUNTY HUNTER AMBUSH')) {
          bountyAmbushes += 1;
        }
        if (nextState.run.phase === 'GAME_OVER') {
          deathCause = 'TRAVEL_DEFICIT_DEATH';
        }

        const alive = nextState.run.roster.filter((u) => u.current_hull > 0);
        rowSnapshots.push({
          row: destRow,
          nodeType: dest?.type ?? 'UNKNOWN',
          scrap: nextState.run.resources.scrap,
          fuel: nextState.run.resources.fuel,
          supplies: nextState.run.resources.supplies,
          ammo: nextState.run.resources.ammo,
          cargo: nextState.run.resources.cargo,
          bounty: nextState.run.resources.bounty,
          aliveUnits: alive.length,
          totalHull: alive.reduce((s, u) => s + u.current_hull, 0),
          maxHull: alive.reduce((s, u) => s + u.max_hull, 0),
          deckSize: nextState.run.deck.length,
        });
      }

      // Detect combat start
      if (!prevState.combat && nextState.combat) {
        const curNode = getMapNode(nextState.sectorMap, nextState.run.current_node_id);
        const hasExh =
          nextState.combat.draw_pile.some((c) => c.card_id === 'card_exhaustion') ||
          nextState.combat.hand.some((c) => c.card_id === 'card_exhaustion');
        activeEnc = {
          row: curNode?.row ?? maxRowReached,
          nodeId: nextState.run.current_node_id,
          encounterId: nextState.combat.encounter_id,
          nodeType: curNode?.type ?? 'SPECIAL',
          terrain: nextState.lastEdge?.terrain ?? null,
          startHullSum: nextState.combat.player_units.reduce((s, u) => s + u.current_hull, 0),
          startAliveCount: nextState.combat.player_units.filter((u) => u.current_hull > 0).length,
          startCargo: nextState.combat.resources.cargo,
          startAmmo: nextState.combat.resources.ammo,
          startFuel: nextState.combat.resources.fuel,
          cardsPlayed: 0,
          cardIdsPlayed: [],
          hadExhaustion: hasExh,
          hadZeroFuel: nextState.combat.resources.fuel === 0,
        };
      }

      if (nextState.combat && activeEnc && nextState.combat.resources.fuel === 0) {
        activeEnc.hadZeroFuel = true;
      }

      // Detect combat end (upon FINALIZE_COMBAT)
      if (action.type === 'FINALIZE_COMBAT' && prevState.combat && activeEnc) {
        const c = prevState.combat;
        const endHull = c.player_units.reduce((s, u) => s + u.current_hull, 0);
        const endAlive = c.player_units.filter((u) => u.current_hull > 0).length;
        const encOutcome =
          c.phase === 'VICTORY_ELIMINATION' ||
          c.phase === 'VICTORY_ESCAPED' ||
          c.phase === 'DEFEAT'
            ? c.phase
            : 'DEFEAT';

        encounters.push({
          seed,
          tier,
          row: activeEnc.row,
          nodeId: activeEnc.nodeId,
          encounterId: activeEnc.encounterId,
          nodeType: activeEnc.nodeType,
          terrain: activeEnc.terrain,
          outcome: encOutcome,
          turns: c.turn,
          hullLost: Math.max(0, activeEnc.startHullSum - endHull),
          startingHullSum: activeEnc.startHullSum,
          endingHullSum: endHull,
          unitsLost: Math.max(0, activeEnc.startAliveCount - endAlive),
          cargoLost: Math.max(0, activeEnc.startCargo - c.resources.cargo),
          ammoSpent: Math.max(0, activeEnc.startAmmo - c.resources.ammo),
          fuelSpent: Math.max(0, activeEnc.startFuel - c.resources.fuel),
          cardsPlayed: activeEnc.cardsPlayed,
          cardIdsPlayed: activeEnc.cardIdsPlayed,
          hadZeroSuppliesExhaustion: activeEnc.hadExhaustion,
          hadZeroFuelLock: activeEnc.hadZeroFuel,
        });

        if (activeEnc.encounterId === 'boss_s1_tollgate') {
          bossOutcome = encOutcome;
        }
        if (encOutcome === 'DEFEAT') {
          deathEncounterId = activeEnc.encounterId;
          deathCause =
            c.resources.cargo <= 0
              ? `COMBAT_CARGO_LOST_${activeEnc.encounterId}`
              : `COMBAT_WIPED_${activeEnc.encounterId}`;
        }
        activeEnc = null;
      }

      // Track reward drafts
      if (action.type === 'CLAIM_REWARD_CARD') {
        if (action.cardId === 'SKIP') {
          if ((prevState.pendingRewards?.card_draft_ids.length ?? 0) > 0) {
            draftsSkipped += 1;
          }
        } else {
          cardsDrafted.push(action.cardId);
        }
      }

      // Track event choices
      if (action.type === 'CHOOSE_EVENT_OPTION' && prevState.activeEventId) {
        events.push({
          eventId: prevState.activeEventId,
          choiceId: action.choiceId,
          triggeredCombat: Boolean(nextState.combat),
          bountyAfter: nextState.run.resources.bounty,
        });
        if (nextState.run.phase === 'GAME_OVER') {
          deathCause = `EVENT_DEATH_${prevState.activeEventId}_${action.choiceId}`;
        }
      }

      // Track settlement purchases & exit
      if (activeSettlement) {
        if (action.type === 'BUY_SUPPLY') {
          if (action.resource === 'fuel') activeSettlement.boughtFuel += action.qty;
          if (action.resource === 'supplies') activeSettlement.boughtSupplies += action.qty;
          if (action.resource === 'ammo') activeSettlement.boughtAmmo += action.qty;
        } else if (action.type === 'REPAIR_UNIT') {
          activeSettlement.repairedSteps += action.steps;
        } else if (action.type === 'BUY_CARD') {
          activeSettlement.cardsBought.push(action.cardId);
        } else if (action.type === 'BUY_MOD') {
          activeSettlement.modsBought.push(action.modId);
        } else if (action.type === 'HIRE_UNIT') {
          activeSettlement.unitHired = action.unitId;
        } else if (action.type === 'SELL_CARGO') {
          activeSettlement.cargoSold += 1;
        } else if (action.type === 'RAID_SETTLEMENT') {
          activeSettlement.raided = true;
          activeSettlement.militiaAmbush = Boolean(nextState.combat);
          activeSettlement.scrapSpent = Math.max(
            0,
            activeSettlementScrapStart - nextState.run.resources.scrap,
          );
          settlements.push(activeSettlement);
          activeSettlement = null;
        } else if (action.type === 'LEAVE_SETTLEMENT') {
          activeSettlement.scrapSpent = Math.max(
            0,
            activeSettlementScrapStart - nextState.run.resources.scrap,
          );
          settlements.push(activeSettlement);
          activeSettlement = null;
        }
      }

      // Track bivouac choices
      if (action.type === 'BIVOUAC_ACTION') {
        bivouacActions.push(action.action.type);
      }
    }
  } catch (err) {
    outcome = 'ERROR';
    errorMessage = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    const st = useGameStore.getState();
    violations.push({
      code: 'UNCAUGHT_EXCEPTION',
      severity: 'P0',
      message: errorMessage,
      seed,
      step,
      phase: detectPlaytestPhase(st),
      nodeId: st.run.current_node_id,
      encounterId: st.combat?.encounter_id,
    });
  }

  const finalState = useGameStore.getState();
  const bonusScore = finalState.run.score_log.reduce((s, e) => s + e.points, 0);
  const finalScore = calculateFinalScore({
    is_victory: outcome === 'ACT1_VICTORY',
    cargo_remaining: finalState.run.resources.cargo,
    sectors_cleared: finalState.stats.sectors_cleared,
    skirmishes_won: finalState.stats.skirmishes_won,
    elites_won: finalState.stats.elites_won,
    bosses_won: finalState.stats.bosses_won,
    remaining_scrap: finalState.run.resources.scrap,
    escapes_used: finalState.stats.escapes_used,
    difficulty_multiplier: 1,
    bonus_score_points: bonusScore,
  });

  return {
    seed,
    tier,
    outcome,
    deathCause,
    deathRow: maxRowReached,
    deathEncounterId,
    maxRowReached,
    reachedBoss,
    bossOutcome,
    totalSteps: step,
    totalCombats: encounters.length,
    combatsWon: encounters.filter((e) => e.outcome === 'VICTORY_ELIMINATION').length,
    combatsEscaped: encounters.filter((e) => e.outcome === 'VICTORY_ESCAPED').length,
    elitesAttempted: encounters.filter((e) => e.nodeType === 'NODE_ELITE').length,
    elitesWon: encounters.filter(
      (e) => e.nodeType === 'NODE_ELITE' && e.outcome === 'VICTORY_ELIMINATION',
    ).length,
    bountyAmbushes,
    fuelDeficitTravels,
    supplyDeficitTravels,
    finalScore,
    finalResources: { ...finalState.run.resources },
    finalAliveUnits: finalState.run.roster.filter((u) => u.current_hull > 0).length,
    finalRosterUnitIds: finalState.run.roster
      .filter((u) => u.current_hull > 0)
      .map((u) => u.unit_id),
    finalMods: finalState.run.roster
      .map((u) => u.mod_id)
      .filter((m): m is string => Boolean(m)),
    finalRelics: [...finalState.run.relics],
    finalDeckSize: finalState.run.deck.length,
    cardsDrafted,
    draftsSkipped,
    bivouacActions,
    encounters,
    events,
    settlements,
    rowSnapshots,
    violations,
    errorMessage,
  };
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function pct(part: number, total: number): string {
  if (total === 0) return '0.0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

function main() {
  const args = process.argv.slice(2);
  let startSeed = 1001;
  let count = 200;
  let outPath = '.playtest-results/batch_act1.json';
  let tiersArg = 'tier0_random,tier1_reactive,tier2_tactical,tier3_strategic';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--start-seed' && args[i + 1]) startSeed = Number(args[++i]);
    else if (args[i] === '--count' && args[i + 1]) count = Number(args[++i]);
    else if (args[i] === '--out' && args[i + 1]) outPath = args[++i]!;
    else if (args[i] === '--tiers' && args[i + 1]) tiersArg = args[++i]!;
  }

  const tiers = tiersArg.split(',') as PolicyTierId[];
  const allRuns: RunTelemetry[] = [];
  const t0 = Date.now();

  for (const tier of tiers) {
    for (let i = 0; i < count; i++) {
      const seed = startSeed + i;
      const res = simulateAct1Run(seed, tier);
      allRuns.push(res);
    }
  }

  const elapsedMs = Date.now() - t0;

  // Print concise tier comparison table
  console.log(`\n=== ACT 1 BATCH PLAYTEST (${tiers.length} tiers x ${count} seeds = ${allRuns.length} runs in ${(elapsedMs / 1000).toFixed(2)}s) ===\n`);
  console.log(
    '| Tier | Win Rate | Reach Boss | Boss Clear | Avg Row | Avg Score | Avg Cargo (Win) | Fuel Deficits | Supply Deficits | Violations |',
  );
  console.log(
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  );

  const tierSummaries: Record<string, unknown> = {};

  for (const tier of tiers) {
    const runs = allRuns.filter((r) => r.tier === tier);
    const wins = runs.filter((r) => r.outcome === 'ACT1_VICTORY');
    const reached = runs.filter((r) => r.reachedBoss);
    const vioCount = runs.reduce((s, r) => s + r.violations.length, 0);
    const summary = {
      runs: runs.length,
      wins: wins.length,
      winRate: wins.length / Math.max(1, runs.length),
      reachedBoss: reached.length,
      reachBossRate: reached.length / Math.max(1, runs.length),
      bossClearRate: wins.length / Math.max(1, reached.length),
      avgMaxRow: Number(avg(runs.map((r) => r.maxRowReached)).toFixed(2)),
      avgScore: Number(avg(runs.map((r) => r.finalScore)).toFixed(1)),
      avgCargoOnWin: Number(avg(wins.map((r) => r.finalResources.cargo)).toFixed(2)),
      avgFuelDeficits: Number(avg(runs.map((r) => r.fuelDeficitTravels)).toFixed(2)),
      avgSupplyDeficits: Number(avg(runs.map((r) => r.supplyDeficitTravels)).toFixed(2)),
      violations: vioCount,
    };
    tierSummaries[tier] = summary;

    console.log(
      `| ${tier} | ${pct(wins.length, runs.length)} (${wins.length}/${runs.length}) | ${pct(reached.length, runs.length)} | ${pct(wins.length, reached.length)} | ${summary.avgMaxRow} | ${summary.avgScore} | ${summary.avgCargoOnWin} | ${summary.avgFuelDeficits} | ${summary.avgSupplyDeficits} | ${vioCount} |`,
    );
  }

  // Violation summary by code
  const vioByCode = new Map<string, InvariantViolation[]>();
  for (const r of allRuns) {
    for (const v of r.violations) {
      const list = vioByCode.get(v.code) ?? [];
      list.push(v);
      vioByCode.set(v.code, list);
    }
  }
  console.log('\n=== INVARIANT VIOLATIONS ===');
  if (vioByCode.size === 0) {
    console.log('None!');
  } else {
    for (const [code, list] of vioByCode.entries()) {
      const sample = list[0]!;
      console.log(
        `- [${sample.severity}] ${code}: ${list.length} occurrences (sample seed=${sample.seed}, step=${sample.step}, node=${sample.nodeId}: ${sample.message})`,
      );
    }
  }

  // Encounter lethality summary
  console.log('\n=== ENCOUNTER LETHALITY (ALL TIERS COMBINED / TIER 2+3) ===');
  const encIds = [...new Set(allRuns.flatMap((r) => r.encounters.map((e) => e.encounterId)))].sort();
  for (const eid of encIds) {
    const allE = allRuns.flatMap((r) => r.encounters.filter((e) => e.encounterId === eid));
    const skilledE = allRuns
      .filter((r) => r.tier === 'tier2_tactical' || r.tier === 'tier3_strategic')
      .flatMap((r) => r.encounters.filter((e) => e.encounterId === eid));
    const allLoss = allE.filter((e) => e.outcome === 'DEFEAT').length;
    const skLoss = skilledE.filter((e) => e.outcome === 'DEFEAT').length;
    console.log(
      `- ${eid}: n=${allE.length} | All Loss=${pct(allLoss, allE.length)} AvgTurns=${avg(allE.map((e) => e.turns)).toFixed(1)} AvgHullLost=${avg(allE.map((e) => e.hullLost)).toFixed(1)} | Skilled(T2+T3) n=${skilledE.length} Loss=${pct(skLoss, skilledE.length)} AvgTurns=${avg(skilledE.map((e) => e.turns)).toFixed(1)} AvgHullLost=${avg(skilledE.map((e) => e.hullLost)).toFixed(1)} AvgCargoLost=${avg(skilledE.map((e) => e.cargoLost)).toFixed(2)}`,
    );
  }

  // Save full JSON telemetry
  const absOut = resolve(process.cwd(), outPath);
  mkdirSync(dirname(absOut), { recursive: true });
  writeFileSync(
    absOut,
    JSON.stringify(
      {
        meta: { startSeed, count, tiers, elapsedMs, timestamp: new Date().toISOString() },
        tierSummaries,
        runs: allRuns,
      },
      null,
      2,
    ),
  );
  console.log(`\nSaved full telemetry to ${absOut}`);
}

main();
