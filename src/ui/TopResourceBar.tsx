import { useState } from 'react';
import { RELIC_BY_ID } from '../data';
import { parseRunSeed, useGameStore } from '../store/useGameStore';
import { AudioControls } from './AudioControls';
import { GraphicsControls } from './GraphicsControls';
import type { InspectorTab } from './CaravanDrawer';
import { FactionBadge } from './FactionBadge';
import {
  AmmoIcon,
  BountyIcon,
  CargoIcon,
  DeckStackIcon,
  FuelIcon,
  RelicCompassIcon,
  RelicIcon,
  ScrapIcon,
  SuppliesIcon,
} from './icons/DieselIcons';

interface TopResourceBarProps {
  onOpenInspector: (tab: InspectorTab) => void;
}

export function TopResourceBar({ onOpenInspector }: TopResourceBarProps) {
  const run = useGameStore((s) => s.run);
  const combat = useGameStore((s) => s.combat);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const statusBanner = useGameStore((s) => s.statusBanner);
  const resetRun = useGameStore((s) => s.resetRun);
  const [seedInput, setSeedInput] = useState('');

  const handleStartNewRun = () => {
    resetRun(parseRunSeed(seedInput));
  };

  const activeResources =
    run.phase === 'COMBAT_STATE' && combat ? combat.resources : run.resources;
  const { scrap, fuel, supplies, ammo, cargo, max_cargo, bounty } =
    activeResources;

  const activeUnits =
    run.phase === 'COMBAT_STATE' && combat ? combat.player_units : run.roster;
  const aliveUnitCount = activeUnits.filter((u) => u.current_hull > 0).length;

  return (
    <header className="sticky top-0 z-[60] border-b-2 border-[#6e573b] bg-gradient-to-b from-[#2f2822] via-[#1f1b18] to-[#161311] shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
      <div className="mx-auto flex max-w-[2200px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
        {/* Left: Title & Faction Crest */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded border border-[#a97b36] bg-stone-900 shadow-inner">
              <RelicCompassIcon className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <h1 className="stencil-heading text-xs sm:text-sm font-extrabold text-amber-300">
                Road to Heliopolis
              </h1>
              <p className="font-mono text-[10px] text-stone-400">
                Sector {run.sector}: {sectorMap.name}
              </p>
            </div>
          </div>
          <FactionBadge onOpenFactionTab={() => onOpenInspector('FACTION')} />
        </div>

        {/* Center: Riveted Caravan Resource Readout */}
        <div
          className="flex flex-wrap items-center gap-1.5 font-mono text-xs"
          aria-label="Caravan Resources"
        >
          <span
            title="Fuel"
            className={`flex items-center gap-1.5 rounded border px-2 py-0.5 shadow-inner ${
              fuel === 0
                ? 'border-red-500 bg-red-950/80 text-red-200 animate-pulse'
                : 'border-[#5c4c39] bg-stone-950/90 text-amber-100'
            }`}
          >
            <FuelIcon className="h-4 w-4 shrink-0" />
            <strong className="text-sm">{fuel}</strong>
          </span>

          <span
            title="Supplies"
            className={`flex items-center gap-1.5 rounded border px-2 py-0.5 shadow-inner ${
              supplies === 0
                ? 'border-red-500 bg-red-950/80 text-red-200 animate-pulse'
                : 'border-[#5c4c39] bg-stone-950/90 text-emerald-200'
            }`}
          >
            <SuppliesIcon className="h-4 w-4 shrink-0" />
            <strong className="text-sm">{supplies}</strong>
          </span>

          <span
            title="Ammo"
            className="flex items-center gap-1.5 rounded border border-[#5c4c39] bg-stone-950/90 px-2 py-0.5 text-amber-200 shadow-inner"
          >
            <AmmoIcon className="h-4 w-4 shrink-0" />
            <strong className="text-sm">{ammo}</strong>
          </span>

          <span
            title="Scrap"
            className="flex items-center gap-1.5 rounded border border-[#5c4c39] bg-stone-950/90 px-2 py-0.5 text-stone-200 shadow-inner"
          >
            <ScrapIcon className="h-4 w-4 shrink-0" />
            <strong className="text-sm">{scrap}</strong>
          </span>

          <span
            title="Cargo Crates — Reaching 0 Cargo causes INSTANT DEFEAT. Protect your Supply Truck!"
            className={`flex items-center gap-1.5 rounded border px-2 py-0.5 shadow-inner cursor-help ${
              cargo <= 1
                ? 'border-red-500 bg-red-950/80 text-red-200 animate-pulse'
                : 'border-[#a97b36]/80 bg-amber-950/50 text-amber-200'
            }`}
          >
            <CargoIcon className="h-4 w-4 shrink-0" />
            <strong className="text-sm">
              {cargo}/{max_cargo}
            </strong>
          </span>

          <span
            title="Bounty"
            className={`flex items-center gap-1.5 rounded border px-2 py-0.5 shadow-inner ${
              bounty >= 2
                ? 'border-red-500 bg-red-950/85 text-red-200'
                : 'border-[#5c4c39] bg-stone-950/90 text-rose-200'
            }`}
          >
            <BountyIcon className="h-4 w-4 shrink-0" />
            <strong className="text-sm">{bounty}/3</strong>
          </span>

          <span className="hidden lg:inline-flex items-center rounded border border-[#8d6833] bg-[#2a2118] px-2.5 py-0.5 font-mono text-xs font-bold text-amber-200 shadow-inner">
            Sector {run.sector} · {run.phase === 'COMBAT_STATE' ? 'COMBAT' : 'ROUTE'}
          </span>
        </div>

        {/* Right: Caravan Drawers, Audio & Reset */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="open-units-btn"
            onClick={() => onOpenInspector('UNITS')}
            className="plate-brass rounded px-2 py-1 text-xs font-semibold text-amber-100 transition hover:brightness-115 cursor-pointer"
          >
            Units ({aliveUnitCount}/6)
          </button>
          <button
            type="button"
            data-testid="open-deck-btn"
            onClick={() => onOpenInspector('DECK')}
            className="plate-brass flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-amber-100 transition hover:brightness-115 cursor-pointer"
          >
            <DeckStackIcon className="h-3.5 w-3.5" />
            <span>{run.deck.length}</span>
          </button>
          <button
            type="button"
            data-testid="open-relics-btn"
            title={
              run.relics
                .map((id) => RELIC_BY_ID.get(id)?.name ?? id)
                .join(', ') || 'No relics'
            }
            onClick={() => onOpenInspector('RELICS')}
            className="plate-brass flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-amber-100 transition hover:brightness-115 cursor-pointer"
          >
            <RelicCompassIcon className="h-3.5 w-3.5" />
            <span>{run.relics.length}</span>
          </button>
          <GraphicsControls />
          <AudioControls />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleStartNewRun();
            }}
            className="flex items-center gap-1"
          >
            <div className="relative flex items-center">
              <input
                type="text"
                data-testid="custom-seed-input"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="Random seed"
                aria-label="Custom run seed (leave blank for random)"
                title="Optional custom seed (number or text). Leave blank for a random seed."
                className={`w-24 sm:w-28 rounded border bg-stone-950/90 py-1 pl-2 font-mono text-xs placeholder:text-stone-500 focus:border-amber-500 focus:outline-none ${
                  seedInput.trim().length > 0
                    ? 'border-amber-600/80 pr-5 text-amber-200'
                    : 'border-stone-700 pr-2 text-stone-200'
                }`}
              />
              {seedInput.length > 0 && (
                <button
                  type="button"
                  data-testid="clear-seed-btn"
                  aria-label="Clear custom seed"
                  title="Clear custom seed (use random)"
                  onClick={() => setSeedInput('')}
                  className="absolute right-1.5 text-[10px] text-stone-400 hover:text-amber-300 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              type="submit"
              data-testid="new-run-btn"
              className="rounded border border-stone-600 bg-stone-900 px-2 py-1 text-xs font-medium text-stone-200 hover:border-amber-500 hover:text-amber-300 cursor-pointer"
            >
              New Run
            </button>
          </form>
        </div>
      </div>

      {/* Compact Brass Relic Strip */}
      {run.relics.length > 0 && (
        <div
          data-testid="relics-bar"
          className="border-t border-stone-800/80 bg-stone-950/85 px-3 py-1 sm:px-5"
        >
          <div className="mx-auto flex max-w-[2200px] flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400/80">
              Relics:
            </span>
            {run.relics.map((relicId) => {
              const relic = RELIC_BY_ID.get(relicId);
              if (!relic) {
                return null;
              }
              return (
                <button
                  key={relic.id}
                  type="button"
                  title={`${relic.name}: ${relic.description}`}
                  onClick={() => onOpenInspector('RELICS')}
                  className="inline-flex items-center gap-1 rounded-full border border-[#8e6d39] bg-gradient-to-b from-[#3b2f21] to-[#221b14] px-2 py-0.5 font-medium text-amber-100 shadow transition hover:border-amber-400 cursor-pointer"
                >
                  <RelicIcon relicId={relic.id} className="h-4 w-4 shrink-0" />
                  <span>{relic.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {statusBanner && (
        <div className="border-t border-amber-800/60 bg-stone-900/95 px-4 py-1 text-center font-mono text-xs text-amber-200">
          {statusBanner}
        </div>
      )}
    </header>
  );
}
