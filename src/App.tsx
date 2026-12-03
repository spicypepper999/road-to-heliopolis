import { MotionConfig } from 'framer-motion';
import { useEffect, useState } from 'react';
import { soundManager } from './audio/soundManager';
import { useGameStore } from './store/useGameStore';
import { BivouacModal } from './ui/BivouacModal';
import { CaravanDrawer, type InspectorTab } from './ui/CaravanDrawer';
import { CombatScreen } from './ui/CombatScreen';
import { EventModal } from './ui/EventModal';
import { useGraphicsMode } from './ui/graphicsSettings';
import { MapScreen } from './ui/MapScreen';
import { RewardsModal } from './ui/RewardsModal';
import { RunSummaryModal } from './ui/RunSummaryModal';
import { SettlementModal } from './ui/SettlementModal';
import { TopResourceBar } from './ui/TopResourceBar';

export function App() {
  const phase = useGameStore((s) => s.run.phase);
  const combat = useGameStore((s) => s.combat);
  const graphicsMode = useGraphicsMode();
  const [inspectorTab, setInspectorTab] = useState<InspectorTab | null>(null);

  useEffect(() => {
    if (phase !== 'COMBAT_STATE') {
      soundManager.playMusic('map');
    }
  }, [phase]);

  const isCombat = phase === 'COMBAT_STATE' && combat !== null;

  return (
    <MotionConfig
      reducedMotion={graphicsMode === 'performance' ? 'always' : 'user'}
    >
      <div
        className={
          isCombat
            ? 'flex h-screen flex-col overflow-hidden bg-stone-950 text-stone-100'
            : 'min-h-screen bg-stone-950 text-stone-100'
        }
      >
        <TopResourceBar onOpenInspector={(tab) => setInspectorTab(tab)} />
        {isCombat ? <CombatScreen /> : <MapScreen />}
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
    </MotionConfig>
  );
}
