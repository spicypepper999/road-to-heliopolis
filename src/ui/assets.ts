export type SilhouetteArchetype =
  | 'halftrack'
  | 'landship'
  | 'howitzer'
  | 'mortar'
  | 'flak'
  | 'infantry'
  | 'hauler'
  | 'command'
  | 'technical'
  | 'rammer'
  | 'flamer'
  | 'turret'
  | 'sniper'
  | 'dreadnought';

export interface SpriteAssetEntry {
  spritePath: string;
  archetype: SilhouetteArchetype;
}

export const UNIT_SPRITE_MANIFEST: Record<string, SpriteAssetEntry> = {
  unit_lg_halftrack: {
    spritePath: './assets/sprites/units/unit_lg_halftrack.png',
    archetype: 'halftrack',
  },
  unit_lg_rifles: {
    spritePath: './assets/sprites/units/unit_lg_rifles.png',
    archetype: 'infantry',
  },
  unit_lg_mortar: {
    spritePath: './assets/sprites/units/unit_lg_mortar.png',
    archetype: 'mortar',
  },
  unit_lg_hauler: {
    spritePath: './assets/sprites/units/unit_lg_hauler.png',
    archetype: 'hauler',
  },
  unit_lg_landship: {
    spritePath: './assets/sprites/units/unit_lg_landship.png',
    archetype: 'landship',
  },
  unit_lg_howitzer: {
    spritePath: './assets/sprites/units/unit_lg_howitzer.png',
    archetype: 'howitzer',
  },
  unit_lg_flaktruck: {
    spritePath: './assets/sprites/units/unit_lg_flaktruck.png',
    archetype: 'flak',
  },
  unit_lg_engineers: {
    spritePath: './assets/sprites/units/unit_lg_engineers.png',
    archetype: 'infantry',
  },
  unit_lg_command: {
    spritePath: './assets/sprites/units/unit_lg_command.png',
    archetype: 'command',
  },
  unit_lg_armored_hauler: {
    spritePath: './assets/sprites/units/unit_lg_armored_hauler.png',
    archetype: 'hauler',
  },
};

export const ENEMY_SPRITE_MANIFEST: Record<string, SpriteAssetEntry> = {
  en_technical: {
    spritePath: './assets/sprites/enemies/en_technical.png',
    archetype: 'technical',
  },
  en_guntruck: {
    spritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'halftrack',
  },
  en_raider_inf: {
    spritePath: './assets/sprites/enemies/en_raider_inf.png',
    archetype: 'infantry',
  },
  en_raider_mtr: {
    spritePath: './assets/sprites/enemies/en_raider_mtr.png',
    archetype: 'mortar',
  },
  en_rammer: {
    spritePath: './assets/sprites/enemies/en_rammer.png',
    archetype: 'rammer',
  },
  en_sniper: {
    spritePath: './assets/sprites/enemies/en_sniper.png',
    archetype: 'sniper',
  },
  en_flamer: {
    spritePath: './assets/sprites/enemies/en_flamer.png',
    archetype: 'flamer',
  },
  en_heavy_art: {
    spritePath: './assets/sprites/enemies/en_heavy_art.png',
    archetype: 'howitzer',
  },
  en_turret: {
    spritePath: './assets/sprites/enemies/en_turret.png',
    archetype: 'turret',
  },
  en_bounty_rig: {
    spritePath: './assets/sprites/enemies/en_bounty_rig.png',
    archetype: 'flak',
  },
  en_boss_gate_bastion: {
    spritePath: './assets/sprites/enemies/en_boss_gate_bastion.png',
    archetype: 'turret',
  },
  en_boss_ash_dreadnought: {
    spritePath: './assets/sprites/enemies/en_boss_ash_dreadnought.png',
    archetype: 'dreadnought',
  },
  en_boss_heavy_landship: {
    spritePath: './assets/sprites/enemies/en_boss_heavy_landship.png',
    archetype: 'landship',
  },
  en_boss_cmd_dreadnought: {
    spritePath: './assets/sprites/enemies/en_boss_cmd_dreadnought.png',
    archetype: 'dreadnought',
  },
};

export function getSpriteAsset(
  id: string,
  side: 'PLAYER' | 'ENEMY',
): SpriteAssetEntry {
  const entry =
    side === 'PLAYER' ? UNIT_SPRITE_MANIFEST[id] : ENEMY_SPRITE_MANIFEST[id];
  if (entry) {
    return entry;
  }
  return {
    spritePath: `./assets/sprites/${side === 'PLAYER' ? 'units' : 'enemies'}/${id}.png`,
    archetype: 'halftrack',
  };
}
