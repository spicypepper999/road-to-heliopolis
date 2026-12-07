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
import { useMobileLayout } from './ui/useMobileLayout';

export function App() {
  const phase = useGameStore((s) => s.run.phase);
  const combat = useGameStore((s) => s.combat);
  const selectedCardInstanceId = useGameStore((s) => s.selectedCardInstanceId);
  const selectCard = useGameStore((s) => s.selectCard);
  const graphicsMode = useGraphicsMode();
  const mobile = useMobileLayout();
  const [inspectorTab, setInspectorTab] = useState<InspectorTab | null>(null);

  useEffect(() => {
    if (phase !== 'COMBAT_STATE') {
      soundManager.playMusic('map');
    }
  }, [phase]);

  // Unlock mobile audio on first touch & pause cleanly when backgrounded
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleUnlock = () => {
      soundManager.unlock();
    };
    const handleVisibility = () => {
      soundManager.setBackgroundPaused(document.hidden);
    };
    window.addEventListener('pointerdown', handleUnlock, {
      once: true,
      passive: true,
    });
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Support Android hardware Back button dismissal via custom event
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleBack = (evt: Event) => {
      if (inspectorTab !== null) {
        evt.preventDefault();
        setInspectorTab(null);
        return;
      }
      if (selectedCardInstanceId !== null) {
        evt.preventDefault();
        selectCard(null);
      }
    };
    window.addEventListener('rth:back-button', handleBack);
    return () => window.removeEventListener('rth:back-button', handleBack);
  }, [inspectorTab, selectedCardInstanceId, selectCard]);

  const isCombat = phase === 'COMBAT_STATE' && combat !== null;

  return (
    <MotionConfig
      reducedMotion={graphicsMode === 'performance' ? 'always' : 'user'}
    >
      <div
        className={
          isCombat || mobile.isMobile
            ? 'flex h-dvh flex-col overflow-hidden bg-stone-950 text-stone-100 safe-area-x'
            : 'min-h-dvh bg-stone-950 text-stone-100 safe-area-x'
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
