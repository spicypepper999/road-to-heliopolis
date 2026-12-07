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
  | 'card_draw'
  | 'card_play'
  | 'card_discard'
  | 'target_lock'
  | 'turn_bell'
  | 'victory_horn'
  | 'defeat_klaxon';

export type MusicTrack = 'map' | 'combat' | 'boss';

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

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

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
          ? clamp01(parsed.master)
          : DEFAULT_SETTINGS.master,
      sfx:
        typeof parsed.sfx === 'number'
          ? clamp01(parsed.sfx)
          : DEFAULT_SETTINGS.sfx,
      music:
        typeof parsed.music === 'number'
          ? clamp01(parsed.music)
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

/**
 * Maps a deterministic CombatEvent to its primary SFX cue.
 */
export function resolveCombatEventCue(event: CombatEvent): SoundCue | null {
  switch (event.type) {
    case 'UNIT_MOVED':
    case 'UNITS_SWAPPED':
      return 'engine_move';
    case 'ATTACK_FIRED':
      if (event.isFlanking) {
        return 'flank_alert';
      }
      if (
        event.targeting === 'INDIRECT_ANY' ||
        event.targeting === 'INDIRECT_AOE_CROSS'
      ) {
        return 'mortar_launch';
      }
      return 'cannon_fire';
    case 'DAMAGE_RESOLVED':
      if (event.hullDamage > 0) {
        return 'hull_impact';
      }
      if (event.shieldAbsorbed > 0) {
        return 'shield_hit';
      }
      if (event.armorBlocked > 0) {
        return 'armor_ricochet';
      }
      return null;
    case 'CARGO_LOST':
      return 'cargo_break';
    case 'STATUS_APPLIED':
      return 'status_apply';
    case 'SHIELD_GAINED':
      return 'shield_gain';
    case 'UNIT_DESTROYED':
      return 'unit_destroyed';
    case 'TURN_STARTED':
      return 'turn_bell';
    default:
      return null;
  }
}

export class SoundManager {
  private settings: AudioSettings = loadAudioSettings();
  private howls = new Map<SoundCue, Howl>();
  private missingAssets = new Set<SoundCue>();
  private musicHowls = new Map<MusicTrack, Howl>();
  private missingMusicTracks = new Set<MusicTrack>();
  private currentMusicTrack: MusicTrack | null = null;
  private activeMusicHowl: Howl | null = null;
  private audioCtx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    this.syncHowlerGlobal();
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public getCurrentMusicTrack(): MusicTrack | null {
    return this.currentMusicTrack;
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
    this.syncMusicVolume();
  }

  public getEffectiveSfxVolume(): number {
    if (this.settings.muted) {
      return 0;
    }
    return clamp01(this.settings.master * this.settings.sfx);
  }

  public getEffectiveMusicVolume(): number {
    if (this.settings.muted) {
      return 0;
    }
    return clamp01(this.settings.master * this.settings.music);
  }

  private syncMusicVolume(): void {
    const musicVol = this.getEffectiveMusicVolume();
    if (this.activeMusicHowl) {
      this.activeMusicHowl.volume(musicVol);
    }
    if (this.ambientGain && this.audioCtx) {
      this.ambientGain.gain.setTargetAtTime(
        musicVol * 0.08,
        this.audioCtx.currentTime,
        0.15,
      );
    }
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = {
      master:
        typeof partial.master === 'number'
          ? clamp01(partial.master)
          : this.settings.master,
      sfx:
        typeof partial.sfx === 'number'
          ? clamp01(partial.sfx)
          : this.settings.sfx,
      music:
        typeof partial.music === 'number'
          ? clamp01(partial.music)
          : this.settings.music,
      muted:
        typeof partial.muted === 'boolean' ? partial.muted : this.settings.muted,
    };
    this.syncHowlerGlobal();
    saveAudioSettings(this.settings);
    this.notify();
    return this.getSettings();
  }

  public toggleMute(): AudioSettings {
    return this.updateSettings({ muted: !this.settings.muted });
  }

  /**
   * Unlocks Web Audio / Howler cleanly on first mobile touch gesture.
   */
  public unlock(): void {
    const ctx = this.getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (typeof window !== 'undefined' && Howler.ctx && Howler.ctx.state === 'suspended') {
      void Howler.ctx.resume().catch(() => {});
    }
    if (this.currentMusicTrack && this.missingMusicTracks.has(this.currentMusicTrack)) {
      this.ensureDesertAmbientFallback();
    }
  }

  /**
   * Pauses/resumes audio cleanly when the mobile app goes to background or screen locks.
   */
  public setBackgroundPaused(paused: boolean): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (paused) {
      Howler.mute(true);
      if (this.audioCtx && this.audioCtx.state === 'running') {
        void this.audioCtx.suspend().catch(() => {});
      }
    } else {
      Howler.mute(this.settings.muted);
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
    }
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

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Slightly warm pink-ish noise so explosions & desert wind sound organic
      last = (last + 0.06 * white) / 1.06;
      data[i] = Math.max(-1, Math.min(1, white * 0.65 + last * 1.6));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /**
   * Crossfades to a looping music track from `/public/assets/audio/music/<track>.ogg`,
   * falling back cleanly to a subtle desert-wind ambient bed if no music file exists yet.
   */
  public playMusic(track: MusicTrack): void {
    if (this.currentMusicTrack === track) {
      return;
    }
    const previousHowl = this.activeMusicHowl;
    this.currentMusicTrack = track;

    if (typeof window === 'undefined') {
      return;
    }

    if (previousHowl) {
      const prevVol = previousHowl.volume();
      previousHowl.fade(prevVol, 0, 500);
      window.setTimeout(() => {
        if (this.activeMusicHowl !== previousHowl) {
          previousHowl.stop();
        }
      }, 540);
      this.activeMusicHowl = null;
    }

    if (this.missingMusicTracks.has(track)) {
      this.ensureDesertAmbientFallback();
      return;
    }

    let howl = this.musicHowls.get(track);
    if (!howl) {
      howl = new Howl({
        src: [
          `./assets/audio/music/${track}.ogg`,
          `./assets/audio/music/${track}.mp3`,
        ],
        loop: true,
        volume: 0,
        preload: true,
        onload: () => {
          if (this.currentMusicTrack === track && howl) {
            this.stopDesertAmbientFallback();
            this.activeMusicHowl = howl;
            howl.play();
            howl.fade(0, this.getEffectiveMusicVolume(), 650);
          }
        },
        onloaderror: () => {
          this.missingMusicTracks.add(track);
          if (this.currentMusicTrack === track) {
            this.ensureDesertAmbientFallback();
          }
        },
      });
      this.musicHowls.set(track, howl);
    } else if (howl.state() === 'loaded') {
      this.stopDesertAmbientFallback();
      this.activeMusicHowl = howl;
      howl.volume(0);
      howl.play();
      howl.fade(0, this.getEffectiveMusicVolume(), 650);
    }
  }

  public stopMusic(): void {
    this.currentMusicTrack = null;
    if (this.activeMusicHowl) {
      this.activeMusicHowl.stop();
      this.activeMusicHowl = null;
    }
    this.stopDesertAmbientFallback();
  }

  private ensureDesertAmbientFallback(): void {
    if (this.ambientSource || typeof window === 'undefined') {
      this.syncMusicVolume();
      return;
    }
    const ctx = this.audioCtx;
    // Only start procedural ambient once user interaction has unlocked AudioContext
    if (!ctx || ctx.state !== 'running') {
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = this.getEffectiveMusicVolume() * 0.08;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.ambientSource = src;
    this.ambientGain = gain;
  }

  private stopDesertAmbientFallback(): void {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
      } catch {
        // Already stopped
      }
      this.ambientSource.disconnect();
      this.ambientSource = null;
    }
    if (this.ambientGain) {
      this.ambientGain.disconnect();
      this.ambientGain = null;
    }
  }

  /**
   * Plays a sound cue via Howler if `/public/assets/audio/sfx/<cue>.ogg` (or legacy `/audio/<cue>.ogg`)
   * exists, otherwise synthesizes a diesel-punk procedural Web Audio fallback with pitch jitter.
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
          src: [
            `./assets/audio/sfx/${cue}.ogg`,
            `./assets/audio/${cue}.ogg`,
            `./assets/audio/sfx/${cue}.wav`,
          ],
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

  private playNoiseBurst(
    ctx: AudioContext,
    duration: number,
    volume: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
  ): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      now + duration,
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration);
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
    if (
      this.currentMusicTrack &&
      this.missingMusicTracks.has(this.currentMusicTrack) &&
      !this.ambientSource
    ) {
      this.ensureDesertAmbientFallback();
    }

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    switch (cue) {
      case 'cannon_fire':
      case 'hull_impact':
      case 'unit_destroyed': {
        const duration = cue === 'unit_destroyed' ? 0.36 : 0.18;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(
          (cue === 'cannon_fire' ? 155 : 115) * pitch,
          now,
        );
        osc.frequency.exponentialRampToValueAtTime(30, now + duration);
        gain.gain.setValueAtTime(volume * 0.28, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + duration);

        // Diesel ballistic noise crack / explosion rumble
        this.playNoiseBurst(
          ctx,
          cue === 'unit_destroyed' ? 0.42 : 0.15,
          volume * (cue === 'unit_destroyed' ? 0.34 : 0.22),
          cue === 'cannon_fire' ? 'bandpass' : 'lowpass',
          cue === 'cannon_fire' ? 1400 * pitch : 750 * pitch,
          cue === 'cannon_fire' ? 280 : 95,
        );
        break;
      }

      case 'mortar_launch': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190 * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(520 * pitch, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(70, now + 0.28);
        gain.gain.setValueAtTime(volume * 0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.28);
        this.playNoiseBurst(ctx, 0.14, volume * 0.18, 'lowpass', 520, 120);
        break;
      }

      case 'flank_alert': {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(660 * pitch, now);
        osc.frequency.setValueAtTime(490 * pitch, now + 0.075);
        gain.gain.setValueAtTime(volume * 0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      }

      case 'armor_ricochet':
      case 'shield_hit':
      case 'shield_gain': {
        const osc = ctx.createOscillator();
        osc.type = cue === 'armor_ricochet' ? 'triangle' : 'sine';
        const base =
          cue === 'armor_ricochet' ? 1020 : cue === 'shield_gain' ? 420 : 620;
        osc.frequency.setValueAtTime(base * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(
          (cue === 'shield_gain' ? 780 : base * 0.52) * pitch,
          now + 0.13,
        );
        gain.gain.setValueAtTime(volume * 0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.13);
        if (cue === 'armor_ricochet') {
          this.playNoiseBurst(ctx, 0.08, volume * 0.14, 'highpass', 2400, 1200);
        }
        break;
      }

      case 'engine_move': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(62 * pitch, now);
        osc.frequency.linearRampToValueAtTime(92 * pitch, now + 0.15);
        gain.gain.setValueAtTime(volume * 0.13, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.18);
        break;
      }

      case 'cargo_break':
      case 'status_apply':
      case 'turn_bell':
      case 'victory_horn':
      case 'defeat_klaxon': {
        const osc = ctx.createOscillator();
        osc.type = cue === 'victory_horn' || cue === 'defeat_klaxon' ? 'sawtooth' : 'sine';
        const freq =
          cue === 'cargo_break'
            ? 190
            : cue === 'turn_bell'
              ? 520
              : cue === 'victory_horn'
                ? 330
                : cue === 'defeat_klaxon'
                  ? 145
                  : 380;
        const dur =
          cue === 'victory_horn' || cue === 'defeat_klaxon' ? 0.34 : 0.15;
        osc.frequency.setValueAtTime(freq * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(
          (cue === 'victory_horn' ? freq * 1.25 : freq * 0.8) * pitch,
          now + dur,
        );
        gain.gain.setValueAtTime(volume * 0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + dur);
        break;
      }

      case 'card_play':
      case 'card_draw':
      case 'card_discard':
      case 'target_lock': {
        const freq =
          cue === 'target_lock'
            ? 840
            : cue === 'card_play'
              ? 440
              : cue === 'card_draw'
                ? 580
                : 340;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * pitch, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.065);
        gain.gain.setValueAtTime(volume * 0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.065);
        this.playNoiseBurst(ctx, 0.055, volume * 0.09, 'bandpass', 1800, 900);
        break;
      }

      case 'ui_click':
      case 'card_hover': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const freq = cue === 'ui_click' ? 540 : 720;
        osc.frequency.setValueAtTime(freq * pitch, now);
        gain.gain.setValueAtTime(
          volume * (cue === 'ui_click' ? 0.1 : 0.045),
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
    const cue = resolveCombatEventCue(event);
    if (cue) {
      this.play(cue);
    }
  }
}

export const soundManager = new SoundManager();
