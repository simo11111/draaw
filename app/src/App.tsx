import { AppProvider, useApp } from './store';
import { matchRoute, useRoute } from './router';
import { Footer, Header, MobileNav } from './components/Layout';
import { ToastViewport } from './components/ui';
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

function Screens() {
  const path = useRoute();
  const { page, param } = matchRoute(path);
  const { toasts } = useApp();
  const immersive = page === 'room' || page === 'blocked';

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
