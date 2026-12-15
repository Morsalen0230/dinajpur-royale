import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CHARACTERS, CharacterId, DINAJPUR_POIS, QualityPreset } from './game/gameData';
import { LobbyView } from './components/LobbyView';
import { MatchView } from './components/MatchView';
import { PlayerLoginModal } from './components/PlayerLoginModal';
import { PlayerStatsModal } from './components/PlayerStatsModal';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import {
  MobileLandscapeGuard,
  tryLockMobileLandscape,
} from './components/MobileLandscapeGuard';
import { networkClient } from './game/networkClient';
import { globalChatClient } from './game/globalChatClient';
import { detectDeviceMemoryProfile } from './game/webglUtils';
import { hudSettingsStore } from './game/hudSettings';
import {
  MatchHistoryRecord,
  PlayerLoginResult,
  PlayerProfile,
  clearSavedPlayerSession,
  loadLocalActiveProfile,
  recordPlayerMatchResult,
  restoreSavedPlayerSession,
  savePlayerPreferences,
} from './game/playerProfileService';

type AppScreen = 'lobby' | 'match';

function isValidCharacterId(id: string): id is CharacterId {
  return id in CHARACTERS;
}

function isValidPoiId(id: string): boolean {
  return DINAJPUR_POIS.some((p) => p.id === id);
}

function isAdminRoutePath(): boolean {
  if (typeof window === 'undefined') return false;
  const clean = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return clean === '/admin';
}

export const App: React.FC = () => {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminRoutePath());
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

  const [playerProfile, setPlayerProfile] = useState<PlayerProfile | null>(() =>
    loadLocalActiveProfile()
  );
  const [switchAccountOpen, setSwitchAccountOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [landscapeBlocked, setLandscapeBlocked] = useState(false);
  const [loginBanner, setLoginBanner] = useState<string>('');
  const [hudVersion, setHudVersion] = useState(0);

  useEffect(() => {
    const onPopState = () => setIsAdminRoute(isAdminRoutePath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (isAdminRoute) return;
    globalChatClient.connect(profileRef.current?.displayName || 'Player');
    return () => {
      globalChatClient.disconnect();
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (playerProfile?.displayName) {
      globalChatClient.setSenderName(playerProfile.displayName);
    }
  }, [playerProfile?.displayName]);

  const handleExitAdmin = useCallback(() => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      window.location.href = '/';
      return;
    }
    setIsAdminRoute(false);
  }, []);

  const hydratingRef = useRef(false);
  const profileRef = useRef<PlayerProfile | null>(playerProfile);
  profileRef.current = playerProfile;

  const applyProfileToApp = useCallback((profile: PlayerProfile) => {
    hydratingRef.current = true;
    networkClient.setPlayerName(profile.displayName);
    if (isValidCharacterId(profile.selectedCharacterId)) {
      setSelectedCharacterId(profile.selectedCharacterId);
    }
    if (isValidPoiId(profile.selectedPoiId)) {
      setSelectedPoiId(profile.selectedPoiId);
    }
    if (profile.quality === 0 || profile.quality === 1 || profile.quality === 2) {
      setQuality(profile.quality);
    }
    if (profile.hudSettings) {
      hudSettingsStore.hydrateFromCloud(profile.hudSettings);
    }
    window.setTimeout(() => {
      hydratingRef.current = false;
    }, 150);
  }, []);

  // Restore saved session from Firestore on mount
  useEffect(() => {
    const initial = loadLocalActiveProfile();
    if (initial) {
      applyProfileToApp(initial);
    }
    let cancelled = false;
    void restoreSavedPlayerSession().then((fresh) => {
      if (cancelled || !fresh) return;
      setPlayerProfile(fresh);
      applyProfileToApp(fresh);
    });
    return () => {
      cancelled = true;
    };
  }, [applyProfileToApp]);

  // Watch HUD settings store edits so cloud sync stays up to date
  useEffect(() => {
    let first = true;
    return hudSettingsStore.subscribe(() => {
      if (first) {
        first = false;
        return;
      }
      if (!hydratingRef.current) {
        setHudVersion((v) => v + 1);
      }
    });
  }, []);

  // Debounced sync of character, drop POI, quality, and HUD settings to Firestore
  useEffect(() => {
    const active = profileRef.current;
    if (!active || hydratingRef.current) return;
    const timer = window.setTimeout(() => {
      const latest = profileRef.current;
      if (!latest) return;
      void savePlayerPreferences(latest, {
        selectedCharacterId,
        selectedPoiId,
        quality,
        hudSettings: hudSettingsStore.getState(),
      }).then((updated) => {
        setPlayerProfile((prev) =>
          prev && prev.accountId === updated.accountId ? updated : prev
        );
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [selectedCharacterId, selectedPoiId, quality, hudVersion, playerProfile?.accountId]);

  const handleLoginSuccess = useCallback(
    (result: PlayerLoginResult) => {
      setPlayerProfile(result.profile);
      applyProfileToApp(result.profile);
      setSwitchAccountOpen(false);
      if (result.cloudWarning) {
        setLoginBanner(result.cloudWarning);
      } else if (result.matchedExisting) {
        const pct = Math.round(result.similarity * 100);
        setLoginBanner(
          `স্বাগতম ${result.profile.displayName}! (${pct}% ম্যাচ) আপনার আগের সেটিংস ও ${result.profile.totalMatches}টি ম্যাচের রেকর্ড লোড হয়েছে।`
        );
      } else {
        setLoginBanner(
          `নতুন অ্যাকাউন্ট তৈরি হয়েছে: ${result.profile.displayName}। আপনার সেটিংস ও ম্যাচ রেকর্ড এখন অটো সেভ হবে।`
        );
      }
    },
    [applyProfileToApp]
  );

  // Auto-dismiss login banner after 6 seconds
  useEffect(() => {
    if (!loginBanner) return;
    const t = window.setTimeout(() => setLoginBanner(''), 6000);
    return () => window.clearTimeout(t);
  }, [loginBanner]);

  const handleSwitchAccount = useCallback(() => {
    setStatsOpen(false);
    setSwitchAccountOpen(true);
  }, []);

  const handleRecordMatchResult = useCallback(
    (match: Omit<MatchHistoryRecord, 'playedAt'>) => {
      const current = profileRef.current;
      if (!current) return;
      void recordPlayerMatchResult(current, match).then((updated) => {
        setPlayerProfile((prev) =>
          prev && prev.accountId === updated.accountId ? updated : prev
        );
      });
    },
    []
  );

  const handleStartMatch = useCallback(() => {
    if (!profileRef.current) {
      setSwitchAccountOpen(true);
      return;
    }
    void tryLockMobileLandscape();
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

  if (isAdminRoute) {
    return <AdminDashboardModal standalone onClose={handleExitAdmin} />;
  }

  if (screen === 'match') {
    return (
      <>
        <MatchView
          key={matchKey}
          characterId={selectedCharacterId}
          dropPoiId={selectedPoiId}
          quality={quality}
          playerName={playerProfile?.displayName}
          mobileControlsEnabled={forceMobileHud}
          landscapeBlocked={landscapeBlocked}
          onToggleTouchHud={() => setForceMobileHud((v) => !v)}
          onReturnLobby={handleReturnLobby}
          onPlayAgain={handlePlayAgain}
          onRecordMatchResult={handleRecordMatchResult}
        />
        <MobileLandscapeGuard onBlockedChange={setLandscapeBlocked} />
      </>
    );
  }

  return (
    <>
      <LobbyView
        selectedCharacterId={selectedCharacterId}
        selectedPoiId={selectedPoiId}
        quality={quality}
        forceMobileHud={forceMobileHud}
        playerProfile={playerProfile}
        onSelectCharacter={setSelectedCharacterId}
        onSelectPoi={setSelectedPoiId}
        onCycleQuality={handleCycleQuality}
        onToggleTouchHud={() => setForceMobileHud((v) => !v)}
        onStartMatch={handleStartMatch}
        onOpenProfile={() => setStatsOpen(true)}
      />

      {loginBanner && (
        <div className="pointer-events-auto fixed top-14 left-1/2 -translate-x-1/2 z-40 max-w-md w-[92%] rounded-xl border border-amber-400/50 bg-[#0d1528]/95 px-4 py-2.5 text-center text-xs font-semibold text-amber-100 shadow-2xl">
          {loginBanner}
        </div>
      )}

      {(!playerProfile || switchAccountOpen) && (
        <PlayerLoginModal
          initialName={switchAccountOpen ? '' : playerProfile?.displayName || ''}
          selectedCharacterId={selectedCharacterId}
          selectedPoiId={selectedPoiId}
          quality={quality}
          allowClose={Boolean(playerProfile && switchAccountOpen)}
          onClose={() => setSwitchAccountOpen(false)}
          onSuccess={handleLoginSuccess}
        />
      )}

      {statsOpen && playerProfile && (
        <PlayerStatsModal
          profile={playerProfile}
          welcomeNotice={loginBanner}
          onClose={() => setStatsOpen(false)}
          onSwitchAccount={() => {
            clearSavedPlayerSession();
            handleSwitchAccount();
          }}
        />
      )}

      <MobileLandscapeGuard onBlockedChange={setLandscapeBlocked} />
    </>
  );
};

export default App;
