import React, { useCallback, useEffect, useState } from 'react';
import { CharacterId, QualityPreset } from './game/gameData';
import { LobbyView } from './components/LobbyView';
import { MatchView } from './components/MatchView';
import { networkClient } from './game/networkClient';
import { detectDeviceMemoryProfile } from './game/webglUtils';

type AppScreen = 'lobby' | 'match';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [matchKey, setMatchKey] = useState(0);
  const [selectedCharacterId, setSelectedCharacterId] = useState<CharacterId>('rocky');
  const [selectedPoiId, setSelectedPoiId] = useState<string>('kantajew');
  const [quality, setQuality] = useState<QualityPreset>(() => detectDeviceMemoryProfile().recommendedQuality);
  const [forceMobileHud, setForceMobileHud] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
    const smallTouch =
      ('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.innerWidth <= 1024;
    return coarse || noHover || smallTouch;
  });

  const handleStartMatch = useCallback(() => {
    setMatchKey((k) => k + 1);
    setScreen('match');
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const coverUrl = `${window.location.origin}/og-cover.png`;

    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = canonicalUrl;

    const upsertMeta = (attr: 'property' | 'name', key: string, content: string) => {
      let tag = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attr, key);
        document.head.appendChild(tag);
      }
      tag.content = content;
    };
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', coverUrl);
    upsertMeta('name', 'twitter:image', coverUrl);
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
