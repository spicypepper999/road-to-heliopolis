# Document 4: Visual Design & World-Building Document

> **Status:** Living Design Source of Truth (v1.0 — Foundation Scaffold)  
> **Authority:** All future visual asset generation (sprites, backgrounds, card art, relics, status icons, VFX, UI chrome) and narrative/lore writing **must** reference this document and the linked images in [`docs/references/`](./references/README.md).  
> **Note on Legacy Assets:** Existing assets in `public/assets/` predate this aesthetic pivot and do **not** fully reflect the intended look of the world or factions. Never use legacy assets as style references; use this document and `docs/references/` instead.

---

## 1. Master Aesthetic & Medium Bible

### 1.1 Core Visual Identity: Hand-Drawn Wax-Crayon & Oil-Pastel Sketchbook
The entire game is presented as an illustrated **field artist's war journal** drawn in **wax crayon and oil pastel on toothy warm cream/ivory sketchbook paper**.

* **Substrate & Paper Grain:** Heavyweight, cold-press / toothy **warm cream and ivory sketchbook paper** (`#F4ECE0` to `#E8DCC8`). The paper tooth must remain subtly visible through lighter strokes, dry-brush passes, and edges.
* **Linework:** Bold, confident, hand-drawn **wax-crayon outlines** (dark umber, warm charcoal, sepia-black—rarely sterile pure `#000000`). Lines should show natural pressure variation, slight hand wobble, broken wax tooth on paper ridges, and occasional double-sketched construction lines.
* **Shading & Color:** Layered, **smudged oil-pastel fills** with visible directional strokes, cross-hatching, thumb-smudged gradients, and opaque pigment buildup on highlights. Colors blend physically on the page rather than via smooth digital airbrush gradients.
* **Edges & Imperfections:** Imperfect hand-cut or hand-rubbed edges, stray crayon flecks, subtle smudge halos around smoke/dust/shadows, and tactile warmth. Nothing should look extruded by CAD or rendered in a 3D engine.

### 1.2 World Tone & Atmosphere
* **Gritty-yet-Handcrafted:** Grounded desert dieselpunk warfare softened by tactile, expressive sketchbook warmth.
* **Emotional Register:** The world is harsh, sun-scorched, and dangerous—armored convoys grinding across salt flats and ash canyons—yet seen through the human, observant eye of a caravan chronicler sketching vehicles, landmarks, and adversaries in wax and pastel.
* **Visual Clarity First:** Despite the expressive hand-drawn medium, tactical readability on the 3×2 combat grid and the sector map is non-negotiable. Silhouettes must read cleanly at a glance, and each faction must own a distinct color temperature and silhouette language.

### 1.3 Master World Palette (Base Sketchbook Pigments)
| Pigment Role | Sketchbook Equivalent | Approximate Hex | Usage |
| :--- | :--- | :--- | :--- |
| **Paper Ground (Light)** | Warm Ivory / Cream Rag | `#F4ECE0` | Sketchbook page base, highlights, exposed paper tooth |
| **Paper Ground (Aged)** | Buff / Sun-Warmed Parchment | `#E6D5BC` | Map backing, UI panels, weathered margins |
| **Linework & Deep Shadow** | Warm Charcoal / Burnt Umber | `#2C241E` / `#3D2E24` | Primary wax-crayon outlines, heavy treads, shadow creases |
| **Desert Sun Highlight** | Naples Yellow / Chalk Cream | `#F2D08B` | Sun-struck armor edges, glare, dust rim-light |
| **Dust & Salt Midtone** | Yellow Ochre / Raw Sienna | `#C99A5B` / `#B57C44` | Salt flats, hardpack roads, desert haze |
| **Rust & Dried Earth** | Burnt Sienna / Venetian Red | `#9E4A2F` | Corroded wrecks, iron oxide terrain, heat accents |
| **Soot & Ash** | Payne's Grey / Smudged Graphite | `#4E5257` | Exhaust plumes, canyon ash, smoke tiles |

*(Faction-specific accent pigments are defined in Section 3.)*

### 1.4 Lighting & Atmospheric Rules
* **Key Light:** High, warm desert sun from the upper-left/front-top, casting short, smudged warm-umber or cool-slate shadows beneath wheels, treads, and boots.
* **Dust, Smoke & Exhaust:** Rendered as chalky, thumb-smudged oil-pastel clouds with scribbled crayon motion arcs—never translucent Photoshop airbrush fog.
* **Fire & Muzzle Flashes:** Vivid cadmium-orange, lemon-yellow, and vermilion oil-pastel bursts with energetic radial crayon scratch marks.

### 1.5 Hard "Do / Do Not" Guardrails
* **DO:** Preserve visible paper tooth, waxy broken edges, tactile pigment layering, hand-lettered or stamped field-journal energy, and clear silhouettes.
* **DO NOT:** Use glossy 3D renders, photorealistic photography, clean vector/SVG flatness, smooth digital airbrush gradients, neon/cyberpunk glows, or literal blocky voxel geometry in final game art.

### 1.6 World & Medium References
* Folder: [`docs/references/world/`](./references/world/)
* *[`[Awaiting Reference / Creator Direction]` — Upload paper texture samples, crayon/pastel style targets, or desert moodboards here.]*

---

## 2. World Lore, Geography & The Three Sectors

### 2.1 The World of Tuzbair & The Road to Heliopolis
* **Premise:** Armed commercial and military caravans cross the hostile expanse of **Tuzbair**—a vast, sun-bleached basin of salt pans, rusted wrecks, and ash-choked gorges—carrying high-value cargo toward the legendary destination city-state of **Heliopolis**.
* **Resources in Fiction:**
  * **Cargo:** The caravan's reason for existing (e.g., stamped League Bullion Crates bound for Heliopolis banking syndicates).
  * **Fuel:** Refined diesel and heavy spirits that keep engines turning and allow convoys to break contact.
  * **Supplies:** Water casks, hardtack rations, bandages, and field kit keeping infantry and crews alive.
  * **Ammo:** Crated artillery shells, autocannon belts, and mortar bombs.
  * **Scrap:** Salvaged brass, steel plate, engine parts, and desert trade-currency.
* **Lore Expansion Slots:**
  * *[`[Awaiting Reference / Creator Direction]` — Historical era / origin of Tuzbair's ruin, who operates the caravan journal, deeper political relationships between The League, Heliopolis, and the desert factions.]*

### 2.2 The Three Sectors

#### Sector 1 — The Rust-Flats (`sector_1_salt_flats`, Boss: `boss_s1_tollgate`)
* **Atmosphere:** Blinding white-cream salt crusts cracked over ochre clay, littered with half-buried iron hulks and wind-scoured mile markers.
* **Palette Bias:** Cream paper ground, pale chalk-salt whites, yellow ochre, burnt-sienna rust streaks, washed cerulean sky smudge.
* **Key Landmark:** **The Rust-Gate Fortification** (`boss_s1_tollgate`) — a fortified toll-chokepoint anchored by heavy turrets and the Gate Bastion.

#### Sector 2 — The Ash-Canyons (Boss: `boss_s2_warrig`)
* **Atmosphere:** Steep, claustrophobic sandstone and basalt gorges darkened by crude-oil burn pits, soot drifts, and smoldering canyon floors.
* **Palette Bias:** Smudged charcoal, burnt umber, dusty terracotta, hazy sulfur-ochre sky, fierce orange-red ember accents.
* **Key Landmark:** **The Ash-Dreadnought** (`boss_s2_warrig`) — a colossal three-lane multi-weapon war-rig dominating the canyon floor.

#### Sector 3 — The Sun-Approach & Heliopolis (Boss: `boss_s3_heliopolis`)
* **Atmosphere:** High-glare fortified imperial causeways climbing toward the gleaming, imposing silhouette of **Heliopolis** on the horizon.
* **Palette Bias:** Intense Naples-yellow sun glare, pale limestone/ivory stone, burnished gold, deep Prussian/slate shadows.
* **Key Landmark:** **Heliopolis Outer Blockade** (`boss_s3_heliopolis`) — armored landships and command dreadnoughts guarding the approaches to the city.

### 2.3 Heliopolis — City Architecture, Layout & Vibe
* **Reference Folder:** [`docs/references/heliopolis/`](./references/heliopolis/)
* **Special Reference Rule (`[LAYOUT / VIBE ONLY]`):** The creator's **voxel-game mock-up of Heliopolis** lives in `docs/references/heliopolis/`. It defines the **general spatial layout, city massing, elevation tiers, landmarks, and overall vibe** of Heliopolis.
  * **Translation Rule:** When generating any background, event art, title screen, or lore depicting Heliopolis, **preserve the layout logic, architectural rhythm, and mood** of the voxel mock-up, while **completely translating** its geometry and surfaces into the hand-drawn **wax-crayon / oil-pastel sketchbook** aesthetic (organic hand-drawn lines, weathered masonry/metal/cloth, painterly light—**never** literal blocky voxels or pixelated cubes).
* **Architectural & Vibe Notes:**
  * *[`[Awaiting Reference / Creator Direction]` — To be expanded once the Heliopolis voxel mock-up screenshots and notes are uploaded.]*

### 2.4 Terrain & Event Landmarks
* **Map Route Terrains:**
  * `HARDPACK_ROAD` — Sun-baked compacted track, old rutted causeway, mile-posts.
  * `SALT_FLATS` — Wide shimmering crust, cracked polygons, heat mirage.
  * `DEEP_DUNES` — Sweeping ochre sand ridges, heavy wheel drag, wind-blown crests.
  * `RAIDER_PASS` — Narrow ambush defiles, jagged rock overhangs, scrap totems.
* **Key Event Sites (`src/data/events.json`):** Sunken Fuel Tanker (`evt_buried_tanker`), Haboob Front (`evt_dust_storm`), Stranded Diesel-Wright (`evt_stranded_mechanic`), Old-World Minefield (`evt_minefield`), Oil Cultist Toll Shrine (`evt_cult_shrine`), Abandoned League Waystation (`evt_league_depot`), Broken-Down Trader (`evt_merchant_caravan`), Salt-Crust Collapse (`evt_salt_sinkhole`), Desert Arms Dealer (`evt_gunsmith`), Distress Flare (`evt_signal_flare`), plus Settlements (`bg_settlement`) and Oases/Bivouacs.

---

## 3. Faction Visual & Lore Specifications

Each faction owns a distinct **silhouette language**, **crayon/pastel palette**, **heraldry**, and **cultural voice**.

> **Important:** Any existing notes carried over from earlier docs are marked as *(Current Baseline — Subject to Revision)* until confirmed or replaced by your uploaded references and direction.

---

### 3.1 The League (`faction_league`) — Playable Desert Federation
* **Reference Folder:** [`docs/references/factions/league/`](./references/factions/league/)
* **Identity & Philosophy:** Industrialized, heavily mechanized desert federation relying on overwhelming linear firepower (`PASSIVE_MASSED_FIRE`), heavy armor, and rigid logistics (`PASSIVE_RIGID_DOCTRINE`). Thematic cargo: **Bullion Crates**.
* **Color Palette & Materials *(Current Baseline — Subject to Revision)*:**
  * Desert khaki, olive-drab steel, burnished brass fittings, crimson-red accents, golden-yellow emblem disc.
* **Insignia & Heraldry *(Current Baseline — Subject to Revision)*:**
  * League flag emblem: crimson-red rectangle with a centered golden-yellow disc painted on cab doors and armored side panels (no chevrons).
* **Silhouettes, Vehicles & Uniforms *(Current Baseline — Subject to Revision)*:**
  * Boxy, riveted, utilitarian heavy armor and half-tracks; disciplined infantry in khaki-olive uniforms, brass goggles, and crimson-red patrol/garrison caps (no helmets).
  * *[`[Awaiting Reference / Creator Direction]` — Upload your updated aesthetic vision, uniform/vehicle sketches, or mock-ups for The League to revise or lock this section.]*
* **Canonical Unit Roster (`src/data/units.json`):**
  * `unit_lg_halftrack` (*Heavy Half-Track*) — Frontline armored half-track with autocannon.
  * `unit_lg_rifles` (*League Rifle Squad*) — Disciplined riflemen / skirmish line.
  * `unit_lg_mortar` (*Field Mortar Crew*) — Rear-line indirect mortar team.
  * `unit_lg_hauler` (*Bullion Hauler*) — Armored supply truck carrying gold bullion crates.
  * `unit_lg_tank` (*Battle Tank*) — Immobile heavy landship with main battery.
  * `unit_lg_howitzer` (*Siege Howitzer*) — Heavy tracked/wheeled indirect artillery piece.
  * `unit_lg_flaktruck` (*Quad-Flak Truck*) — Multi-barrel rapid-fire armored truck.
  * `unit_lg_engineers` (*Combat Engineers*) — Field sappers & vehicle repair crew.
  * `unit_lg_command` (*Command Car*) — Mobile radio/coordination vehicle.
  * `unit_lg_armored_hauler` (*Vault Truck*) — Heavy reinforced bullion vault transport.
* **Lore & Voice:** Formal military-commercial jargon, requisition slips, disciplined orders, obsession with ledgers, lanes, and convoy doctrine.

---

### 3.2 Dune Raiders / Nomads — Mobile Scavengers & Skirmishers
* **Reference Folder:** [`docs/references/factions/raiders/`](./references/factions/raiders/)
* **Identity & Philosophy:** Fast, opportunistic desert clans and scrap-pirates who prey on slow convoys across the Rust-Flats and Ash-Canyons. Built for speed, flanking, and improvised brutality.
* **Color Palette & Materials:**
  * *[`[Awaiting Reference / Creator Direction]` — Proposed starting direction: sun-bleached bone, terracotta cloth, oxidized rust steel, faded turquoise/indigo war-paint accents.]*
* **Insignia & Heraldry:**
  * *[`[Awaiting Reference / Creator Direction]` — Clan banners, chalk/paint war-marks, salvage trophies.]*
* **Silhouettes, Vehicles & Dress:**
  * Lean, asymmetric, kitbashed chassis, exposed frames, billowing dust-scarves, welded ram-prows, makeshift weapon mounts.
  * *[`[Awaiting Reference / Creator Direction]` — Upload sketches/mock-ups to define Raider proportions, clothing, and vehicle silhouettes.]*
* **Canonical Enemy Units (`src/data/enemies.json`):**
  * `en_technical` (*Raider Technical*) — Light fast gun-truck that shifts lanes.
  * `en_guntruck` (*Scrap Guntruck*) — Welded armored raider truck.
  * `en_raider_inf` (*Dune Skirmishers*) — Fast desert infantry skirmishers.
  * `en_raider_mtr` (*Scrap Mortar*) — Improvised indirect mortar crew.
  * `en_rammer` (*Spike Rammer*) — Suicidal spiked battering vehicle.
  * `en_sniper` (*Canyon Marksman*) — Long-range desert sharpshooter.
  * `en_heavy_art` (*Siege Catapult*) — Heavy improvised bombardment rig.
  * `en_boss_gate_bastion` (*Gate Bastion*) — Fortified Rust-Gate chokepoint stronghold.
* **Lore & Voice:** Sharp, scavenging slang, desert superstition, territorial pride, mockery of "heavy-iron" road-bound convoys.

---

### 3.3 Oil Cultists — Black-Gold Zealots & Flamers
* **Reference Folder:** [`docs/references/factions/oil_cultists/`](./references/factions/oil_cultists/)
* **Identity & Philosophy:** Fanatical desert sect venerating crude oil ("black gold"), combustion, and the soot-choked fires of the Ash-Canyons. They exact fuel tithes at roadside shrines (`evt_cult_shrine`) and purify trespassers with incendiary fire.
* **Color Palette & Materials:**
  * *[`[Awaiting Reference / Creator Direction]` — Proposed starting direction: pitch-black crude stains, charcoal robes/hulls, verdigris/tarnished copper pipes, blazing cadmium-orange & sulfur-yellow flame accents.]*
* **Insignia & Heraldry:**
  * *[`[Awaiting Reference / Creator Direction]` — Cult sigils, oil-drip banners, brazier/derrick iconography.]*
* **Silhouettes, Vehicles & Dress:**
  * Pressurized fuel tanks, chimneys, smoking braziers, hooded or masked zealot crews, heavy flame-projectors, soot-caked iron plating.
  * *[`[Awaiting Reference / Creator Direction]` — Upload sketches/mock-ups to define Cultist attire, masks, and war-rig details.]*
* **Canonical Enemy Units (`src/data/enemies.json`):**
  * `en_flamer` (*Oil-Cult Flamer*) — Armored incendiary rig scorching front and rear rows.
  * `en_boss_ash_dreadnought` (*The Ash-Dreadnought*) — Massive 3-lane multi-weapon war-rig (flamer, siege cannon, mortar barrage).
* **Lore & Voice:** Liturgical, feverish, obsessed with ignition, tithes, refined purity, and the sacred burn.

---

### 3.4 Imperial Logistics Corps / Heliopolis — The Destination City-State & Blockade Forces
* **Reference Folder:** [`docs/references/factions/heliopolis/`](./references/factions/heliopolis/) (units/faction) & [`docs/references/heliopolis/`](./references/heliopolis/) (city layout/vibe)
* **Identity & Philosophy:** The towering, bureaucratic-imperial power of **Heliopolis** and its **Imperial Logistics Corps**, controlling the Sun-Approach causeways and guarding the outer blockade with monumental landships and coordinated command dreadnoughts.
* **Color Palette & Materials:**
  * *[`[Awaiting Reference / Creator Direction]` — Proposed starting direction: sun-bleached alabaster/ivory enamel, imperial gold/brass trim, deep royal crimson or Prussian blue accents, polished steel.]*
* **Insignia & Heraldry:**
  * *[`[Awaiting Reference / Creator Direction]` — Sunburst / solar-disc / imperial seal motifs.]*
* **Silhouettes, Vehicles & Uniforms:**
  * Monumental, symmetrical, ceremonial-yet-lethal heavy war machines; crisp imperial uniforms distinct from The League's pragmatic field khaki.
  * *[`[Awaiting Reference / Creator Direction]` — Upload sketches/mock-ups to distinguish Heliopolis forces cleanly from The League.]*
* **Canonical Enemy Units (`src/data/enemies.json`):**
  * `en_boss_heavy_landship` (*Heavy Landship*) — Massive high-armor blockade landship.
  * `en_boss_cmd_dreadnought` (*Command Dreadnought*) — Flagship command vehicle buffing allied firepower.
* **Lore & Voice:** Lofty, imperial, administrative-absolutist, viewing outer-desert caravans as tributaries or contraband runners.

---

### 3.5 Free Settlements, Militia & Bounty Hunters — Independent Desert Towns & Mercenaries
* **Reference Folder:** [`docs/references/factions/settlements/`](./references/factions/settlements/)
* **Identity & Philosophy:** Scrappy, self-reliant oasis towns, toll-hamlets, arms dealers, diesel-wrights, and ruthless bounty-hunting interceptors who enforce desert contracts when a caravan's `bounty` climbs.
* **Color Palette & Materials:**
  * *[`[Awaiting Reference / Creator Direction]` — Proposed starting direction: sun-faded canvas awnings, warm adobe/sandstone, weathered timber, mismatched salvaged metal; Bounty Hunters in high-contrast dark slate/dust-coat & hazard-ochre markings.]*
* **Insignia & Heraldry:**
  * *[`[Awaiting Reference / Creator Direction]` — Town pennants, merchant scales/wheel marks, bounty-guild tags.]*
* **Silhouettes, Vehicles & Dress:**
  * **Settlements & Militia:** Sandbagged emplacements, static gun-turrets, tarp-shaded market stalls, patchwork civilian rigs.
  * **Bounty Hunters:** Sleek, predatory, heavily armored hunter-killer interceptors built to flank Supply Trucks.
  * *[`[Awaiting Reference / Creator Direction]` — Upload sketches/mock-ups to define town architecture, militia look, and bounty hunter rigs.]*
* **Canonical Enemy Units (`src/data/enemies.json`):**
  * `en_turret` (*Militia Turret*) — Stationary armored defensive emplacement.
  * `en_bounty_rig` (*Hunter Interceptor*) — Fast armored bounty-hunter rig that hunts the Supply Truck's lane.
* **Lore & Voice:** Pragmatic, transactional, wary of raiders and big factions alike; Bounty Hunters are terse and professional.

---

## 4. Asset-Type Production Specifications

All assets live under `public/assets/` and are referenced via relative `./assets/...` paths (`src/ui/assets.ts`).

### 4.1 Combat Sprites (`public/assets/sprites/units/` & `enemies/`)
* **Orientation:** Strict **horizontal combat facing** matching the 3×2 grid:
  * **Player Units (`units/`):** Facing **Right** (slight 3/4 side profile showing front bumper/hull + side insignia).
  * **Enemy Units (`enemies/`):** Facing **Left** (slight 3/4 side profile facing the player caravan).
* **Background & Cutout:** Transparent PNG background. Outer contours have a bold hand-drawn wax-crayon outline with a subtle, crisp paper-edge feel (no floating rectangular paper box, no sloppy stray pixels far from the sprite).
* **Scale & Readability:** Must read clearly at compact battlefield tile scale. Exaggerate primary weapon silhouettes (autocannon barrels, mortar tubes, bullion crates, flamer nozzles, ram spikes).
* **Multi-Tile Bosses:** `en_boss_ash_dreadnought` spans all 3 front lanes (`multi_tile_width: 3`) and should read as a single towering, articulated war-rig with three distinct weapon stations (flamer, siege cannon, mortar deck).

### 4.2 Battlefield & Event Backgrounds (`public/assets/backgrounds/`)
* **Composition:** Full-bleed sketchbook spread on warm cream/ivory paper.
* **Combat Arena Readability (`sector_*`, `boss_*`):** Keep the mid-ground / combat floor relatively open, low-contrast, and dust-smudged so the 3×2 grid sprites, health bars, and targeting arrows pop effortlessly. Put richer landmark detail (canyon walls, Rust-Gate towers, Heliopolis on the horizon) in the upper third.
* **Event & Settlement Illustrations (`evt_*`, `bg_settlement`):** Expressive field-journal vignette illustrations with strong focal storytelling and organic paper-tooth fade or hand-drawn pencil/crayon border framing.

### 4.3 Card Art (`public/assets/cards/`)
* **Composition:** Tight, dynamic sketchbook vignettes capturing the *action* or *equipment* of the card (a firing breech, a billowing smoke canister, gloved hands passing ammo crates, a tank hull-down behind a dune).
* **Faction & Tag Cueing:** Use the owning faction's accent crayon pigments and unmistakable unit silhouettes so players recognize card roles instantly in hand.

### 4.4 Relics & Status Icons (`public/assets/relics/`, `statuses/`)
* **Design:** Bold, iconic wax-crayon / ink-stamp emblems on transparent backgrounds. High figure-ground contrast, minimal fine clutter, immediately legible at 24px–48px.

### 4.5 UI, Tactical Map & Combat VFX Direction
* **Tactical Map (`src/ui/map/`):** Harmonizes with the field-journal aesthetic—warm cream/buff paper, hand-drawn charcoal/sepia contour lines, colored crayon/pastel route trails (`HARDPACK_ROAD`, `SALT_FLATS`, `DEEP_DUNES`, `RAIDER_PASS`), and stamped/sketched node icons.
* **Combat VFX (`CombatVfxOverlay`):** Muzzle blasts, tracers, smoke clouds, shields, and explosions should evoke chalky pastel smudges, energetic crayon hatch marks, and ink-stamped impact rings rather than glossy sci-fi particles.
* **UI Reference Folder:** [`docs/references/ui/`](./references/ui/)

---

## 5. Asset & Lore Generation Protocol

Whenever generating **any** new visual asset or writing **any** new lore, flavor text, card description, or event narrative:

### 5.1 Pre-Generation Checklist
1. **Read the relevant Faction & Sector sections** in this document.
2. **Inspect any linked reference images** in `docs/references/` (respecting `[STYLE]`, `[PALETTE]`, `[SILHOUETTE]`, and `[LAYOUT / VIBE ONLY]` tags).
3. **Verify canonical IDs and stats** against `docs/core_game_mechanics.md`, `docs/faction_specification_the_league.md`, `docs/map_architecture_encounter_catalog.md`, and `src/data/*.json`.
4. **Apply the Master Style Prefix & Negative Constraints** below for all image generation.

### 5.2 Reusable Image Generation Style Tokens

> **Master Style Prefix (Adapt per Asset Type):**  
> *"Hand-drawn wax-crayon and oil-pastel illustration from a gritty desert dieselpunk field artist's war journal, drawn on toothy warm cream/ivory sketchbook paper. Bold, expressive hand-drawn warm-charcoal wax-crayon outlines with natural pressure variation and subtle broken wax tooth; rich, layered, thumb-smudged oil-pastel shading with visible directional strokes and paper grain peeking through. Grounded, tactile, handcrafted warmth—not glossy or digital."*

> **Sprite-Specific Addendum:**  
> *"Isolated full-body/full-vehicle side-3/4 profile facing [RIGHT for Player / LEFT for Enemy], crisp hand-drawn wax-crayon perimeter on a clean transparent/solid-white cutout background with grounded contact shadow only, clear readable tactical silhouette."*

> **Negative Constraints (Always Enforce):**  
> *"No 3D render, no photorealism, no smooth digital airbrush gradients, no clean vector art, no anime/cel-shading, no neon or sci-fi glow, no glossy metallic reflections, no blocky voxel/pixel-art geometry, no text or watermarks."*

---

## 6. Asset Revision & Reference Log

Tracks progress migrating legacy assets in `public/assets/` to the wax-crayon / oil-pastel sketchbook standard and cataloging creator uploads.

| Area | Reference Status | Asset Migration Status | Notes |
| :--- | :--- | :--- | :--- |
| **World & Medium** | Awaiting uploads (`docs/references/world/`) | Legacy | Master medium & tone locked in Section 1. |
| **Heliopolis (City)** | Awaiting voxel mock-up (`docs/references/heliopolis/`) | Legacy | Voxel mock-up will be used strictly for `[LAYOUT / VIBE ONLY]`. |
| **The League** | Awaiting uploads (`docs/references/factions/league/`) | Legacy | Baseline carried from Doc 2; ready for visual overhaul. |
| **Dune Raiders / Nomads** | Awaiting uploads (`docs/references/factions/raiders/`) | Legacy | Palette, dress, and silhouettes to be defined with uploads. |
| **Oil Cultists** | Awaiting uploads (`docs/references/factions/oil_cultists/`) | Legacy | Palette, masks, and shrine/flamer visuals to be defined. |
| **Imperial Logistics / Heliopolis** | Awaiting uploads (`docs/references/factions/heliopolis/`) | Legacy | Distinct imperial visual language to be defined. |
| **Settlements, Militia & Bounty** | Awaiting uploads (`docs/references/factions/settlements/`) | Legacy | Town & bounty-hunter visuals to be defined. |
| **UI & Map Chrome** | Awaiting uploads (`docs/references/ui/`) | Legacy | Align map/HUD chrome with cream sketchbook aesthetic. |
