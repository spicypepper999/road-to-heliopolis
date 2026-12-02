import { describe, expect, it, vi } from 'vitest';
import type { CombatEvent } from '../../engine/combat/types';
import { resolveCombatEventCue, SoundManager } from '../soundManager';

describe('SoundManager & Combat Event Audio Mapping', () => {
  it('clamps settings, toggles mute, and notifies subscribers', () => {
    const manager = new SoundManager();
    const listener = vi.fn();
    const unsub = manager.subscribe(listener);

    const updated = manager.updateSettings({
      master: 1.5,
      sfx: -0.2,
      music: 0.5,
      muted: false,
    });
    expect(updated.master).toBe(1);
    expect(updated.sfx).toBe(0);
    expect(updated.music).toBe(0.5);
    expect(manager.getEffectiveSfxVolume()).toBe(0);
    expect(manager.getEffectiveMusicVolume()).toBe(0.5);
    expect(listener).toHaveBeenCalledTimes(1);

    const muted = manager.toggleMute();
    expect(muted.muted).toBe(true);
    expect(manager.getEffectiveMusicVolume()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    manager.toggleMute();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('tracks active music track state safely in headless environments', () => {
    const manager = new SoundManager();
    expect(manager.getCurrentMusicTrack()).toBeNull();

    manager.playMusic('map');
    expect(manager.getCurrentMusicTrack()).toBe('map');

    manager.playMusic('combat');
    expect(manager.getCurrentMusicTrack()).toBe('combat');

    manager.playMusic('boss');
    expect(manager.getCurrentMusicTrack()).toBe('boss');

    manager.stopMusic();
    expect(manager.getCurrentMusicTrack()).toBeNull();
  });

  it('maps combat events to the appropriate diesel-punk SFX cues', () => {
    const directAttack: CombatEvent = {
      type: 'ATTACK_FIRED',
      attackerSide: 'PLAYER',
      attackerInstanceId: 'u1',
      from: { lane: 1, row: 0 },
      to: { lane: 1, row: 0 },
      targeting: 'DIRECT_SAME_LANE',
      isFlanking: false,
    };
    const flankAttack: CombatEvent = {
      ...directAttack,
      isFlanking: true,
    };
    const mortarAttack: CombatEvent = {
      ...directAttack,
      targeting: 'INDIRECT_ANY',
    };
    const hullHit: Extract<CombatEvent, { type: 'DAMAGE_RESOLVED' }> = {
      type: 'DAMAGE_RESOLVED',
      targetSide: 'ENEMY',
      targetInstanceId: 'e1',
      coord: { lane: 1, row: 0 },
      rawDamage: 8,
      hullDamage: 6,
      shieldAbsorbed: 0,
      armorBlocked: 2,
      isAoe: false,
    };
    const armorRicochet: Extract<CombatEvent, { type: 'DAMAGE_RESOLVED' }> = {
      ...hullHit,
      hullDamage: 0,
      shieldAbsorbed: 0,
      armorBlocked: 4,
    };
    const shieldHit: Extract<CombatEvent, { type: 'DAMAGE_RESOLVED' }> = {
      ...hullHit,
      hullDamage: 0,
      shieldAbsorbed: 3,
      armorBlocked: 0,
    };

    expect(resolveCombatEventCue(directAttack)).toBe('cannon_fire');
    expect(resolveCombatEventCue(flankAttack)).toBe('flank_alert');
    expect(resolveCombatEventCue(mortarAttack)).toBe('mortar_launch');
    expect(resolveCombatEventCue(hullHit)).toBe('hull_impact');
    expect(resolveCombatEventCue(armorRicochet)).toBe('armor_ricochet');
    expect(resolveCombatEventCue(shieldHit)).toBe('shield_hit');
  });
});
