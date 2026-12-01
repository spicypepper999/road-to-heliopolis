import { useState } from 'react';
import { useGameStore } from './store/useGameStore';
import { BivouacModal } from './ui/BivouacModal';
import { CaravanDrawer, type InspectorTab } from './ui/CaravanDrawer';
import { CombatScreen } from './ui/CombatScreen';
import { EventModal } from './ui/EventModal';
import { MapScreen } from './ui/MapScreen';
import { RewardsModal } from './ui/RewardsModal';
import { RunSummaryModal } from './ui/RunSummaryModal';
import { SettlementModal } from './ui/SettlementModal';
import { TopResourceBar } from './ui/TopResourceBar';

export function App() {
  const phase = useGameStore((s) => s.run.phase);
  const combat = useGameStore((s) => s.combat);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab | null>(null);

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      <TopResourceBar onOpenInspector={(tab) => setInspectorTab(tab)} />
      {phase === 'COMBAT_STATE' && combat ? <CombatScreen /> : <MapScreen />}
      <SettlementModal />
      <EventModal />
      <BivouacModal />
      <RewardsModal />
      <RunSummaryModal />
      <CaravanDrawer
        activeTab={inspectorTab}
        onChangeTab={(tab) => setInspectorTab(tab)}
        onClose={() => setInspectorTab(null)}
      />
    </div>
  );
}
