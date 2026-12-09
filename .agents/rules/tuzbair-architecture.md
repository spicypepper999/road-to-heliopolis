---
trigger: always_on
description: Architecture, data-driven constraints, and verification rules for the Tuzbair roguelike repository.
---

# Road to Heliopolis (Tuzbair Caravan) — Repository Rules

## 1. Design Source of Truth
- The authoritative game specification lives in:
  - @docs/core_game_mechanics.md
  - @docs/faction_specification_the_league.md
  - @docs/map_architecture_encounter_catalog.md
  - @docs/visual_design_document.md
- Match all entity IDs, status IDs, resource names, and numeric stats verbatim from `/docs`.
- Do not invent undocumented mechanics, alter balance numbers, or rename IDs. If a rule is ambiguous or contradictory, ask before modifying logic.
- **Visual Assets & Lore Authority:** Whenever generating or updating any visual asset (sprites, backgrounds, card art, relics, status icons, VFX, UI chrome) or writing world/faction lore, **always** consult `@docs/visual_design_document.md` and the reference archive in `/docs/references/` first. Enforce the hand-drawn wax-crayon / oil-pastel sketchbook aesthetic defined there rather than copying legacy assets in `/public/assets/`.

## 2. Tech Stack & Directory Boundaries
- **Stack:** TypeScript 5.8 (`strict: true`, `noUncheckedIndexedAccess: true`), Vite 6 (`base: './'`, dev server on port `5173`), React 19, Zustand 5, Tailwind CSS 4 (`@tailwindcss/vite`), Framer Motion 14, Howler.js + Web Audio API, Vitest 3 (`environment: 'node'`), and an isolated Electron 35 + `electron-builder` desktop wrapper.
- **Strict Layer Isolation:**
  - `/src/types/` — Shared TypeScript interfaces and literal union types. No runtime logic.
  - `/src/data/` — Data-driven JSON definitions (`factions.json`, `units.json`, `cards.json`, `enemies.json`, `encounters.json`, `events.json`, `relics.json`, `mods.json`) and lookup maps (`index.ts`). Never hardcode unit stats, card tables, or encounter rosters inside engine or UI files.
  - `/src/engine/` — Pure, headless TypeScript simulation (`combat/`, `map/`, `economy/`). **Forbidden imports:** React, DOM APIs, Zustand, Electron, `/src/audio/`, or `window`/`localStorage`.
  - `/src/audio/` — Howler.js / Web Audio sound and music manager (`soundManager.ts`) with `localStorage` settings persistence. Consumes `CombatEvent` types from `/src/engine/combat/` and is invoked only by UI/playback.
  - `/src/store/` — Zustand store (`useGameStore.ts`) connecting `/src/engine/` state transitions to `/src/ui/`.
  - `/src/ui/` — React + Tailwind + Framer Motion presentation components only, including `/src/ui/playback/` (`useCombatPlayback.ts` for event-driven VFX/audio sequencing), `/src/ui/map/`, `/src/ui/icons/`, `assets.ts`, and `graphicsSettings.ts` (Standard / Performance FX mode). Do not compute damage, armor mitigation, cover blocking, or travel upkeep inside React components.
  - `/public/assets/` — Static visual assets (`backgrounds/`, `cards/`, `sprites/units/`, `sprites/enemies/`) referenced via relative `./assets/...` paths (`src/ui/assets.ts`) for Vite + Electron `base: './'` compatibility.
  - `/scripts/playtest/` — Headless Act 1 playtest & invariant-verification toolkit (`run.mjs` bundling via `esbuild` for `batch`, `cli`, and `analyze` modes) that exercises `/src/engine/` directly without React or DOM.
  - `/electron/` — Standalone desktop wrapper (`main.ts`, `preload.ts`, compiled via `tsconfig.electron.json` to `dist-electron/`). **Forbidden:** Never import anything from `/electron` or Node/Electron APIs inside `/src`. The `/src` app must run identically in a standard browser via `npm run dev`.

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
- Avoid `any` and non-null assertions (`!`); respect `noUncheckedIndexedAccess: true` and use discriminated unions for card effects, targeting modes, and enemy intents.
- Keep faction-specific mechanics (`PASSIVE_MASSED_FIRE`, `PASSIVE_RIGID_DOCTRINE`) registered via modular hook/passive IDs rather than hardcoded `if (faction === 'league')` branches scattered across the engine, so future factions (Nomads, Oil Cultists, Imperial Logistics Corps) can be added cleanly.
- Keep UI feedback event-driven: `/src/engine/combat/` emits structured `CombatEvent` streams, and `/src/ui/playback/` + `/src/audio/` consume them rather than coupling VFX, timing, or audio into the engine.

## 5. Testing & Verification Gates
- Every new engine mechanic, status effect, passive, or event resolver must include Vitest unit tests in a co-located `__tests__/` directory (`src/engine/*/__tests__/`, `src/data/__tests__/`, `src/audio/__tests__/`, `src/ui/__tests__/`).
- Whenever `/src/data/*.json` files are added or edited, ensure `dataIntegrity.test.ts` validates every cross-referenced ID.
- Before marking any task complete:
  1. Run `npm test` — all Vitest suites must pass.
  2. Run `npm run build` — TypeScript compilation and Vite bundling must succeed with zero errors.
  3. Run `npm run build:electron` whenever `/electron/` files are modified.
  4. For UI tasks, verify the live build via `npm run dev` (`http://localhost:5173`) in the built-in browser with zero console or runtime errors.
  5. For major engine or balance changes, consider running the headless playtest batch check (`node scripts/playtest/run.mjs batch`).

## 6. Git & GitHub Workflow
- After completing and verifying any task (passing `npm test`, `npm run build`, and live browser checks when applicable), **always** stage, commit, and push all changes to GitHub (`origin/main` at `https://github.com/spicypepper999/road-to-heliopolis.git`).
- Any git commit made in any conversation in this repository must also be pushed to GitHub (`git push`) before concluding the task.
- Report the resulting commit hash and push confirmation in the final response.
