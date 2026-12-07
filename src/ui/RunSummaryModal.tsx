import { useState } from 'react';
import { calculateFinalScore } from '../engine/economy';
import { parseRunSeed, useGameStore } from '../store/useGameStore';

export function RunSummaryModal() {
  const run = useGameStore((s) => s.run);
  const seed = useGameStore((s) => s.seed);
  const stats = useGameStore((s) => s.stats);
  const resetRun = useGameStore((s) => s.resetRun);
  const [seedInput, setSeedInput] = useState('');

  if (run.phase !== 'GAME_OVER' && run.phase !== 'VICTORY_SCORE') {
    return null;
  }

  const isVictory = run.phase === 'VICTORY_SCORE';
  const bonusPoints = run.score_log.reduce((sum, e) => sum + e.points, 0);
  const finalScore = calculateFinalScore({
    is_victory: isVictory,
    cargo_remaining: run.resources.cargo,
    sectors_cleared: stats.sectors_cleared,
    skirmishes_won: stats.skirmishes_won,
    elites_won: stats.elites_won,
    bosses_won: stats.bosses_won,
    remaining_scrap: run.resources.scrap,
    escapes_used: stats.escapes_used,
    difficulty_multiplier: 1,
    bonus_score_points: bonusPoints,
  });

  return (
    <div className="fixed inset-0 z-40 flex items-center lg:items-start justify-center overflow-y-auto bg-black/85 px-3 pt-12 pb-3 lg:px-4 lg:pt-32 lg:pb-6">
      <div className="w-full max-w-md rounded-lg border border-amber-600 bg-stone-900 p-5 sm:p-6 text-center shadow-2xl space-y-4">
        <h2
          className={`text-2xl font-bold ${
            isVictory ? 'text-amber-300' : 'text-red-400'
          }`}
        >
          {isVictory ? 'Heliopolis Reached!' : 'Caravan Lost'}
        </h2>
        <div className="rounded bg-stone-950 p-4 font-mono text-sm text-stone-200 space-y-1">
          <div>Final Score: {finalScore}</div>
          <div className="text-xs text-stone-400">
            Cargo Delivered: {isVictory ? run.resources.cargo : 0} · Skirmishes:{' '}
            {stats.skirmishes_won} · Elites: {stats.elites_won} · Bosses:{' '}
            {stats.bosses_won}
          </div>
          <div className="text-[11px] text-stone-500">Seed #{seed}</div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            resetRun(parseRunSeed(seedInput));
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            data-testid="summary-seed-input"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            placeholder="Random seed"
            aria-label="Custom run seed (leave blank for random)"
            title="Optional custom seed (number or text). Leave blank for a random seed."
            className="w-36 rounded border border-stone-700 bg-stone-950 px-2.5 py-2 font-mono text-xs text-amber-100 placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            data-testid="summary-new-run-btn"
            className="flex-1 rounded bg-amber-600 py-2 text-sm font-bold text-stone-950 hover:bg-amber-500 cursor-pointer"
          >
            Start New Run
          </button>
        </form>
      </div>
    </div>
  );
}
