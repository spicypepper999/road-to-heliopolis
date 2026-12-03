# Document 2: Faction Specification — The League

## 1. Faction Profile
* **Faction ID:** `faction_league`
* **Theme:** Industrialized, heavily mechanized desert federation. Relies on overwhelming linear firepower, heavy armor, and rigid logistics.
* **Thematic Cargo:** **Bullion Crates** (Stamped gold bars bound for Heliopolis banking syndicates).
* **Starting Resources:** `Scrap: 60`, `Fuel: 20`, `Supplies: 20`, `Ammo: 16`, `Cargo: 4 / 4`.
* **Max CP:** `3`

### 1.1 Faction Passives
* **Strength — `PASSIVE_MASSED_FIRE`:** Whenever a friendly unit fires down a lane (`lane_index`), increment `lane_fire_count[lane_index]`. If `lane_fire_count[lane_index] >= 2` in the same turn, that attack and all subsequent attacks down that lane this turn gain **+2 Damage** (stacks per additional shot: 2nd shot = +2, 3rd shot = +4).
* **Weakness — `PASSIVE_RIGID_DOCTRINE`:**
  1. Moving a unit with tag `ARMORED` or `ARTILLERY` costs **+1 CP** unless the card explicitly states `Ignore Rigid Doctrine`.
  2. **Rigid Frontline:** Enemy **Enfilade Flank Shots** (firing through an empty lane into `ROW_REAR`) deal **+3 bonus damage**.

---

## 2. League Unit Roster

### 2.1 Starter Caravan (4 Units)
| Unit ID | Name | Tags | Hull | Armor | Fuel / Sup | Targeting | Unit Passive |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| `unit_lg_halftrack` | Heavy Half-Track | `ARMORED`, `VEHICLE` | 26 | 4 | 2 / 0 | `DIRECT_SAME_LANE` | Rear unit directly behind gains +1 Armor. |
| `unit_lg_rifles` | League Rifle Squad | `INFANTRY`, `CREW` | 14 | 0 | 0 / 1 | `DIRECT_ADJACENT_LANE` | None. |
| `unit_lg_mortar` | Field Mortar Crew | `ARTILLERY`, `CREW` | 10 | 0 | 0 / 1 | `INDIRECT_ANY` | Attacks ignore `ROW_FRONT` cover. |
| `unit_lg_hauler` | Bullion Hauler | `SUPPLY`, `VEHICLE` | 18 | 2 | 2 / 0 | None | Holds up to 4 Cargo. At turn start, if undamaged this combat, gain +1 Shield. |

### 2.2 Recruitable Units (Settlements / Events)
| Unit ID | Name | Tags | Hull | Armor | Fuel / Sup | Cost (Scrap) | Targeting | Unit Passive |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| `unit_lg_landship` | Ironclad Landship | `ARMORED`, `VEHICLE` | 38 | 6 | 3 / 0 | 140 | `DIRECT_SAME_LANE` | Immune to `SUPPRESSED`. Cannot be moved during combat. |
| `unit_lg_howitzer` | Siege Howitzer | `ARTILLERY`, `VEHICLE` | 16 | 1 | 2 / 0 | 120 | `INDIRECT_AOE_CROSS` | All `ARTILLERY` cards cost +1 Ammo when fired by this unit, but deal +4 Damage. |
| `unit_lg_flaktruck` | Quad-Flak Truck | `ARMORED`, `VEHICLE` | 20 | 2 | 2 / 0 | 95 | `DIRECT_ADJACENT_LANE` | Counts as **2 shots** for `PASSIVE_MASSED_FIRE` when firing. |
| `unit_lg_engineers` | Combat Engineers | `INFANTRY`, `CREW` | 14 | 1 | 0 / 1 | 80 | `DIRECT_SAME_LANE` | At end of combat, repair 2 Hull on all adjacent `VEHICLE` units. |
| `unit_lg_command` | Command Car | `SUPPORT`, `VEHICLE` | 16 | 2 | 1 / 0 | 110 | None | Draw +1 card on Turn 1. Reduces movement CP penalty of `Rigid Doctrine` to 0 for adjacent units. |
| `unit_lg_armored_hauler` | Vault Truck | `SUPPLY`, `VEHICLE`, `ARMORED` | 28 | 4 | 3 / 0 | 130 | None | Holds +2 Max Cargo (increases run score ceiling). |

---

## 3. Complete League Card Pool (36 Cards)

### 3.1 Starter Deck (12 Cards)
| Card ID | Name | Qty | Tag | CP | Res | Target | Effect |
| :--- | :--- | :---: | :--- | :---: | :---: | :--- | :--- |
| `card_lg_autocannon` | Autocannon Burst | 2 | `ARMORED` | 1 | - | `DIRECT_SAME_LANE` | Deal 6 damage. |
| `card_lg_hulldown` | Hull Down | 1 | `ARMORED` | 1 | - | `SELF` | Gain 5 Shield and `FORTIFIED` (1 turn). |
| `card_lg_riflevolley` | Rifle Volley | 2 | `INFANTRY` | 1 | - | `DIRECT_ADJACENT_LANE` | Deal 4 damage. |
| `card_lg_suppress` | Suppressive Fire | 1 | `INFANTRY` | 1 | - | `DIRECT_ADJACENT_LANE` | Deal 2 damage. Apply `SUPPRESSED` (1 turn). |
| `card_lg_barricade` | Barricade | 1 | `INFANTRY` | 1 | - | `SELF` | Gain 5 Shield and `BARRICADE` (3). Deals 3 damage to same/adjacent lane enemies that fire upon this unit this turn. |
| `card_lg_hemortar` | HE Mortar Shell | 2 | `ARTILLERY` | 1 | 1 Ammo | `INDIRECT_ANY` | Deal 7 damage. Apply `SUPPRESSED` (1 turn). |
| `card_lg_smoke_round` | Smoke Round | 1 | `ARTILLERY` | 1 | - | `TILE_ANY` | Deal 0 damage. Apply `SMOKE` (1 turn) to selected tile. |
| `card_lg_shift` | Shift Formation | 1 | `UNIVERSAL` | 1 | - | `ALLY_ANY` | Move 1 unit to an adjacent empty tile OR swap 2 adjacent units. |
| `card_lg_throttle` | Emergency Throttle | 1 | `SUPPLY` | 0 | 1 Fuel | `SELF` | Move Supply Truck 1 tile. Advance `escape_progress` by 1. |

### 3.2 Common Cards (10 Cards — Sector 1+ Drafts)
| Card ID | Name | Tag | CP | Res | Target | Effect |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_ap_round` | Armor-Piercing Shell | `ARMORED` | 1 | 1 Ammo | `DIRECT_SAME_LANE` | Deal 8 damage with `armor_pierce: 4`. |
| `card_lg_concentrate` | Concentrate Fire | `UNIVERSAL` | 1 | - | `ENEMY_ANY` | Apply `MARKED` (1 turn). If target is in a lane with `lane_fire_count >= 1`, draw 1 card. |
| `card_lg_entrench` | Dig In | `INFANTRY` | 1 | - | `SELF` | Gain 6 Shield. If in `ROW_FRONT`, gain +2 Armor this turn. |
| `card_lg_shrapnel` | Airburst Shrapnel | `ARTILLERY` | 1 | 1 Ammo | `INDIRECT_ANY` | Deal 4 damage to target tile and 4 damage to the tile behind/in front of it in the same lane. |
| `card_lg_smoke_screen` | Exhaust Smoke | `VEHICLE` | 1 | 1 Fuel | `ALLY_ANY` | Apply `SMOKE` (1 turn) to target vehicle's tile. |
| `card_lg_double_time` | Double Time | `INFANTRY` | 0 | - | `SELF` | Move Infantry 1 tile. Gain 3 Shield. |
| `card_lg_weld` | Field Weld | `UNIVERSAL` | 1 | - | `ALLY_ANY` | Restore 4 Hull to a `VEHICLE` (cannot exceed combat starting Hull). `EXHAUST`. |
| `card_lg_ammo_pass` | Pass the Crates | `SUPPLY` | 1 | - | `SELF` | Gain +2 Ammo for this combat (excess discarded at combat end). Draw 1 card. |
| `card_lg_mg_burst` | Pintle MG Burst | `VEHICLE` | 1 | - | `DIRECT_SAME_LANE` | Deal 3 damage twice (triggers `Massed Fire` on the 2nd hit). |
| `card_lg_flank_maneuver` | Motorized Pivot | `VEHICLE` | 1 | 1 Fuel | `ALLY_ANY` | Move any `VEHICLE` 1 tile (Ignores `Rigid Doctrine`). Gain 4 Shield. |

### 3.3 Uncommon Cards (10 Cards — Mid-Game Synergy)
| Card ID | Name | Tag | CP | Res | Target | Effect |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_rolling_barrage` | Rolling Barrage | `ARTILLERY` | 2 | 2 Ammo | `INDIRECT_ANY` | Deal 6 damage to ALL 3 tiles in the selected Enemy Row (`ROW_FRONT` or `ROW_REAR`). |
| `card_lg_overdrive` | Diesel Overdrive | `VEHICLE` | 0 | 1 Fuel | `SELF` | Gain +2 CP this turn. Add 1 `card_overheat` to discard pile. |
| `card_lg_breach_loader` | Rapid Breach-Load | `ARMORED` | 1 | - | `SELF` | The next `ARMORED` or `ARTILLERY` card played this turn fires twice. Add 1 `card_overheat` to discard pile. |
| `card_lg_steel_wall` | Phalanx Formation | `UNIVERSAL` | 2 | - | `ALLY_ALL` | All units in `ROW_FRONT` gain 7 Shield and `FORTIFIED` (1 turn). |
| `card_lg_spotter` | Forward Observer | `INFANTRY` | 1 | - | `ENEMY_ANY` | Apply `MARKED` (2 turns). Reduce cost of next `ARTILLERY` card played by 1 CP and 1 Ammo (persists between turns). |
| `card_lg_shredder` | Flak Shredder | `ARMORED` | 1 | 1 Ammo | `DIRECT_SAME_LANE` | Deal 5 damage. Apply 2 `SHREDDED`. |
| `card_lg_convoy_push` | Full Steam Ahead | `SUPPLY` | 2 | 2 Fuel | `SELF` | Advance `escape_progress` by 2. All friendly units gain 5 Shield. |
| `card_lg_counterbattery` | Counter-Battery Radar | `ARTILLERY` | 1 | 1 Ammo | `INDIRECT_ANY` | Deal 6 damage. If target's intent is `INDIRECT`, deal +6 damage and apply `STUNNED` (1 turn). |
| `card_lg_bayonet_screen` | Hold the Line | `INFANTRY` | 1 | - | `SELF` | Swap this Infantry with an adjacent friendly unit. Both units gain 5 Shield. |
| `card_lg_logistics_order` | Requisition Order | `UNIVERSAL` | 1 | - | `SELF` | Draw 3 cards. Discard 1 card. If you discard a `GRIDLOCK` or `OVERHEAT`, gain +1 CP. |

### 3.4 Rare Cards (6 Cards — Late-Game Build-Arounds)
| Card ID | Name | Tag | CP | Res | Target | Effect |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_fire_mission` | Total Fire Mission | `UNIVERSAL` | 3 | 2 Ammo | `LANE_SELECT` | Every friendly unit capable of hitting the selected lane immediately fires a basic attack (5 dmg) down that lane, triggering `Massed Fire` sequentially. `EXHAUST`. |
| `card_lg_armored_spear` | Armored Spearhead | `ARMORED` | 2 | 1 Fuel | `DIRECT_SAME_LANE` | Deal damage equal to `unit.armor * 3` + `unit.shield`. |
| `card_lg_siege_protocol` | Siege Protocol | `ARTILLERY` | 2 | - | `SELF` | **Power (Rest of Combat):** `ARTILLERY` units cannot move, but all `ARTILLERY` attacks deal +4 damage and apply `SHREDDED` (1). |
| `card_lg_war_economy` | War Economy | `SUPPLY` | 1 | - | `SELF` | **Power (Rest of Combat):** Whenever you spend `Ammo` or `Fuel` on a card, gain 4 Shield on the Supply Truck and draw 1 card (max once per turn). |
| `card_lg_incendiary` | White Phosphorus | `ARTILLERY` | 2 | 2 Ammo | `INDIRECT_AOE_CROSS` | Deal 8 `INCENDIARY` damage in a cross pattern and apply `SUPPRESSED` (1 turn). *(Note: Enemies killed by `INCENDIARY` drop 0 Fuel.)* |
| `card_lg_iron_discipline` | Iron Discipline | `UNIVERSAL` | 1 | - | `SELF` | **Power (Rest of Combat):** Exhaust all `GRIDLOCK` and `OVERHEAT` cards when drawn, and draw a replacement card. |

---

## 4. Unit Upgrades (Mods) & Relics

### 4.1 Unit Modifications (1 Slot per Unit, Bought at Settlements)
* **`mod_reactive_plate`** (50 Scrap, `VEHICLE`): +2 Armor.
* **`mod_autoloader`** (65 Scrap, `ARMORED`/`ARTILLERY`): First attack each combat from this unit costs 0 Ammo.
* **`mod_auxiliary_tank`** (45 Scrap, `VEHICLE`): -1 Fuel upkeep on map travel (min 0).
* **`mod_gyro_stabilizer`** (60 Scrap, `VEHICLE`): Ignores `Rigid Doctrine` movement CP penalty.
* **`mod_optics`** (55 Scrap, `INFANTRY`/`ARMORED`): +2 base damage on all attacks.
* **`mod_reinforced_bed`** (50 Scrap, `SUPPLY`): Cargo damage threshold lowered from 50% Hull to 25% Hull.

### 4.2 League Caravan Relics (Global Passives)
* **`relic_league_standard`** (Starter Relic): On Turn 1 of every combat, gain +1 CP.
* **`relic_brass_casings`**: Gain +1 Ammo after every Skirmish or Elite victory.
* **`relic_diesel_injector`**: The first `VEHICLE` card played each turn that costs Fuel costs 0 Fuel instead.
* **`relic_artillery_tables`**: All `INDIRECT` attacks deal +2 damage to `ROW_REAR` enemies.
* **`relic_bullion_escort`**: Gain +15% Scrap from all combat encounters for every 2 Cargo Crates currently intact.