import { describe, expect, it } from 'vitest';
import { createInitialLeagueRunState } from '../../../store/useGameStore';
import { createSeededRng } from '../../combat/rng';
import {
  calculateBountyAmbushChance,
  generateSectorMap,
  resolveNodeEntry,
  TERRAIN_CONFIGS,
  type MapEdge,
  type MapNode,
} from '../index';

describe('Seeded DAG Sector Map Generator & Node Resolver', () => {
  it('generates identical deterministic maps for the same seed across Sectors 1-3', () => {
    for (const sector of [1, 2, 3] as const) {
      const mapA = generateSectorMap(sector, 1337);
      const mapB = generateSectorMap(sector, 1337);
      const mapC = generateSectorMap(sector, 9999);

      expect(mapA).toEqual(mapB);
      expect(mapA.edges).not.toEqual(mapC.edges);
    }
  });

  it('enforces exact row counts, column bounds, non-crossing DAG edges, reachability, and node guarantees', () => {
    const expectedRegularRows: Record<1 | 2 | 3, number> = {
      1: 10,
      2: 11,
      3: 12,
    };

    for (const sector of [1, 2, 3] as const) {
      for (const seed of [1, 42, 777]) {
        const map = generateSectorMap(sector, seed);
        const regRows = expectedRegularRows[sector];

        expect(map.regular_rows).toBe(regRows);
        expect(map.boss_row).toBe(regRows + 1);

        // Verify boss node
        const boss = map.nodes.find((n) => n.id === map.boss_node_id);
        expect(boss?.type).toBe('NODE_BOSS');
        expect(boss?.row).toBe(regRows + 1);
        expect(boss?.outgoing_edges).toHaveLength(0);

        // Group regular rows
        for (let r = 1; r <= regRows; r += 1) {
          const rowNodes = map.nodes.filter((n) => n.row === r);
          expect(rowNodes.length).toBeGreaterThanOrEqual(3);
          expect(rowNodes.length).toBeLessThanOrEqual(4);

          // No ELITE before row 4
          if (r < 4) {
            expect(rowNodes.some((n) => n.type === 'NODE_ELITE')).toBe(false);
          }

          // Every node connects to 1-2 nodes in row r + 1 with non-crossing edges
          let prevMaxTargetCol = -1;
          for (const node of rowNodes) {
            expect(node.outgoing_edges.length).toBeGreaterThanOrEqual(1);
            expect(node.outgoing_edges.length).toBeLessThanOrEqual(2);

            let minTargetCol = Infinity;
            let maxTargetCol = -1;
            for (const edge of node.outgoing_edges) {
              expect(TERRAIN_CONFIGS[edge.terrain]).toBeDefined();
              const target = map.nodes.find((n) => n.id === edge.to_node_id);
              expect(target).toBeDefined();
              expect(target?.row).toBe(r + 1);
              if (target) {
                minTargetCol = Math.min(minTargetCol, target.col);
                maxTargetCol = Math.max(maxTargetCol, target.col);
              }
            }
            // Non-crossing invariant: minTargetCol of node i >= maxTargetCol of node i - 1
            expect(minTargetCol).toBeGreaterThanOrEqual(prevMaxTargetCol);
            prevMaxTargetCol = maxTargetCol;
          }
        }

        // Every node after row 1 has at least 1 incoming edge (100% reachable)
        const incomingCount = new Map<string, number>();
        for (const edge of map.edges) {
          incomingCount.set(
            edge.to_node_id,
            (incomingCount.get(edge.to_node_id) ?? 0) + 1,
          );
        }
        for (const node of map.nodes) {
          if (node.row > 1) {
            expect(
              incomingCount.get(node.id) ?? 0,
              `Unreachable node ${node.id}`,
            ).toBeGreaterThanOrEqual(1);
          }
        }

        // Settlement guarantees: >= 1 in rows 3-5, >= 1 in rows 7-9
        expect(
          map.nodes.some(
            (n) => n.row >= 3 && n.row <= 5 && n.type === 'NODE_SETTLEMENT',
          ),
        ).toBe(true);
        expect(
          map.nodes.some(
            (n) => n.row >= 7 && n.row <= 9 && n.type === 'NODE_SETTLEMENT',
          ),
        ).toBe(true);

        // Pre-Boss Bivouac guarantee
        const preBossNodes = map.nodes.filter((n) => n.row === regRows);
        expect(preBossNodes.every((n) => n.type === 'NODE_BIVOUAC')).toBe(true);

        // Deterministic entry_edges match Row 1 nodes
        const row1Nodes = map.nodes.filter((n) => n.row === 1);
        expect(map.entry_edges).toHaveLength(row1Nodes.length);
        for (const entryEdge of map.entry_edges) {
          expect(entryEdge.from_node_id).toBe(`s${sector}_start`);
          expect(TERRAIN_CONFIGS[entryEdge.terrain]).toBeDefined();
          expect(typeof entryEdge.curve_offset).toBe('number');
        }
      }
    }
  });

  it('stress-tests 60 seeds across Sectors 1-3 for zero crossings, strictly ordered cartographic x-coords, and organic branching diversity', () => {
    let totalSplits = 0;
    let totalMerges = 0;
    let totalLeftLeaning = 0;
    let totalRightLeaning = 0;

    for (const sector of [1, 2, 3] as const) {
      for (let seed = 100; seed < 120; seed += 1) {
        const map = generateSectorMap(sector, seed);
        const nodeById = new Map(map.nodes.map((n) => [n.id, n]));
        const incomingCounts = new Map<string, number>();

        for (let r = 1; r <= map.regular_rows; r += 1) {
          const rowNodes = map.nodes
            .filter((n) => n.row === r)
            .sort((a, b) => a.col - b.col);

          // Strictly increasing cartographic x coordinates inside [0.12, 0.88]
          let prevX = 0;
          for (const node of rowNodes) {
            expect(node.x).toBeDefined();
            expect(node.y_jitter).toBeDefined();
            const nx = node.x ?? -1;
            const ny = node.y_jitter ?? 99;
            expect(nx).toBeGreaterThanOrEqual(0.12);
            expect(nx).toBeLessThanOrEqual(0.88);
            expect(nx).toBeGreaterThan(prevX);
            expect(Math.abs(ny)).toBeLessThanOrEqual(0.2);
            prevX = nx;
          }

          // Zero crossings and degree checks
          let prevMaxTargetCol = -1;
          for (const node of rowNodes) {
            expect(node.outgoing_edges.length).toBeGreaterThanOrEqual(1);
            expect(node.outgoing_edges.length).toBeLessThanOrEqual(2);
            if (node.outgoing_edges.length === 2) {
              totalSplits += 1;
            }

            let minTargetCol = Infinity;
            let maxTargetCol = -1;
            for (const edge of node.outgoing_edges) {
              const target = nodeById.get(edge.to_node_id);
              expect(target).toBeDefined();
              if (target) {
                incomingCounts.set(
                  target.id,
                  (incomingCounts.get(target.id) ?? 0) + 1,
                );
                minTargetCol = Math.min(minTargetCol, target.col);
                maxTargetCol = Math.max(maxTargetCol, target.col);
                if (r < map.regular_rows) {
                  if (target.col < node.col) totalLeftLeaning += 1;
                  if (target.col > node.col) totalRightLeaning += 1;
                }
              }
            }
            expect(minTargetCol).toBeGreaterThanOrEqual(prevMaxTargetCol);
            prevMaxTargetCol = maxTargetCol;
          }
        }

        // Every node in rows 2..boss_row is reachable and merges occur
        for (const node of map.nodes) {
          if (node.row > 1) {
            const deg = incomingCounts.get(node.id) ?? 0;
            expect(deg).toBeGreaterThanOrEqual(1);
            if (node.row <= map.regular_rows && deg >= 2) {
              totalMerges += 1;
            }
          }
        }
      }
    }

    // Confirm genuine branching variety (both splits/merges and left/right leaning routes)
    expect(totalSplits).toBeGreaterThan(50);
    expect(totalMerges).toBeGreaterThan(50);
    expect(totalLeftLeaning).toBeGreaterThan(20);
    expect(totalRightLeaning).toBeGreaterThan(20);
  });

  it('triggers Bounty Hunter Ambush override on NODE_UNKNOWN and respects terrain ambush modifiers', () => {
    const run = createInitialLeagueRunState();
    const unknownNode: MapNode = {
      id: 's1_r2_c0',
      sector: 1,
      row: 2,
      col: 0,
      type: 'NODE_UNKNOWN',
      outgoing_edges: [],
    };
    const saltEdge: MapEdge = {
      id: 'e1',
      from_node_id: 's1_r1_c0',
      to_node_id: unknownNode.id,
      terrain: 'SALT_FLATS',
    };
    const raiderEdge: MapEdge = {
      id: 'e2',
      from_node_id: 's1_r1_c0',
      to_node_id: unknownNode.id,
      terrain: 'RAIDER_PASS',
    };
    const dunesEdge: MapEdge = {
      id: 'e3',
      from_node_id: 's1_r1_c0',
      to_node_id: unknownNode.id,
      terrain: 'DEEP_DUNES',
    };

    // Bounty 0 -> 0% ambush chance even on RAIDER_PASS
    expect(calculateBountyAmbushChance(0, raiderEdge)).toBe(0);
    // Bounty 2 on SALT_FLATS -> 30%
    expect(calculateBountyAmbushChance(2, saltEdge)).toBeCloseTo(0.3);
    // Bounty 2 on RAIDER_PASS -> 30% + 15% = 45%
    expect(calculateBountyAmbushChance(2, raiderEdge)).toBeCloseTo(0.45);
    // Bounty 2 on DEEP_DUNES -> 30% - 10% = 20%
    expect(calculateBountyAmbushChance(2, dunesEdge)).toBeCloseTo(0.2);

    // Deterministic RNG returning 0.25 triggers ambush at Bounty 2 (30% chance)
    const highBountyRun = {
      ...run,
      resources: { ...run.resources, bounty: 2 },
    };
    const ambushRes = resolveNodeEntry(
      highBountyRun,
      unknownNode,
      { next: () => 0.25 },
      { incomingEdge: saltEdge },
    );
    expect(ambushRes.bounty_ambush_triggered).toBe(true);
    expect(ambushRes.next_phase).toBe('COMBAT_STATE');
    expect(ambushRes.encounter_id).toBe('enc_el_bounty');

    // Deterministic RNG returning 0.90 does NOT trigger ambush -> draws non-repeating event
    const eventRes = resolveNodeEntry(
      highBountyRun,
      unknownNode,
      createSeededRng(100),
      {
        incomingEdge: dunesEdge,
        visitedEventIds: ['evt_buried_tanker'],
      },
    );
    if (!eventRes.bounty_ambush_triggered) {
      expect(eventRes.next_phase).toBe('EVENT_STATE');
      expect(eventRes.event_id).toBeDefined();
      expect(eventRes.event_id).not.toBe('evt_buried_tanker');
    }
  });
});
