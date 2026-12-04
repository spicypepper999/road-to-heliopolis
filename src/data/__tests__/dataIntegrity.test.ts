import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CARDS,
  CARD_BY_ID,
  ENCOUNTERS,
  ENEMIES,
  ENEMY_BY_ID,
  ENCOUNTER_BY_ID,
  EVENTS,
  FACTIONS,
  FACTION_BY_ID,
  MODS,
  MOD_BY_ID,
  RELICS,
  RELIC_BY_ID,
  UNITS,
  UNIT_BY_ID,
} from '../index';
import { STATUS_EFFECT_IDS, type StatusEffectId, type UnitTag } from '../../types';
import { createInitialLeagueRunState, useGameStore } from '../../store/useGameStore';

const VALID_UNIT_TAGS = new Set<UnitTag>([
  'ARMORED',
  'VEHICLE',
  'INFANTRY',
  'CREW',
  'ARTILLERY',
  'SUPPLY',
  'SUPPORT',
]);

const VALID_STATUS_IDS = new Set<StatusEffectId>(STATUS_EFFECT_IDS);

function assertUniqueIds(items: { id: string }[], label: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    expect(item.id, `${label} entry must have a non-empty id`).toBeTruthy();
    expect(seen.has(item.id), `Duplicate ${label} id: ${item.id}`).toBe(false);
    seen.add(item.id);
  }
}

describe('JSON Data Catalogs & Schema Integrity', () => {
  it('loads all 7 JSON catalogs with unique IDs and expected entity counts', () => {
    assertUniqueIds(FACTIONS, 'faction');
    assertUniqueIds(UNITS, 'unit');
    assertUniqueIds(CARDS, 'card');
    assertUniqueIds(ENEMIES, 'enemy');
    assertUniqueIds(ENCOUNTERS, 'encounter');
    assertUniqueIds(EVENTS, 'event');
    assertUniqueIds(RELICS, 'relic');
    assertUniqueIds(MODS, 'mod');

    // League roster: 4 starter + 6 recruitable = 10
    expect(UNITS).toHaveLength(10);
    expect(UNITS.filter((u) => u.is_starter)).toHaveLength(4);
    expect(UNITS.filter((u) => !u.is_starter)).toHaveLength(6);

    // League card pool: unit default/starter cards + 10 common + 14 uncommon + 8 rare + 4 status cards
    const leagueCards = CARDS.filter((c) => c.faction_id === 'faction_league');
    expect(leagueCards.filter((c) => c.rarity === 'COMMON')).toHaveLength(10);
    expect(leagueCards.filter((c) => c.rarity === 'UNCOMMON')).toHaveLength(14);
    expect(leagueCards.filter((c) => c.rarity === 'RARE')).toHaveLength(8);
    expect(CARDS.filter((c) => c.rarity === 'STATUS')).toHaveLength(4);

    // Enemies: 10 standard + 4 boss units
    expect(ENEMIES).toHaveLength(14);
    // Encounters: 6 skirmishes + 4 elites + 3 bosses
    expect(ENCOUNTERS).toHaveLength(13);
    // Events: 10 unknown events
    expect(EVENTS).toHaveLength(10);
    // Relics: 5 League relics (1 starter)
    expect(RELICS).toHaveLength(5);
    expect(RELICS.filter((r) => r.is_starter)).toHaveLength(1);
    // Mods: 6 unit mods
    expect(MODS).toHaveLength(6);
  });

  it('validates all unit definitions and stats', () => {
    for (const unit of UNITS) {
      expect(unit.max_hull).toBeGreaterThan(0);
      expect(unit.armor).toBeGreaterThanOrEqual(0);
      expect(unit.fuel_upkeep).toBeGreaterThanOrEqual(0);
      expect(unit.supply_upkeep).toBeGreaterThanOrEqual(0);
      expect(unit.tags.length).toBeGreaterThan(0);
      for (const tag of unit.tags) {
        expect(VALID_UNIT_TAGS.has(tag), `Invalid unit tag ${tag} on ${unit.id}`).toBe(true);
      }
      if (!unit.is_starter) {
        expect(unit.scrap_cost, `Recruitable unit ${unit.id} missing scrap_cost`).toBeGreaterThan(0);
      }
      expect(unit.default_cards, `Unit ${unit.id} must define exactly 3 default_cards`).toHaveLength(3);
      for (const cardId of unit.default_cards) {
        const card = CARD_BY_ID.get(cardId);
        expect(card, `Unknown default_card ${cardId} on ${unit.id}`).toBeDefined();
        expect(card?.unit_id, `Default card ${cardId} on ${unit.id} must have unit_id=${unit.id}`).toBe(unit.id);
      }
      expect(unit.unique_cards.length, `Unit ${unit.id} must define at least 1 unique card`).toBeGreaterThan(0);
      for (const cardId of unit.unique_cards) {
        const card = CARD_BY_ID.get(cardId);
        expect(card, `Unknown unique_card ${cardId} on ${unit.id}`).toBeDefined();
        expect(card?.unit_id, `Unique card ${cardId} must have unit_id=${unit.id}`).toBe(unit.id);
      }
    }
  });

  it('validates all card cross-references (status IDs, unit_id, and generated card IDs)', () => {
    for (const card of CARDS) {
      if (card.unit_id) {
        expect(UNIT_BY_ID.has(card.unit_id), `Card ${card.id} references unknown unit_id ${card.unit_id}`).toBe(true);
      }
      if (card.resource_cost.ammo && card.resource_cost.ammo > 0) {
        expect(card.description, `Card ${card.id} description should mention Ammo cost`).toMatch(/ammo/i);
      }
      if (card.resource_cost.fuel && card.resource_cost.fuel > 0) {
        expect(card.description, `Card ${card.id} description should mention Fuel cost`).toMatch(/fuel/i);
      }
      if (card.resource_cost.supplies && card.resource_cost.supplies > 0) {
        expect(card.description, `Card ${card.id} description should mention Supplies cost`).toMatch(/suppl/i);
      }
      if (card.cp_cost !== null) {
        expect(card.cp_cost).toBeGreaterThanOrEqual(0);
      }
      if (card.rarity !== 'STATUS') {
        expect(card.upgrade, `League card ${card.id} must define an upgrade spec`).toBeDefined();
        expect(card.upgrade?.description.length, `Upgrade description missing on ${card.id}`).toBeGreaterThan(0);
        expect(card.upgrade?.effects.length, `Upgrade effects missing on ${card.id}`).toBeGreaterThan(0);
      }
      for (const effect of card.effects) {
        if (effect.status_id) {
          expect(
            VALID_STATUS_IDS.has(effect.status_id),
            `Invalid status_id ${effect.status_id} in card ${card.id}`,
          ).toBe(true);
        }
        if (effect.card_id) {
          expect(
            CARD_BY_ID.has(effect.card_id),
            `Missing referenced card_id ${effect.card_id} in card ${card.id}`,
          ).toBe(true);
        }
      }
    }
  });

  it('validates all enemy definitions, status effects, and summoned enemy IDs', () => {
    for (const enemy of ENEMIES) {
      expect(enemy.max_hull).toBeGreaterThan(0);
      expect(enemy.armor).toBeGreaterThanOrEqual(0);
      expect(enemy.intents.length).toBeGreaterThan(0);
      for (const tag of enemy.tags) {
        expect(VALID_UNIT_TAGS.has(tag), `Invalid enemy tag ${tag} on ${enemy.id}`).toBe(true);
      }
      for (const intent of enemy.intents) {
        if (intent.status_id) {
          expect(
            VALID_STATUS_IDS.has(intent.status_id),
            `Invalid status_id ${intent.status_id} on enemy ${enemy.id}`,
          ).toBe(true);
        }
        if (intent.summon_enemy_id) {
          expect(
            ENEMY_BY_ID.has(intent.summon_enemy_id),
            `Missing summoned enemy_id ${intent.summon_enemy_id} on enemy ${enemy.id}`,
          ).toBe(true);
        }
      }
    }
  });

  it('validates all encounter spawns, grid bounds, and boss escape rules', () => {
    for (const encounter of ENCOUNTERS) {
      expect(encounter.spawns.length).toBeGreaterThan(0);
      if (encounter.node_type === 'NODE_BOSS') {
        expect(encounter.escape_target).toBeNull();
      } else {
        expect(encounter.escape_target).toBeGreaterThan(0);
      }

      const occupied = new Set<string>();
      for (const spawn of encounter.spawns) {
        expect(
          ENEMY_BY_ID.has(spawn.enemy_id),
          `Missing enemy_id ${spawn.enemy_id} in encounter ${encounter.id}`,
        ).toBe(true);

        const tiles = spawn.occupied_positions ?? [spawn.position];
        for (const tile of tiles) {
          expect(tile.lane).toBeGreaterThanOrEqual(0);
          expect(tile.lane).toBeLessThanOrEqual(2);
          expect(tile.row).toBeGreaterThanOrEqual(0);
          expect(tile.row).toBeLessThanOrEqual(1);
          const key = `${tile.lane},${tile.row}`;
          expect(
            occupied.has(key),
            `Overlapping spawn tile (${key}) in encounter ${encounter.id}`,
          ).toBe(false);
          occupied.add(key);
        }
      }
    }
  });

  it('validates all event cross-references (mod IDs, unit IDs, encounter IDs, unit tags)', () => {
    for (const event of EVENTS) {
      expect(event.choices.length).toBeGreaterThanOrEqual(2);
      for (const choice of event.choices) {
        if (choice.requirement?.required_unit_tag) {
          expect(
            VALID_UNIT_TAGS.has(choice.requirement.required_unit_tag),
            `Invalid required_unit_tag in event ${event.id}`,
          ).toBe(true);
        }
        expect(choice.outcomes.length).toBeGreaterThan(0);
        for (const outcome of choice.outcomes) {
          expect(outcome.weight).toBeGreaterThan(0);
          if (outcome.grant_mod_id) {
            expect(
              MOD_BY_ID.has(outcome.grant_mod_id),
              `Missing mod_id ${outcome.grant_mod_id} in event ${event.id}`,
            ).toBe(true);
          }
          if (outcome.grant_unit_id) {
            expect(
              UNIT_BY_ID.has(outcome.grant_unit_id),
              `Missing unit_id ${outcome.grant_unit_id} in event ${event.id}`,
            ).toBe(true);
          }
          if (outcome.trigger_encounter_id) {
            expect(
              ENCOUNTER_BY_ID.has(outcome.trigger_encounter_id),
              `Missing encounter_id ${outcome.trigger_encounter_id} in event ${event.id}`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it('validates all mods and relics', () => {
    for (const mod of MODS) {
      expect(mod.scrap_cost).toBeGreaterThan(0);
      expect(mod.allowed_tags.length).toBeGreaterThan(0);
      for (const tag of mod.allowed_tags) {
        expect(VALID_UNIT_TAGS.has(tag), `Invalid allowed_tag ${tag} on mod ${mod.id}`).toBe(true);
      }
    }
    expect(FACTION_BY_ID.has('faction_league')).toBe(true);
    const league = FACTION_BY_ID.get('faction_league')!;
    expect(league.passives.map((p) => p.id)).toEqual([
      'PASSIVE_MASSED_FIRE',
      'PASSIVE_RIGID_DOCTRINE',
    ]);
    expect(RELIC_BY_ID.has('relic_league_standard')).toBe(true);
    expect(RELIC_BY_ID.get('relic_league_standard')?.is_starter).toBe(true);
  });
});

describe('Zustand Store Default League RunState', () => {
  it('initializes default League RunState matching Faction Specification', () => {
    const run = createInitialLeagueRunState();
    expect(run.faction_id).toBe('faction_league');
    expect(run.sector).toBe(1);
    expect(run.max_cp).toBe(3);
    expect(run.resources).toEqual({
      scrap: 60,
      fuel: 20,
      supplies: 16,
      ammo: 12,
      cargo: 4,
      max_cargo: 4,
      bounty: 0,
    });

    expect(run.roster).toHaveLength(4);
    for (const unit of run.roster) {
      expect(UNIT_BY_ID.has(unit.unit_id), `Missing starter unit ${unit.unit_id}`).toBe(true);
    }

    expect(run.deck).toHaveLength(13);
    for (const card of run.deck) {
      expect(CARD_BY_ID.has(card.card_id), `Missing starter card ${card.card_id}`).toBe(true);
    }

    expect(run.relics).toEqual(['relic_league_standard']);
    for (const relicId of run.relics) {
      expect(RELIC_BY_ID.has(relicId), `Missing starter relic ${relicId}`).toBe(true);
    }

    // Store hook state matches initial state
    const storeRun = useGameStore.getState().run;
    expect(storeRun.faction_id).toBe('faction_league');
    expect(storeRun.roster).toHaveLength(4);
    expect(storeRun.deck).toHaveLength(13);
  });
});

describe('Browser Compatibility Isolation', () => {
  it('contains zero direct Electron imports inside /src', () => {
    const srcRoot = path.resolve(__dirname, '../..');
    const sourceFiles: string[] = [];

    function walk(dir: string): void {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
          sourceFiles.push(fullPath);
        }
      }
    }

    walk(srcRoot);
    expect(sourceFiles.length).toBeGreaterThan(0);

    for (const filePath of sourceFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(
        /from\s+['"]electron['"]|require\(\s*['"]electron['"]\s*\)/.test(content),
        `Direct Electron import detected in ${filePath}`,
      ).toBe(false);
    }
  });
});
