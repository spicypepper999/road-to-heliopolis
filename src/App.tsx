import { useEffect, useState } from 'react';
import { soundManager } from './audio/soundManager';
import { ENCOUNTER_BY_ID } from './data';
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

  useEffect(() => {
    if (phase === 'COMBAT_STATE' && combat) {
      const encounter = ENCOUNTER_BY_ID.get(combat.encounter_id);
      soundManager.setMusicStem(
        encounter?.node_type === 'NODE_BOSS' ? 'boss' : 'combat',
      );
    } else {
      soundManager.setMusicStem('map');
    }
  }, [phase, combat]);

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
