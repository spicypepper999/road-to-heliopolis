import { soundManager } from '../audio/soundManager';
import { toggleGraphicsMode, useGraphicsMode } from './graphicsSettings';

export function GraphicsControls() {
  const mode = useGraphicsMode();
  const isPerf = mode === 'performance';

  return (
    <button
      type="button"
      data-testid="graphics-mode-btn"
      title={
        isPerf
          ? 'Graphics: Performance Mode (animations & heavy shadows reduced). Click to switch to Standard.'
          : 'Graphics: Standard Mode. Click to switch to Performance Mode for low-end GPUs.'
      }
      onClick={() => {
        soundManager.play('ui_click');
        toggleGraphicsMode();
      }}
      className={`rounded border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
        isPerf
          ? 'border-emerald-500/80 bg-emerald-950/60 text-emerald-200 hover:border-emerald-400'
          : 'border-stone-700 bg-stone-900 text-stone-300 hover:border-amber-500 hover:text-amber-200'
      }`}
    >
      {isPerf ? 'FX: LOW' : 'FX: STD'}
    </button>
  );
}
