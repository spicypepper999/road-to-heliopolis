import { Howl, Howler } from 'howler';
import type { CombatEvent } from '../engine/combat/types';

export type SoundCue =
  | 'cannon_fire'
  | 'mortar_launch'
  | 'flank_alert'
  | 'armor_ricochet'
  | 'shield_hit'
  | 'hull_impact'
  | 'cargo_break'
  | 'unit_destroyed'
  | 'engine_move'
  | 'status_apply'
  | 'shield_gain'
  | 'ui_click'
  | 'card_hover'
  | 'turn_bell';

export interface AudioSettings {
  master: number;
  sfx: number;
  music: number;
  muted: boolean;
}

const STORAGE_KEY = 'rth_audio_settings_v1';

const DEFAULT_SETTINGS: AudioSettings = {
  master: 0.7,
  sfx: 0.8,
  music: 0.4,
  muted: false,
};

function loadAudioSettings(): AudioSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      master:
        typeof parsed.master === 'number'
          ? Math.max(0, Math.min(1, parsed.master))
          : DEFAULT_SETTINGS.master,
      sfx:
        typeof parsed.sfx === 'number'
          ? Math.max(0, Math.min(1, parsed.sfx))
          : DEFAULT_SETTINGS.sfx,
      music:
        typeof parsed.music === 'number'
          ? Math.max(0, Math.min(1, parsed.music))
          : DEFAULT_SETTINGS.music,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveAudioSettings(settings: AudioSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

class SoundManager {
  private settings: AudioSettings = loadAudioSettings();
  private howls = new Map<SoundCue, Howl>();
  private missingAssets = new Set<SoundCue>();
  private audioCtx: AudioContext | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.syncHowlerGlobal();
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private syncHowlerGlobal(): void {
    if (typeof window === 'undefined') {
      return;
    }
    Howler.mute(this.settings.muted);
    Howler.volume(this.settings.master);
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = {
      ...this.settings,
      ...partial,
    };
    this.syncHowlerGlobal();
    saveAudioSettings(this.settings);
    this.notify();
    return this.getSettings();
  }

  public toggleMute(): AudioSettings {
    return this.updateSettings({ muted: !this.settings.muted });
  }

  private getEffectiveSfxVolume(): number {
    if (this.settings.muted) {
      return 0;
    }
    return Math.max(0, Math.min(1, this.settings.master * this.settings.sfx));
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) {
        return null;
      }
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /**
   * Plays a sound cue via Howler if `/public/assets/audio/<cue>.ogg` exists,
   * otherwise synthesizes a diesel-punk procedural Web Audio fallback with slight pitch jitter.
   */
  public play(cue: SoundCue): void {
    const vol = this.getEffectiveSfxVolume();
    if (vol <= 0.001) {
      return;
    }

    const pitch = 0.94 + Math.random() * 0.12;

    if (!this.missingAssets.has(cue) && typeof window !== 'undefined') {
      let howl = this.howls.get(cue);
      if (!howl) {
        howl = new Howl({
          src: [`./assets/audio/${cue}.ogg`, `./assets/audio/${cue}.wav`],
          volume: vol,
          preload: false,
          onloaderror: () => {
            this.missingAssets.add(cue);
            this.playProceduralFallback(cue, vol, pitch);
          },
        });
        this.howls.set(cue, howl);
        howl.load();
      }
      if (howl.state() === 'loaded') {
        howl.volume(vol);
        howl.rate(pitch);
        howl.play();
        return;
      }
    }

    this.playProceduralFallback(cue, vol, pitch);
  }

  private playProceduralFallback(
    cue: SoundCue,
    volume: number,
    pitch: number,
  ): void {
    const ctx = this.getAudioContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    switch (cue) {
      case 'cannon_fire':
      case 'hull_impact':
      case 'unit_destroyed': {
        const duration = cue === 'unit_destroyed' ? 0.28 : 0.16;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(
          (cue === 'cannon_fire' ? 140 : 110) * pitch,
          now,
        );
        osc.frequency.exponentialRampToValueAtTime(34, now + duration);
        gain.gain.setValueAtTime(volume * 0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + duration);
        break;
      }

      case 'mortar_launch': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220 * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(520 * pitch, now + 0.09);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.26);
        gain.gain.setValueAtTime(volume * 0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.26);
        break;
      }

      case 'flank_alert': {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(640 * pitch, now);
        osc.frequency.setValueAtTime(480 * pitch, now + 0.07);
        gain.gain.setValueAtTime(volume * 0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.16);
        break;
      }

      case 'armor_ricochet':
      case 'shield_hit':
      case 'shield_gain': {
        const osc = ctx.createOscillator();
        osc.type = cue === 'armor_ricochet' ? 'triangle' : 'sine';
        const base =
          cue === 'armor_ricochet' ? 920 : cue === 'shield_gain' ? 420 : 620;
        osc.frequency.setValueAtTime(base * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(
          (cue === 'shield_gain' ? 760 : base * 0.55) * pitch,
          now + 0.12,
        );
        gain.gain.setValueAtTime(volume * 0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.12);
        break;
      }

      case 'engine_move': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(65 * pitch, now);
        osc.frequency.linearRampToValueAtTime(88 * pitch, now + 0.14);
        gain.gain.setValueAtTime(volume * 0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.16);
        break;
      }

      case 'cargo_break':
      case 'status_apply':
      case 'turn_bell': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const freq =
          cue === 'cargo_break' ? 190 : cue === 'turn_bell' ? 520 : 380;
        osc.frequency.setValueAtTime(freq * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.8 * pitch, now + 0.14);
        gain.gain.setValueAtTime(volume * 0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.15);
        break;
      }

      case 'ui_click':
      case 'card_hover': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const freq = cue === 'ui_click' ? 540 : 720;
        osc.frequency.setValueAtTime(freq * pitch, now);
        gain.gain.setValueAtTime(
          volume * (cue === 'ui_click' ? 0.1 : 0.04),
          now,
        );
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.045);
        break;
      }
    }
  }

  public playForCombatEvent(event: CombatEvent): void {
    switch (event.type) {
      case 'UNIT_MOVED':
      case 'UNITS_SWAPPED':
        this.play('engine_move');
        break;
      case 'ATTACK_FIRED':
        if (event.isFlanking) {
          this.play('flank_alert');
        } else if (
          event.targeting === 'INDIRECT_ANY' ||
          event.targeting === 'INDIRECT_AOE_CROSS'
        ) {
          this.play('mortar_launch');
        } else {
          this.play('cannon_fire');
        }
        break;
      case 'DAMAGE_RESOLVED':
        if (event.hullDamage > 0) {
          this.play('hull_impact');
        } else if (event.shieldAbsorbed > 0) {
          this.play('shield_hit');
        } else if (event.armorBlocked > 0) {
          this.play('armor_ricochet');
        }
        break;
      case 'CARGO_LOST':
        this.play('cargo_break');
        break;
      case 'STATUS_APPLIED':
        this.play('status_apply');
        break;
      case 'SHIELD_GAINED':
        this.play('shield_gain');
        break;
      case 'UNIT_DESTROYED':
        this.play('unit_destroyed');
        break;
      case 'TURN_STARTED':
        this.play('turn_bell');
        break;
      default:
        break;
    }
  }
}

export const soundManager = new SoundManager();
