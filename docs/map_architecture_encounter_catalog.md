# Document 3: Map Architecture & Encounter Catalog

## 1. Map Generation & Terrain Rules

### 1.1 Structure
* **3 Sectors:**
  * **Sector 1:** *The Rust-Flats* (10 rows + Boss)
  * **Sector 2:** *The Ash-Canyons* (11 rows + Boss)
  * **Sector 3:** *The Sun-Approach* (12 rows + Heliopolis Blockade Boss)
* **Topology:** Directed Acyclic Graph (DAG) with 3–4 columns per row. Each node connects to 1–2 nodes in the next row (no crossing edges).
* **Node Distribution Weights (Per Sector):**
  * `SKIRMISH`: 40%
  * `UNKNOWN`: 25%
  * `SETTLEMENT`: 12% (guaranteed at least 1 in rows 3–5 and 1 in rows 7–9)
  * `ELITE`: 13% (only spawns row 4+)
  * `BIVOUAC`: 10% (guaranteed on the row immediately preceding the Boss)

### 1.2 Path Terrain Modifiers
Every edge connecting Node A to Node B is assigned a terrain tag visible to the player:
* **`HARDPACK_ROAD`**: `fuel_mult = 0.5`, no extra hazard.
* **`SALT_FLATS`**: `fuel_mult = 1.0`, standard travel.
* **`DEEP_DUNES`**: `fuel_mult = 1.5`, lowers ambush chance in `UNKNOWN` nodes.
* **`RAIDER_PASS`**: `fuel_mult = 0.75`, +20% Scrap reward if destination is combat; +15% ambush chance if destination is `UNKNOWN`.

---

## 2. Map Node Specifications

| Node Type | Code | Behavior |
| :--- | :--- | :--- |
| **Skirmish** | `NODE_SKIRMISH` | Tier 1 combat. `escape_target = 3`. Drops Scrap (20–35), salvage, and 1 Card Draft. |
| **Elite** | `NODE_ELITE` | Tier 2 combat. `escape_target = 4`. Drops Scrap (50–75), high salvage, 1 Rare-weighted Card Draft, and 1 Relic or Unit Mod. |
| **Sector Blockade** | `NODE_BOSS` | Tier 3 combat. Escape disabled (`escape_target = null`). Victory grants +100 Scrap, +5 Fuel, +5 Supplies, +4 Ammo, 1 Relic, and advances Sector. |
| **Settlement** | `NODE_SETTLEMENT` | Opens **Trade / Loot** screen (see Section 3). |
| **Unknown** | `NODE_UNKNOWN` | Draws a non-repeating event from the Sector's Event Pool (see Section 6). If `resources.bounty > 0`, roll `bounty * 15%` chance to override with **Bounty Hunter Ambush**. |
| **Oasis / Bivouac** | `NODE_BIVOUAC` | Safe rest node. Choose 1: **(A) Repair All Vehicles** (+8 Hull each), **(B) Rest & Tend Crew** (+8 Hull to Infantry/Crew), **(C) Upgrade 1 Card** (or remove 1 card from deck). |

---

## 3. Settlement Mechanics (Trade vs. Loot)

### 3.1 Trade Menu (Locked if `bounty >= 2`)
* **Buy Supplies:** 1 Fuel = 12 Scrap | 1 Supply = 10 Scrap | 1 Ammo = 10 Scrap.
* **Field Repairs:** 5 Scrap per 2 Hull repaired on any unit.
* **Buy Cards / Mods:** 3 random faction cards (35–80 Scrap) and 2 Unit Mods (45–65 Scrap).
* **Hire Unit:** 1 random recruitable faction unit (80–140 Scrap) if roster has less than 6 units.
* **Emergency Sale:** Sell 1 Cargo Crate for `80` Scrap (permanently reduces final Score).

### 3.2 Loot Action
Player chooses **Raid Settlement**:
* **Immediate Gain:** `+5 Fuel`, `+5 Supplies`, `+4 Ammo`, `+60 Scrap`.
* **Consequence Roll:**
  * **60% Chance:** Immediate **Town Militia Ambush** (Tier 2 defensive combat) AND `bounty += 1`.
  * **40% Chance:** No immediate fight, but `bounty += 2` (locks out future Settlements and triggers Bounty Hunter ambushes on subsequent nodes).

---

## 4. Enemy Unit Definitions

| Enemy ID | Name | Tags | Hull | Armor | AI Intent Pattern (Cycles / Weighted) |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `en_technical` | Raider Technical | `VEHICLE` | 12 | 0 | 70%: Direct 6 dmg; 30%: Move to empty lane + Direct 4 dmg. |
| `en_guntruck` | Scrap Guntruck | `VEHICLE`, `ARMORED` | 20 | 2 | 50%: Direct 8 dmg; 50%: Gain 5 Shield + Direct 5 dmg. |
| `en_raider_inf` | Dune Skirmishers | `INFANTRY` | 10 | 0 | 60%: Direct (Adj Lane) 4 dmg; 40%: Apply `SUPPRESSED` + 2 dmg. |
| `en_raider_mtr` | Scrap Mortar | `ARTILLERY` | 9 | 0 | 100%: Telegraph `INDIRECT` 6 dmg on lowest-Armor player unit. |
| `en_rammer` | Spike Rammer | `VEHICLE` | 16 | 1 | Direct 9 dmg + apply 2 `SHREDDED`. Takes 3 self-damage. |
| `en_sniper` | Canyon Marksman | `INFANTRY` | 11 | 0 | `INDIRECT` 5 dmg (ignores cover) + apply `MARKED` (1 turn). |
| `en_flamer` | Oil-Cult Flamer | `VEHICLE`, `ARMORED` | 24 | 3 | Direct 7 dmg to `ROW_FRONT` AND 4 dmg to `ROW_REAR` behind it. |
| `en_heavy_art` | Siege Catapult | `ARTILLERY`, `VEHICLE` | 22 | 2 | Turn 1: Lock `INDIRECT_AOE_CROSS` on Center. Turn 2: Fire 9 dmg. |
| `en_turret` | Militia Turret | `ARMORED` | 18 | 4 | Stationary. Direct 7 dmg every turn. |
| `en_bounty_rig` | Hunter Interceptor | `VEHICLE`, `ARMORED` | 28 | 3 | Prioritizes Supply Truck lane. Direct 9 dmg (`armor_pierce: 2`). |

---

## 5. Combat Encounter Catalog

### 5.1 Tier 1: Regular Skirmishes (`NODE_SKIRMISH`)
1. **`enc_s1_scouts` (Sector 1 — Dune Scouts):** `Front-L: en_technical`, `Front-C: en_guntruck`, `Rear-R: en_raider_mtr`.
2. **`enc_s1_infantry` (Sector 1 — Trench Ambush):** `Front-L: en_raider_inf`, `Front-C: en_raider_inf`, `Front-R: en_technical`, `Rear-C: en_sniper`.
3. **`enc_s1_rammers` (Sector 1 — Scrap Pack):** `Front-L: en_rammer`, `Front-R: en_rammer`, `Rear-L: en_raider_inf`.
4. **`enc_s2_flankers` (Sector 2 — Canyon Runners):** `Front-L: en_technical`, `Front-C: en_guntruck`, `Front-R: en_rammer`, `Rear-L: en_sniper`.
5. **`enc_s2_zealots` (Sector 2 — Cult Patrol):** `Front-C: en_flamer`, `Front-R: en_raider_inf`, `Rear-C: en_raider_mtr`.
6. **`enc_s3_vanguard` (Sector 3 — Toll Outriders):** `Front-L: en_guntruck`, `Front-C: en_guntruck`, `Rear-L: en_sniper`, `Rear-R: en_raider_mtr`.

### 5.2 Tier 2: Elite Encounters (`NODE_ELITE` & Special Ambushes)
1. **`enc_el_artillery` (Sectors 1–2 — Battery Detachment):** `Front-L: en_guntruck`, `Front-C: en_guntruck`, `Rear-L: en_raider_mtr`, `Rear-C: en_heavy_art`.
2. **`enc_el_cult_convoy` (Sectors 2–3 — Black-Gold Riggers):** `Front-L: en_flamer`, `Front-C: en_flamer`, `Rear-C: en_heavy_art`, `Rear-R: en_raider_inf`.
3. **`enc_el_militia` (Special — Settlement Militia):** Triggered by Looting. `Front-L: en_turret`, `Front-C: en_guntruck`, `Front-R: en_turret`, `Rear-C: en_raider_mtr`.
4. **`enc_el_bounty` (Special — Bounty Hunters):** Triggered by `bounty > 0`. `Front-L: en_bounty_rig`, `Front-R: en_bounty_rig`, `Rear-C: en_sniper`.

### 5.3 Tier 3: Sector Blockades (`NODE_BOSS`)
1. **`boss_s1_tollgate` (Sector 1 — The Rust-Gate Fortification):**
   * `Front-L: en_turret` (24 HP, 4 Armor), `Front-C: Gate Bastion` (55 HP, 5 Armor; fires 10 dmg Center, summons `en_raider_inf` every 3 turns), `Front-R: en_turret` (24 HP, 4 Armor), `Rear-C: en_heavy_art`.
2. **`boss_s2_warrig` (Sector 2 — The Ash-Dreadnought):**
   * Multi-tile vehicle occupying `Front-L`, `Front-C`, `Front-R` (shared 110 HP pool, 4 Armor). Each lane fires a distinct weapon per turn: Left = Flamer (7 dmg + rear splash), Center = Siege Cannon (12 dmg, telegraphed), Right = Mortar Barrage (6 dmg to 2 random tiles).
3. **`boss_s3_heliopolis` (Sector 3 — Heliopolis Outer Blockade):**
   * Rival Syndicate heavy armored division. `Front-L: Heavy Landship` (45 HP, 6 Armor), `Front-C: Command Dreadnought` (70 HP, 5 Armor; buffs all allies +3 dmg), `Front-R: Heavy Landship` (45 HP, 6 Armor), `Rear-L: en_heavy_art`, `Rear-R: en_sniper`.

---

## 6. Random / Unknown Encounter Catalog (`NODE_UNKNOWN`)

Each event presents 2–3 deterministic choices.

1. **`evt_buried_tanker` — Sunken Fuel Tanker**
   * *Option A (Siphon):* Spend `1 Supply`. Gain `+4 Fuel` and `+20 Scrap`.
   * *Option B (Strip Plating):* Gain `mod_reactive_plate`. 40% chance to trigger `enc_s1_scouts`.
   * *Option C (Leave):* No effect.
2. **`evt_dust_storm` — Haboob Front**
   * *Option A (Hunker Down):* Spend `2 Supplies`. Take 0 damage.
   * *Option B (Push Through):* Spend `2 Fuel`. All `VEHICLE` units take 3 Hull damage. Gain `+50 Score`.
3. **`evt_stranded_mechanic` — Stranded Diesel-Wright**
   * *Option A (Share Water):* Spend `2 Supplies`. Repair 6 Hull on all vehicles and upgrade 1 random card.
   * *Option B (Rob Parts):* Gain `+40 Scrap` and `+2 Fuel`. `bounty += 1`.
4. **`evt_minefield` — Old-World Minefield**
   * *Option A (Detour):* Spend `2 Fuel`. Safe passage.
   * *Option B (Clear Path):* Requires `INFANTRY` in roster. Spend `1 Ammo`. Gain `+35 Scrap` and 1 Card Draft.
   * *Option C (Gun It):* Random `VEHICLE` takes 8 Hull damage.
5. **`evt_cult_shrine` — Oil Cultist Toll Shrine**
   * *Option A (Pay Tithe):* Spend `2 Fuel`. Gain 1 random Relic or `+3 Ammo`.
   * *Option B (Break Barricade):* Trigger `enc_s2_zealots` for double Scrap and Fuel drops.
6. **`evt_league_depot` — Abandoned League Waystation**
   * *Option A (Crack Vault):* Spend `1 Ammo`. Gain `+3 Ammo`, `+2 Supplies`, and 1 Uncommon/Rare Card Draft.
   * *Option B (Salvage Fuel):* Gain `+3 Fuel`.
7. **`evt_merchant_caravan` — Broken-Down Trader**
   * *Option A (Tow to Safety):* Spend `2 Fuel`. Gain `+75 Scrap` and reduce `bounty` by 1.
   * *Option B (Trade Cargo):* Lose `1 Cargo`. Gain `+4 Fuel`, `+4 Supplies`, `+4 Ammo`, and full Hull repair.
8. **`evt_salt_sinkhole` — Salt-Crust Collapse**
   * *Option A (Winch Out):* Spend `2 Fuel`. No damage.
   * *Option B (Lighten Load):* Discard `2 Supplies` or `2 Ammo`. No damage.
   * *Option C (Force Engines):* Supply Truck takes 5 Hull damage.
9. **`evt_gunsmith` — Desert Arms Dealer**
   * *Option A (Commission Mod):* Spend `50 Scrap`. Choose 1 of 3 Unit Mods.
   * *Option B (Remove Dead Weight):* Spend `35 Scrap`. Permanently remove 1 card from your deck.
10. **`evt_signal_flare` — Distress Flare**
    * *Option A (Investigate):* 50% chance: Rescued League crew joins (`unit_lg_rifles` or `+45 Scrap`); 50% chance: Raider trap (`enc_s1_infantry` with enemy acting first).
    * *Option B (Ignore):* Move on safely.

---

## 7. Agentic Implementation Checklist (For Antigravity)
To scaffold this cleanly in an agentic workflow, break development into four sequential tasks:
1. **Data Layer:** Create `/data/units.json`, `/data/cards.json`, `/data/enemies.json`, `/data/encounters.json`, and `/data/events.json` matching the exact IDs above.
2. **Headless Combat Engine:** Implement `Grid`, `DamagePipeline`, `TurnLoop`, and `MassedFire`/`RigidDoctrine` hooks with unit tests verifying Armor, Shield, Cover blocking, Indirect fire, and Cargo loss thresholds.
3. **Map & Economy Engine:** Implement DAG map generation, terrain fuel multipliers, zero-resource penalties, and Settlement Trade/Loot state transitions.
4. **UI & Verification:** Wire a minimal web/canvas frontend displaying the 3x2 grid, enemy intent icons, hand of cards, and resource bar for automated browser verification.