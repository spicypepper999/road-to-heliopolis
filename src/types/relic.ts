import type { FactionId } from './common';

export type RelicTrigger =
  | 'ON_COMBAT_START_TURN_1'
  | 'ON_COMBAT_VICTORY'
  | 'ON_CARD_PLAY'
  | 'ON_DAMAGE_CALC'
  | 'ON_REWARD_CALC';

export interface RelicDefinition {
  id: string;
  faction_id: FactionId;
  name: string;
  is_starter: boolean;
  trigger: RelicTrigger;
  description: string;
}
