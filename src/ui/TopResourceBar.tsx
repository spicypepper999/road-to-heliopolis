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
import { useMobileLayout } from './useMobileLayout';

interface TopResourceBarProps {
  onOpenInspector: (tab: InspectorTab) => void;
}

type ResourceInfoKey = 'fuel' | 'supplies' | 'ammo' | 'scrap' | 'cargo' | 'bounty';

const RESOURCE_INFO: Record<ResourceInfoKey, { title: string; body: string }> = {
  fuel: {
    title: 'Fuel',
    body: 'Consumed by vehicles when traveling and moving in combat. At 0 Fuel: Vehicles cannot move, Escape Track stalls, and travel deals 2 Health damage per Vehicle.',
  },
  supplies: {
    title: 'Supplies',
    body: 'Consumed by infantry/crew when traveling. At 0 Supplies: travel deals 2 Health damage per Infantry/Crew and combat starts with 2 Exhaustion cards.',
  },
  ammo: {
    title: 'Ammo',
    body: 'Required to fire heavy ordnance, cannons, and artillery cards.',
  },
  scrap: {
    title: 'Scrap',
    body: 'Wasteland currency used at Settlements to buy fuel, supplies, ammo, repairs, cards, unit mods, and recruits.',
  },
  cargo: {
    title: 'Cargo Crates',
    body: 'Carried by your Supply Truck. Reaching 0 Cargo causes INSTANT DEFEAT! Dropping below 50% Health (25% with Reinforced Bed) destroys 1 Cargo.',
  },
  bounty: {
    title: 'Bounty',
    body: 'Increases ambush chance on Unknown/Raider routes. At 2+ Bounty, Settlement merchants lock trading.',
  },
};

export function TopResourceBar({ onOpenInspector }: TopResourceBarProps) {
  const run = useGameStore((s) => s.run);
  const combat = useGameStore((s) => s.combat);
  const sectorMap = useGameStore((s) => s.sectorMap);
  const statusBanner = useGameStore((s) => s.statusBanner);
  const resetRun = useGameStore((s) => s.resetRun);
  const [seedInput, setSeedInput] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeResourceInfo, setActiveResourceInfo] =
    useState<ResourceInfoKey | null>(null);
  const { isMobile, isMobilePortrait } = useMobileLayout();

  const handleStartNewRun = () => {
    resetRun(parseRunSeed(seedInput));
    setMobileMenuOpen(false);
  };

  const activeResources =
    run.phase === 'COMBAT_STATE' && combat ? combat.resources : run.resources;
  const { scrap, fuel, supplies, ammo, cargo, max_cargo, bounty } =
    activeResources;

  const activeUnits =
    run.phase === 'COMBAT_STATE' && combat ? combat.player_units : run.roster;
  const aliveUnitCount = activeUnits.filter((u) => u.current_hull > 0).length;

  const toggleResourceInfo = (key: ResourceInfoKey) => {
    setMobileMenuOpen(false);
    setActiveResourceInfo((prev) => (prev === key ? null : key));
  };

  if (isMobile) {
    const info = activeResourceInfo ? RESOURCE_INFO[activeResourceInfo] : null;
    return (
      <header className="safe-area-top relative sticky top-0 z-[60] shrink-0 border-b border-[#6e573b] bg-gradient-to-b from-[#2f2822] via-[#1f1b18] to-[#161311] shadow-[0_4px_12px_rgba(0,0,0,0.65)]">
        <div
          className={`flex items-center justify-between gap-1 px-2 py-1 ${
            isMobilePortrait ? 'flex-wrap' : 'flex-nowrap'
          }`}
        >
          {/* Left: Compact Crest + Sector */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="faction-badge"
              onClick={() => onOpenInspector('FACTION')}
              aria-label="Inspect Faction"
              className="flex h-7 items-center gap-1 rounded border border-[#a97b36] bg-stone-900/95 px-1.5 font-mono text-[10px] font-extrabold text-amber-200 active:scale-95"
            >
              <RelicCompassIcon className="h-3.5 w-3.5 shrink-0" />
              <span>S{run.sector}</span>
            </button>
          </div>

          {/* Center: Compact 6-Resource Readout (full second row on narrow portrait so nothing clips) */}
          <div
            className={`rth-touch-scroll flex items-center gap-1 font-mono text-[11px] ${
              isMobilePortrait
                ? 'order-3 w-full justify-between pt-0.5'
                : 'min-w-0 flex-1 overflow-x-auto'
            }`}
            aria-label="Caravan Resources"
          >
            <button
              type="button"
              onClick={() => toggleResourceInfo('fuel')}
              className={`flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 ${
                fuel === 0
                  ? 'border-red-500 bg-red-950/85 text-red-200 animate-pulse'
                  : 'border-[#5c4c39] bg-stone-950/90 text-amber-100'
              }`}
            >
              <FuelIcon className="h-3.5 w-3.5 shrink-0" />
              <strong>{fuel}</strong>
            </button>

            <button
              type="button"
              onClick={() => toggleResourceInfo('supplies')}
              className={`flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 ${
                supplies === 0
                  ? 'border-red-500 bg-red-950/85 text-red-200 animate-pulse'
                  : 'border-[#5c4c39] bg-stone-950/90 text-emerald-200'
              }`}
            >
              <SuppliesIcon className="h-3.5 w-3.5 shrink-0" />
              <strong>{supplies}</strong>
            </button>

            <button
              type="button"
              onClick={() => toggleResourceInfo('ammo')}
              className="flex shrink-0 items-center gap-1 rounded border border-[#5c4c39] bg-stone-950/90 px-1.5 py-0.5 text-amber-200"
            >
              <AmmoIcon className="h-3.5 w-3.5 shrink-0" />
              <strong>{ammo}</strong>
            </button>

            <button
              type="button"
              onClick={() => toggleResourceInfo('scrap')}
              className="flex shrink-0 items-center gap-1 rounded border border-[#5c4c39] bg-stone-950/90 px-1.5 py-0.5 text-stone-200"
            >
              <ScrapIcon className="h-3.5 w-3.5 shrink-0" />
              <strong>{scrap}</strong>
            </button>

            <button
              type="button"
              onClick={() => toggleResourceInfo('cargo')}
              className={`flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 ${
                cargo <= 1
                  ? 'border-red-500 bg-red-950/85 text-red-200 animate-pulse'
                  : 'border-[#a97b36]/80 bg-amber-950/55 text-amber-200'
              }`}
            >
              <CargoIcon className="h-3.5 w-3.5 shrink-0" />
              <strong>
                {cargo}/{max_cargo}
              </strong>
            </button>

            <button
              type="button"
              onClick={() => toggleResourceInfo('bounty')}
              className={`flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 ${
                bounty >= 2
                  ? 'border-red-500 bg-red-950/85 text-red-200'
                  : 'border-[#5c4c39] bg-stone-950/90 text-rose-200'
              }`}
            >
              <BountyIcon className="h-3.5 w-3.5 shrink-0" />
              <strong>{bounty}/3</strong>
            </button>
          </div>

          {/* Right: Compact Drawers + Settings Menu */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="open-units-btn"
              onClick={() => onOpenInspector('UNITS')}
              className="plate-brass rounded px-1.5 py-1 font-mono text-[10px] font-bold text-amber-100 active:scale-95"
            >
              U:{aliveUnitCount}/6
            </button>
            <button
              type="button"
              data-testid="open-deck-btn"
              onClick={() => onOpenInspector('DECK')}
              className="plate-brass flex items-center gap-0.5 rounded px-1.5 py-1 font-mono text-[10px] font-bold text-amber-100 active:scale-95"
            >
              <DeckStackIcon className="h-3 w-3" />
              <span>{run.deck.length}</span>
            </button>
            <button
              type="button"
              data-testid="open-relics-btn"
              onClick={() => onOpenInspector('RELICS')}
              className="plate-brass flex items-center gap-0.5 rounded px-1.5 py-1 font-mono text-[10px] font-bold text-amber-100 active:scale-95"
            >
              <RelicCompassIcon className="h-3 w-3" />
              <span>{run.relics.length}</span>
            </button>
            <button
              type="button"
              data-testid="mobile-settings-btn"
              aria-label="Settings and New Run"
              onClick={() => {
                setActiveResourceInfo(null);
                setMobileMenuOpen((v) => !v);
              }}
              className={`rounded border px-2 py-1 font-mono text-[11px] font-bold ${
                mobileMenuOpen
                  ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                  : 'border-stone-600 bg-stone-900 text-stone-200'
              }`}
            >
              ⚙
            </button>
          </div>
        </div>

        {/* Tappable Resource Info Popover */}
        {info && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setActiveResourceInfo(null)}
              className="fixed inset-0 z-[65]"
            />
            <div
              data-testid="mobile-resource-popover"
              className="absolute left-1/2 top-full z-[70] mt-1 w-[min(320px,92vw)] -translate-x-1/2 rounded-md border border-amber-500/80 bg-stone-950/98 p-2.5 text-xs text-stone-200 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-1">
                <strong className="font-mono text-amber-300">{info.title}</strong>
                <button
                  type="button"
                  onClick={() => setActiveResourceInfo(null)}
                  className="px-1 text-stone-400"
                >
                  ✕
                </button>
              </div>
              <p className="mt-1 leading-snug text-stone-300">{info.body}</p>
            </div>
          </>
        )}

        {/* Mobile Settings / Audio / FX / New Run Popover */}
        {mobileMenuOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 z-[65] bg-black/40"
            />
            <div
              data-testid="mobile-settings-menu"
              className="absolute right-2 top-full z-[70] mt-1 w-[min(290px,92vw)] rounded-lg border border-amber-700/80 bg-stone-950/98 p-3 shadow-2xl space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-stone-800 pb-1.5">
                <div>
                  <div className="stencil-heading text-xs font-extrabold text-amber-300">
                    Road to Heliopolis
                  </div>
                  <div className="font-mono text-[10px] text-stone-400">
                    Sector {run.sector}: {sectorMap.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded border border-stone-700 px-1.5 py-0.5 font-mono text-[10px] text-stone-300"
                >
                  ✕
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-stone-300">
                  Graphics &amp; Audio
                </span>
                <div className="flex items-center gap-1.5">
                  <GraphicsControls />
                  <AudioControls />
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleStartNewRun();
                }}
                className="flex items-center gap-1.5 border-t border-stone-800 pt-2"
              >
                <input
                  type="text"
                  data-testid="custom-seed-input"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                  placeholder="Random seed"
                  aria-label="Custom run seed (leave blank for random)"
                  className="min-w-0 flex-1 rounded border border-stone-700 bg-stone-900 px-2 py-1 font-mono text-xs text-amber-100 placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="new-run-btn"
                  className="shrink-0 rounded border border-amber-600 bg-amber-950/60 px-2.5 py-1 font-mono text-xs font-bold text-amber-200"
                >
                  New Run
                </button>
              </form>
            </div>
          </>
        )}

        {statusBanner && (
          <div className="pointer-events-none absolute inset-x-0 top-full z-[55] flex justify-center px-2 pt-0.5">
            <div className="max-w-[92vw] truncate rounded border border-amber-700/75 bg-stone-950/92 px-2.5 py-0.5 font-mono text-[10px] text-amber-200 shadow-lg">
              {statusBanner}
            </div>
          </div>
        )}
      </header>
    );
  }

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
