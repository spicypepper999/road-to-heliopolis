# Document 2: Faction Specification — The League

## 1. Faction Profile
* **Faction ID:** `faction_league`
* **Theme:** Industrialized, heavily mechanized desert federation relying on overwhelming linear firepower, heavy armor, and rigid logistics.
* **Thematic Cargo:** **Bullion Crates** (Stamped gold bars bound for Heliopolis banking syndicates).
* **Starting Resources:** `Scrap: 60`, `Fuel: 20`, `Supplies: 16`, `Ammo: 12`, `Cargo: 4 / 4`.
* **Max CP:** `3`
* **Starter Relic:** `relic_league_standard` (*League Standard*: On Turn 1 of every combat, gain +1 CP).
* **Default Starting Formation:**
  * `unit_lg_rifles` (League Rifle Squad): Lane `0`, `ROW_FRONT` `(0, 0)`
  * `unit_lg_halftrack` (Heavy Half-Track): Lane `1`, `ROW_FRONT` `(1, 0)`
  * `unit_lg_mortar` (Field Mortar Crew): Lane `0`, `ROW_REAR` `(0, 1)`
  * `unit_lg_hauler` (Bullion Hauler): Lane `1`, `ROW_REAR` `(1, 1)`
* **Visual Identity:** Desert khaki, olive-drab steel, and burnished brass palette. League vehicles display the **League flag emblem** (crimson-red rectangle with centered golden-yellow disc) painted on cab doors/armored side panels (no chevrons). Infantry and crew wear khaki-olive uniforms, brass goggles, and **crimson-red patrol caps or garrison caps** (no helmets).

### 1.1 Faction Passives
* **Strength — `PASSIVE_MASSED_FIRE`:** Whenever a friendly unit fires down a lane (`lane_index`), increment `lane_fire_count[lane_index]`. If `lane_fire_count[lane_index] >= 2` in the same turn, that attack and all subsequent attacks down that lane this turn gain **+2 Damage per additional shot** (unbounded stacking: 2nd shot = +2, 3rd shot = +4, 4th shot = +6, etc.).
* **Weakness — `PASSIVE_RIGID_DOCTRINE`:**
  1. Moving a unit with tag `ARMORED` or `ARTILLERY` costs **+1 CP** unless the card explicitly states `IGNORE_RIGID_DOCTRINE`, the unit has `mod_gyro_stabilizer`, or the unit is orthogonally adjacent to a `unit_lg_command` (*Command Car*).
  2. **Rigid Frontline:** Enemy **Enfilade Flank Shots** (firing through an empty lane into `ROW_REAR`) deal **+3 bonus damage**.

---

## 2. League Unit Roster

Every League unit defines **3 unit-bound `default_cards`** (added at run start for starter units, or added to `RunState.deck` upon recruitment at a Settlement) and a set of **`unique_cards`** (unit-exclusive cards locked by `unit_id` that only appear in drafts/shops while that unit is alive in the roster).

### 2.1 Starter Caravan (4 Units)
| Unit ID | Name | Tags | Health | Armor | Fuel / Sup | Targeting | Passive ID & Effect | Default Cards (3) | Unique Draft Cards |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- | :--- |
| `unit_lg_halftrack` | Heavy Half-Track | `ARMORED`, `VEHICLE` | 26 | 4 | 2 / 0 | `DIRECT_SAME_LANE` | `PASSIVE_HALFTRACK_COVER`: Rear unit directly behind gains +1 Armor. | `card_lg_autocannon` ×2, `card_lg_hulldown` | `card_lg_ht_overwatch` |
| `unit_lg_rifles` | League Rifle Squad | `INFANTRY`, `CREW` | 14 | 0 | 0 / 1 | `DIRECT_ADJACENT_LANE` | `PASSIVE_INFANTRY_RECOVERY`: Heals 20% max Health after every encounter. | `card_lg_riflevolley`, `card_lg_suppress`, `card_lg_barricade` | `card_lg_spotter`, `card_lg_bayonet_screen` |
| `unit_lg_mortar` | Field Mortar Crew | `ARTILLERY`, `CREW` | 10 | 0 | 0 / 1 | `INDIRECT_ANY` | `PASSIVE_INDIRECT_FIRE`: Attacks ignore `ROW_FRONT` cover. | `card_lg_hemortar` ×2, `card_lg_smoke_round` | `card_lg_shrapnel`, `card_lg_counterbattery` |
| `unit_lg_hauler` | Bullion Hauler | `SUPPLY`, `VEHICLE` | 18 | 2 | 2 / 0 | None | `PASSIVE_HAULER_SHIELD`: Holds up to 4 Cargo (`cargo_threshold_ratio: 0.5`). At turn start, if undamaged this combat, gain +1 Shield. | `card_lg_throttle`, `card_lg_ammo_pass`, `card_lg_hauler_brace` | `card_lg_convoy_push`, `card_lg_war_economy` |

### 2.2 Recruitable Units (Settlements / Events)
| Unit ID | Name | Tags | Health | Armor | Fuel / Sup | Cost (Scrap) | Targeting | Passive ID & Effect | Default Cards (3) | Unique Draft Cards |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- | :--- | :--- |
| `unit_lg_tank` | Battle Tank | `ARMORED`, `VEHICLE` | 38 | 6 | 3 / 0 | 140 | `DIRECT_SAME_LANE` | `PASSIVE_LANDSHIP_IMMOBILE`: Immune to `SUPPRESSED`. Cannot be moved during combat. | `card_lg_landship_cannon` ×2, `card_lg_landship_brace` | `card_lg_armored_spear`, `card_lg_landship_bastion` |
| `unit_lg_howitzer` | Siege Howitzer | `ARTILLERY`, `VEHICLE` | 16 | 1 | 2 / 0 | 120 | `INDIRECT_AOE_CROSS` | `PASSIVE_HEAVY_ORDNANCE`: All damage-dealing `ARTILLERY` cards cost +1 Ammo when fired by this unit, but deal +4 Damage (0-damage utility shells such as `Artillery Smoke` cost 0 extra Ammo). | `card_lg_howitzer_shell` ×2, `card_lg_howitzer_smoke` | `card_lg_rolling_barrage`, `card_lg_incendiary`, `card_lg_siege_protocol` |
| `unit_lg_flaktruck` | Quad-Flak Truck | `ARMORED`, `VEHICLE` | 20 | 2 | 2 / 0 | 95 | `DIRECT_ADJACENT_LANE` | `PASSIVE_DOUBLE_MASSED_FIRE`: Counts as **2 shots** for `PASSIVE_MASSED_FIRE` when firing. | `card_lg_flak_burst` ×2, `card_lg_shredder` | `card_lg_flak_curtain` |
| `unit_lg_engineers` | Combat Engineers | `INFANTRY`, `CREW` | 14 | 1 | 0 / 1 | 80 | `DIRECT_SAME_LANE` | `PASSIVE_POST_COMBAT_REPAIR`: At end of combat, repair 3 Health on all adjacent `VEHICLE` units. Infantry: heals 20% max Health after every encounter. | `card_lg_eng_carbine` ×2, `card_lg_entrench` | `card_lg_eng_fortify` |
| `unit_lg_command` | Command Car | `SUPPORT`, `VEHICLE` | 16 | 2 | 1 / 0 | 110 | None | `PASSIVE_COMMAND_COORDINATION`: Draw +1 card on Turn 1. Reduces movement CP penalty of `Rigid Doctrine` to 0 for adjacent units. | `card_lg_cmd_orders` ×2, `card_lg_cmd_target` | `card_lg_cmd_salvo` |
| `unit_lg_armored_hauler` | Vault Truck | `SUPPLY`, `VEHICLE`, `ARMORED` | 28 | 4 | 3 / 0 | 130 | None | `PASSIVE_VAULT_CAPACITY`: Holds +2 Max Cargo (`cargo_capacity: 2`, `max_cargo_bonus: 2`, `cargo_threshold_ratio: 0.5`; increases run score ceiling). | `card_lg_vault_turret` ×2, `card_lg_vault_brace` | `card_lg_vault_lockdown` |

---

## 3. Complete League Card Pool (52 League Cards)

`src/data/cards.json` defines **52 League cards** (`20 STARTER`, `10 COMMON`, `14 UNCOMMON`, `8 RARE`) plus `4` neutral `STATUS` cards (`card_overheat`, `card_gridlock`, `card_exhaustion`, `card_dead_weight`) for `56` total definitions. All cards with a `resource_cost` explicitly state the cost in their description text.

### 3.1 Starter Deck (13 Cards)
Built from the 4 starter units' `default_cards` (12 cards) plus `1× card_lg_shift`:

| Card ID | Name | Qty | Tag | Unit Lock (`unit_id`) | CP | Res | Target | Effect |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_autocannon` | Autocannon Burst | 2 | `ARMORED` | `unit_lg_halftrack` | 1 | - | `DIRECT_SAME_LANE` | Deal 6 damage. |
| `card_lg_hulldown` | Hull Down | 1 | `ARMORED` | `unit_lg_halftrack` | 1 | - | `SELF` | Gain 5 Shield and `FORTIFIED` (1 turn). |
| `card_lg_riflevolley` | Rifle Volley | 1 | `INFANTRY` | `unit_lg_rifles` | 1 | - | `DIRECT_ADJACENT_LANE` | Deal 4 damage. |
| `card_lg_suppress` | Suppressive Fire | 1 | `INFANTRY` | `unit_lg_rifles` | 1 | - | `DIRECT_ADJACENT_LANE` | Deal 2 damage. Apply `SUPPRESSED` (1 turn). |
| `card_lg_barricade` | Barricade | 1 | `INFANTRY` | `unit_lg_rifles` | 1 | - | `SELF` | Gain 5 Shield and `BARRICADE` (3): deals 3 damage to same/adjacent lane enemies that fire upon **any unit in this lane** this turn. |
| `card_lg_hemortar` | HE Mortar Shell | 2 | `ARTILLERY` | `unit_lg_mortar` | 1 | 1 Ammo | `INDIRECT_ANY` | Costs 1 Ammo. Deal 7 `EXPLOSIVE` damage. Apply `SUPPRESSED` (1 turn). |
| `card_lg_smoke_round` | Smoke Round | 1 | `ARTILLERY` | `unit_lg_mortar` | 1 | - | `TILE_ANY` | Deal 0 damage. Apply `SMOKE` (1 turn) to selected tile (blocks incoming and outgoing direct fire). |
| `card_lg_throttle` | Emergency Throttle | 1 | `SUPPLY` | `unit_lg_hauler` | 0 | 1 Fuel | `SELF` | Costs 1 Fuel. Move Supply Truck 1 tile. Advance Escape progress by 1. |
| `card_lg_ammo_pass` | Pass the Crates *(Common)* | 1 | `SUPPLY` | `unit_lg_hauler` | 1 | - | `SELF` | Gain +2 Ammo for this combat (excess discarded at combat end). Draw 1 card. |
| `card_lg_hauler_brace` | Convoy Plating | 1 | `SUPPLY` | `unit_lg_hauler` | 1 | - | `SELF` | Gain 6 Shield and +1 Armor this turn. |
| `card_lg_shift` | Shift Formation | 1 | `UNIVERSAL` | None | 1 | - | `ALLY_ANY` | Move 1 unit to an orthogonally adjacent empty tile OR swap 2 adjacent (orthogonal or diagonal) units. |

### 3.2 Recruitable Unit Default Cards (10 `STARTER`-Rarity Cards)
Added automatically to `RunState.deck` when the corresponding unit is hired at a Settlement (alongside `card_lg_shredder` for Quad-Flak Truck and `card_lg_entrench` for Combat Engineers):

| Card ID | Name | Tag | Unit Lock (`unit_id`) | CP | Res | Target | Effect |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_landship_cannon` | Main Battery Salvo | `ARMORED` | `unit_lg_tank` | 1 | - | `DIRECT_SAME_LANE` | Deal 8 damage with `armor_pierce: 2`. |
| `card_lg_landship_brace` | Ironclad Bulkhead | `ARMORED` | `unit_lg_tank` | 1 | - | `SELF` | Gain 7 Shield and `FORTIFIED` (1 turn). |
| `card_lg_howitzer_shell` | Siege Shell | `ARTILLERY` | `unit_lg_howitzer` | 1 | 1 Ammo | `INDIRECT_AOE_CROSS` | Costs 1 Ammo. Deal 6 damage in a cross pattern. |
| `card_lg_howitzer_smoke` | Artillery Smoke | `ARTILLERY` | `unit_lg_howitzer` | 1 | - | `TILE_ANY` | Deal 0 damage. Apply `SMOKE` (1 turn) to selected tile (blocks incoming and outgoing direct fire). |
| `card_lg_flak_burst` | Quad-Barrel Burst | `ARMORED` | `unit_lg_flaktruck` | 1 | - | `DIRECT_ADJACENT_LANE` | Deal 3 damage twice (triggers `Massed Fire` on the 2nd hit). |
| `card_lg_eng_carbine` | Sapper Shot | `INFANTRY` | `unit_lg_engineers` | 1 | - | `DIRECT_SAME_LANE` | Deal 5 damage. Apply 1 `SHREDDED`. |
| `card_lg_cmd_orders` | Tactical Relay | `SUPPORT` | `unit_lg_command` | 1 | - | `ALLY_ANY` | Target friendly unit gains 4 Shield. Draw 1 card. |
| `card_lg_cmd_target` | Priority Target | `SUPPORT` | `unit_lg_command` | 0 | - | `ENEMY_ANY` | Apply `MARKED` (2 turns). Draw 1 card. |
| `card_lg_vault_turret` | Escort Pintle | `SUPPLY` | `unit_lg_armored_hauler` | 1 | - | `DIRECT_SAME_LANE` | Deal 5 damage. Gain 2 Shield. |
| `card_lg_vault_brace` | Vault Plating | `SUPPLY` | `unit_lg_armored_hauler` | 1 | - | `SELF` | Gain 6 Shield and `FORTIFIED` (1 turn). |

### 3.3 Common Cards (10 Cards — Sector 1+ Drafts)
| Card ID | Name | Tag | Unit Lock (`unit_id`) | CP | Res | Target | Effect |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_ap_round` | Armor-Piercing Shell | `ARMORED` | None | 1 | 1 Ammo | `DIRECT_SAME_LANE` | Costs 1 Ammo. Deal 8 damage with `armor_pierce: 4`. |
| `card_lg_concentrate` | Concentrate Fire | `UNIVERSAL` | None | 1 | - | `ENEMY_ANY` | Apply `MARKED` (1 turn). If target is in a lane with `lane_fire_count >= 1`, draw 1 card. |
| `card_lg_entrench` | Dig In | `INFANTRY` | `unit_lg_engineers` | 1 | - | `SELF` | Gain 6 Shield. If in Front Row, gain +2 Armor this turn. |
| `card_lg_shrapnel` | Airburst Shrapnel | `ARTILLERY` | `unit_lg_mortar` | 1 | 1 Ammo | `INDIRECT_ANY` | Costs 1 Ammo. Deal 4 `EXPLOSIVE` damage to target tile and 4 damage to the tile behind/in front of it in the same lane. |
| `card_lg_smoke_screen` | Exhaust Smoke | `VEHICLE` | None | 1 | 1 Fuel | `ALLY_ANY` | Costs 1 Fuel. Apply `SMOKE` (1 turn) to target vehicle's tile (blocks incoming and outgoing direct fire). |
| `card_lg_double_time` | Double Time | `INFANTRY` | None | 0 | - | `SELF` | Move Infantry 1 tile. Gain 3 Shield. |
| `card_lg_weld` | Field Weld | `UNIVERSAL` | None | 1 | - | `ALLY_ANY` | Restore 4 Health to a `VEHICLE` (up to max Health). `EXHAUST`. |
| `card_lg_ammo_pass` | Pass the Crates | `SUPPLY` | `unit_lg_hauler` | 1 | - | `SELF` | Gain +2 Ammo for this combat (excess discarded at combat end). Draw 1 card. |
| `card_lg_mg_burst` | Pintle MG Burst | `VEHICLE` | None | 1 | - | `DIRECT_SAME_LANE` | Deal 3 damage twice (triggers `Massed Fire` on the 2nd hit). |
| `card_lg_flank_maneuver` | Motorized Pivot | `VEHICLE` | None | 1 | 1 Fuel | `ALLY_ANY` | Costs 1 Fuel. Move any `VEHICLE` 1 tile (`IGNORE_RIGID_DOCTRINE`). Gain 4 Shield. |

### 3.4 Uncommon Cards (14 Cards — Mid-Game Synergy)
| Card ID | Name | Tag | Unit Lock (`unit_id`) | CP | Res | Target | Effect |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_rolling_barrage` | Rolling Barrage | `ARTILLERY` | `unit_lg_howitzer` | 2 | 2 Ammo | `INDIRECT_ANY` | Costs 2 Ammo. Deal 6 `EXPLOSIVE` damage to ALL 3 tiles in the selected Enemy Row (Front or Rear). |
| `card_lg_overdrive` | Diesel Overdrive | `VEHICLE` | None | 0 | 1 Fuel | `SELF` | Costs 1 Fuel. Gain +2 CP this turn. Add 1 Overheat to discard pile. |
| `card_lg_breach_loader` | Rapid Breach-Load | `ARMORED` | None | 1 | - | `SELF` | The next `ARMORED` or `ARTILLERY` card played this turn fires twice. Add 1 Overheat to discard pile. |
| `card_lg_steel_wall` | Phalanx Formation | `UNIVERSAL` | None | 2 | - | `ALLY_ALL` | All units in Front Row gain 7 Shield and `FORTIFIED` (1 turn). |
| `card_lg_spotter` | Forward Observer | `INFANTRY` | `unit_lg_rifles` | 1 | - | `ENEMY_ANY` | Apply `MARKED` (2 turns). Reduce cost of next `ARTILLERY` card played by 1 CP and 1 Ammo (persists between turns). |
| `card_lg_shredder` | Flak Shredder | `ARMORED` | `unit_lg_flaktruck` | 1 | 1 Ammo | `DIRECT_SAME_LANE` | Costs 1 Ammo. Deal 5 damage. Apply 2 `SHREDDED`. |
| `card_lg_convoy_push` | Full Steam Ahead | `SUPPLY` | `unit_lg_hauler` | 2 | 2 Fuel | `SELF` | Costs 2 Fuel. Advance Escape progress by 2. All friendly units gain 5 Shield. |
| `card_lg_counterbattery` | Counter-Battery Radar | `ARTILLERY` | `unit_lg_mortar` | 1 | 1 Ammo | `INDIRECT_ANY` | Costs 1 Ammo. Deal 6 `EXPLOSIVE` damage. If target's intent is `INDIRECT`, deal +6 damage and apply `STUNNED` (1 turn). |
| `card_lg_bayonet_screen` | Hold the Line | `INFANTRY` | `unit_lg_rifles` | 1 | - | `SELF` | Swap this Infantry with an adjacent friendly unit. Both units gain 5 Shield. |
| `card_lg_logistics_order` | Requisition Order | `UNIVERSAL` | None | 1 | - | `SELF` | Draw 3 cards. Discard 1 card. If you discard a `GRIDLOCK` or `OVERHEAT`, gain +1 CP. |
| `card_lg_ht_overwatch` | Armored Overwatch | `ARMORED` | `unit_lg_halftrack` | 1 | - | `DIRECT_SAME_LANE` | Deal 7 damage. Grant +4 Shield to the friendly unit directly behind this unit (if any). |
| `card_lg_flak_curtain` | Flak Curtain | `ARMORED` | `unit_lg_flaktruck` | 1 | 1 Ammo | `DIRECT_ADJACENT_LANE` | Costs 1 Ammo. Deal 4 damage twice and apply `SUPPRESSED` (1 turn). |
| `card_lg_eng_fortify` | Field Fortifications | `INFANTRY` | `unit_lg_engineers` | 1 | - | `ALLY_ANY` | Target friendly unit gains 7 Shield and `FORTIFIED` (1 turn). |
| `card_lg_vault_lockdown` | Armored Lockdown | `SUPPLY` | `unit_lg_armored_hauler` | 1 | - | `SELF` | Gain 8 Shield, +2 Armor this turn, and advance Escape by 1. |

### 3.5 Rare Cards (8 Cards — Late-Game Build-Arounds)
| Card ID | Name | Tag | Unit Lock (`unit_id`) | CP | Res | Target | Effect |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `card_lg_fire_mission` | Total Fire Mission | `UNIVERSAL` | None | 3 | 2 Ammo | `LANE_SELECT` | Costs 2 Ammo. Every friendly unit capable of hitting the selected lane immediately fires a basic attack (5 dmg) down that lane, triggering `Massed Fire` sequentially. `EXHAUST`. |
| `card_lg_armored_spear` | Armored Spearhead | `ARMORED` | `unit_lg_tank` | 2 | 1 Fuel | `DIRECT_SAME_LANE` | Costs 1 Fuel. Deal damage equal to `unit.armor * 3` + `unit.shield`. |
| `card_lg_siege_protocol` | Siege Protocol | `ARTILLERY` | `unit_lg_howitzer` | 2 | - | `SELF` | **Power (Rest of Combat):** `ARTILLERY` units cannot move, but all `ARTILLERY` attacks deal +4 damage and apply `SHREDDED` (1). |
| `card_lg_war_economy` | War Economy | `SUPPLY` | `unit_lg_hauler` | 1 | - | `SELF` | **Power (Rest of Combat):** Whenever you spend `Ammo` or `Fuel` on a card, gain 4 Shield on the Supply Truck and draw 1 card (max once per turn). |
| `card_lg_incendiary` | White Phosphorus | `ARTILLERY` | `unit_lg_howitzer` | 2 | 2 Ammo | `INDIRECT_AOE_CROSS` | Costs 2 Ammo. Deal 8 `INCENDIARY` damage in a cross pattern and apply `SUPPRESSED` (1 turn). *(Enemies killed by `INCENDIARY` drop 0 Fuel.)* |
| `card_lg_iron_discipline` | Iron Discipline | `UNIVERSAL` | None | 1 | - | `SELF` | **Power (Rest of Combat):** Exhaust all `GRIDLOCK` and `OVERHEAT` cards when drawn, and draw a replacement card. |
| `card_lg_landship_bastion` | Rolling Fortress | `ARMORED` | `unit_lg_tank` | 2 | - | `SELF` | Gain 10 Shield and `FORTIFIED` (1 turn). Adjacent friendly units gain 4 Shield. |
| `card_lg_cmd_salvo` | Coordinated Volley | `SUPPORT` | `unit_lg_command` | 2 | - | `ALLY_ALL` | All friendly units gain 5 Shield. Draw 2 cards. |

### 3.6 Card Upgrade (`+`) Rules
Every non-`STATUS` League card defines an explicit `upgrade` override in `src/data/cards.json`:
* **Single-hit Attacks:** `+2` base Damage (`+1` Armor Pierce on AP-focused attacks such as `Armor-Piercing Shell+` and `Main Battery Salvo+`).
* **Multi-hit Attacks:** `+1` Damage per hit (`Pintle MG Burst+`, `Quad-Barrel Burst+`, `Flak Curtain+`).
* **Defensive / Shield Cards:** `+3` Shield (or `+2` Shield + `+2` Barricade/rear Shield on hybrid cards).
* **Debuffs / Utility / Movement:** `+1` duration/stacks, `+3` Health heal (`Field Weld+`), `0 CP` on Smoke & Forward Observer, `IGNORE_RIGID_DOCTRINE` on `Shift Formation+`, `+1` Escape on `Emergency Throttle+` / `Full Steam Ahead+`, `+1` temp Ammo on `Pass the Crates+`, `+1` draw on `Requisition Order+`.
* **Powers & Rares:** `-1 CP` cost on Powers and heavy Rares (`War Economy+`, `Iron Discipline+`, `Siege Protocol+`, `Armored Spearhead+`, `Total Fire Mission+`, `Coordinated Volley+`).

---

## 4. Unit Upgrades (Mods) & Relics

### 4.1 Unit Modifications (1 Slot per Unit, Bought at Settlements or Drafted in Events)
* **`mod_reactive_plate`** — *Reactive Plate* (50 Scrap, `VEHICLE`): +2 Armor.
* **`mod_autoloader`** — *Autoloader* (65 Scrap, `ARMORED`/`ARTILLERY`): First attack each combat from this unit costs 0 Ammo.
* **`mod_auxiliary_tank`** — *Auxiliary Tank* (45 Scrap, `VEHICLE`): -1 Fuel upkeep on map travel (min 0).
* **`mod_gyro_stabilizer`** — *Gyro Stabilizer* (60 Scrap, `VEHICLE`): Ignores `Rigid Doctrine` movement CP penalty.
* **`mod_optics`** — *Rangefinder Optics* (55 Scrap, `INFANTRY`/`ARMORED`): +2 base damage on all attacks.
* **`mod_reinforced_bed`** — *Reinforced Bed* (50 Scrap, `SUPPLY`): Cargo damage threshold lowered from 50% Health to 25% Health.

### 4.2 League Caravan Relics (Global Passives)
* **`relic_league_standard`** — *League Standard* (`is_starter: true`, `ON_COMBAT_START_TURN_1`): On Turn 1 of every combat, gain +1 CP.
* **`relic_brass_casings`** — *Brass Casings* (`ON_COMBAT_VICTORY`): Gain +1 Ammo after every Skirmish or Elite victory.
* **`relic_diesel_injector`** — *Diesel Injector* (`ON_CARD_PLAY`): The first `VEHICLE`-tagged card (`card.unit_tag === 'VEHICLE'`) played each turn that costs Fuel costs 0 Fuel instead.
* **`relic_artillery_tables`** — *Artillery Tables* (`ON_DAMAGE_CALC`): All `INDIRECT` attacks deal +2 damage to `ROW_REAR` enemies.
* **`relic_bullion_escort`** — *Bullion Escort* (`ON_REWARD_CALC`): Gain +15% Scrap from all combat encounters for every 2 Cargo Crates currently intact.
