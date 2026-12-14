import React, { useCallback, useEffect, useState } from 'react';
import { CharacterId, QualityPreset } from './game/gameData';
import { LobbyView } from './components/LobbyView';
import { MatchView } from './components/MatchView';
import { networkClient } from './game/networkClient';

type AppScreen = 'lobby' | 'match';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [matchKey, setMatchKey] = useState(0);
  const [selectedCharacterId, setSelectedCharacterId] = useState<CharacterId>('rocky');
  const [selectedPoiId, setSelectedPoiId] = useState<string>('kantajew');
  const [quality, setQuality] = useState<QualityPreset>(1);
  const [forceMobileHud, setForceMobileHud] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  });

  const handleStartMatch = useCallback(() => {
    setMatchKey((k) => k + 1);
    setScreen('match');
  }, []);

  useEffect(() => {
    const unsubStart = networkClient.onMatchStart((_seed, dropPoi) => {
      if (dropPoi) setSelectedPoiId(dropPoi);
      handleStartMatch();
    });
    return () => {
      unsubStart();
      networkClient.leaveRoom();
    };
  }, [handleStartMatch]);

  const handleReturnLobby = useCallback(() => {
    if (networkClient.snapshot.inRoom) {
      // Keep Duo/Squad teammates grouped together in the same room!
      networkClient.returnToRoomLobby();
    }
    setScreen('lobby');
  }, []);

  const handlePlayAgain = useCallback(() => {
    if (networkClient.snapshot.inRoom) {
      if (networkClient.isHost()) {
        networkClient.requestStartOnlineMatch(selectedPoiId);
      } else {
        networkClient.returnToRoomLobby();
        setScreen('lobby');
      }
      return;
    }
    handleStartMatch();
  }, [handleStartMatch, selectedPoiId]);

  const handleCycleQuality = () => {
    setQuality((q) => ((q + 1) % 3) as QualityPreset);
  };

  if (screen === 'match') {
    return (
      <MatchView
        key={matchKey}
        characterId={selectedCharacterId}
        dropPoiId={selectedPoiId}
        quality={quality}
        mobileControlsEnabled={forceMobileHud}
        onToggleTouchHud={() => setForceMobileHud((v) => !v)}
        onReturnLobby={handleReturnLobby}
        onPlayAgain={handlePlayAgain}
      />
    );
  }

  return (
    <LobbyView
      selectedCharacterId={selectedCharacterId}
      selectedPoiId={selectedPoiId}
      quality={quality}
      forceMobileHud={forceMobileHud}
      onSelectCharacter={setSelectedCharacterId}
      onSelectPoi={setSelectedPoiId}
      onCycleQuality={handleCycleQuality}
      onToggleTouchHud={() => setForceMobileHud((v) => !v)}
      onStartMatch={handleStartMatch}
    />
  );
};

export default App;
