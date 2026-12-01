import type { FactionId } from './common';

export type FactionPassiveKind = 'STRENGTH' | 'WEAKNESS' | 'DOCTRINE';

export interface FactionPassiveDefinition {
  id: string;
  name: string;
  kind: FactionPassiveKind;
  summary: string;
  details: string[];
}

export interface FactionDefinition {
  id: FactionId;
  name: string;
  theme: string;
  thematic_cargo: string;
  max_cp: number;
  passives: FactionPassiveDefinition[];
}
