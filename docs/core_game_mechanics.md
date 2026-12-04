# Document 1: Core Game Mechanics

## 1. Architecture & High-Level State Machine
The game is a deterministic, turn-based tactical roguelike combining a branching node map with a 3x2 grid-based deckbuilder. All game entities are data-driven (JSON definitions in `/src/data/` loaded by ID) to support modular faction expansion.

> **Terminology Note:** User-facing UI, card text, mod text, and event descriptions refer to unit durability as **Health**, while internal engine/data schemas retain `hull` (`current_hull` / `max_hull`).

```text
[MAP_NAVIGATION] ---> [NODE_RESOLUTION] (transient)
  ^                         |
  |     +-------------------+-------------------+-------------------+
  |     |                   |                   |                   |
  | [COMBAT_STATE]   [SETTLEMENT_STATE]   [EVENT_STATE]      [BIVOUAC_STATE]
  |  (DEPLOYMENT ->    (Trade / Leave,     (Choice -> Summary,  (Repair / Rest /
  |   PLAYER_TURN ->    or Raid ->          Mod/Card Draft,      Upgrade / Remove)
  |   ENEMY_TURN)       Militia Ambush)     or Ambush Combat)          |
  |     |                   |                   |                      |
  |     v                   +-------------------+----------------------+
  | [POST_NODE_REWARDS]     |  (non-draft events, settlements, & bivouacs
  |  (Combat Victory /      |   return directly to MAP_NAVIGATION)
  |   Event Card Draft)     v
  +-------------------------+
        |
        +--> (Cargo == 0 or All Units Dead — combat, travel, or event) -> [GAME_OVER]
        +--> (Sector 3 Boss Defeated)                                  -> [VICTORY_SCORE]
```

* **`PRE_RUN_ASSEMBLY`:** Defined in `GamePhase` for future faction/caravan selection, but new runs currently launch directly into `MAP_NAVIGATION` with a fresh random seed and the League starter caravan.
* **Combat Sub-Phases (`CombatPhase`):** `'DEPLOYMENT' | 'PLAYER_TURN' | 'ENEMY_TURN' | 'VICTORY_ELIMINATION' | 'VICTORY_ESCAPED' | 'DEFEAT'`.

---

## 2. Core Data Entities & Global State

```typescript
interface RunState {
  faction_id: FactionId;        // "faction_league" | "neutral"
  sector: SectorNumber;         // 1 | 2 | 3
  current_node_id: string;
  phase: GamePhase;             // Current top-level screen/modal phase
  max_cp: number;               // Default: 3
  resources: {
    scrap: number;              // Primary currency for trade and upgrades
    fuel: number;               // Consumed by vehicles on map travel & escape/vehicle cards
    supplies: number;           // Consumed by biological units on map travel
    ammo: number;               // Consumed by artillery/heavy weapon cards
    cargo: number;              // Objective & score multiplier; 0 = instant defeat
    max_cargo: number;
    bounty: number;             // 0-3; locks Settlements at >= 2 & drives Bounty Hunter ambushes
  };
  roster: UnitInstance[];       // Active caravan units (max 6 on grid)
  deck: CardInstance[];         // Persistent master deck
  relics: string[];             // Global passive modifiers
  score_log: ScoreEntry[];      // Bonus score entries (e.g., from events)
}
```

### Supporting Runtime Entities
* **`UnitInstance`:** Tracks `instance_id`, `unit_id`, `current_hull`, `max_hull`, `armor`, `shield`, `position: { lane, row }`, `mod_id`, `status_effects`, `cargo_assigned`, and `cargo_threshold_triggered`.
* **`CardInstance`:** Tracks `{ instance_id, card_id, upgraded }`.
* **`ScoreEntry`:** Tracks `{ source, points, sector }`.
* **`CombatState`:** Encapsulates transient combat state: `phase` (`CombatPhase`), `turn`, `cp`, `max_cp`, `temp_ammo` (combat-only ammo spent before `resources.ammo`, cleared at combat end), `lane_fire_count`, `escape_progress` / `escape_target`, `player_units` (`CombatUnitState` adding `starting_hull`, `damaged_this_combat`, `temp_armor`, `has_fired_this_combat`), `enemies`, `tile_statuses`, `hand` / `draw_pile` / `discard_pile` / `exhaust_pile`, `active_powers`, `repeat_next_armored_or_artillery`, `next_artillery_discount`, `war_economy_triggered_this_turn`, `diesel_injector_used_this_turn`, `pending_enemy_ambush`, `enemy_kill_log`, `last_events` (`CombatEvent[]`), and `log`.

---

## 3. Battlefield Grid & Spatial Rules

### 3.1 Grid Layout & Orientation
The battlefield is oriented **horizontally**: the **Player Caravan** occupies the **Left** 3x2 grid and the **Enemy Formation** occupies the **Right** 3x2 grid, facing each other across 3 horizontal lanes:
* **Lanes:** `0` (Top / Left), `1` (Center), `2` (Bottom / Right)
* **Rows:** `0` (Front / Screen, facing center), `1` (Rear / Core, behind Front)
* **Tile Coordinate:** `(side, lane, row)`
* **Multi-Tile Enemies:** Large boss units (e.g., `en_boss_ash_dreadnought`) may occupy multiple lanes via `occupied_lanes?: (0 | 1 | 2)[]`. AoE attacks (`INDIRECT_AOE_CROSS`) deduplicate by `enemy.instance_id` so multi-tile enemies are only hit once per AoE.

### 3.2 Targeting & Line of Sight (LoS)
All 11 `TargetingMode` values defined in `/src/types/common.ts`:
* **`DIRECT_SAME_LANE`**: Targets `(opposite_side, current_lane, ROW_FRONT)`. If `ROW_FRONT` is empty, automatically targets `(opposite_side, current_lane, ROW_REAR)`.
  * **Enfilade (Flank) Shot:** If both `ROW_FRONT` and `ROW_REAR` in the opposing `current_lane` are empty, the attack becomes an **Enfilade (Flank) Shot** (applied symmetrically to both Player and Enemy units):
    * Redirects to the nearest occupied opposing lane (distance `1` before distance `2`).
    * **Equidistant Tie-Breaker:** When the Center lane (`1`) is empty while both Lane `0` and Lane `2` are occupied, prefer the lane containing a `SUPPLY` unit; if neither or both contain a `SUPPLY` unit, prefer the lower lane index (`0`).
    * Bypasses `ROW_FRONT` Hard Cover and targets `ROW_REAR` directly in the redirected lane. If `ROW_REAR` is empty, fall back to `ROW_FRONT`.
    * **`SMOKE` Interaction:** If the targeted `ROW_REAR` tile has `SMOKE`, the direct flank shot cannot target it and falls back to `ROW_FRONT` (or deals `0` damage / cannot target if `ROW_FRONT` is also empty or covered by `SMOKE`).
    * **Dynamic Re-evaluation:** Enemy `DIRECT_SAME_LANE` targets and flank flags dynamically recalculate whenever units move during deployment or combat, and again at enemy resolution time.
* **`DIRECT_ADJACENT_LANE`**: Same as non-flanking `DIRECT_SAME_LANE`, but may target `current_lane`, `current_lane - 1`, or `current_lane + 1`. Still blocked by `ROW_FRONT` in the targeted lane.
* **`SMOKE` Line-of-Sight Rule (Bidirectional):**
  * A unit standing on a `SMOKE` tile **cannot be targeted by incoming `DIRECT` fire** *and* **cannot fire outgoing `DIRECT_SAME_LANE` or `DIRECT_ADJACENT_LANE` attacks** (symmetrically for Player and Enemy; `INDIRECT` fire is unaffected).
  * If an occupied `ROW_FRONT` tile has `SMOKE`, it still provides hard cover and blocks direct fire from hitting `ROW_REAR` behind it.
* **`INDIRECT_ANY`**: Ignores `ROW_FRONT` cover and `SMOKE`. Can target any of the 6 enemy tiles.
* **`INDIRECT_AOE_CROSS`**: Targets any tile `(L, R)` and also hits orthogonally adjacent tiles `(L±1, R)` and `(L, R±1)` within grid bounds.
* **`SELF`**: Targets the activating friendly unit.
* **`ALLY_ANY`**: Targets any alive friendly unit on the player grid.
* **`ALLY_ADJACENT`**: Targets an adjacent friendly unit on the player grid.
* **`ALLY_ALL`**: Affects all eligible friendly units on the player grid.
* **`ENEMY_ANY`**: Targets any alive enemy unit regardless of lane or cover (used for debuffs such as `MARKED`).
* **`LANE_SELECT`**: Targets an entire lane (`0 | 1 | 2`) for coordinated fire (e.g., `card_lg_fire_mission`).
* **`TILE_ANY`**: Targets any tile on the player grid (e.g., `card_lg_smoke_round` placing `SMOKE`).

### 3.3 Movement, Swapping & Unit Card Ownership
* **Empty-Tile Movement:** Units may move to an **orthogonally adjacent** empty tile (horizontal within the same lane, or vertical across adjacent lanes in the same row).
* **Swap Rule:** If a movement effect explicitly permits swapping (`Shift Formation`, `Hold the Line`), two **orthogonally OR diagonally adjacent** friendly units (`|dLane| <= 1 && |dRow| <= 1`) may exchange coordinates.
* **Movement Restrictions:**
  * **Zero Fuel Lock:** If `resources.fuel == 0`, units with tag `VEHICLE` cannot change tiles via cards or actions.
  * **Status & Passive Locks:** `STUNNED` units, `unit_lg_tank` (immobile in combat), and `ARTILLERY` units while `card_lg_siege_protocol` is active cannot move.
  * **`GRIDLOCK` Lock:** Holding `card_gridlock` in hand prevents playing any `MOVE` or `SWAP` card until `GRIDLOCK` is exhausted.
* **Unit Card Ownership (`unit_id` vs `unit_tag`) & Multi-Unit Selection:**
  * Cards may declare an optional `unit_id`. If `unit_id` is set, **only** an alive instance of that specific unit can activate the card. Otherwise, any alive friendly unit possessing `card.unit_tag` can activate it (`UNIVERSAL` and `STATUS` cards have no unit requirement).
  * Every unit defines 3 unit-bound `default_cards` (`unit_id === unit.id`), granted at run start or upon recruitment at a Settlement.
  * When multiple alive units match a card (e.g., duplicate units or shared-tag cards), the player explicitly selects which unit activates it (defaulting to the first eligible unit not standing in `SMOKE` for `DIRECT_*` cards).
  * Card drafts and Settlement shops automatically filter out `unit_id`-bound cards whose unit is not currently alive in `RunState.roster`.
  * All cards with a non-empty `resource_cost` explicitly state the cost in their description text (e.g., `Costs 1 Ammo.`).

---

## 4. Combat Turn Loop

### 4.1 Combat Initialization & Deployment Phase
1. Place player `roster` units onto their saved formation coordinates and spawn encounter enemies onto enemy grid coordinates.
2. Generate `draw_pile` from `RunState.deck`:
   * **Dead Unit Rule (Permanent Deletion):** Any card whose `unit_id` (when set) or `unit_tag` has zero surviving friendly units is **permanently deleted** (`pruneDeadUnitCards`), preserving `UNIVERSAL` and `STATUS` cards. This pruning runs at combat initialization, **immediately upon unit death mid-combat** (across `hand`, `draw_pile`, `discard_pile`, and `exhaust_pile`), and on `RunState.deck` after combat, travel deficit deaths, or event deaths.
   * **Zero-Supplies Penalty:** If `resources.supplies <= 0`, shuffle `2` copies of `card_exhaustion` into `draw_pile`.
3. Set `escape_progress = 0` and `escape_target = encounter.escape_target` (`null` for Boss encounters).
4. Roll and display Turn 1 Enemy Intents.
5. **Interactive Deployment Phase (`phase = 'DEPLOYMENT'`):** Before Turn 1 begins, the player may freely move or swap any alive friendly unit to **any** tile on the 3x2 player grid (`repositionDeploymentUnit`), with enemy `DIRECT_SAME_LANE` / Enfilade telegraphs updating live. Clicking **Start Battle** (`confirmDeployment`) locks the formation, persists the new coordinates back to `RunState.roster`, and starts Turn 1 (`PLAYER_TURN`).
   * **Ambush Encounters (`enemy_acts_first: true`):** Encounters flagged with `enemyActsFirst` (such as `evt_signal_flare`'s Raider trap) set `pending_enemy_ambush: true` during `DEPLOYMENT` (displaying an ambush warning) and execute an opening Enemy Turn immediately upon **Start Battle** before Player Turn 1 begins (or immediately inside `initCombat` when `startInDeployment` is `false`).

### 4.2 Turn Sequence
1. **Start of Player Turn:**
   * Clear friendly `SHIELD`, `BARRICADE`, and `temp_armor` to `0`, and decrement friendly `FORTIFIED` duration by `1`.
   * Reset `CP` (Command Points) to `max_cp` (default: `3`).
   * Reset per-turn trackers (`lane_fire_count = [0, 0, 0]`, `repeat_next_armored_or_artillery = false`, `war_economy_triggered_this_turn = false`, `diesel_injector_used_this_turn = false`). *(Note: `next_artillery_discount` from `Forward Observer` persists across turns until consumed.)*
   * Trigger `ON_TURN_START` unit passives and relics (e.g., Turn 1 `+1 CP` from `relic_league_standard`, Turn 1 `+1` draw from `unit_lg_command`, Bullion Hauler undamaged `+1 Shield`).
   * Draw `6` cards from `draw_pile` (7 on Turn 1 with Command Car; reshuffle `discard_pile` into `draw_pile` if empty).
2. **Player Action Phase:**
   * Player plays cards by paying `cp_cost` and any `resource_cost` (`ammo` draws from `temp_ammo` before `resources.ammo`, plus `fuel` / `supplies`).
   * Resolve card effects immediately in listed order. Cards with `EXHAUST` or `POWER` move directly to `exhaust_pile` when played.
   * If all enemy units reach `hull <= 0`, trigger **Combat Victory (Elimination)** immediately.
   * If `escape_progress >= escape_target`, trigger **Combat Victory (Escaped)** immediately.
3. **End of Player Turn:**
   * Trigger `ON_TURN_END` hand effects **before** discarding: each unplayed `card_overheat` in hand deals `2` direct Health damage (bypassing Armor and Shield) to a random alive friendly `VEHICLE`.
   * Discard remaining hand to `discard_pile` (except cards with `RETAIN`).
   * Decrement player turn-end statuses (`SUPPRESSED`, `MARKED`, `STUNNED`).
   * Check defeat/victory conditions.
4. **Enemy Turn:**
   * Run enemy turn-start status decay (clear enemy `SHIELD`, decrement enemy `FORTIFIED`).
   * Execute Enemy Intents in deterministic grid order: `Front-0 -> Front-1 -> Front-2 -> Rear-0 -> Rear-1 -> Rear-2` (multi-tile enemies act once via deduplication).
   * **Telegraphed Attacks:** Locked-tile attacks (`INDIRECT_AOE_CROSS`, random-tile barrages, and telegraphed `INDIRECT_ANY`) resolve against whatever unit occupies those locked tiles (dealing `0` if empty). `DIRECT_SAME_LANE` intents re-evaluate targets/flanks dynamically at execution time.
   * Decrement enemy turn-end statuses (`SUPPRESSED`, `MARKED`, `STUNNED`).
   * Decrement round-end tile `SMOKE` durations across both grids.
   * Check defeat conditions (`cargo <= 0` or all player units dead).
   * **Battle Escalation (Stalemate Prevention):** Starting on **Turn 15**, enemy attacks gain `+(turn - 14) * 2` flat bonus damage (`Turn 15: +2`, `Turn 16: +4`, etc.), and starting on **Turn 18** enemy attacks enter saturation fire (bypassing `SMOKE` target-blocking and falling back to the nearest surviving player unit if their normal lane range is empty).
   * Roll and display Next Turn Enemy Intents, increment `turn`, and start the next Player Turn.

### 4.3 Card Upgrades (`CardInstance.upgraded`)
* Upgrading a card (via Oasis/Bivouac or *Stranded Diesel-Wright*) sets `upgraded: true` and applies the card's `upgrade` specification from `src/data/cards.json` (`cp_cost`, `resource_cost`, `keywords`, `description`, and `effects`) across cost validation, damage previews, combat resolution, and card presentation. Already-upgraded cards cannot be upgraded again.

---

## 5. Damage & Cargo Pipeline

Before entering Step 1, if `isAoe` is true and the defender is in `ROW_REAR` behind an alive `ROW_FRONT` ally with `FORTIFIED > 0`, damage short-circuits to `0`.

Otherwise, resolve incoming damage in this exact order:
1. **Base Damage (`D`):** From card or enemy intent.
2. **Attacker Modifiers:**
   * Add flat bonuses (e.g., League `PASSIVE_MASSED_FIRE`, `mod_optics`, Siege Howitzer `+4`, `card_lg_siege_protocol` `+4`, `relic_artillery_tables` `+2` to Rear, enemy `PASSIVE_RIGID_DOCTRINE` flank `+3`, Command Dreadnought `+3` ally buff).
   * Multiply by attacker percentage modifiers (`SUPPRESSED`: `× 0.5`, rounded down).
3. **Defender Modifiers:**
   * Multiply by defender vulnerability (`MARKED`: `× 1.5`, rounded down).
4. **Armor Mitigation (Flat Reduction, skipped if `ignoreArmor`):**
   * Player effective armor: `max(0, unit.armor + unit.temp_armor + mod_armor_bonus + halftrack_rear_cover_bonus - SHREDDED)`
   * Enemy effective armor: `max(0, enemy.armor - SHREDDED)`
   * `mitigation_armor = max(0, effective_armor - attack.armor_pierce)`
   * `D = max(0, D - mitigation_armor)`
5. **Shield Absorption (skipped if `ignoreShield`):**
   * `absorbed = min(unit.shield, D)`
   * `unit.shield -= absorbed`
   * `D -= absorbed`
6. **Hull / Health Damage:**
   * `unit.hull = max(0, unit.hull - D)`
   * If a player unit dies (`hull == 0`), immediately run `pruneDeadUnitCards()` across all 4 combat piles.
   * If an enemy dies (`hull == 0`), record an `EnemyKillRecord` (`enemy_id`, `tags`, `killed_by_incendiary`) in `enemy_kill_log`.
7. **Cargo Integrity Check (Supply Trucks Only):**
   * Each Supply Truck has a configurable `cargo_threshold_ratio` (default `0.5` / 50% max Health; lowered to `0.25` / 25% by `mod_reinforced_bed`).
   * The first time a Supply Truck drops strictly below `max_hull * cargo_threshold_ratio` in a combat, destroy `1` Cargo (`resources.cargo -= 1`). (Flag resets between combats.)
   * If a Supply Truck reaches `0` Health, destroy all remaining Cargo assigned to that truck.

---

## 6. Status Effects Registry

| Status ID | Target | Stacking | Decay Rule | Mechanical Effect |
| :--- | :--- | :--- | :--- | :--- |
| `SHIELD` | Unit | Additive | Clears at owner's turn start | Absorbs damage after Armor, before Health. |
| `SUPPRESSED` | Unit | Duration (turns) | -1 at owner's turn end | Outgoing attack damage reduced by 50% (floor). `unit_lg_tank` is immune. |
| `MARKED` | Unit | Duration (turns) | -1 at owner's turn end | Incoming damage increased by 50% (floor). |
| `STUNNED` | Unit | Duration (turns) | -1 at owner's turn end | Skips next intent / cannot be activated by cards or moved. |
| `SHREDDED` | Unit | Additive | Persists for combat | Reduces effective `armor` by stack count (min 0). |
| `SMOKE` | Tile | Duration (turns) | -1 at round end | Blocks **both** incoming `DIRECT` targeting and outgoing `DIRECT` fire for the unit on that tile (`INDIRECT` unaffected). |
| `FORTIFIED` | Unit | Duration (turns) | -1 at owner's turn start | Unit directly behind it in `ROW_REAR` takes 0 AoE damage. |
| `BARRICADE` | Unit | Additive | Clears at owner's turn start | Deals stack count retaliation damage to any same- or adjacent-lane enemy that fires upon **any unit in the barricaded unit's lane** (deduplicated per enemy action). |
| `OVERHEAT` | Card | N/A | Exhausted when played | Status card (`1 CP`, `EXHAUST`). If unplayed in hand at turn end, deals 2 Health damage (ignoring Armor & Shield) to a random alive friendly `VEHICLE`. |
| `GRIDLOCK` | Card | N/A | Exhausted when played | Status card (`1 CP`, `EXHAUST`). Prevents playing `MOVE`/`SWAP` cards while in hand. |
| `EXHAUSTION` | Card | N/A | Persists in combat | Unplayable dead draw added (×2) at combat start when `supplies == 0`. |

---

## 7. Travel, Survival & Salvage Economy

### 7.1 Node-to-Node Travel Upkeep
Triggered every time the player moves from Node A to Node B along a path with a `terrain_multiplier` (counting only alive roster units):
* **Fuel Cost:** `ceil(sum(max(0, unit.fuel_upkeep + mod.fuel_upkeep_delta) for alive unit in roster) * terrain_multiplier)`
* **Supply Cost:** `sum(unit.supply_upkeep for alive unit in roster)`

### 7.2 Deficit Penalties
* **Fuel Deficit (`fuel <= 0 || fuel < fuel_cost` on travel):** Every alive `VEHICLE` unit takes `2` Health damage (towing/strain). During combat while `fuel == 0`, `VEHICLE` units cannot move and `escape_progress` cannot increase.
* **Supply Deficit (`supplies <= 0 || supplies < supply_cost` on travel):** Every alive `INFANTRY` / `CREW` unit takes `2` Health damage. At combat start while `supplies == 0`, shuffle `2` copies of `card_exhaustion` into the draw pile.
* If deficit damage kills all roster units (or destroys the last Supply Truck's cargo), `GAME_OVER` triggers immediately on transit; any unit killed during transit also triggers `pruneDeadUnitCards` on `RunState.deck`.

### 7.3 Combat Rewards & Post-Combat Recovery
* **Elimination Victory:**
  * **Base Salvage & Drops:**
    * `Scrap`: Encounter base Scrap range, scaled by incoming terrain (`RAIDER_PASS` +20%) and `relic_bullion_escort` (+15% per 2 intact Cargo).
    * `Fuel`: `1–2` base Fuel per enemy `VEHICLE` destroyed by non-`INCENDIARY` damage, plus any encounter `fuel_bonus`.
    * `Supplies`: `1–2` base Supplies per enemy `INFANTRY` or `SUPPLY` unit destroyed, plus any encounter `supplies_bonus`.
    * `Ammo`: Encounter base Ammo range, plus `+1` base Ammo from `relic_brass_casings` on Skirmish/Elite victories.
  * **Global Resource Multiplier:** `COMBAT_REWARD_RESOURCE_MULTIPLIER = 2` doubles final `Scrap` and `Fuel` payouts on every Elimination victory (after base rolls, terrain/relic modifiers, and event `doubleScrapAndFuel` bonuses), while `Supplies` and `Ammo` pay out at `1×` base.
  * **Card Draft:** Choose 1 of 3 roster-eligible faction cards to add to `RunState.deck` (or skip for `+10` Scrap, not multiplied). Standard rarity weights are `55% Common / 33% Uncommon / 12% Rare`; Rare-weighted drafts (Elites/Bosses/special events) use `25% Common / 40% Uncommon / 35% Rare`.
  * **Relic / Mod Drops:** Elites roll 50/50 for an unowned faction Relic vs. a random Unit Mod; Bosses grant a guaranteed unowned Relic.
* **Escape Victory:**
  * `0` Scrap, `0` Salvage, `0` Card Draft. Preserves current Health, Ammo, and Cargo.
* **Post-Combat Unit Passives (All Non-Defeat Combats — Elimination & Escape):**
  * **Infantry Recovery (`PASSIVE_INFANTRY_RECOVERY`):** Every surviving friendly `INFANTRY` unit heals `ceil(max_hull * 0.2)` (20% of max Health, capped at `max_hull`).
  * **Combat Engineers Repair (`PASSIVE_POST_COMBAT_REPAIR`):** Each surviving unit with `PASSIVE_POST_COMBAT_REPAIR` repairs `+3` Health (capped at `max_hull`, stackable) on all orthogonally adjacent surviving `VEHICLE` units.

---

## 8. Scoring System
Calculated at Run End (`VICTORY_SCORE` or `GAME_OVER`):

```text
Raw_Score   = (Cargo_Delivered * 250)
            + (Sectors_Cleared * 300)
            + (Skirmishes_Won * 50)
            + (Elites_Won * 150)
            + (Bosses_Won * 400)
            + (Remaining_Scrap * 1)
            + Bonus_Score_Points
            - (Escapes_Used * 25)

Total Score = max(0, floor(Raw_Score * Difficulty_Multiplier))
```
*Defeat sets `Cargo_Delivered = 0`. `Bonus_Score_Points` is the sum of `run.score_log` entries (e.g., `+50` from pushing through a Haboob Front). `Difficulty_Multiplier` currently defaults to `1`.*

---

## 9. Implemented Subsystems, Presentation & Audio

* **Deterministic Seeded PRNG (`/src/engine/combat/rng.ts`):** Mulberry32 PRNG (`createSeededRng`, `shuffleArray`, `pickWeighted`) drives all map generation, deck shuffles, enemy intent rolls, salvage rolls, and event outcomes; every new run starts with a fresh random seed.
* **Data-Driven Faction Catalog (`/src/data/factions.json`, `/src/types/faction.ts`):** Stores faction profiles, `max_cp`, starting resources, and structured passives independently of UI code.
* **Combat Inspection & Damage Preview API (`/src/engine/combat/inspection.ts`, `cardResolver.ts`, `enemyAi.ts`):**
  * `predictCardTargetDamage()` computes headless multi-hit damage, armor mitigation, shield absorption, Health loss, and Enfilade flank previews on card hover.
  * `getEnemyIntentDamagePreview()` computes live outgoing enemy damage badges reflecting `SUPPRESSED`, `STUNNED`, `SMOKE` direct-fire blocks, `PASSIVE_RIGID_DOCTRINE` flank bonuses, and enemy ally buffs.
  * `getUnitCrossEffects()` and `resolveCombatLogEntryMeta()` power bidirectional aura/passive hover links and interactive combat log inspection.
* **Combat Events & VFX Playback (`/src/ui/playback/`, `/src/ui/CombatVfxOverlay.tsx`, `/src/ui/TargetingArrow.tsx`):**
  * Engine emits 12 typed `CombatEvent` variants (`last_events`) consumed by `useCombatPlayback` with `localStorage`-persisted speed (`1x`, `2x`, `INSTANT`).
  * Renders SVG projectile tracers, parabolic mortar arcs, AoE cross blast rings, floating popups, hit-shake flashes, and curved **unit-origin targeting arrows** from the active friendly unit's tile center.
  * **Post-Combat Resolution Delay:** When combat reaches `VICTORY_ELIMINATION`, `VICTORY_ESCAPED`, or `DEFEAT`, `CombatScreen` remains mounted while the final turn's `CombatEvent`s play out (including enemy self-destruction such as Spike Rammer), followed by a brief readable pause (`1400ms` at `1x`, `900ms` at `2x`, `600ms` at `INSTANT`, with a manual **Continue** button in the outcome pill) before `finalizeCombatOutcome()` transitions to `POST_NODE_REWARDS`, `MAP_NAVIGATION`, or `GAME_OVER`.
* **UI & Responsive Layout (`/src/ui/`):**
  * Built on **React 19 + Tailwind CSS v4 + Framer Motion + SVG overlay** with a **zero-scroll `100vh` combat viewport** scaling across both **16:9** and **21:9** aspect ratios.
  * Health bars right-align sky-blue Shield segments, pulsing amber incoming damage previews, and status badge rows; tooltips render via `document.body` React Portals (`PortalTooltip.tsx`, `z-[9999]`) so card frames never clip them.
  * Tactical cards are scaled ~1.5x with dynamic `AutoFitCardDescription` text sizing, and `TopResourceBar` + `CaravanDrawer` remain accessible above all modals.
* **Hybrid Audio Manager (`/src/audio/soundManager.ts`, `/src/ui/AudioControls.tsx`):**
  * Howler.js manager supporting 3 looping crossfading music tracks (`map`, `combat`, `boss`) and 20 SFX cues under `public/assets/audio/`, with automatic procedural Web Audio API fallbacks when audio files are absent and persisted volume/mute settings (`rth_audio_settings_v1`).
* **Desktop Wrapper (`/electron/`):**
  * Standalone Electron shell (`1280x800`, `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) exposing `window.desktopBridge` while keeping `/src` 100% browser-compatible via `npm run dev`.
