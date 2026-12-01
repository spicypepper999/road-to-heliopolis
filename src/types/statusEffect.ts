export type StatusEffectId =
  | 'SHIELD'
  | 'SUPPRESSED'
  | 'MARKED'
  | 'STUNNED'
  | 'SHREDDED'
  | 'SMOKE'
  | 'FORTIFIED'
  | 'BARRICADE'
  | 'OVERHEAT'
  | 'GRIDLOCK'
  | 'EXHAUSTION';

export const STATUS_EFFECT_IDS: readonly StatusEffectId[] = [
  'SHIELD',
  'SUPPRESSED',
  'MARKED',
  'STUNNED',
  'SHREDDED',
  'SMOKE',
  'FORTIFIED',
  'BARRICADE',
  'OVERHEAT',
  'GRIDLOCK',
  'EXHAUSTION',
] as const;

export type StatusTargetType = 'UNIT' | 'TILE' | 'CARD';

export type StatusStackingRule = 'ADDITIVE' | 'DURATION' | 'NONE';

export type StatusDecayRule =
  | 'OWNER_TURN_START_CLEAR'
  | 'OWNER_TURN_START_DECREMENT'
  | 'OWNER_TURN_END_DECREMENT'
  | 'ROUND_END_DECREMENT'
  | 'PERSISTS_COMBAT'
  | 'EXHAUSTED_WHEN_PLAYED';

export interface StatusEffectDefinition {
  id: StatusEffectId;
  name: string;
  target: StatusTargetType;
  stacking: StatusStackingRule;
  decay: StatusDecayRule;
  description: string;
}

export interface StatusEffectInstance {
  id: StatusEffectId;
  stacks: number;
}
