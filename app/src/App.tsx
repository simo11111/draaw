import { AppProvider, useApp } from './store';
import { matchRoute, useRoute } from './router';
import { Footer, Header, MobileNav } from './components/Layout';
import { Button, Icon, ToastViewport } from './components/ui';
import { Landing } from './pages/Landing';
import { Lobby } from './pages/Lobby';
import { CreateRoom } from './pages/CreateRoom';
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
import { isSupabaseConfigured } from './config';

function Screens() {
  const path = useRoute();
  const { page, param } = matchRoute(path);
  const { toasts, cloudUser, isGuest, roomInvites, joinInvite, dismissInvite } = useApp();
  const immersive = page === 'room' || page === 'blocked';
  const latestInvite = roomInvites[0];

  // The login screen is the first thing a visitor sees. Confirmation links
  // and the archived Cloudflare capture page stay reachable without it.
  const needsAuth =
    isSupabaseConfigured && !cloudUser && !isGuest && page !== 'confirm' && page !== 'blocked';
  if (needsAuth) {
    return (
      <div className="min-h-screen">
        <Auth />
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
        {page === 'create' && <CreateRoom />}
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
      {!immersive && page !== 'friends' && latestInvite && (
        <div className="fixed bottom-20 end-3 z-40 w-[min(92vw,330px)] animate-slide-up lg:bottom-6 lg:end-6">
          <div className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-ink-2/95 p-3 shadow-card backdrop-blur-xl">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name="play" size={16} /></span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] font-semibold text-cream">{latestInvite.senderName} invited you</div>
              <div className="truncate text-[10px] text-muted">{latestInvite.roomName} · <span className="font-mono">{latestInvite.roomCode}</span></div>
            </div>
            <Button size="sm" onClick={() => joinInvite(latestInvite)}>Join</Button>
            <button onClick={() => dismissInvite(latestInvite.id)} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-cream" aria-label="Dismiss invitation"><Icon name="x" size={13} /></button>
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
