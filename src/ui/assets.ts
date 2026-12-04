import type { CardTag, StatusEffectId } from '../types';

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
  unit_lg_tank: {
    spritePath: './assets/sprites/units/unit_lg_tank.png',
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

export const SETTLEMENT_BACKGROUND_PATH =
  './assets/backgrounds/bg_settlement.jpg';

export const BOSS_BACKGROUND_MANIFEST: Record<string, string> = {
  boss_s1_tollgate: './assets/backgrounds/boss_s1_tollgate.jpg',
  boss_s2_warrig: './assets/backgrounds/boss_s2_warrig.jpg',
  boss_s3_heliopolis: './assets/backgrounds/boss_s3_heliopolis.jpg',
};

const SECTOR_BOSS_BACKGROUND_FALLBACK: Record<number, string> = {
  1: './assets/backgrounds/boss_s1_tollgate.jpg',
  2: './assets/backgrounds/boss_s2_warrig.jpg',
  3: './assets/backgrounds/boss_s3_heliopolis.jpg',
};

export const EVENT_BACKGROUND_MANIFEST: Record<string, string> = {
  evt_buried_tanker: './assets/backgrounds/evt_buried_tanker.jpg',
  evt_dust_storm: './assets/backgrounds/evt_dust_storm.jpg',
  evt_stranded_mechanic: './assets/backgrounds/evt_stranded_mechanic.jpg',
  evt_minefield: './assets/backgrounds/evt_minefield.jpg',
  evt_cult_shrine: './assets/backgrounds/evt_cult_shrine.jpg',
  evt_league_depot: './assets/backgrounds/evt_league_depot.jpg',
  evt_merchant_caravan: './assets/backgrounds/evt_merchant_caravan.jpg',
  evt_salt_sinkhole: './assets/backgrounds/evt_salt_sinkhole.jpg',
  evt_gunsmith: './assets/backgrounds/evt_gunsmith.jpg',
  evt_signal_flare: './assets/backgrounds/evt_signal_flare.jpg',
};

export const STATUS_ICON_MANIFEST: Record<StatusEffectId, string> = {
  SHIELD: './assets/statuses/shield.png',
  SUPPRESSED: './assets/statuses/suppressed.png',
  MARKED: './assets/statuses/marked.png',
  STUNNED: './assets/statuses/stunned.png',
  SHREDDED: './assets/statuses/shredded.png',
  SMOKE: './assets/statuses/smoke.png',
  FORTIFIED: './assets/statuses/fortified.png',
  BARRICADE: './assets/statuses/barricade.png',
  OVERHEAT: './assets/statuses/overheat.png',
  GRIDLOCK: './assets/statuses/gridlock.png',
  EXHAUSTION: './assets/statuses/exhaustion.png',
};

export const RELIC_ICON_MANIFEST: Record<string, string> = {
  relic_league_standard: './assets/relics/relic_league_standard.png',
  relic_brass_casings: './assets/relics/relic_brass_casings.png',
  relic_diesel_injector: './assets/relics/relic_diesel_injector.png',
  relic_artillery_tables: './assets/relics/relic_artillery_tables.png',
  relic_bullion_escort: './assets/relics/relic_bullion_escort.png',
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
  card_lg_autocannon: './assets/cards/card_lg_autocannon.jpg',
  card_lg_hulldown: './assets/cards/card_lg_hulldown.jpg',
  card_lg_riflevolley: './assets/cards/card_lg_riflevolley.jpg',
  card_lg_suppress: './assets/cards/card_lg_suppress.jpg',
  card_lg_barricade: './assets/cards/card_lg_barricade.jpg',
  card_lg_hemortar: './assets/cards/card_lg_hemortar.jpg',
  card_lg_smoke_round: './assets/cards/card_lg_smoke_round.jpg',
  card_lg_shift: './assets/cards/card_lg_shift.jpg',
  card_lg_throttle: './assets/cards/card_lg_throttle.jpg',
  card_lg_ap_round: './assets/cards/card_lg_ap_round.jpg',
  card_lg_concentrate: './assets/cards/card_lg_concentrate.jpg',
  card_lg_entrench: './assets/cards/card_lg_entrench.jpg',
  card_lg_shrapnel: './assets/cards/card_lg_shrapnel.jpg',
  card_lg_smoke_screen: './assets/cards/card_lg_smoke_screen.jpg',
  card_lg_double_time: './assets/cards/card_lg_double_time.jpg',
  card_lg_weld: './assets/cards/card_lg_weld.jpg',
  card_lg_ammo_pass: './assets/cards/card_lg_ammo_pass.jpg',
  card_lg_mg_burst: './assets/cards/card_lg_mg_burst.jpg',
  card_lg_flank_maneuver: './assets/cards/card_lg_flank_maneuver.jpg',
  card_lg_rolling_barrage: './assets/cards/card_lg_rolling_barrage.jpg',
  card_lg_overdrive: './assets/cards/card_lg_overdrive.jpg',
  card_lg_breach_loader: './assets/cards/card_lg_breach_loader.jpg',
  card_lg_steel_wall: './assets/cards/card_lg_steel_wall.jpg',
  card_lg_spotter: './assets/cards/card_lg_spotter.jpg',
  card_lg_shredder: './assets/cards/card_lg_shredder.jpg',
  card_lg_convoy_push: './assets/cards/card_lg_convoy_push.jpg',
  card_lg_counterbattery: './assets/cards/card_lg_counterbattery.jpg',
  card_lg_bayonet_screen: './assets/cards/card_lg_bayonet_screen.jpg',
  card_lg_logistics_order: './assets/cards/card_lg_logistics_order.jpg',
  card_lg_fire_mission: './assets/cards/card_lg_fire_mission.jpg',
  card_lg_armored_spear: './assets/cards/card_lg_armored_spear.jpg',
  card_lg_siege_protocol: './assets/cards/card_lg_siege_protocol.jpg',
  card_lg_war_economy: './assets/cards/card_lg_war_economy.jpg',
  card_lg_incendiary: './assets/cards/card_lg_incendiary.jpg',
  card_lg_iron_discipline: './assets/cards/card_lg_iron_discipline.jpg',
  card_lg_ht_overwatch: './assets/cards/card_lg_ht_overwatch.jpg',
  card_lg_hauler_brace: './assets/cards/card_lg_hauler_brace.jpg',
  card_lg_landship_cannon: './assets/cards/card_lg_landship_cannon.jpg',
  card_lg_landship_bastion: './assets/cards/card_lg_landship_bastion.jpg',
  card_lg_howitzer_shell: './assets/cards/card_lg_howitzer_shell.jpg',
  card_lg_flak_burst: './assets/cards/card_lg_flak_burst.jpg',
  card_lg_flak_curtain: './assets/cards/card_lg_flak_curtain.jpg',
  card_lg_eng_carbine: './assets/cards/card_lg_eng_carbine.jpg',
  card_lg_eng_fortify: './assets/cards/card_lg_eng_fortify.jpg',
  card_lg_cmd_orders: './assets/cards/card_lg_cmd_orders.jpg',
  card_lg_cmd_target: './assets/cards/card_lg_cmd_target.jpg',
  card_lg_cmd_salvo: './assets/cards/card_lg_cmd_salvo.jpg',
  card_lg_vault_turret: './assets/cards/card_lg_vault_turret.jpg',
  card_lg_vault_lockdown: './assets/cards/card_lg_vault_lockdown.jpg',
  card_lg_landship_brace: './assets/cards/card_lg_landship_brace.jpg',
  card_lg_howitzer_smoke: './assets/cards/card_lg_howitzer_smoke.jpg',
  card_lg_vault_brace: './assets/cards/card_lg_vault_brace.jpg',
  card_overheat: './assets/cards/card_overheat.jpg',
  card_gridlock: './assets/cards/card_gridlock.jpg',
  card_exhaustion: './assets/cards/card_exhaustion.jpg',
  card_dead_weight: './assets/cards/card_dead_weight.jpg',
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

export function getCombatBackgroundPath(
  sector: number,
  encounterId?: string,
  isBoss = false,
): string {
  if (encounterId && BOSS_BACKGROUND_MANIFEST[encounterId]) {
    return BOSS_BACKGROUND_MANIFEST[encounterId];
  }
  if (isBoss) {
    return (
      SECTOR_BOSS_BACKGROUND_FALLBACK[sector] ??
      './assets/backgrounds/boss_s1_tollgate.jpg'
    );
  }
  return getBiomeBackgroundPath(sector);
}

export function getEventBackgroundPath(eventId: string): string | null {
  return EVENT_BACKGROUND_MANIFEST[eventId] ?? null;
}

export function getStatusIconPath(statusId: StatusEffectId): string {
  return STATUS_ICON_MANIFEST[statusId];
}

export function getRelicIconPath(relicId: string): string | null {
  return RELIC_ICON_MANIFEST[relicId] ?? null;
}

export function getCardArtPath(cardId: string, unitTag: CardTag): string | null {
  return CARD_ART_MANIFEST[cardId] ?? CARD_TAG_ART_MANIFEST[unitTag] ?? null;
}
