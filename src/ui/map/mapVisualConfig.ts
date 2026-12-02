import type { NodeType, SectorNumber, TerrainType } from '../../types';

export interface NodeVisualMeta {
  label: string;
  shortTag: string;
  description: string;
  accentHex: string;
  badgeClass: string;
}

export const NODE_VISUAL_META: Record<NodeType, NodeVisualMeta> = {
  NODE_SKIRMISH: {
    label: 'Skirmish',
    shortTag: 'CONTACT',
    description: 'Tier 1 raider patrol. Escape track 3. Drops Scrap, salvage & 1 Card Draft.',
    accentHex: '#b45309',
    badgeClass: 'border-amber-700/70 bg-amber-950/50 text-amber-200',
  },
  NODE_ELITE: {
    label: 'Elite Patrol',
    shortTag: 'HVY THREAT',
    description: 'Tier 2 armored detachment. Escape track 4. High Scrap, Rare card draft & Relic/Mod.',
    accentHex: '#b91c1c',
    badgeClass: 'border-red-700/80 bg-red-950/60 text-red-200',
  },
  NODE_BOSS: {
    label: 'Sector Blockade',
    shortTag: 'BLOCKADE',
    description: 'Tier 3 fortified boss. Escape disabled. Grants +100 Scrap, resupply, Relic & advances Sector.',
    accentHex: '#991b1b',
    badgeClass: 'border-rose-600/80 bg-rose-950/70 text-rose-100',
  },
  NODE_SETTLEMENT: {
    label: 'Settlement',
    shortTag: 'DEPOT',
    description: 'Trade for fuel, supplies, repairs, cards & mods — or Raid for loot (+Bounty).',
    accentHex: '#a16207',
    badgeClass: 'border-yellow-700/70 bg-yellow-950/50 text-yellow-200',
  },
  NODE_UNKNOWN: {
    label: 'Recon Signal',
    shortTag: 'UNKNOWN',
    description: 'Uncharted desert event. Bounty > 0 risks a Bounty Hunter Ambush override.',
    accentHex: '#6b4c2a',
    badgeClass: 'border-stone-600/80 bg-stone-900/70 text-stone-200',
  },
  NODE_BIVOUAC: {
    label: 'Oasis Bivouac',
    shortTag: 'BIVOUAC',
    description: 'Safe camp. Repair Vehicles (+8 HP), Rest Crew (+8 HP), or Upgrade/Remove 1 Card.',
    accentHex: '#3f6212',
    badgeClass: 'border-emerald-700/70 bg-emerald-950/50 text-emerald-200',
  },
};

export interface TerrainVisualMeta {
  strokeHex: string;
  activeStrokeHex: string;
  dashArray: string;
  doubleLine?: boolean;
  pillClass: string;
  shortEffect: string;
}

export const TERRAIN_VISUAL_META: Record<TerrainType, TerrainVisualMeta> = {
  HARDPACK_ROAD: {
    strokeHex: '#355729',
    activeStrokeHex: '#3f7d2a',
    dashArray: '8 4',
    doubleLine: true,
    pillClass: 'border-emerald-800/80 bg-emerald-950/70 text-emerald-200',
    shortEffect: '0.5x Fuel',
  },
  SALT_FLATS: {
    strokeHex: '#2f271e',
    activeStrokeHex: '#4a3a26',
    dashArray: '6 5',
    pillClass: 'border-stone-600/80 bg-stone-900/80 text-stone-200',
    shortEffect: '1.0x Fuel',
  },
  DEEP_DUNES: {
    strokeHex: '#944e12',
    activeStrokeHex: '#c2650e',
    dashArray: '2.5 4.5',
    pillClass: 'border-amber-700/80 bg-amber-950/70 text-amber-200',
    shortEffect: '1.5x Fuel · -10% Ambush',
  },
  RAIDER_PASS: {
    strokeHex: '#991b1b',
    activeStrokeHex: '#dc2626',
    dashArray: '10 3 2.5 3',
    pillClass: 'border-red-700/80 bg-red-950/75 text-red-200',
    shortEffect: '0.75x Fuel · +20% Scrap · +15% Ambush',
  },
};

export interface SectorIntelMeta {
  code: string;
  bossTitle: string;
  chartClass: string;
  marginCallouts: Array<{ text: string; side: 'left' | 'right'; rowRatio: number }>;
  elevations: Array<{ label: string; x: number; yRatio: number }>;
}

export const SECTOR_INTEL_META: Record<SectorNumber, SectorIntelMeta> = {
  1: {
    code: 'OP-CHART 01 // RUST-FLATS',
    bossTitle: 'The Rust-Gate Fortification',
    chartClass: 'map-tactical-chart',
    marginCallouts: [
      { text: 'SALT PAN CORRIDOR', side: 'left', rowRatio: 0.22 },
      { text: 'OLD DERRICK LINE', side: 'right', rowRatio: 0.52 },
      { text: 'FORTIFIED APPROACH', side: 'left', rowRatio: 0.84 },
    ],
    elevations: [
      { label: '+118m', x: 0.1, yRatio: 0.18 },
      { label: '+142m', x: 0.89, yRatio: 0.44 },
      { label: '+196m', x: 0.11, yRatio: 0.72 },
      { label: '+240m', x: 0.88, yRatio: 0.88 },
    ],
  },
  2: {
    code: 'OP-CHART 02 // ASH-CANYONS',
    bossTitle: 'The Ash-Dreadnought',
    chartClass: 'map-tactical-chart map-tactical-chart-s2',
    marginCallouts: [
      { text: 'BASALT SWITCHBACKS', side: 'left', rowRatio: 0.25 },
      { text: 'SULFUR VENT ZONE', side: 'right', rowRatio: 0.56 },
      { text: 'WAR-RIG PATROL TRACK', side: 'left', rowRatio: 0.85 },
    ],
    elevations: [
      { label: '+310m', x: 0.1, yRatio: 0.2 },
      { label: '+425m', x: 0.89, yRatio: 0.48 },
      { label: '+512m', x: 0.1, yRatio: 0.75 },
      { label: '+480m', x: 0.88, yRatio: 0.9 },
    ],
  },
  3: {
    code: 'OP-CHART 03 // SUN-APPROACH',
    bossTitle: 'Heliopolis Outer Blockade',
    chartClass: 'map-tactical-chart map-tactical-chart-s3',
    marginCallouts: [
      { text: 'SOLAR RELAY AXIS', side: 'left', rowRatio: 0.24 },
      { text: 'SYNDICATE KILL-BOX', side: 'right', rowRatio: 0.55 },
      { text: 'HELIOPOLIS PERIMETER', side: 'left', rowRatio: 0.86 },
    ],
    elevations: [
      { label: '+265m', x: 0.1, yRatio: 0.16 },
      { label: '+290m', x: 0.89, yRatio: 0.42 },
      { label: '+340m', x: 0.1, yRatio: 0.68 },
      { label: '+410m', x: 0.88, yRatio: 0.89 },
    ],
  },
};

const COL_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function formatGridRef(row: number, col: number, isBoss: boolean): string {
  if (isBoss) {
    return 'OBJ-B';
  }
  const letter = COL_LETTERS[col] ?? 'X';
  const rowStr = String(row).padStart(2, '0');
  return `${letter}-${rowStr}`;
}
