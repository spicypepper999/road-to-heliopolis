import factionsRaw from './factions.json';
import unitsRaw from './units.json';
import cardsRaw from './cards.json';
import enemiesRaw from './enemies.json';
import encountersRaw from './encounters.json';
import eventsRaw from './events.json';
import relicsRaw from './relics.json';
import modsRaw from './mods.json';
import type {
  CardDefinition,
  EncounterDefinition,
  EnemyDefinition,
  EventDefinition,
  FactionDefinition,
  ModDefinition,
  RelicDefinition,
  UnitDefinition,
} from '../types';

export const FACTIONS = factionsRaw as FactionDefinition[];
export const UNITS = unitsRaw as UnitDefinition[];
export const CARDS = cardsRaw as CardDefinition[];
export const ENEMIES = enemiesRaw as EnemyDefinition[];
export const ENCOUNTERS = encountersRaw as EncounterDefinition[];
export const EVENTS = eventsRaw as EventDefinition[];
export const RELICS = relicsRaw as RelicDefinition[];
export const MODS = modsRaw as ModDefinition[];

export const FACTION_BY_ID = new Map<string, FactionDefinition>(
  FACTIONS.map((faction) => [faction.id, faction]),
);
export const UNIT_BY_ID = new Map<string, UnitDefinition>(
  UNITS.map((unit) => [unit.id, unit]),
);
export const CARD_BY_ID = new Map<string, CardDefinition>(
  CARDS.map((card) => [card.id, card]),
);
export const ENEMY_BY_ID = new Map<string, EnemyDefinition>(
  ENEMIES.map((enemy) => [enemy.id, enemy]),
);
export const ENCOUNTER_BY_ID = new Map<string, EncounterDefinition>(
  ENCOUNTERS.map((encounter) => [encounter.id, encounter]),
);
export const EVENT_BY_ID = new Map<string, EventDefinition>(
  EVENTS.map((event) => [event.id, event]),
);
export const RELIC_BY_ID = new Map<string, RelicDefinition>(
  RELICS.map((relic) => [relic.id, relic]),
);
export const MOD_BY_ID = new Map<string, ModDefinition>(
  MODS.map((mod) => [mod.id, mod]),
);
