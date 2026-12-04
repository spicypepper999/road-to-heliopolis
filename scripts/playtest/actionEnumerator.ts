import {
  CARD_BY_ID,
  EVENT_BY_ID,
  MOD_BY_ID,
  UNIT_BY_ID,
} from '../../src/data';
import {
  canPlayCard,
  doesUnitMatchCard,
  getAlivePlayerUnits,
  getEffectiveCardDef,
  getPlayerUnitAt,
  getValidEnemyTargets,
  isAdjacentIncludingDiagonal,
  isOrthogonallyAdjacent,
  ROW_FRONT,
  ROW_REAR,
  type CombatState,
  type CombatUnitState,
  type PlayCardOptions,
} from '../../src/engine/combat';
import {
  canSelectEventChoice,
  SETTLEMENT_REPAIR_SCRAP_PER_2_HULL,
  SETTLEMENT_SUPPLY_PRICES,
} from '../../src/engine/economy';
import { getMapNode } from '../../src/engine/map';
import type { GameStoreState } from '../../src/store/useGameStore';
import type { LaneIndex, RelativeTileCoordinate, RowIndex } from '../../src/types';
import type { PlaytestAction, PlaytestPhase } from './types';

const ALL_TILES: RelativeTileCoordinate[] = [
  { lane: 0, row: ROW_FRONT },
  { lane: 1, row: ROW_FRONT },
  { lane: 2, row: ROW_FRONT },
  { lane: 0, row: ROW_REAR },
  { lane: 1, row: ROW_REAR },
  { lane: 2, row: ROW_REAR },
];

export function detectPlaytestPhase(state: GameStoreState): PlaytestPhase {
  if (state.run.phase === 'GAME_OVER') {
    return 'GAME_OVER';
  }
  if (state.run.sector > 1 || state.run.phase === 'VICTORY_SCORE') {
    return 'ACT1_VICTORY';
  }
  if (state.activeEventId) {
    if (state.pendingModDraftIds && state.pendingModDraftIds.length > 0) {
      return 'EVENT_MOD_DRAFT';
    }
    if (state.lastEventSummary !== null) {
      return 'EVENT_SUMMARY';
    }
    return 'EVENT_CHOICE';
  }
  if (state.run.phase === 'COMBAT_STATE' && state.combat) {
    if (state.combat.phase === 'DEPLOYMENT') {
      return 'DEPLOYMENT';
    }
    if (state.combat.phase === 'PLAYER_TURN') {
      return 'PLAYER_TURN';
    }
    if (
      state.combat.phase === 'VICTORY_ELIMINATION' ||
      state.combat.phase === 'VICTORY_ESCAPED' ||
      state.combat.phase === 'DEFEAT'
    ) {
      return 'COMBAT_TERMINAL';
    }
  }
  if (state.run.phase === 'POST_NODE_REWARDS') {
    return 'POST_NODE_REWARDS';
  }
  if (state.run.phase === 'SETTLEMENT_STATE' && state.settlement) {
    return 'SETTLEMENT_STATE';
  }
  if (state.run.phase === 'BIVOUAC_STATE') {
    return 'BIVOUAC_STATE';
  }
  if (state.run.phase === 'MAP_NAVIGATION') {
    return 'MAP_NAVIGATION';
  }
  return 'UNKNOWN_STUCK';
}

function tileStr(t: RelativeTileCoordinate): string {
  return `L${t.lane}${t.row === 0 ? 'F' : 'R'}`;
}

function unitLabel(u: { instance_id: string; unit_id: string; position: RelativeTileCoordinate }): string {
  const name = UNIT_BY_ID.get(u.unit_id)?.name ?? u.unit_id;
  return `${name}@${tileStr(u.position)}`;
}

function enumerateCombatCardPlays(combat: CombatState): PlaytestAction[] {
  const actions: PlaytestAction[] = [];
  const alivePlayers = getAlivePlayerUnits(combat);
  const seenCardKeys = new Set<string>();

  for (const cardInst of combat.hand) {
    const baseDef = CARD_BY_ID.get(cardInst.card_id);
    if (!baseDef) {
      continue;
    }
    const def = getEffectiveCardDef(baseDef, cardInst.upgraded);
    if (def.cp_cost === null || def.keywords.includes('UNPLAYABLE')) {
      continue;
    }

    // Deduplicate identical card_id + upgraded status in hand to avoid combinatorial explosion
    const handDedupeKey = `${cardInst.card_id}:${cardInst.upgraded ? 1 : 0}`;
    if (seenCardKeys.has(handDedupeKey)) {
      continue;
    }
    seenCardKeys.add(handDedupeKey);

    const eligibleSources: (CombatUnitState | null)[] =
      def.unit_tag === 'UNIVERSAL' || def.unit_tag === 'STATUS'
        ? [null]
        : alivePlayers.filter((u) => doesUnitMatchCard(u, def));

    const tryPush = (options: PlayCardOptions, desc: string) => {
      const check = canPlayCard(combat, cardInst.instance_id, options);
      if (check.valid) {
        actions.push({
          type: 'PLAY_CARD',
          cardInstanceId: cardInst.instance_id,
          cardId: cardInst.card_id,
          options,
          label: `Play ${def.name}${cardInst.upgraded ? '+' : ''} (${check.effectiveCpCost ?? def.cp_cost}CP${desc})`,
        });
      }
    };

    const isMove = def.effects.some((e) => e.type === 'MOVE' || e.type === 'SWAP');
    const allowsSwap = def.effects.some((e) => e.type === 'SWAP');
    const isDiscard = def.effects.some((e) => e.type === 'DISCARD');

    // Special case: Rolling Barrage (row select via targetRow)
    if (def.id === 'card_lg_rolling_barrage') {
      for (const src of eligibleSources) {
        for (const row of [ROW_FRONT, ROW_REAR] as RowIndex[]) {
          const hasEnemyInRow = combat.enemy_units.some(
            (e) => e.current_hull > 0 && e.position.row === row,
          );
          if (!hasEnemyInRow) continue;
          const opts: PlayCardOptions = {
            sourceUnitId: src?.instance_id,
            targetRow: row,
            targetTile: { lane: 1, row },
          };
          tryPush(opts, ` by ${src ? unitLabel(src) : 'unit'} -> Row ${row === 0 ? 'FRONT' : 'REAR'}`);
        }
      }
      continue;
    }

    // Special case: Requisition Order (draw 3, discard 1)
    if (isDiscard) {
      const otherCards = combat.hand.filter((c) => c.instance_id !== cardInst.instance_id);
      if (otherCards.length === 0) {
        tryPush({}, '');
      } else {
        const seenDisc = new Set<string>();
        for (const disc of otherCards) {
          if (seenDisc.has(disc.card_id)) continue;
          seenDisc.add(disc.card_id);
          const dName = CARD_BY_ID.get(disc.card_id)?.name ?? disc.card_id;
          tryPush({ discardCardInstanceId: disc.instance_id }, ` [discard ${dName}]`);
        }
      }
      continue;
    }

    // Special case: Movement / Swap cards
    if (isMove) {
      if (def.targeting === 'ALLY_ANY') {
        // Shift Formation or Motorized Pivot: targetUnitId chooses which unit moves
        for (const mover of alivePlayers) {
          if (def.id === 'card_lg_flank_maneuver') {
            const moverDef = UNIT_BY_ID.get(mover.unit_id);
            if (!moverDef?.tags.includes('VEHICLE')) continue;
          }
          for (const dest of ALL_TILES) {
            if (dest.lane === mover.position.lane && dest.row === mover.position.row) continue;
            const occupant = getPlayerUnitAt(combat, dest.lane, dest.row);
            if (occupant && !allowsSwap) continue;
            const validAdj = occupant
              ? isAdjacentIncludingDiagonal(mover.position, dest)
              : isOrthogonallyAdjacent(mover.position, dest);
            if (!validAdj) continue;
            const src = eligibleSources[0];
            tryPush(
              {
                sourceUnitId: src?.instance_id,
                targetUnitId: mover.instance_id,
                destinationTile: dest,
              },
              ` ${occupant ? 'swap' : 'move'} ${unitLabel(mover)} -> ${tileStr(dest)}`,
            );
          }
        }
      } else {
        // SELF movement cards: Double Time, Emergency Throttle, Hold the Line (swap)
        for (const src of eligibleSources) {
          if (!src) continue;
          let addedDest = false;
          for (const dest of ALL_TILES) {
            if (dest.lane === src.position.lane && dest.row === src.position.row) continue;
            const occupant = getPlayerUnitAt(combat, dest.lane, dest.row);
            if (def.id === 'card_lg_bayonet_screen' && !occupant) continue;
            if (occupant && !allowsSwap) continue;
            const validAdj = occupant
              ? isAdjacentIncludingDiagonal(src.position, dest)
              : isOrthogonallyAdjacent(src.position, dest);
            if (!validAdj) continue;
            tryPush(
              {
                sourceUnitId: src.instance_id,
                targetUnitId: occupant?.instance_id,
                destinationTile: dest,
              },
              ` ${unitLabel(src)} -> ${tileStr(dest)}`,
            );
            addedDest = true;
          }
          // Emergency Throttle can also be played even if surrounded? Check validation with no dest.
          if (!addedDest && def.id === 'card_lg_throttle') {
            tryPush({ sourceUnitId: src.instance_id }, ` ${unitLabel(src)} (escape)`);
          }
        }
      }
      continue;
    }

    // Standard targeting modes (including null targeting for playable STATUS cards like Overheat / Gridlock)
    switch (def.targeting) {
      case null:
      case 'SELF':
      case 'ALLY_ALL': {
        for (const src of eligibleSources) {
          tryPush(
            src ? { sourceUnitId: src.instance_id } : {},
            src ? ` on ${unitLabel(src)}` : '',
          );
        }
        break;
      }

      case 'ALLY_ANY': {
        for (const src of eligibleSources) {
          for (const ally of alivePlayers) {
            // Filter obvious invalid targets (Field Weld / Exhaust Smoke only target VEHICLE)
            if (def.id === 'card_lg_weld' || def.id === 'card_lg_smoke_screen') {
              const allyDef = UNIT_BY_ID.get(ally.unit_id);
              if (!allyDef?.tags.includes('VEHICLE')) continue;
            }
            tryPush(
              {
                sourceUnitId: src?.instance_id,
                targetUnitId: ally.instance_id,
              },
              ` -> ${unitLabel(ally)}`,
            );
          }
        }
        break;
      }

      case 'TILE_ANY': {
        for (const src of eligibleSources) {
          for (const tile of ALL_TILES) {
            const occ = getPlayerUnitAt(combat, tile.lane, tile.row);
            tryPush(
              {
                sourceUnitId: src?.instance_id,
                targetTile: tile,
              },
              ` -> ${tileStr(tile)}${occ ? `(${UNIT_BY_ID.get(occ.unit_id)?.name ?? occ.unit_id})` : ''}`,
            );
          }
        }
        break;
      }

      case 'LANE_SELECT': {
        for (const lane of [0, 1, 2] as LaneIndex[]) {
          tryPush({ targetLane: lane }, ` -> Lane ${lane}`);
        }
        break;
      }

      case 'DIRECT_SAME_LANE':
      case 'DIRECT_ADJACENT_LANE':
      case 'INDIRECT_ANY':
      case 'INDIRECT_AOE_CROSS':
      case 'ENEMY_ANY': {
        for (const src of eligibleSources) {
          const srcLane: LaneIndex = src ? src.position.lane : 1;
          const validTargets = getValidEnemyTargets(combat, def.targeting, srcLane);
          for (const t of validTargets) {
            tryPush(
              {
                sourceUnitId: src?.instance_id,
                targetTile: t,
              },
              `${src ? ` ${unitLabel(src)}` : ''} -> Enemy@${tileStr(t)}`,
            );
          }
        }
        break;
      }

      default:
        break;
    }
  }

  return actions;
}

export function enumerateLegalActions(
  state: GameStoreState,
  options: { includeDeploymentMoves?: boolean; maxSettlementActions?: boolean } = {},
): { phase: PlaytestPhase; actions: PlaytestAction[] } {
  const phase = detectPlaytestPhase(state);
  const actions: PlaytestAction[] = [];

  switch (phase) {
    case 'GAME_OVER':
    case 'ACT1_VICTORY':
    case 'UNKNOWN_STUCK':
      return { phase, actions };

    case 'MAP_NAVIGATION': {
      const edges = state.getAvailableEdges();
      for (const edge of edges) {
        const dest = getMapNode(state.sectorMap, edge.to_node_id);
        actions.push({
          type: 'TRAVEL_EDGE',
          edge,
          label: `Travel to ${edge.to_node_id} (Row ${dest?.row ?? '?'} ${dest?.type ?? '?'}) via ${edge.terrain}`,
        });
      }
      return { phase, actions };
    }

    case 'DEPLOYMENT': {
      actions.push({ type: 'CONFIRM_DEPLOYMENT', label: 'Start Battle (confirm deployment)' });
      if (options.includeDeploymentMoves !== false && state.combat) {
        const alive = getAlivePlayerUnits(state.combat);
        for (const u of alive) {
          for (const tile of ALL_TILES) {
            if (tile.lane === u.position.lane && tile.row === u.position.row) continue;
            actions.push({
              type: 'REPOSITION_UNIT',
              unitInstanceId: u.instance_id,
              destination: tile,
              label: `Deploy ${unitLabel(u)} -> ${tileStr(tile)}`,
            });
          }
        }
      }
      return { phase, actions };
    }

    case 'PLAYER_TURN': {
      if (state.combat) {
        actions.push(...enumerateCombatCardPlays(state.combat));
      }
      actions.push({ type: 'END_TURN', label: 'End Turn' });
      return { phase, actions };
    }

    case 'COMBAT_TERMINAL': {
      actions.push({ type: 'FINALIZE_COMBAT', label: 'Finalize Combat Outcome' });
      return { phase, actions };
    }

    case 'POST_NODE_REWARDS': {
      const ids = state.pendingRewards?.card_draft_ids ?? [];
      for (const cardId of ids) {
        const def = CARD_BY_ID.get(cardId);
        actions.push({
          type: 'CLAIM_REWARD_CARD',
          cardId,
          label: `Draft ${def?.name ?? cardId} (${def?.rarity ?? '?'})`,
        });
      }
      actions.push({
        type: 'CLAIM_REWARD_CARD',
        cardId: 'SKIP',
        label: ids.length > 0 ? 'Skip Card Draft (+10 Scrap)' : 'Continue',
      });
      return { phase, actions };
    }

    case 'SETTLEMENT_STATE': {
      const s = state.settlement;
      if (!s) return { phase, actions };
      const scrap = state.run.resources.scrap;
      const canTrade = !s.trade_locked && !s.raided && state.run.resources.bounty < 2;

      if (canTrade) {
        for (const res of ['fuel', 'supplies', 'ammo'] as const) {
          if (scrap >= SETTLEMENT_SUPPLY_PRICES[res]) {
            actions.push({
              type: 'BUY_SUPPLY',
              resource: res,
              qty: 1,
              label: `Buy +1 ${res} (${SETTLEMENT_SUPPLY_PRICES[res]} Scrap)`,
            });
          }
        }
        for (const u of state.run.roster) {
          if (u.current_hull > 0 && u.current_hull < u.max_hull && scrap >= SETTLEMENT_REPAIR_SCRAP_PER_2_HULL) {
            actions.push({
              type: 'REPAIR_UNIT',
              unitInstanceId: u.instance_id,
              steps: 1,
              label: `Repair ${unitLabel(u)} +2 HP (${u.current_hull}/${u.max_hull}, 5 Scrap)`,
            });
          }
        }
        for (const offer of s.cards) {
          if (!offer.sold && scrap >= offer.price) {
            const def = CARD_BY_ID.get(offer.card_id);
            actions.push({
              type: 'BUY_CARD',
              cardId: offer.card_id,
              label: `Buy Card ${def?.name ?? offer.card_id} (${offer.price} Scrap)`,
            });
          }
        }
        for (const offer of s.mods) {
          if (!offer.sold && scrap >= offer.price) {
            const modDef = MOD_BY_ID.get(offer.mod_id);
            if (!modDef) continue;
            for (const u of state.run.roster) {
              if (u.current_hull <= 0) continue;
              const uDef = UNIT_BY_ID.get(u.unit_id);
              if (uDef && uDef.tags.some((t) => modDef.allowed_tags.includes(t))) {
                actions.push({
                  type: 'BUY_MOD',
                  modId: offer.mod_id,
                  unitInstanceId: u.instance_id,
                  label: `Buy Mod ${modDef.name} (${offer.price} Scrap) -> ${unitLabel(u)}`,
                });
              }
            }
          }
        }
        if (
          s.recruitable_unit &&
          !s.recruitable_unit.sold &&
          scrap >= s.recruitable_unit.price &&
          state.run.roster.length < 6
        ) {
          const emptyTile = ALL_TILES.find(
            (t) =>
              !state.run.roster.some(
                (u) =>
                  u.current_hull > 0 &&
                  u.position.lane === t.lane &&
                  u.position.row === t.row,
              ),
          );
          if (emptyTile) {
            const uDef = UNIT_BY_ID.get(s.recruitable_unit.unit_id);
            actions.push({
              type: 'HIRE_UNIT',
              unitId: s.recruitable_unit.unit_id,
              position: emptyTile,
              label: `Hire ${uDef?.name ?? s.recruitable_unit.unit_id} (${s.recruitable_unit.price} Scrap) @ ${tileStr(emptyTile)}`,
            });
          }
        }
        if (state.run.resources.cargo > 1) {
          actions.push({
            type: 'SELL_CARGO',
            label: 'Emergency Sell 1 Cargo (+80 Scrap)',
          });
        }
      }
      if (!s.raided) {
        actions.push({
          type: 'RAID_SETTLEMENT',
          label: 'Raid Settlement (+5 Fuel, +5 Sup, +4 Ammo, +60 Scrap; 60% Militia +1 Bounty / 40% +2 Bounty)',
        });
      }
      actions.push({ type: 'LEAVE_SETTLEMENT', label: 'Leave Settlement' });
      return { phase, actions };
    }

    case 'EVENT_CHOICE': {
      const evt = state.activeEventId ? EVENT_BY_ID.get(state.activeEventId) : undefined;
      if (!evt) return { phase, actions };
      for (const choice of evt.choices) {
        const valid = canSelectEventChoice(state.run, evt, choice.id);
        if (!valid.valid) continue;
        const needsRemoval = choice.outcomes.some((o) => o.remove_card);
        if (needsRemoval && state.run.deck.length > 0) {
          const seen = new Set<string>();
          for (const c of state.run.deck) {
            const key = `${c.card_id}:${c.upgraded ? 1 : 0}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const cName = CARD_BY_ID.get(c.card_id)?.name ?? c.card_id;
            actions.push({
              type: 'CHOOSE_EVENT_OPTION',
              choiceId: choice.id,
              removeCardInstanceId: c.instance_id,
              label: `Event: ${choice.label} (remove ${cName})`,
            });
          }
        } else {
          actions.push({
            type: 'CHOOSE_EVENT_OPTION',
            choiceId: choice.id,
            label: `Event: ${choice.label}`,
          });
        }
      }
      return { phase, actions };
    }

    case 'EVENT_MOD_DRAFT': {
      const modIds = state.pendingModDraftIds ?? [];
      for (const modId of modIds) {
        const modDef = MOD_BY_ID.get(modId);
        if (!modDef) continue;
        for (const u of state.run.roster) {
          if (u.current_hull <= 0) continue;
          const uDef = UNIT_BY_ID.get(u.unit_id);
          if (uDef && uDef.tags.some((t) => modDef.allowed_tags.includes(t))) {
            actions.push({
              type: 'CLAIM_EVENT_MOD',
              modId,
              unitInstanceId: u.instance_id,
              label: `Install ${modDef.name} -> ${unitLabel(u)}`,
            });
          }
        }
      }
      actions.push({ type: 'SKIP_EVENT_MOD', label: 'Skip Event Mod' });
      return { phase, actions };
    }

    case 'EVENT_SUMMARY': {
      actions.push({ type: 'DISMISS_EVENT_SUMMARY', label: 'Continue past Event Summary' });
      return { phase, actions };
    }

    case 'BIVOUAC_STATE': {
      actions.push({
        type: 'BIVOUAC_ACTION',
        action: { type: 'REPAIR_VEHICLES' },
        label: 'Bivouac: Repair All Vehicles (+8 HP each)',
      });
      actions.push({
        type: 'BIVOUAC_ACTION',
        action: { type: 'REST_CREW' },
        label: 'Bivouac: Rest & Tend Crew (+8 HP to Infantry/Crew)',
      });
      const seenUpgrade = new Set<string>();
      for (const c of state.run.deck) {
        if (c.upgraded) continue;
        if (seenUpgrade.has(c.card_id)) continue;
        seenUpgrade.add(c.card_id);
        const cName = CARD_BY_ID.get(c.card_id)?.name ?? c.card_id;
        actions.push({
          type: 'BIVOUAC_ACTION',
          action: { type: 'UPGRADE_CARD', cardInstanceId: c.instance_id },
          label: `Bivouac: Upgrade ${cName}`,
        });
      }
      const seenRemove = new Set<string>();
      for (const c of state.run.deck) {
        const key = `${c.card_id}:${c.upgraded ? 1 : 0}`;
        if (seenRemove.has(key)) continue;
        seenRemove.add(key);
        const cName = CARD_BY_ID.get(c.card_id)?.name ?? c.card_id;
        actions.push({
          type: 'BIVOUAC_ACTION',
          action: { type: 'REMOVE_CARD', cardInstanceId: c.instance_id },
          label: `Bivouac: Remove ${cName}${c.upgraded ? '+' : ''}`,
        });
      }
      return { phase, actions };
    }
  }
}

export function applyPlaytestAction(
  store: GameStoreState,
  action: PlaytestAction,
): void {
  switch (action.type) {
    case 'TRAVEL_EDGE':
      store.travelToNode(action.edge);
      break;
    case 'REPOSITION_UNIT':
      store.repositionUnitInDeployment(action.unitInstanceId, action.destination);
      break;
    case 'CONFIRM_DEPLOYMENT':
      store.confirmCombatDeployment();
      break;
    case 'PLAY_CARD':
      store.selectCard(action.cardInstanceId);
      store.playSelectedCard(action.options);
      break;
    case 'END_TURN':
      store.endCombatTurn();
      break;
    case 'FINALIZE_COMBAT':
      store.finalizeCombatOutcome();
      break;
    case 'CLAIM_REWARD_CARD':
      store.claimCombatRewards(action.cardId);
      break;
    case 'BUY_SUPPLY':
      store.buySupply(action.resource, action.qty);
      break;
    case 'REPAIR_UNIT':
      store.repairUnit(action.unitInstanceId, action.steps);
      break;
    case 'BUY_CARD':
      store.buyCard(action.cardId);
      break;
    case 'BUY_MOD':
      store.buyMod(action.modId, action.unitInstanceId);
      break;
    case 'HIRE_UNIT':
      store.hireUnit(action.position);
      break;
    case 'SELL_CARGO':
      store.sellCargo();
      break;
    case 'RAID_SETTLEMENT':
      store.raidCurrentSettlement();
      break;
    case 'LEAVE_SETTLEMENT':
      store.leaveSettlement();
      break;
    case 'CHOOSE_EVENT_OPTION':
      store.chooseEventOption(
        action.choiceId,
        action.removeCardInstanceId
          ? { removeCardInstanceId: action.removeCardInstanceId }
          : {},
      );
      break;
    case 'CLAIM_EVENT_MOD':
      store.claimEventMod(action.modId, action.unitInstanceId);
      break;
    case 'SKIP_EVENT_MOD':
      store.skipEventMod();
      break;
    case 'DISMISS_EVENT_SUMMARY':
      store.dismissEventSummary();
      break;
    case 'BIVOUAC_ACTION':
      store.chooseBivouacAction(action.action);
      break;
  }
}
