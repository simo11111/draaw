import { Suspense, lazy, useEffect, useRef, useState, type ComponentType } from 'react';
import { AppProvider, useApp } from './store';
import { matchRoute, useRoute } from './router';
import { Footer, Header, MobileNav } from './components/Layout';
import { FriendsDrawer } from './components/FriendsDrawer';
import { DmPanel } from './components/DmPanel';
import { AchievementCelebration, Avatar, Button, Icon, ToastViewport, VipBadge } from './components/ui';
import { getMusicStatus, onMusicFailure, playSound, setMasterVolume, setMusic } from './lib/audio';
import { Landing } from './pages/Landing';

// MD-15: only the landing page ships in the initial bundle. Every other
// route (incl. Admin/GameRoom/social) is a lazy chunk loaded on first visit.
const lazyPage = <K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, name: K) =>
  lazy(async () => ({ default: (await load())[name] }));
const Lobby = lazyPage(() => import('./pages/Lobby'), 'Lobby');
const GameRoom = lazyPage(() => import('./pages/GameRoom'), 'GameRoom');
const Profile = lazyPage(() => import('./pages/Profile'), 'Profile');
const Rankings = lazyPage(() => import('./pages/Rankings'), 'Rankings');
const Achievements = lazyPage(() => import('./pages/Achievements'), 'Achievements');
const Friends = lazyPage(() => import('./pages/Friends'), 'Friends');
const Settings = lazyPage(() => import('./pages/Settings'), 'Settings');
const Vip = lazyPage(() => import('./pages/Vip'), 'Vip');
const Admin = lazyPage(() => import('./pages/Admin'), 'Admin');
const HowToPlay = lazyPage(() => import('./pages/Info'), 'HowToPlay');
const Legal = lazyPage(() => import('./pages/Info'), 'Legal');
const Support = lazyPage(() => import('./pages/Info'), 'Support');
const NotFound = lazyPage(() => import('./pages/Info'), 'NotFound');
const Blocked = lazyPage(() => import('./pages/Blocked'), 'Blocked');
const ConfirmEmail = lazyPage(() => import('./pages/ConfirmEmail'), 'ConfirmEmail');
const Auth = lazyPage(() => import('./pages/Auth'), 'Auth');
const Onboarding = lazyPage(() => import('./pages/Onboarding'), 'Onboarding');
const ProfileSetup = lazyPage(() => import('./pages/ProfileSetup'), 'ProfileSetup');
import { isSupabaseConfigured, config } from './config';

function CreateRoomRedirect() {
  const { go } = useApp();
  useEffect(() => { go('/lobby?create=1'); }, [go]);
  return null;
}

function Screens() {
  const path = useRoute();
  const { page, param } = matchRoute(path);
  const {
    toasts,
    cloudUser,
    needsProfileSetup,
    isGuest,
    onboarded,
    authReady,
    authScreen,
    roomInvites,
    joinInvite,
    dismissInvite,
    settings,
    achievementCelebration,
    dismissAchievementCelebration,
    toast,
    tr,
    go,
    lastRoomCode,
    systemSettings,
  } = useApp();
  const immersive = page === 'room' || page === 'blocked';
  const latestInvite = roomInvites[0];
  const playedInvites = useRef<Set<string>>(new Set());
  const [dismissedRoom, setDismissedRoom] = useState<string | null>(null);
  const [dismissedAnnouncement, setDismissedAnnouncement] = useState<string | null>(null);

  // Background music on every page, including inside a game.
  useEffect(() => {
    setMasterVolume((settings.volume ?? 80) / 100);
    setMusic(settings.sound && settings.music, settings.soundVolumes, config.musicUrl);
  }, [settings.sound, settings.music, settings.soundVolumes, settings.volume, config.musicUrl]);

  // A failed track load is the only time music shows an actionable toast.
  useEffect(() => {
    const notify = (failed: boolean) => {
      if (!failed) return;
      toast(
        tr(
          'Background music could not be loaded. Tap anywhere to retry.',
          'La musique de fond n’a pas pu être chargée. Touchez l’écran pour réessayer.',
          'تعذّر تحميل موسيقى الخلفية. اضغط في أي مكان لإعادة المحاولة.',
        ),
        'error',
      );
    };
    if (getMusicStatus().failed) notify(true);
    return onMusicFailure(notify);
  }, [toast, tr]);

  // A soft chime once per newly received invitation, never a replay loop.
  // VIP invitations get their own brighter chime when that perk is enabled.
  useEffect(() => {
    let fresh = false;
    let freshVip = false;
    for (const invite of roomInvites) {
      if (playedInvites.current.has(invite.id)) continue;
      playedInvites.current.add(invite.id);
      fresh = true;
      if (invite.senderVip && systemSettings.vipEnabled && systemSettings.vipInviteSpecialEnabled) freshVip = true;
    }
    if (freshVip) playSound('vipInvite', settings.sound && settings.notifications, settings.soundVolumes);
    else if (fresh) playSound('invite', settings.sound && settings.notifications, settings.soundVolumes);
  }, [roomInvites, settings.sound, settings.notifications, settings.soundVolumes, systemSettings.vipEnabled, systemSettings.vipInviteSpecialEnabled]);

  // Confirmation links and the archived Cloudflare capture page stay reachable
  // without any gate.
  const openPage = page === 'confirm' || page === 'blocked';

  if (!authReady && !openPage) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink px-6">
        <div className="text-center">
          <div className="h-12 w-12 mx-auto rounded-2xl bg-accent/15 animate-pulse-soft" />
          <p className="mt-4 text-xs uppercase tracking-[0.28em] text-muted">MIMO DRAW</p>
        </div>
      </div>
    );
  }

  // Brand-new social sign-in (Google/Facebook): choose your display name,
  // username and picture before entering anything. The confirmation and
  // blocked pages stay reachable without the gate.
  if (needsProfileSetup && cloudUser && !openPage) {
    return (
      <div className="min-h-screen">
        <ProfileSetup />
        <AchievementCelebration achievement={achievementCelebration} onClose={dismissAchievementCelebration} />
        <ToastViewport toasts={toasts} />
      </div>
    );
  }

  // First visit: welcome screen -> guest setup before entering the app.
  // Returning visitors (onboarded flag saved locally, or a restored cloud
  // profile) skip this entirely.
  const firstVisit = !onboarded && !cloudUser && !openPage;
  if (firstVisit) {
    return (
      <div className="min-h-screen">
        {authScreen ? (
          <Auth />
        ) : (
          <Onboarding />
        )}
        <AchievementCelebration achievement={achievementCelebration} onClose={dismissAchievementCelebration} />
        <ToastViewport toasts={toasts} />
      </div>
    );
  }

  // The sign-in screen is shown when a returning visitor is signed out (and
  // did not choose a guest seat) or a saved session expired.
  const needsAuth = isSupabaseConfigured && !cloudUser && !isGuest && !openPage;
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
        {page === 'vip' && <Vip />}
        {page === 'admin' && <Admin />}
        {page === 'how-to-play' && <HowToPlay />}
        {page === 'legal' && <Legal />}
        {page === 'support' && <Support />}
        {page === 'notfound' && <NotFound />}
      </div>
      {!immersive && <Footer />}
      {!immersive && <MobileNav />}
      {systemSettings.maintenanceMode && (
        <div className="border-b border-gold/40 bg-gold/10 px-4 py-2 text-center text-xs font-semibold text-gold order-first">
          {tr('MIMO DRAW is under maintenance — rooms may be unavailable.', 'MIMO DRAW est en maintenance — les salons peuvent être indisponibles.', 'MIMO DRAW في الصيانة — قد تكون الغرف غير متاحة.')}
        </div>
      )}
      {systemSettings.announcementEnabled && systemSettings.announcementText && dismissedAnnouncement !== systemSettings.announcementText && (
        <div className="flex items-center justify-center gap-3 border-b border-accent/30 bg-accent/10 px-4 py-2 text-center text-xs font-medium text-cream order-first">
          <span className="min-w-0 truncate">{systemSettings.announcementText}</span>
          <button type="button" onClick={() => setDismissedAnnouncement(systemSettings.announcementText)} aria-label={tr('Dismiss', 'Fermer', 'إغلاق')} className="shrink-0 text-muted transition hover:text-cream">
            <Icon name="x" size={13} />
          </button>
        </div>
      )}
      <FriendsDrawer />
      <DmPanel />
      {lastRoomCode && page !== 'room' && dismissedRoom !== lastRoomCode && (
        <div className="fixed bottom-20 end-3 z-40 flex items-center gap-1.5 lg:bottom-6 lg:end-6">
          <Button size="sm" icon="play" onClick={() => go(`/room/${lastRoomCode}`)}>
            {tr('Back to room', 'Retour au salon', 'العودة إلى الغرفة')} <span className="font-mono">{lastRoomCode}</span>
          </Button>
          <button
            type="button"
            onClick={() => setDismissedRoom(lastRoomCode)}
            aria-label={tr('Dismiss', 'Fermer', 'إغلاق')}
            className="grid h-8 w-8 place-items-center rounded-full border border-line bg-ink-2/90 text-muted backdrop-blur transition hover:text-cream"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      )}
      {latestInvite && page !== 'confirm' && page !== 'blocked' && (
        <div className="fixed bottom-20 end-3 z-40 w-[min(92vw,340px)] animate-slide-up lg:bottom-6 lg:end-6" role="status" aria-live="polite">
          <div
            {...(latestInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipInviteSpecialEnabled
              ? { className: 'vip-banner p-3', 'data-style': latestInvite.senderVipBanner || 'royal' }
              : { className: 'rounded-2xl border border-accent/40 bg-ink-2/95 p-3 shadow-card backdrop-blur-xl' })}
          >
            <div className="flex items-center gap-3">
              <span className="relative shrink-0">
                <Avatar
                  seed={latestInvite.senderAvatar}
                  imageUrl={latestInvite.senderAvatarUrl}
                  bg={latestInvite.senderAvatarColor}
                  config={latestInvite.senderAvatarConfig}
                  name={latestInvite.senderName}
                  size={44}
                  vip={Boolean(latestInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)}
                  vipFrame={(latestInvite as any).senderVipFrame}
                />
                <span className="absolute -bottom-1 -end-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-white ring-2 ring-ink"><Icon name="play" size={10} /></span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-cream">
                  <span className={latestInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name truncate' : 'truncate'}>
                    {tr(
                      `${latestInvite.senderName} invited you`,
                      `${latestInvite.senderName} vous a invité`,
                      `${latestInvite.senderName} دعاك`,
                    )}
                  </span>
                  {latestInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                </div>
                <div className="truncate text-[10px] text-muted">{latestInvite.roomName} · <span className="font-mono">{latestInvite.roomCode}</span></div>
              </div>
              {roomInvites.length > 1 && <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold text-accent">+{roomInvites.length - 1}</span>}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <Button size="sm" icon="check" onClick={() => joinInvite(latestInvite)}>{tr('Accept', 'Accepter', 'قبول')}</Button>
              <Button size="sm" variant="secondary" icon="x" onClick={() => dismissInvite(latestInvite.id)}>{tr('Reject', 'Refuser', 'رفض')}</Button>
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
      <Suspense
        fallback={
          <div className="grid min-h-screen place-items-center bg-ink px-6">
            <div className="text-center">
              <div className="h-12 w-12 mx-auto rounded-2xl bg-accent/15 animate-pulse-soft" />
              <p className="mt-4 text-xs uppercase tracking-[0.28em] text-muted">MIMO DRAW</p>
            </div>
          </div>
        }
      >
        <Screens />
      </Suspense>
    </AppProvider>
  );
}
