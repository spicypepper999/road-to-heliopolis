import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARDS, ENCOUNTERS, ENEMIES, EVENTS, RELICS, UNITS } from '../../data';
import { STATUS_EFFECT_IDS } from '../../types';
import {
  BOSS_BACKGROUND_MANIFEST,
  CARD_ART_MANIFEST,
  ENEMY_SPRITE_MANIFEST,
  EVENT_BACKGROUND_MANIFEST,
  getCardArtPath,
  getCombatBackgroundPath,
  getEventBackgroundPath,
  getRelicIconPath,
  getSpriteAsset,
  getStatusIconPath,
  RELIC_ICON_MANIFEST,
  SETTLEMENT_BACKGROUND_PATH,
  STATUS_ICON_MANIFEST,
  UNIT_SPRITE_MANIFEST,
} from '../assets';

const PUBLIC_ROOT = path.resolve(__dirname, '../../../public');

function resolvePublicAsset(relPath: string): string {
  expect(
    relPath.startsWith('./assets/'),
    `Asset path must use relative ./assets/ prefix for Electron compatibility: ${relPath}`,
  ).toBe(true);
  return path.join(PUBLIC_ROOT, relPath.slice(2));
}

function assertExistingNonEmptyFile(relPath: string, label: string): void {
  const fullPath = resolvePublicAsset(relPath);
  expect(
    fs.existsSync(fullPath),
    `Missing asset file for ${label}: ${fullPath}`,
  ).toBe(true);
  const stat = fs.statSync(fullPath);
  expect(stat.size, `Empty asset file for ${label}: ${fullPath}`).toBeGreaterThan(0);
}

describe('Visual Asset Manifest & Disk Integrity', () => {
  it('maps every player unit to a unique, existing sprite PNG', () => {
    const seen = new Set<string>();
    for (const unit of UNITS) {
      const entry = UNIT_SPRITE_MANIFEST[unit.id];
      expect(entry, `Missing UNIT_SPRITE_MANIFEST entry for ${unit.id}`).toBeDefined();
      const resolved = getSpriteAsset(unit.id, 'PLAYER');
      assertExistingNonEmptyFile(resolved.spritePath, `unit ${unit.id}`);
      expect(
        seen.has(resolved.spritePath),
        `Duplicate unit sprite path ${resolved.spritePath} for ${unit.id}`,
      ).toBe(false);
      seen.add(resolved.spritePath);
    }
  });

  it('maps every enemy and boss unit to a unique, existing sprite PNG', () => {
    const seen = new Set<string>();
    for (const enemy of ENEMIES) {
      const entry = ENEMY_SPRITE_MANIFEST[enemy.id];
      expect(entry, `Missing ENEMY_SPRITE_MANIFEST entry for ${enemy.id}`).toBeDefined();
      const resolved = getSpriteAsset(enemy.id, 'ENEMY');
      assertExistingNonEmptyFile(resolved.spritePath, `enemy ${enemy.id}`);
      expect(
        seen.has(resolved.spritePath),
        `Duplicate enemy sprite path ${resolved.spritePath} for ${enemy.id}`,
      ).toBe(false);
      seen.add(resolved.spritePath);
    }
  });

  it('maps every card to a unique, existing card illustration JPG', () => {
    const seen = new Set<string>();
    for (const card of CARDS) {
      expect(
        CARD_ART_MANIFEST[card.id],
        `Missing CARD_ART_MANIFEST entry for ${card.id}`,
      ).toBeDefined();
      const artPath = getCardArtPath(card.id, card.unit_tag);
      expect(artPath, `getCardArtPath returned null for ${card.id}`).toBeTruthy();
      assertExistingNonEmptyFile(artPath!, `card ${card.id}`);
      expect(
        seen.has(artPath!),
        `Duplicate card art path ${artPath} for ${card.id}`,
      ).toBe(false);
      seen.add(artPath!);
    }
  });

  it('maps every status effect to a unique, existing icon PNG', () => {
    const seen = new Set<string>();
    for (const statusId of STATUS_EFFECT_IDS) {
      expect(
        STATUS_ICON_MANIFEST[statusId],
        `Missing STATUS_ICON_MANIFEST entry for ${statusId}`,
      ).toBeDefined();
      const iconPath = getStatusIconPath(statusId);
      assertExistingNonEmptyFile(iconPath, `status ${statusId}`);
      expect(
        seen.has(iconPath),
        `Duplicate status icon path ${iconPath} for ${statusId}`,
      ).toBe(false);
      seen.add(iconPath);
    }
  });

  it('maps every relic to a unique, existing sprite PNG', () => {
    const seen = new Set<string>();
    for (const relic of RELICS) {
      expect(
        RELIC_ICON_MANIFEST[relic.id],
        `Missing RELIC_ICON_MANIFEST entry for ${relic.id}`,
      ).toBeDefined();
      const iconPath = getRelicIconPath(relic.id);
      expect(iconPath, `getRelicIconPath returned null for ${relic.id}`).toBeTruthy();
      assertExistingNonEmptyFile(iconPath!, `relic ${relic.id}`);
      expect(
        seen.has(iconPath!),
        `Duplicate relic icon path ${iconPath} for ${relic.id}`,
      ).toBe(false);
      seen.add(iconPath!);
    }
  });

  it('maps settlement, every boss encounter, and every random event to unique, existing backgrounds', () => {
    const seen = new Set<string>();

    assertExistingNonEmptyFile(SETTLEMENT_BACKGROUND_PATH, 'settlement background');
    seen.add(SETTLEMENT_BACKGROUND_PATH);

    const bossEncounters = ENCOUNTERS.filter((e) => e.node_type === 'NODE_BOSS');
    expect(bossEncounters.length).toBeGreaterThanOrEqual(3);
    for (const boss of bossEncounters) {
      expect(
        BOSS_BACKGROUND_MANIFEST[boss.id],
        `Missing BOSS_BACKGROUND_MANIFEST entry for ${boss.id}`,
      ).toBeDefined();
      const bgPath = getCombatBackgroundPath(boss.sectors[0] ?? 1, boss.id, true);
      assertExistingNonEmptyFile(bgPath, `boss ${boss.id}`);
      expect(
        seen.has(bgPath),
        `Duplicate boss background path ${bgPath} for ${boss.id}`,
      ).toBe(false);
      seen.add(bgPath);
    }

    for (const evt of EVENTS) {
      expect(
        EVENT_BACKGROUND_MANIFEST[evt.id],
        `Missing EVENT_BACKGROUND_MANIFEST entry for ${evt.id}`,
      ).toBeDefined();
      const bgPath = getEventBackgroundPath(evt.id);
      expect(bgPath, `getEventBackgroundPath returned null for ${evt.id}`).toBeTruthy();
      assertExistingNonEmptyFile(bgPath!, `event ${evt.id}`);
      expect(
        seen.has(bgPath!),
        `Duplicate event background path ${bgPath} for ${evt.id}`,
      ).toBe(false);
      seen.add(bgPath!);
    }
  });
});
