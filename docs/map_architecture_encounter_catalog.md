# Document 3: Map Architecture & Encounter Catalog

## 1. Map Generation, Terrain & Tactical Map View

### 1.1 Structure & Generation Rules (`src/engine/map/mapGenerator.ts`)
* **3 Sectors (`SECTOR_CONFIGS`):**
  * **Sector 1:** *The Rust-Flats* (10 regular rows + Boss on row 11: `boss_s1_tollgate`)
  * **Sector 2:** *The Ash-Canyons* (11 regular rows + Boss on row 12: `boss_s2_warrig`)
  * **Sector 3:** *The Sun-Approach* (12 regular rows + Boss on row 13: `boss_s3_heliopolis`)
* **Topology:** Directed Acyclic Graph (DAG) with 3–4 columns per regular row (50/50 split), organic non-crossing planar branching (`buildNonCrossingRowLinks`) with 1–2 outgoing edges per node, 0 crossing edges, 100% start-to-boss reachability, and all pre-boss row nodes converging on the Boss node.
* **Staging Outpost & Entry Edges:** Each sector begins at a virtual Staging Outpost node (`s{sector}_start`, row 0) connected to Row 1 via deterministic `entry_edges` (even-indexed Row 1 nodes use `HARDPACK_ROAD`; odd-indexed roll random terrain). Every new run starts with a fresh random seed.
* **Node Distribution Weights (Per Sector):**
  * `NODE_SKIRMISH`: 40%
  * `NODE_UNKNOWN`: 25%
  * `NODE_SETTLEMENT`: 12% (guaranteed at least 1 in rows 3–5 and at least 1 in rows 7–9)
  * `NODE_ELITE`: 13% (only spawns on row 4+)
  * `NODE_BIVOUAC`: 10% (every node on the row immediately preceding the Boss is forced to `NODE_BIVOUAC`)
* **Anti-Clumping & Cartographic Layout:** Soft bounded rerolls prevent back-to-back `NODE_SETTLEMENT`, `NODE_BIVOUAC`, or `NODE_ELITE` nodes along connected paths and discourage duplicate `NODE_SETTLEMENT` / `NODE_BIVOUAC` siblings on the same row. Nodes store seeded cartographic layout fields (`x` in `0.12..0.88`, `y_jitter` in `-0.18..0.18`) and edges store `curve_offset` (`-0.036..0.036`) for quadratic Bezier trails.

### 1.2 Path Terrain Modifiers (`TERRAIN_CONFIGS`)
Every edge connecting Node A to Node B is assigned a visible terrain tag (rolled with weights `HARDPACK_ROAD: 25`, `SALT_FLATS: 35`, `DEEP_DUNES: 20`, `RAIDER_PASS: 20`):
* **`HARDPACK_ROAD`**: `fuel_mult = 0.5`, `scrap_mult = 1.0`, `ambush_delta = 0`.
* **`SALT_FLATS`**: `fuel_mult = 1.0`, `scrap_mult = 1.0`, `ambush_delta = 0`.
* **`DEEP_DUNES`**: `fuel_mult = 1.5`, `scrap_mult = 1.0`, `ambush_delta = -0.1` (`-10%` ambush chance on `NODE_UNKNOWN`).
* **`RAIDER_PASS`**: `fuel_mult = 1.0`, `scrap_mult = 1.2` (`+20%` Scrap reward if destination is combat), `ambush_delta = +0.15` (`+15%` ambush chance on `NODE_UNKNOWN` and `RAIDER_PASS` → `NODE_SKIRMISH` edges when `bounty > 0`).

### 1.3 Tactical Military Map View (`src/ui/map/`, `src/ui/MapScreen.tsx`)
* **Military Survey Chart Aesthetic:** Bottom-to-top operational map (`STAGING OUTPOST · HQ` at bottom → ascending Rows `1..N` → Sector Boss emblem `OBJ-B` at top) styled as a weathered khaki/buff military survey chart with alphanumeric grid coordinates (`A–D` × `01–12`), NATO-inspired stencil node icons, sector-specific boss emblems, terrain-coded curved Bezier trails, and traversed-path tracking (`visitedEdgeIds`).
* **Zoom & Framing:** Defaults to ~`150%` tactical zoom clamped via `ResizeObserver` to fit 100% width-wise with zero horizontal overflow, paired with a floating top-right `Full Map` / `Zoom In` toggle (zooming out to view the entire sector from HQ to Boss simultaneously).
* **Inspection & Sidebar:** Hovering any reachable future node highlights its forward subpaths and opens a portal-rendered `MapNodeTooltip` with exact `calculateTravelUpkeep` Fuel/Supplies costs, deficit warnings, and `calculateBountyAmbushChance` alerts. The right-hand `Tactical Command Dossier` sidebar (`MapLegendPanel`) provides sector progress, `Center Convoy` / `View Blockade` navigation, clickable next waypoints, hover-to-spotlight symbology counts, and the terrain route key.

---

## 2. Map Node Specifications

> **Combat Reward Multiplier:** `COMBAT_REWARD_RESOURCE_MULTIPLIER = 2` in `src/engine/economy/rewardsAndScoring.ts` doubles final `Scrap` and `Fuel` payouts on all Elimination victories, while `Supplies` and `Ammo` pay out at `1×` base. Skipping any Card Draft grants `+10` Scrap (not multiplied). Encounter selection avoids repeating the immediately preceding combat encounter whenever another sector encounter is available.

| Node Type | Code | Behavior |
| :--- | :--- | :--- |
| **Skirmish** | `NODE_SKIRMISH` | Tier 1 combat. `escape_target = 3`. Base Scrap `20–35` (**40–70** effective), Ammo `1` (Sector 1) or `1–2` (Sectors 2–3), Fuel salvage (`2–4` effective per qualifying vehicle kill), Supplies salvage (`1–2` per qualifying infantry kill), and 1 Card Draft. When `bounty > 0` and approached via `RAIDER_PASS`, rolls Bounty Hunter Ambush override. |
| **Elite** | `NODE_ELITE` | Tier 2 combat. `escape_target = 4`. Base Scrap `50–75` (**100–150** effective), Ammo `1–2`, salvage, 1 Rare-weighted Card Draft, and a 50/50 roll for 1 unowned Relic or 1 Unit Mod. Defeating `enc_el_bounty` also reduces `bounty` by 1. |
| **Sector Blockade** | `NODE_BOSS` | Tier 3 combat. Escape disabled (`escape_target = null`). Base `+100` Scrap, `+5` Fuel (**+200 Scrap, +10 Fuel** effective, plus ×2 vehicle fuel salvage), `+5` Supplies, `+4` Ammo, 1 Card Draft, 1 guaranteed unowned Relic, and advances Sector. |
| **Settlement** | `NODE_SETTLEMENT` | Opens **Trade / Loot** screen (see Section 3). |
| **Unknown** | `NODE_UNKNOWN` | Draws a non-repeating event from the Sector's Event Pool (see Section 6). If `resources.bounty > 0`, rolls `clamp(bounty * 0.15 + terrain.ambush_delta, 0, 1)` to override with **Bounty Hunter Ambush** (`enc_el_bounty`). Always `0%` when `bounty == 0`. |
| **Oasis / Bivouac** | `NODE_BIVOUAC` | Safe rest node. Choose 1: **(A) Repair All Vehicles** (`+8` Health each), **(B) Rest & Tend Crew** (`+8` Health to Infantry/Crew), **(C) Upgrade 1 Card** or **Remove 1 Card** from deck. |

---

## 3. Settlement Mechanics (Trade vs. Loot)

### 3.1 Trade Menu (Locked if `bounty >= 2`)
* **Buy Supplies:** 1 Fuel = `12` Scrap | 1 Supply = `10` Scrap | 1 Ammo = `10` Scrap.
* **Field Repairs:** `5` Scrap per `2` Health repaired on any alive damaged unit.
* **Buy Cards / Mods:** 3 random roster-eligible faction cards (priced by rarity: Common `35`, Uncommon `55`, Rare `80` Scrap; `unit_id`/`unit_tag` cards only appear if a matching unit is alive in the roster) and 2 random Unit Mods (`45–65` Scrap).
* **Hire Unit:** 1 random recruitable faction unit (`80–140` Scrap, prioritizing unowned non-starter units) if alive `roster.length < 6`. Hiring automatically adds the unit's 3 `default_cards` to `RunState.deck` and applies any `max_cargo_bonus`.
* **Emergency Sale:** Sell 1 Cargo Crate for `80` Scrap (permanently reduces final Score; triggers `GAME_OVER` if Cargo reaches `0`).

### 3.2 Loot Action (`raidSettlement`)
Player chooses **Raid Settlement** (may still trade beforehand if Trade Menu is open):
* **Immediate Gain:** `+5 Fuel`, `+5 Supplies`, `+4 Ammo`, `+60 Scrap`.
* **Consequence Roll (`bounty` capped at `3`):**
  * **50% Chance:** Immediate **Settlement Militia Ambush** (`enc_el_militia`, Tier 2 defensive combat) AND `bounty += 2` (locks out future Settlements).
  * **50% Chance:** Clean getaway — no immediate fight, `bounty += 1`.

---

## 4. Enemy Unit Definitions (`src/data/enemies.json`)

### 4.1 Regular & Elite Enemies (10 Units)
| Enemy ID | Name | Tags | Health | Armor | AI Intent Pattern (Cycles / Weighted) |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `en_technical` | Raider Technical | `VEHICLE` | 12 | 0 | 70%: Direct 6 dmg; 30%: Move to empty lane + Direct 4 dmg. |
| `en_guntruck` | Scrap Guntruck | `VEHICLE`, `ARMORED` | 20 | 2 | 50%: Direct 8 dmg; 50%: Gain 5 Shield + Direct 5 dmg. |
| `en_raider_inf` | Dune Skirmishers | `INFANTRY` | 10 | 0 | 60%: Direct (Adj Lane) 4 dmg; 40%: Direct (Adj Lane) 2 dmg + apply `SUPPRESSED` (1 turn). |
| `en_raider_mtr` | Scrap Mortar | `ARTILLERY` | 9 | 0 | 100%: Telegraph `INDIRECT_ANY` 6 dmg on lowest-Armor player unit. |
| `en_rammer` | Spike Rammer | `VEHICLE` | 16 | 1 | 100%: Direct 9 dmg + apply 2 `SHREDDED`. Takes 3 direct self-damage (ignores Armor & Shield). |
| `en_sniper` | Canyon Marksman | `INFANTRY` | 11 | 0 | 100%: `INDIRECT_ANY` 5 dmg (ignores cover) + apply `MARKED` (1 turn). |
| `en_flamer` | Oil-Cult Flamer | `VEHICLE`, `ARMORED` | 24 | 3 | 100%: Direct 7 `INCENDIARY` dmg to `ROW_FRONT` AND 4 `INCENDIARY` dmg to `ROW_REAR` behind it. |
| `en_heavy_art` | Siege Catapult | `ARTILLERY`, `VEHICLE` | 22 | 2 | Cyclic — Turn 1: Lock `INDIRECT_AOE_CROSS` on Center. Turn 2: Fire 9 dmg on locked cross. |
| `en_turret` | Militia Turret | `ARMORED` | 18 | 4 | Stationary. 100%: Direct 7 dmg every turn. |
| `en_bounty_rig` | Hunter Interceptor | `VEHICLE`, `ARMORED` | 28 | 3 | 100%: Shifts into the Supply Truck's lane (at its current row, if empty) before firing Direct 9 dmg (`armor_pierce: 2`). |

### 4.2 Boss Enemies (4 Units)
| Enemy ID | Name | Tags | Health | Armor | AI Intent Pattern |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `en_boss_gate_bastion` | Gate Bastion | `ARMORED` | 55 | 5 | Stationary, Cyclic — Turns 1–2: Direct 10 dmg Center. Turn 3: Direct 10 dmg Center + summon `en_raider_inf` on first empty enemy tile. |
| `en_boss_ash_dreadnought` | The Ash-Dreadnought | `VEHICLE`, `ARMORED` | 110 | 4 | Multi-tile (`multi_tile_width: 3`, Front-0/1/2), `MULTI_WEAPON` — Lane 0: Flamer 7 `INCENDIARY` dmg + 4 rear splash; Lane 1: Telegraphed Siege Cannon 12 dmg; Lane 2: Mortar Barrage `INDIRECT_ANY` 6 dmg to 2 random occupied player tiles. |
| `en_boss_heavy_landship` | Heavy Landship | `VEHICLE`, `ARMORED` | 45 | 6 | 100%: Direct 10 dmg. |
| `en_boss_cmd_dreadnought` | Command Dreadnought | `VEHICLE`, `ARMORED`, `SUPPORT` | 70 | 5 | 100%: Direct 11 dmg + passive `ally_damage_buff: +3` to allied enemies. |

---

## 5. Combat Encounter Catalog (`src/data/encounters.json`)

### 5.1 Tier 1: Regular Skirmishes (`NODE_SKIRMISH`)
1. **`enc_s1_scouts` (Sector 1 — Dune Scouts):** `Front-0: en_technical`, `Front-1: en_guntruck`, `Rear-2: en_raider_mtr`.
2. **`enc_s1_infantry` (Sector 1 — Trench Ambush):** `Front-0: en_raider_inf`, `Front-1: en_raider_inf`, `Front-2: en_technical`, `Rear-1: en_sniper`.
3. **`enc_s1_rammers` (Sector 1 — Scrap Pack):** `Front-0: en_rammer`, `Front-2: en_rammer`, `Rear-0: en_raider_inf`.
4. **`enc_s2_flankers` (Sector 2 — Canyon Runners):** `Front-0: en_technical`, `Front-1: en_guntruck`, `Front-2: en_rammer`, `Rear-0: en_sniper`.
5. **`enc_s2_zealots` (Sector 2 — Cult Patrol):** `Front-1: en_flamer`, `Front-2: en_raider_inf`, `Rear-1: en_raider_mtr`.
6. **`enc_s3_vanguard` (Sector 3 — Toll Outriders):** `Front-0: en_guntruck`, `Front-1: en_guntruck`, `Rear-0: en_sniper`, `Rear-2: en_raider_mtr`.

### 5.2 Tier 2: Elite Encounters (`NODE_ELITE` & Special Ambushes)
1. **`enc_el_artillery` (Sectors 1–2 — Battery Detachment):** `Front-0: en_guntruck`, `Front-1: en_guntruck`, `Rear-0: en_raider_mtr`, `Rear-1: en_heavy_art`.
2. **`enc_el_cult_convoy` (Sectors 2–3 — Black-Gold Riggers):** `Front-0: en_flamer`, `Front-1: en_flamer`, `Rear-1: en_heavy_art`, `Rear-2: en_raider_inf`.
3. **`enc_el_militia` (Special — Settlement Militia, `LOOT_SETTLEMENT`):** `Front-0: en_turret`, `Front-1: en_guntruck`, `Front-2: en_turret`, `Rear-1: en_raider_mtr`.
4. **`enc_el_bounty` (Special — Bounty Hunters, `BOUNTY_AMBUSH`):** `Front-0: en_bounty_rig`, `Front-2: en_bounty_rig`, `Rear-1: en_sniper`.

### 5.3 Tier 3: Sector Blockades (`NODE_BOSS`)
1. **`boss_s1_tollgate` (Sector 1 — The Rust-Gate Fortification):**
   * `Front-0: en_turret` (`hull_override: 24`, `armor_override: 3`), `Front-1: en_boss_gate_bastion`, `Front-2: en_turret` (`hull_override: 24`, `armor_override: 3`), `Rear-1: en_heavy_art`.
2. **`boss_s2_warrig` (Sector 2 — The Ash-Dreadnought):**
   * `en_boss_ash_dreadnought` occupying `Front-0`, `Front-1`, `Front-2` (shared 110 Health pool, 4 Armor; fires 3 distinct lane weapons per turn).
3. **`boss_s3_heliopolis` (Sector 3 — Heliopolis Outer Blockade):**
   * `Front-0: en_boss_heavy_landship`, `Front-1: en_boss_cmd_dreadnought`, `Front-2: en_boss_heavy_landship`, `Rear-0: en_heavy_art`, `Rear-2: en_sniper`.

---

## 6. Random / Unknown Encounter Catalog (`NODE_UNKNOWN`, `src/data/events.json`)

Each event presents 2–4 choices (mostly deterministic, with probabilistic rolls noted below). Event card drafts route through `RewardsModal` (roster-aware), and event mod grants/drafts route through interactive unit installation UI (`installModOnUnit`).

1. **`evt_buried_tanker` — Sunken Fuel Tanker** *(Sectors 1–2)*
   * *Option A (`siphon` — Siphon):* Spend `1 Supply`. Gain `+4 Fuel` and `+20 Scrap`.
   * *Option B (`strip_plating` — Strip Plating):* Gain `mod_reactive_plate` (interactive unit install, or auto-installed on first compatible vehicle if ambushed). `40%` chance to trigger `enc_s1_scouts`.
   * *Option C (`leave` — Leave):* No effect.
2. **`evt_dust_storm` — Haboob Front** *(Sectors 1–3)*
   * *Option A (`hunker_down` — Hunker Down):* Spend `2 Supplies`. Take 0 damage.
   * *Option B (`push_through` — Push Through):* Spend `2 Fuel`. All `VEHICLE` units take 3 Health damage. Gain `+50 Score`.
   * *Option C (`endure_storm` — Weather the Grit):* Free fallback. All `VEHICLE` units take 4 Health damage.
3. **`evt_stranded_mechanic` — Stranded Diesel-Wright** *(Sectors 1–3)*
   * *Option A (`share_water` — Share Water):* Spend `2 Supplies`. Repair 6 Health on all vehicles and upgrade 1 random card.
   * *Option B (`rob_parts` — Rob Parts):* Gain `+40 Scrap` and `+2 Fuel`. `bounty += 1`.
4. **`evt_minefield` — Old-World Minefield** *(Sectors 1–3)*
   * *Option A (`detour` — Detour):* Spend `2 Fuel`. Safe passage.
   * *Option B (`clear_path` — Clear Path):* Requires `INFANTRY` in roster. Spend `1 Ammo`. Gain `+35 Scrap` and 1 Standard Card Draft.
   * *Option C (`gun_it` — Gun It):* Random `VEHICLE` takes 8 Health damage.
5. **`evt_cult_shrine` — Oil Cultist Toll Shrine** *(Sectors 2–3)*
   * *Option A (`pay_tithe` — Pay Tithe):* Spend `2 Fuel`. `50%` chance: gain 1 random unowned Relic; `50%` chance: gain `+3 Ammo`.
   * *Option B (`break_barricade` — Break Barricade):* Trigger `enc_s2_zealots` with `double_scrap_and_fuel: true` (stacks with global 2× combat multiplier for 4× base Scrap & Fuel).
6. **`evt_league_depot` — Abandoned League Waystation** *(Sectors 1–3)*
   * *Option A (`crack_vault` — Crack Vault):* Spend `1 Ammo`. Gain `+3 Ammo` (net `+2`), `+2 Supplies`, and 1 Uncommon/Rare Card Draft.
   * *Option B (`salvage_fuel` — Salvage Fuel):* Gain `+3 Fuel`.
7. **`evt_merchant_caravan` — Broken-Down Trader** *(Sectors 1–3)*
   * *Option A (`tow_to_safety` — Tow to Safety):* Spend `2 Fuel`. Gain `+75 Scrap` and reduce `bounty` by 1.
   * *Option B (`trade_cargo` — Trade Cargo):* Lose `1 Cargo`. Gain `+4 Fuel`, `+4 Supplies`, `+4 Ammo`, and full Health repair.
   * *Option C (`leave` — Move On):* No effect.
8. **`evt_salt_sinkhole` — Salt-Crust Collapse** *(Sectors 1–3)*
   * *Option A (`winch_out` — Winch Out):* Spend `2 Fuel`. No damage.
   * *Option B1 (`lighten_load_supplies` — Lighten Load (Supplies)):* Discard `2 Supplies`. No damage.
   * *Option B2 (`lighten_load_ammo` — Lighten Load (Ammo)):* Discard `2 Ammo`. No damage.
   * *Option C (`force_engines` — Force Engines):* Supply Truck takes 5 Health damage.
9. **`evt_gunsmith` — Desert Arms Dealer** *(Sectors 1–3)*
   * *Option A (`commission_mod` — Commission Mod):* Spend `50 Scrap`. Roll 3 roster-compatible Unit Mods, choose 1, and install it on a compatible unit.
   * *Option B (`remove_dead_weight` — Remove Dead Weight):* Spend `35 Scrap`. Permanently remove 1 card from your deck.
   * *Option C (`leave` — Decline & Move On):* No effect.
10. **`evt_signal_flare` — Distress Flare** *(Sectors 1–3)*
    * *Option A (`investigate` — Investigate):* `50%` chance: Rescued League crew joins (`unit_lg_rifles` + its 3 `default_cards`, or `+45 Scrap` if roster is full); `50%` chance: Raider trap (`enc_s1_infantry`, `enemy_acts_first: true` — enemies execute an opening ambush turn upon **Start Battle** before Player Turn 1).
    * *Option B (`ignore` — Ignore):* Move on safely.

---

## 7. Repository & Module Architecture

The game is implemented with strict layer isolation (`TypeScript strict`, `Vite`, `React 19`, `Zustand`, `Tailwind CSS v4`, `Framer Motion`, `Howler.js`, `Vitest`, isolated `Electron` wrapper):

* **`/src/types/`** — Shared TypeScript interfaces and literal union types (`common.ts`, `runState.ts`, `faction.ts`, `unit.ts`, `card.ts`, `enemy.ts`, `encounter.ts`, `event.ts`, `mod.ts`, `relic.ts`, `statusEffect.ts`).
* **`/src/data/`** — Data-driven JSON registries (`factions.json`, `units.json`, `cards.json`, `enemies.json`, `encounters.json`, `events.json`, `mods.json`, `relics.json`, `index.ts`) validated by `src/data/__tests__/dataIntegrity.test.ts`.
* **`/src/engine/`** — Pure, headless, deterministic TypeScript simulation (no React/DOM/Zustand/Electron imports):
  * `combat/` — `combatEngine.ts`, `cardResolver.ts`, `damagePipeline.ts`, `enemyAi.ts`, `grid.ts`, `passives.ts`, `statusEffects.ts`, `inspection.ts`, `rng.ts`, `types.ts`, plus co-located Vitest suites.
  * `map/` — `mapGenerator.ts`, `mapQueries.ts`, `nodeResolver.ts`, `types.ts`, plus Vitest suites.
  * `economy/` — `travelUpkeep.ts`, `settlement.ts`, `bivouac.ts`, `eventResolver.ts`, `rewardsAndScoring.ts`, plus Vitest suite.
* **`/src/store/useGameStore.ts`** — Zustand store orchestrating `RunState`, map traversal, combat playback batches, modals, and persistence.
* **`/src/ui/`** — React + Tailwind presentation layer (`CombatScreen`, `MapScreen` + `ui/map/*`, `CombatVfxOverlay`, `TargetingArrow`, `TacticalCard`, `UnitSprite`, `TopResourceBar`, `CaravanDrawer`, `PortalTooltip`, `StatusBadge`, `AudioControls`, and `Settlement`/`Event`/`Bivouac`/`Rewards`/`RunSummary` modals).
* **`/src/audio/soundManager.ts`** — Howler.js + procedural Web Audio fallback SFX/music manager.
* **`/public/assets/`** — Backgrounds, unit/enemy sprites, card art, and drop-in audio directories.
* **`/electron/`** — Isolated desktop wrapper (`main.ts`, `preload.ts`) with full browser parity via `npm run dev`.
