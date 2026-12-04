import type {
  CardTag,
  DamageType,
  FactionId,
  ResourceCost,
  RowIndex,
  TargetingMode,
} from './common';
import type { StatusEffectId } from './statusEffect';

export type CardRarity = 'STARTER' | 'COMMON' | 'UNCOMMON' | 'RARE' | 'STATUS';

export type CardKeyword =
  | 'EXHAUST'
  | 'RETAIN'
  | 'POWER'
  | 'UNPLAYABLE'
  | 'IGNORE_RIGID_DOCTRINE';

export interface CardEffect {
  type:
    | 'DAMAGE'
    | 'SHIELD'
    | 'APPLY_STATUS'
    | 'MOVE'
    | 'SWAP'
    | 'ESCAPE_PROGRESS'
    | 'DRAW'
    | 'DISCARD'
    | 'GAIN_CP'
    | 'GAIN_RESOURCE'
    | 'HEAL_HULL'
    | 'ADD_CARD_TO_DISCARD'
    | 'GAIN_ARMOR_TEMP'
    | 'COST_REDUCTION'
    | 'REPEAT_NEXT_CARD'
    | 'FIRE_ALL_IN_LANE'
    | 'POWER_BUFF'
    | 'TURN_END_SELF_DAMAGE';
  value?: number;
  hits?: number;
  armor_pierce?: number;
  damage_type?: DamageType;
  status_id?: StatusEffectId;
  duration?: number;
  card_id?: string;
  resource?: 'ammo' | 'fuel' | 'supplies';
  requires_row?: RowIndex;
  notes?: string;
}

export interface CardUpgradeSpec {
  cp_cost?: number;
  resource_cost?: ResourceCost;
  keywords?: CardKeyword[];
  description: string;
  effects: CardEffect[];
}

export interface CardDefinition {
  id: string;
  faction_id: FactionId;
  name: string;
  rarity: CardRarity;
  starter_qty?: number;
  unit_tag: CardTag;
  /** Optional specific unit ID this card belongs to exclusively (e.g. unit_lg_tank). */
  unit_id?: string;
  cp_cost: number | null;
  resource_cost: ResourceCost;
  targeting: TargetingMode | null;
  keywords: CardKeyword[];
  description: string;
  effects: CardEffect[];
  /** Upgraded card overrides applied when CardInstance.upgraded === true. */
  upgrade?: CardUpgradeSpec;
}

export interface CardInstance {
  instance_id: string;
  card_id: string;
  upgraded: boolean;
}
