import { useEffect, useRef } from 'react';
import { AppProvider, useApp } from './store';
import { matchRoute, useRoute } from './router';
import { Footer, Header, MobileNav } from './components/Layout';
import { AchievementCelebration, Button, Icon, ToastViewport } from './components/ui';
import { playSound, setMusic } from './lib/audio';
import { Landing } from './pages/Landing';
import { Lobby } from './pages/Lobby';
import { GameRoom } from './pages/GameRoom';
import { Profile } from './pages/Profile';
import { Rankings } from './pages/Rankings';
import { Achievements } from './pages/Achievements';
import { Friends } from './pages/Friends';
import { Settings } from './pages/Settings';
import { Admin } from './pages/Admin';
import { HowToPlay, Legal, NotFound, Support } from './pages/Info';
import { Blocked } from './pages/Blocked';
import { ConfirmEmail } from './pages/ConfirmEmail';
import { Auth } from './pages/Auth';
import { isSupabaseConfigured, config } from './config';

function CreateRoomRedirect() {
  const { go } = useApp();
  useEffect(() => { go('/lobby?create=1'); }, [go]);
  return null;
}

function Screens() {
  const path = useRoute();
  const { page, param } = matchRoute(path);
  const { toasts, cloudUser, isGuest, roomInvites, joinInvite, dismissInvite, settings, achievementCelebration, dismissAchievementCelebration } = useApp();
  const immersive = page === 'room' || page === 'blocked';
  const latestInvite = roomInvites[0];
  const playedInvites = useRef<Set<string>>(new Set());

  // Background music on every page, including inside a game.
  useEffect(() => {
    setMusic(settings.sound && settings.music, settings.soundVolumes, config.musicUrl);
  }, [settings.sound, settings.music, settings.soundVolumes, config.musicUrl]);

  // A soft chime once per newly received invitation, never a replay loop.
  useEffect(() => {
    let fresh = false;
    for (const invite of roomInvites) {
      if (playedInvites.current.has(invite.id)) continue;
      playedInvites.current.add(invite.id);
      fresh = true;
    }
    if (fresh) playSound('invite', settings.sound, settings.soundVolumes);
  }, [roomInvites, settings.sound, settings.soundVolumes]);

  // The login screen is the first thing a visitor sees. Confirmation links
  // and the archived Cloudflare capture page stay reachable without it.
  const needsAuth =
    isSupabaseConfigured && !cloudUser && !isGuest && page !== 'confirm' && page !== 'blocked';
  if (needsAuth) {
    return (
      <div className="min-h-screen">
        <Auth />
        <AchievementCelebration achievement={achievementCelebration} onClose={dismissAchievementCelebration} />
      <ToastViewport toasts={toasts} />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      {!immersive && <Header />}
      <div className="min-w-0 flex-1">
        {page === 'blocked' && <Blocked />}
        {page === 'confirm' && <ConfirmEmail />}
        {page === 'home' && <Landing />}
        {page === 'lobby' && <Lobby />}
        {page === 'create-redirect' && <CreateRoomRedirect />}
        {page === 'room' && <GameRoom code={param ?? 'DEMO1'} />}
        {page === 'profile' && <Profile username={param} />}
        {page === 'rankings' && <Rankings />}
        {page === 'achievements' && <Achievements />}
        {page === 'friends' && <Friends />}
        {page === 'settings' && <Settings />}
        {page === 'admin' && <Admin />}
        {page === 'how-to-play' && <HowToPlay />}
        {page === 'legal' && <Legal />}
        {page === 'support' && <Support />}
        {page === 'notfound' && <NotFound />}
      </div>
      {!immersive && <Footer />}
      {!immersive && <MobileNav />}
      {latestInvite && page !== 'confirm' && page !== 'blocked' && (
        <div className="fixed bottom-20 end-3 z-40 w-[min(92vw,340px)] animate-slide-up lg:bottom-6 lg:end-6" role="status" aria-live="polite">
          <div className="rounded-2xl border border-accent/40 bg-ink-2/95 p-3 shadow-card backdrop-blur-xl">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name="play" size={16} /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-cream">{latestInvite.senderName} invited you</div>
                <div className="truncate text-[10px] text-muted">{latestInvite.roomName} · <span className="font-mono">{latestInvite.roomCode}</span></div>
              </div>
              {roomInvites.length > 1 && <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold text-accent">+{roomInvites.length - 1}</span>}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <Button size="sm" icon="check" onClick={() => joinInvite(latestInvite)}>Accept</Button>
              <Button size="sm" variant="secondary" icon="x" onClick={() => dismissInvite(latestInvite.id)}>Reject</Button>
            </div>
          </div>
        </div>
      )}
      <ToastViewport toasts={toasts} />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Screens />
    </AppProvider>
  );
}
