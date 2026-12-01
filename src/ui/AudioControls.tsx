import { useEffect, useState } from 'react';
import { soundManager, type AudioSettings } from '../audio/soundManager';

export function AudioControls() {
  const [settings, setSettings] = useState<AudioSettings>(() =>
    soundManager.getSettings(),
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    return soundManager.subscribe(() => {
      setSettings(soundManager.getSettings());
    });
  }, []);

  return (
    <div className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="audio-mute-btn"
          title={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
          onClick={() => {
            const next = soundManager.toggleMute();
            if (!next.muted) {
              soundManager.play('ui_click');
            }
          }}
          className={`rounded border px-2 py-1 font-mono text-xs transition cursor-pointer ${
            settings.muted
              ? 'border-red-800 bg-red-950/60 text-red-300'
              : 'border-stone-700 bg-stone-900 text-stone-200 hover:border-amber-500'
          }`}
        >
          {settings.muted ? '🔇' : '🔊'}
        </button>
        <button
          type="button"
          data-testid="audio-mixer-btn"
          title="Audio Mixer"
          onClick={() => setOpen((prev) => !prev)}
          className="rounded border border-stone-700 bg-stone-900 px-1.5 py-1 font-mono text-[10px] text-stone-300 hover:border-amber-500 cursor-pointer"
        >
          VOL
        </button>
      </div>

      {open && (
        <div
          data-testid="audio-mixer-popover"
          className="absolute right-0 top-full z-50 mt-2 w-56 rounded-md border border-amber-800/70 bg-stone-950 p-3 shadow-2xl space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between border-b border-stone-800 pb-1.5">
            <span className="font-mono font-bold uppercase text-amber-300">
              Audio Mixer
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-stone-400 hover:text-stone-200 cursor-pointer"
            >
              ✕
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between font-mono text-[11px] text-stone-300">
              <span>Master</span>
              <span>{Math.round(settings.master * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.master}
              onChange={(e) =>
                soundManager.updateSettings({
                  master: Number(e.target.value),
                  muted: false,
                })
              }
              className="w-full accent-amber-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between font-mono text-[11px] text-stone-300">
              <span>SFX</span>
              <span>{Math.round(settings.sfx * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfx}
              onChange={(e) =>
                soundManager.updateSettings({
                  sfx: Number(e.target.value),
                  muted: false,
                })
              }
              className="w-full accent-amber-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between font-mono text-[11px] text-stone-300">
              <span>Music</span>
              <span>{Math.round(settings.music * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.music}
              onChange={(e) =>
                soundManager.updateSettings({
                  music: Number(e.target.value),
                  muted: false,
                })
              }
              className="w-full accent-amber-500"
            />
          </label>
        </div>
      )}
    </div>
  );
}
