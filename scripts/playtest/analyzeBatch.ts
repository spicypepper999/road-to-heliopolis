import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CARD_BY_ID, MOD_BY_ID, RELIC_BY_ID, UNIT_BY_ID } from '../../src/data';
import type { RunTelemetry } from './types';

interface BatchOutput {
  meta: { startSeed: number; count: number; tiers: string[]; elapsedMs: number };
  tierSummaries: Record<string, unknown>;
  runs: RunTelemetry[];
}

function avg(nums: number[]): number {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
}

function pct(part: number, total: number): string {
  return total ? `${((part / total) * 100).toFixed(1)}%` : '0.0%';
}

function main() {
  const args = process.argv.slice(2);
  const inIdx = args.indexOf('--in');
  const inPath = inIdx >= 0 ? args[inIdx + 1] : undefined;
  if (!inPath) {
    console.error('Usage: node scripts/playtest/run.mjs analyze --in <batch.json>');
    process.exit(1);
  }
  const data = JSON.parse(readFileSync(resolve(process.cwd(), inPath), 'utf-8')) as BatchOutput;
  const runs = data.runs;
  const skilled = runs.filter((r) => r.tier === 'tier2_tactical' || r.tier === 'tier3_strategic');
  const t3 = runs.filter((r) => r.tier === 'tier3_strategic');

  // 1. Death cause breakdown by tier
  console.log('\n=== 1. DEATH CAUSES BY TIER ===');
  for (const tier of data.meta.tiers) {
    const tRuns = runs.filter((r) => r.tier === tier && r.outcome !== 'ACT1_VICTORY');
    const counts = new Map<string, number>();
    for (const r of tRuns) {
      const k = r.deathCause ?? r.outcome;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    console.log(`${tier} (${tRuns.length} losses): ${top.map(([k, v]) => `${k}=${v} (${pct(v, tRuns.length)})`).join(', ')}`);
  }

  // 2. Resource & Hull trajectory across Rows 1..11 (Tier 3 Strategic)
  console.log('\n=== 2. RESOURCE & HULL CURVE BY ROW (TIER 3 STRATEGIC) ===');
  console.log('| Row | N | Scrap | Fuel | Supplies | Ammo | Cargo | AliveUnits | Hull% | DeckSize |');
  console.log('| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |');
  for (let row = 1; row <= 11; row++) {
    const snaps = t3.flatMap((r) => r.rowSnapshots.filter((s) => s.row === row));
    if (snaps.length === 0) continue;
    const hullPct = avg(snaps.map((s) => (s.maxHull > 0 ? (s.totalHull / s.maxHull) * 100 : 0)));
    console.log(
      `| ${row} | ${snaps.length} | ${avg(snaps.map((s) => s.scrap)).toFixed(1)} | ${avg(snaps.map((s) => s.fuel)).toFixed(1)} | ${avg(snaps.map((s) => s.supplies)).toFixed(1)} | ${avg(snaps.map((s) => s.ammo)).toFixed(1)} | ${avg(snaps.map((s) => s.cargo)).toFixed(2)} | ${avg(snaps.map((s) => s.aliveUnits)).toFixed(2)} | ${hullPct.toFixed(1)}% | ${avg(snaps.map((s) => s.deckSize)).toFixed(1)} |`,
    );
  }

  // 3. Boss fight deep dive (Tier 3 wins vs losses)
  const t3Boss = t3.filter((r) => r.reachedBoss);
  const t3BossWins = t3Boss.filter((r) => r.outcome === 'ACT1_VICTORY');
  const t3BossLosses = t3Boss.filter((r) => r.outcome !== 'ACT1_VICTORY');
  console.log('\n=== 3. BOSS FIGHT (boss_s1_tollgate) — TIER 3 WINS VS LOSSES ===');
  const summarizeGroup = (label: string, grp: RunTelemetry[]) => {
    const bossSnaps = grp.map((r) => r.rowSnapshots.find((s) => s.row === 11)).filter(Boolean);
    const bossEncs = grp.map((r) => r.encounters.find((e) => e.encounterId === 'boss_s1_tollgate')).filter(Boolean);
    const avgMods = avg(grp.map((r) => r.finalMods.length));
    const avgRelics = avg(grp.map((r) => r.finalRelics.length));
    const avgRecruits = avg(grp.map((r) => r.settlements.filter((s) => s.unitHired).length));
    console.log(
      `${label} (n=${grp.length}): PreBoss Hull%=${avg(bossSnaps.map((s) => (s!.totalHull / Math.max(1, s!.maxHull)) * 100)).toFixed(1)}%, AliveUnits=${avg(bossSnaps.map((s) => s!.aliveUnits)).toFixed(2)}, Ammo=${avg(bossSnaps.map((s) => s!.ammo)).toFixed(1)}, Fuel=${avg(bossSnaps.map((s) => s!.fuel)).toFixed(1)}, Deck=${avg(bossSnaps.map((s) => s!.deckSize)).toFixed(1)} | Mods=${avgMods.toFixed(2)}, Relics=${avgRelics.toFixed(2)}, HiredUnits=${avgRecruits.toFixed(2)} | BossTurns=${avg(bossEncs.map((e) => e!.turns)).toFixed(1)}, BossAmmoSpent=${avg(bossEncs.map((e) => e!.ammoSpent)).toFixed(1)}`,
    );
  };
  summarizeGroup('T3 Boss WINS  ', t3BossWins);
  summarizeGroup('T3 Boss LOSSES', t3BossLosses);

  // 4. Recruited units, Mods, and Relics win rate correlation in Tier 3
  console.log('\n=== 4. RECRUITS, MODS & RELICS WIN RATE (TIER 3 REACHED BOSS) ===');
  const unitStats = new Map<string, { n: number; wins: number }>();
  for (const r of t3Boss) {
    const hired = new Set(r.settlements.map((s) => s.unitHired).filter((x): x is string => Boolean(x)));
    for (const u of hired) {
      const cur = unitStats.get(u) ?? { n: 0, wins: 0 };
      cur.n += 1;
      if (r.outcome === 'ACT1_VICTORY') cur.wins += 1;
      unitStats.set(u, cur);
    }
  }
  console.log('Hired Units:');
  for (const [id, st] of [...unitStats.entries()].sort((a, b) => b[1].wins / b[1].n - a[1].wins / a[1].n)) {
    console.log(`  - ${UNIT_BY_ID.get(id)?.name ?? id}: ${st.wins}/${st.n} wins (${pct(st.wins, st.n)})`);
  }

  const modStats = new Map<string, { n: number; wins: number }>();
  for (const r of t3Boss) {
    for (const m of new Set(r.finalMods)) {
      const cur = modStats.get(m) ?? { n: 0, wins: 0 };
      cur.n += 1;
      if (r.outcome === 'ACT1_VICTORY') cur.wins += 1;
      modStats.set(m, cur);
    }
  }
  console.log('Installed Mods:');
  for (const [id, st] of [...modStats.entries()].sort((a, b) => b[1].wins / b[1].n - a[1].wins / a[1].n)) {
    console.log(`  - ${MOD_BY_ID.get(id)?.name ?? id}: ${st.wins}/${st.n} wins (${pct(st.wins, st.n)})`);
  }

  const relicStats = new Map<string, { n: number; wins: number }>();
  for (const r of t3Boss) {
    for (const rel of new Set(r.finalRelics)) {
      if (rel === 'relic_league_standard') continue;
      const cur = relicStats.get(rel) ?? { n: 0, wins: 0 };
      cur.n += 1;
      if (r.outcome === 'ACT1_VICTORY') cur.wins += 1;
      relicStats.set(rel, cur);
    }
  }
  console.log('Non-Starter Relics:');
  for (const [id, st] of [...relicStats.entries()].sort((a, b) => b[1].wins / b[1].n - a[1].wins / a[1].n)) {
    console.log(`  - ${RELIC_BY_ID.get(id)?.name ?? id}: ${st.wins}/${st.n} wins (${pct(st.wins, st.n)})`);
  }

  // 5. Card Draft & Play frequency + Win rate correlation (Tier 3)
  console.log('\n=== 5. TOP & BOTTOM CARDS (TIER 3 REACHED BOSS — DRAFTED OR BOUGHT) ===');
  const cardWinStats = new Map<string, { n: number; wins: number; plays: number }>();
  for (const r of t3Boss) {
    const acquired = new Set([
      ...r.cardsDrafted,
      ...r.settlements.flatMap((s) => s.cardsBought),
    ]);
    for (const cid of acquired) {
      const cur = cardWinStats.get(cid) ?? { n: 0, wins: 0, plays: 0 };
      cur.n += 1;
      if (r.outcome === 'ACT1_VICTORY') cur.wins += 1;
      cardWinStats.set(cid, cur);
    }
    for (const e of r.encounters) {
      for (const cid of e.cardIdsPlayed) {
        const cur = cardWinStats.get(cid) ?? { n: 0, wins: 0, plays: 0 };
        cur.plays += 1;
        cardWinStats.set(cid, cur);
      }
    }
  }
  const acquiredCards = [...cardWinStats.entries()]
    .filter(([, s]) => s.n >= 5)
    .sort((a, b) => b[1].wins / b[1].n - a[1].wins / a[1].n);
  console.log('Top win-rate acquired cards (n >= 5):');
  for (const [cid, st] of acquiredCards.slice(0, 12)) {
    console.log(`  - ${CARD_BY_ID.get(cid)?.name ?? cid} (${cid}): ${st.wins}/${st.n} wins (${pct(st.wins, st.n)}), total plays=${st.plays}`);
  }
  console.log('Lowest win-rate acquired cards (n >= 5):');
  for (const [cid, st] of acquiredCards.slice(-8)) {
    console.log(`  - ${CARD_BY_ID.get(cid)?.name ?? cid} (${cid}): ${st.wins}/${st.n} wins (${pct(st.wins, st.n)}), total plays=${st.plays}`);
  }

  // 6. Starter card play counts across Tier 2+3 combats
  console.log('\n=== 6. CARD PLAY FREQUENCY (TIER 2 + TIER 3 ALL COMBATS) ===');
  const playCounts = new Map<string, number>();
  for (const r of skilled) {
    for (const e of r.encounters) {
      for (const cid of e.cardIdsPlayed) {
        playCounts.set(cid, (playCounts.get(cid) ?? 0) + 1);
      }
    }
  }
  const topPlayed = [...playCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
  for (const [cid, cnt] of topPlayed) {
    console.log(`  - ${CARD_BY_ID.get(cid)?.name ?? cid} (${cid}): ${cnt} plays`);
  }

  // 7. Events & Bivouac breakdown
  console.log('\n=== 7. EVENTS BREAKDOWN (ALL RUNS) ===');
  const evtMap = new Map<string, Map<string, number>>();
  for (const r of runs) {
    for (const ev of r.events) {
      const m = evtMap.get(ev.eventId) ?? new Map<string, number>();
      m.set(ev.choiceId, (m.get(ev.choiceId) ?? 0) + 1);
      evtMap.set(ev.eventId, m);
    }
  }
  for (const [eid, choices] of [...evtMap.entries()].sort()) {
    const desc = [...choices.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}:${n}`).join(', ');
    console.log(`  - ${eid}: ${desc}`);
  }

  console.log('\n=== 8. SETTLEMENT & BIVOUAC SUMMARY (TIER 3) ===');
  const t3Setts = t3.flatMap((r) => r.settlements);
  console.log(
    `Settlements visited: ${t3Setts.length} | Avg Scrap Spent: ${avg(t3Setts.map((s) => s.scrapSpent)).toFixed(1)} | Raids: ${t3Setts.filter((s) => s.raided).length} | Units Hired: ${t3Setts.filter((s) => s.unitHired).length} | Mods Bought: ${t3Setts.reduce((a, s) => a + s.modsBought.length, 0)} | Cards Bought: ${t3Setts.reduce((a, s) => a + s.cardsBought.length, 0)} | Fuel/Sup/Ammo bought avg: ${avg(t3Setts.map((s) => s.boughtFuel)).toFixed(2)}/${avg(t3Setts.map((s) => s.boughtSupplies)).toFixed(2)}/${avg(t3Setts.map((s) => s.boughtAmmo)).toFixed(2)}`,
  );
  const bivCounts = new Map<string, number>();
  for (const r of t3) {
    for (const b of r.bivouacActions) {
      bivCounts.set(b, (bivCounts.get(b) ?? 0) + 1);
    }
  }
  console.log(`Bivouac actions (T3): ${[...bivCounts.entries()].map(([k, v]) => `${k}=${v}`).join(', ')}`);

  // 9. Exact samples of each violation type
  console.log('\n=== 9. VIOLATION SAMPLES (UP TO 3 PER CODE) ===');
  const byCode = new Map<string, RunTelemetry['violations']>();
  for (const r of runs) {
    for (const v of r.violations) {
      const list = byCode.get(v.code) ?? [];
      if (list.length < 3) list.push(v);
      byCode.set(v.code, list);
    }
  }
  for (const [code, list] of byCode.entries()) {
    console.log(`* ${code}:`);
    for (const v of list) {
      console.log(`    seed=${v.seed} step=${v.step} phase=${v.phase} node=${v.nodeId} enc=${v.encounterId ?? '-'} last="${v.lastAction ?? '-'}" -> ${v.message}`);
    }
  }
}

main();
