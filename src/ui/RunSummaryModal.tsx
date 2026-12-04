import { calculateFinalScore } from '../engine/economy';
import { useGameStore } from '../store/useGameStore';

export function RunSummaryModal() {
  const run = useGameStore((s) => s.run);
  const stats = useGameStore((s) => s.stats);
  const resetRun = useGameStore((s) => s.resetRun);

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
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/85 px-4 pt-36 pb-6">
      <div className="w-full max-w-md rounded-lg border border-amber-600 bg-stone-900 p-6 text-center shadow-2xl space-y-4">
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
        </div>
        <button
          type="button"
          onClick={() => resetRun()}
          className="w-full rounded bg-amber-600 py-2 text-sm font-bold text-stone-950 hover:bg-amber-500 cursor-pointer"
        >
          Start New Run
        </button>
      </div>
    </div>
  );
}
