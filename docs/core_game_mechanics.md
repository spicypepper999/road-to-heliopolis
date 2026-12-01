# Document 1: Core Game Mechanics

## 1. Architecture & High-Level State Machine
The game is a deterministic, turn-based tactical roguelike combining a branching node map with a 3x2 grid-based deckbuilder. All game entities should be data-driven (JSON/YAML definitions loaded by ID) to support modular faction expansion.

```text
[PRE_RUN_ASSEMBLY] -> [MAP_NAVIGATION] -> [NODE_RESOLUTION]
                                                |
          +------------------+------------------+------------------+
          |                  |                  |                  |
   [COMBAT_STATE]     [SETTLEMENT_STATE]   [EVENT_STATE]     [BIVOUAC_STATE]
          |                  |                  |                  |
          +------------------+------------------+------------------+
                                     |
                           [POST_NODE_REWARDS]
                                     |
                    (Cargo == 0 or All Units Dead) -> [GAME_OVER]
                    (Sector 3 Boss Defeated)       -> [VICTORY_SCORE]
                    (Otherwise)                    -> [MAP_NAVIGATION]
```

---

## 2. Core Data Entities & Global State

```typescript
interface RunState {
  faction_id: string;           // e.g., "faction_league"
  sector: 1 | 2 | 3;
  current_node_id: string;
  resources: {
    scrap: number;              // Primary currency for trade and upgrades
    fuel: number;               // Consumed by vehicles on map travel & escape cards
    supplies: number;           // Consumed by biological units on map travel
    ammo: number;               // Consumed by artillery/heavy weapon cards
    cargo: number;              // Objective & score multiplier; 0 = instant defeat
    max_cargo: number;
    bounty: number;             // 0-3; increases Bounty Hunter ambush chance
  };
  roster: UnitInstance[];       // Active caravan units (max 6 on grid)
  deck: CardInstance[];         // Persistent master deck
  relics: string[];             // Global passive modifiers
  score_log: ScoreEntry[];
}
```

---

## 3. Battlefield Grid & Spatial Rules

### 3.1 Grid Layout
Both Player and Enemy sides use a 3x2 matrix:
* **Lanes (Columns):** `0` (Left), `1` (Center), `2` (Right)
* **Rows:** `0` (Front / Screen), `1` (Rear / Core)
* **Tile Coordinate:** `(side, lane, row)`

### 3.2 Targeting & Line of Sight (LoS)
* **`DIRECT_SAME_LANE`**: Targets `(opposite_side, current_lane, ROW_FRONT)`. If `ROW_FRONT` is empty, automatically targets `(opposite_side, current_lane, ROW_REAR)`.
  * **Enfilade (Flank) Shot:** If both `ROW_FRONT` and `ROW_REAR` in the opposing `current_lane` are empty, the attack becomes an **Enfilade (Flank) Shot** (applied symmetrically to both Player and Enemy units):
    * Redirects to the nearest occupied opposing lane (distance `1` before distance `2`).
    * **Equidistant Tie-Breaker:** When the Center lane (`1`) is empty while both Left (`0`) and Right (`2`) are occupied, prefer the lane containing a `SUPPLY` unit; if neither or both contain a `SUPPLY` unit, prefer the lower lane index (`0`).
    * Bypasses `ROW_FRONT` Hard Cover and targets `ROW_REAR` directly in the redirected lane. If `ROW_REAR` is empty, fall back to `ROW_FRONT`.
    * **`SMOKE` Interaction:** If the targeted `ROW_REAR` tile has `SMOKE`, the direct flank shot cannot target it and falls back to `ROW_FRONT` (or deals `0` damage / cannot target if `ROW_FRONT` is also empty or covered by `SMOKE`).
* **`DIRECT_ADJACENT_LANE`**: Same as non-flanking `DIRECT_SAME_LANE`, but may target `current_lane`, `current_lane - 1`, or `current_lane + 1`. Still blocked by `ROW_FRONT` in the targeted lane.
* **`INDIRECT_ANY`**: Ignores `ROW_FRONT` cover. Can target any of the 6 enemy tiles.
* **`INDIRECT_AOE_CROSS`**: Targets any tile `(L, R)` and also hits orthogonally adjacent tiles `(L±1, R)` and `(L, R±1)` within grid bounds.
* **`SELF` / `ALLY_ANY` / `ALLY_ADJACENT`**: Targets friendly units on the player grid.

### 3.3 Movement & Swapping
* Units may move to an orthogonally adjacent empty tile (horizontal along the same row, or vertical within the same lane).
* **Swap Rule:** If a movement effect explicitly permits swapping, two orthogonally adjacent friendly units exchange coordinates.
* **Zero Fuel Lock:** If `resources.fuel == 0`, units with tag `VEHICLE` cannot change tiles via cards or actions.

---

## 4. Combat Turn Loop

### 4.1 Combat Initialization
1. Place player `roster` units onto their saved formation coordinates (player may adjust formation freely before Turn 1 starts).
2. Spawn enemy units onto enemy grid coordinates.
3. Generate `draw_pile` from `RunState.deck`.
   * **Dead Unit Rule:** If a card has a `unit_tag` and zero alive friendly units possess that tag, transform that card into `card_dead_weight` (Unplayable) for the duration of combat.
4. Set `escape_progress = 0` and `escape_target = encounter.escape_target` (disabled for Boss encounters).
5. Generate Turn 1 Enemy Intents.

### 4.2 Turn Sequence
1. **Start of Player Turn:**
   * Reset all friendly `SHIELD` values to `0` (unless retained by a passive/relic).
   * Reset `CP` (Command Points) to `max_cp` (default: `3`).
   * Reset per-turn trackers (e.g., `lane_fire_count = [0, 0, 0]`).
   * Trigger `ON_TURN_START` unit passives and relics.
   * Draw `6` cards from `draw_pile` (reshuffle `discard_pile` into `draw_pile` if empty).
2. **Player Action Phase:**
   * Player plays cards by paying `cp_cost` and any `resource_cost` (`ammo`, `fuel`, `supplies`).
   * Resolve card effects immediately in listed order.
   * If all enemy units reach `hull <= 0`, trigger **Combat Victory (Elimination)** immediately.
   * If `escape_progress >= escape_target`, trigger **Combat Victory (Escaped)** immediately.
3. **End of Player Turn:**
   * Discard remaining hand to `discard_pile` (except cards with `RETAIN`).
   * Cards with `EXHAUST` are moved to `exhaust_pile` for the rest of combat.
   * Trigger `ON_TURN_END` effects (e.g., `OVERHEAT` self-damage).
4. **Enemy Turn:**
   * Execute Enemy Intents in deterministic order: `Front-Left -> Front-Center -> Front-Right -> Rear-Left -> Rear-Center -> Rear-Right`.
   * **Telegraphed Attacks:** Any enemy attack locked onto a specific tile `(lane, row)` resolves against whatever unit currently occupies that tile (deals 0 if tile is empty).
   * Decrement temporary enemy statuses (`SUPPRESSED`, `STUNNED`).
   * Check defeat conditions (`cargo <= 0` or all player units dead).
   * Roll and display Next Turn Enemy Intents.

---

## 5. Damage & Cargo Pipeline

Execute incoming damage in this exact order:
1. **Base Damage (`D`):** From card or enemy intent.
2. **Attacker Modifiers:**
   * Add flat bonuses (e.g., League `Massed Fire` +2).
   * Multiply by attacker percentage modifiers (`SUPPRESSED`: `x 0.5`, rounded down).
3. **Defender Modifiers:**
   * Multiply by defender vulnerability (`MARKED`: `x 1.5`, rounded down).
4. **Armor Mitigation (Flat Reduction):**
   * `effective_armor = max(0, unit.armor - attack.armor_pierce)`
   * `D = max(0, D - effective_armor)`
5. **Shield Absorption:**
   * `absorbed = min(unit.shield, D)`
   * `unit.shield -= absorbed`
   * `D -= absorbed`
6. **Hull Damage:**
   * `unit.hull = max(0, unit.hull - D)`
7. **Cargo Integrity Check (Supply Trucks Only):**
   * Each Supply Truck has a `cargo_threshold` (default: `50%` max hull).
   * The first time a Supply Truck drops below `50%` hull in a combat, destroy `1` Cargo (`resources.cargo -= 1`).
   * If a Supply Truck reaches `0` hull, destroy all remaining Cargo assigned to that truck.

---

## 6. Status Effects Registry

| Status ID | Target | Stacking | Decay Rule | Mechanical Effect |
| :--- | :--- | :--- | :--- | :--- |
| `SHIELD` | Unit | Additive | Clears at owner's turn start | Absorbs damage after Armor, before Hull. |
| `SUPPRESSED` | Unit | Duration (turns) | -1 at owner's turn end | Outgoing attack damage reduced by 50% (floor). |
| `MARKED` | Unit | Duration (turns) | -1 at owner's turn end | Incoming damage increased by 50% (floor). |
| `STUNNED` | Unit | Duration (turns) | -1 at owner's turn end | Skips next intent / cannot be activated by cards. |
| `SHREDDED` | Unit | Additive | Persists for combat | Reduces effective `armor` by stack count (min 0). |
| `SMOKE` | Tile | Duration (turns) | -1 at round end | Unit on tile cannot be targeted by `DIRECT` fire. |
| `FORTIFIED` | Unit | Duration (turns) | -1 at owner's turn start | Unit behind it in `ROW_REAR` takes 0 AoE damage. |
| `BARRICADE` | Unit | Additive | Clears at owner's turn start | Deals stack count retaliation damage to any same- or adjacent-lane enemy that fires upon this unit. |
| `OVERHEAT` | Card | N/A | Exhausted when played | Status card in deck. 1 CP: Exhaust. If unplayed in hand at turn end, deal 2 Hull damage to a random friendly `VEHICLE`. |
| `GRIDLOCK` | Card | N/A | Exhausted when played | Status card in deck. Unplayable unless 1 CP spent to Exhaust. Prevents movement cards while in hand. |
| `EXHAUSTION` | Card | N/A | Persists in combat | Unplayable dead draw added when `supplies == 0`. |

---

## 7. Travel, Survival & Salvage Economy

### 7.1 Node-to-Node Travel Upkeep
Triggered every time the player moves from Node A to Node B along a path with a `terrain_multiplier`:
* **Fuel Cost:** `ceil(sum(unit.fuel_upkeep for unit in roster) * terrain_multiplier)`
* **Supply Cost:** `sum(unit.supply_upkeep for unit in roster)`

### 7.2 Deficit Penalties
* **`fuel == 0` on travel:** Every `VEHICLE` unit takes `2` Hull damage (towing/strain). During combat, `VEHICLE` units cannot move and `escape_progress` cannot increase.
* **`supplies == 0` on travel:** Every `INFANTRY` / `CREW` unit takes `2` Hull damage. At combat start, shuffle `2` copies of `EXHAUSTION` into the draw pile.

### 7.3 Combat Rewards
* **Elimination Victory:**
  * `Scrap`: Base encounter scrap.
  * `Fuel`: `1` Fuel per enemy `VEHICLE` destroyed (if killed by non-`INCENDIARY` damage).
  * `Supplies`: `1` Supply per enemy `INFANTRY` or `SUPPLY` unit destroyed.
  * `Ammo`: `1-2` Ammo (weighted by encounter tier).
  * `Card Draft`: Choose 1 of 3 faction cards to add to deck (or skip for +10 Scrap).
* **Escape Victory:**
  * `0` Scrap, `0` Salvage, `0` Card Draft. Preserves current Hull, Ammo, and Cargo.

---

## 8. Scoring System
Calculated at Run End (Victory or Defeat):

```text
Total Score = (Cargo_Delivered * 250)
            + (Sectors_Cleared * 300)
            + (Skirmishes_Won * 50)
            + (Elites_Won * 150)
            + (Bosses_Won * 400)
            + (Remaining_Scrap * 1)
            - (Escapes_Used * 25)
            * Difficulty_Multiplier
```
*Defeat sets `Cargo_Delivered = 0`.*