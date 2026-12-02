import type { CardTag } from '../types';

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
  fallbackSpritePath?: string;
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
    fallbackSpritePath: './assets/sprites/units/unit_lg_halftrack.png',
    archetype: 'landship',
  },
  unit_lg_howitzer: {
    spritePath: './assets/sprites/units/unit_lg_howitzer.png',
    fallbackSpritePath: './assets/sprites/units/unit_lg_mortar.png',
    archetype: 'howitzer',
  },
  unit_lg_flaktruck: {
    spritePath: './assets/sprites/units/unit_lg_flaktruck.png',
    fallbackSpritePath: './assets/sprites/units/unit_lg_halftrack.png',
    archetype: 'flak',
  },
  unit_lg_engineers: {
    spritePath: './assets/sprites/units/unit_lg_engineers.png',
    fallbackSpritePath: './assets/sprites/units/unit_lg_rifles.png',
    archetype: 'infantry',
  },
  unit_lg_command: {
    spritePath: './assets/sprites/units/unit_lg_command.png',
    fallbackSpritePath: './assets/sprites/units/unit_lg_halftrack.png',
    archetype: 'command',
  },
  unit_lg_armored_hauler: {
    spritePath: './assets/sprites/units/unit_lg_armored_hauler.png',
    fallbackSpritePath: './assets/sprites/units/unit_lg_hauler.png',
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
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'rammer',
  },
  en_sniper: {
    spritePath: './assets/sprites/enemies/en_sniper.png',
    fallbackSpritePath: './assets/sprites/enemies/en_raider_inf.png',
    archetype: 'sniper',
  },
  en_flamer: {
    spritePath: './assets/sprites/enemies/en_flamer.png',
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'flamer',
  },
  en_heavy_art: {
    spritePath: './assets/sprites/enemies/en_heavy_art.png',
    fallbackSpritePath: './assets/sprites/enemies/en_raider_mtr.png',
    archetype: 'howitzer',
  },
  en_turret: {
    spritePath: './assets/sprites/enemies/en_turret.png',
    fallbackSpritePath: './assets/sprites/enemies/en_raider_mtr.png',
    archetype: 'turret',
  },
  en_bounty_rig: {
    spritePath: './assets/sprites/enemies/en_bounty_rig.png',
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'flak',
  },
  en_boss_gate_bastion: {
    spritePath: './assets/sprites/enemies/en_boss_gate_bastion.png',
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'turret',
  },
  en_boss_ash_dreadnought: {
    spritePath: './assets/sprites/enemies/en_boss_ash_dreadnought.png',
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'dreadnought',
  },
  en_boss_heavy_landship: {
    spritePath: './assets/sprites/enemies/en_boss_heavy_landship.png',
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'landship',
  },
  en_boss_cmd_dreadnought: {
    spritePath: './assets/sprites/enemies/en_boss_cmd_dreadnought.png',
    fallbackSpritePath: './assets/sprites/enemies/en_guntruck.png',
    archetype: 'dreadnought',
  },
};

export const BIOME_BACKGROUND_MANIFEST: Record<number, string> = {
  1: './assets/backgrounds/sector_1_salt_flats.jpg',
  2: './assets/backgrounds/sector_1_salt_flats.jpg',
  3: './assets/backgrounds/sector_1_salt_flats.jpg',
};

export const CARD_TAG_ART_MANIFEST: Partial<Record<CardTag, string>> = {
  ARMORED: './assets/cards/tag_armored.jpg',
  INFANTRY: './assets/cards/tag_infantry.jpg',
  CREW: './assets/cards/tag_infantry.jpg',
  ARTILLERY: './assets/cards/tag_artillery.jpg',
  SUPPLY: './assets/cards/tag_supply.jpg',
  VEHICLE: './assets/cards/tag_supply.jpg',
  SUPPORT: './assets/cards/tag_armored.jpg',
  UNIVERSAL: './assets/cards/tag_supply.jpg',
};

export const CARD_ART_MANIFEST: Record<string, string> = {
  card_lg_autocannon: './assets/cards/tag_armored.jpg',
  card_lg_hulldown: './assets/cards/tag_armored.jpg',
  card_lg_riflevolley: './assets/cards/tag_infantry.jpg',
  card_lg_suppress: './assets/cards/tag_infantry.jpg',
  card_lg_barricade: './assets/cards/tag_infantry.jpg',
  card_lg_hemortar: './assets/cards/tag_artillery.jpg',
  card_lg_smoke_round: './assets/cards/tag_artillery.jpg',
  card_lg_throttle: './assets/cards/tag_supply.jpg',
  card_lg_shift: './assets/cards/tag_supply.jpg',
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
    fallbackSpritePath:
      side === 'PLAYER'
        ? './assets/sprites/units/unit_lg_halftrack.png'
        : './assets/sprites/enemies/en_guntruck.png',
    archetype: 'halftrack',
  };
}

export function getBiomeBackgroundPath(sector: number): string {
  return (
    BIOME_BACKGROUND_MANIFEST[sector] ??
    './assets/backgrounds/sector_1_salt_flats.jpg'
  );
}

export function getCardArtPath(cardId: string, unitTag: CardTag): string | null {
  return CARD_ART_MANIFEST[cardId] ?? CARD_TAG_ART_MANIFEST[unitTag] ?? null;
}
