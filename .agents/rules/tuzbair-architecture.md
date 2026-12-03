---
trigger: always_on
description: Architecture, data-driven constraints, and verification rules for the Tuzbair roguelike repository.
---

# Tuzbair Caravan — Repository Rules

## 1. Design Source of Truth
- The authoritative game specification lives in:
  - @docs/core_game_mechanics.md
  - @docs/faction_specification_the_league.md
  - @docs/map_architecture_encounter_catalog.md
- Match all entity IDs, status IDs, resource names, and numeric stats verbatim from `/docs`.
- Do not invent undocumented mechanics, alter balance numbers, or rename IDs. If a rule is ambiguous or contradictory, ask before modifying logic.

## 2. Tech Stack & Directory Boundaries
- **Stack:** TypeScript (`strict: true`), Vite, React, Zustand, Tailwind CSS, Vitest, and an isolated Electron wrapper.
- **Strict Layer Isolation:**
  - `/src/types/` — Shared TypeScript interfaces and literal union types. No runtime logic.
  - `/src/data/` — Data-driven JSON definitions (`factions.json`, `units.json`, `cards.json`, `enemies.json`, `encounters.json`, `events.json`, `relics.json`, `mods.json`). Never hardcode unit stats, card tables, or encounter rosters inside engine or UI files.
  - `/src/engine/` — Pure, headless TypeScript simulation (`combat/`, `map/`, `economy/`). **Forbidden imports:** React, DOM APIs, Zustand, Electron, or `window`/`localStorage`.
  - `/src/store/` — Zustand store connecting `/src/engine/` state transitions to `/src/ui/`.
  - `/src/ui/` — React + Tailwind presentation components only. Do not compute damage, armor mitigation, cover blocking, or travel upkeep inside React components.
  - `/electron/` — Standalone desktop wrapper (`main.ts`, `preload.ts`). **Forbidden:** Never import anything from `/electron` or Node/Electron APIs inside `/src`. The `/src` app must run identically in a standard browser via `npm run dev`.

## 3. Determinism & Core Game Invariants
- **Seeded RNG Only:** Never call `Math.random()` in `/src/engine/`. Accept an explicit seeded PRNG instance or seed parameter for map generation, deck shuffling, enemy intent rolls, and event outcomes.
- **Immutable State Transitions:** Engine functions must return new state snapshots (or operate on cloned state) so Zustand updates remain predictable and testable.
- **3x2 Grid Coordinates:** Always represent tiles as `(side, lane, row)` where `lane` is `0 | 1 | 2` (Left, Center, Right) and `row` is `0 | 1` (Front, Rear).
- **Damage Pipeline Order:** Always resolve incoming damage in the exact sequence defined in `docs/core_game_mechanics.md`:
  1. Base Damage
  2. Attacker Modifiers (flat bonuses such as `PASSIVE_MASSED_FIRE`, then `SUPPRESSED` x0.5 floor)
  3. Defender Modifiers (`MARKED` x1.5 floor)
  4. Armor Mitigation (`max(0, armor - armor_pierce)`)
  5. Shield Absorption
  6. Hull Damage
  7. Supply Truck Cargo Integrity Check (first drop below 50% max hull destroys 1 Cargo; 0 hull destroys all assigned Cargo)
- **Dead Unit Rule:** At combat start, upon unit death in combat, and after map/event unit death, delete all cards whose `unit_id` or `unit_tag` has zero surviving friendly units (preserving `UNIVERSAL` and `STATUS` cards).
- **Zero-Resource Penalties:** Enforce `fuel == 0` (no `VEHICLE` movement, no Escape Track progress, +2 Hull damage per `VEHICLE` on travel) and `supplies == 0` (+2 Hull damage per `INFANTRY`/`CREW` on travel, shuffle 2 `EXHAUSTION` cards at combat start).

## 4. Coding Conventions
- Avoid `any` and non-null assertions (`!`). Use discriminated unions for card effects, targeting modes, and enemy intents.
- Keep faction-specific mechanics (`PASSIVE_MASSED_FIRE`, `PASSIVE_RIGID_DOCTRINE`) registered via modular hook/passive IDs rather than hardcoded `if (faction === 'league')` branches scattered across the engine, so future factions (Nomads, Oil Cultists, Imperial Logistics Corps) can be added cleanly.

## 5. Testing & Verification Gates
- Every new engine mechanic, status effect, passive, or event resolver must include Vitest unit tests in a co-located `__tests__/` directory.
- Whenever `/src/data/*.json` files are added or edited, ensure `dataIntegrity.test.ts` validates every cross-referenced ID.
- Before marking any task complete:
  1. Run `npm test` — all Vitest suites must pass.
  2. Run `npm run build` — TypeScript compilation and Vite bundling must succeed with zero errors.
  3. For UI tasks, verify the live build via `npm run dev` in the built-in browser with zero console or runtime errors.

## 6. Git & GitHub Workflow
- After completing and verifying any task (passing `npm test`, `npm run build`, and live browser checks when applicable), **always** stage, commit, and push all changes to GitHub (`origin/main` at `https://github.com/spicypepper999/road-to-heliopolis.git`).
- Any git commit made in any conversation in this repository must also be pushed to GitHub (`git push`) before concluding the task.
- Report the resulting commit hash and push confirmation in the final response.
