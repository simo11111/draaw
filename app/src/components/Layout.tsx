import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../store';
import { goBack, useRoute } from '../router';
import { Avatar, Button, GAME_THEMES, Icon, LevelBadge, Logo, Modal } from './ui';
import { UI_LANGUAGES, type UiLanguage } from '../i18n';
import { playSound } from '../lib/audio';

const NAV: { path: string; labelKey: 'home' | 'play' | 'rankings' | 'achievements' | 'friends' }[] = [
  { path: '/home', labelKey: 'home' },
  { path: '/friends', labelKey: 'friends' },
  { path: '/rankings', labelKey: 'rankings' },
  { path: '/achievements', labelKey: 'achievements' },
];

const MOBILE_NAV = [
  { path: '/home', icon: 'home' as const, key: 'home' as const },
  { path: '/friends', icon: 'users' as const, key: 'friends' as const },
  { path: '/rankings', icon: 'trophy' as const, key: 'rankings' as const },
  { path: '/achievements', icon: 'medal' as const, key: 'achievements' as const },
  { path: '/profile', icon: 'user' as const, key: 'profile' as const },
];

function LangMenu() {
  const { lang, updateSettings } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-xl border border-line/70 bg-card/60 px-2.5 text-xs font-semibold text-muted transition hover:text-cream"
        aria-label="Change language"
        aria-expanded={open}
      >
        <Icon name="globe" size={15} />
        <span className="uppercase">{lang}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-30 cursor-default" aria-label="Close language menu" onClick={() => setOpen(false)} />
          <div className="animate-pop absolute end-0 top-11 z-40 w-44 overflow-hidden rounded-xl border border-line bg-ink-2/95 p-1 shadow-2xl backdrop-blur">
            {UI_LANGUAGES.map((language) => (
              <button
                key={language.id}
                onClick={() => {
                  updateSettings({ language: language.id as UiLanguage });
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-sm transition hover:bg-white/5 ${lang === language.id ? 'text-accent' : 'text-cream'}`}
              >
                <span>{language.native}</span>
                {lang === language.id && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { profile, go, settings, updateSettings, t, cloudUser, isGuest, signOut, tr, systemSettings, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="focus-ring flex items-center gap-2 rounded-xl border border-line/70 bg-card/60 py-1 pe-2 ps-1 transition hover:border-accent/40"
        aria-expanded={open}
        aria-label="Profile menu"
      >
        <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} name={profile.displayName} size={30} frame={profile.avatarFrame === 'none' ? 'none' : profile.avatarFrame} vip={Boolean(profile.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(profile as any).vipFrame} />
        <span className="hidden max-w-24 truncate text-xs font-semibold text-cream sm:block">{profile.displayName}</span>
        <Icon name="chevronDown" size={12} className="text-muted" />
      </button>
      {open && (
        <div className="animate-pop absolute end-0 top-12 z-40 w-56 overflow-hidden rounded-xl border border-line bg-ink-2/95 p-1 shadow-2xl backdrop-blur">
          <div className="border-b border-line/60 px-3 py-2.5">
            <div className="truncate text-sm font-semibold text-cream">{profile.displayName}</div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <span className="truncate">@{profile.username}</span>
              <span className={`shrink-0 rounded px-1 py-0.5 text-[8px] uppercase tracking-wider ${cloudUser ? 'bg-success/15 text-success' : 'bg-white/5 text-muted'}`}>
                {cloudUser ? 'cloud' : 'guest'}
              </span>
            </div>
          </div>
          {[
            { label: t('profile'), icon: 'user' as const, path: '/profile' },
            { label: tr('Edit profile', 'Modifier le profil', 'تعديل الملف'), icon: 'edit' as const, path: '/profile?edit=1' },
            { label: t('settings'), icon: 'settings' as const, path: '/settings' },
            { label: tr('VIP', 'VIP', 'VIP'), icon: 'crown' as const, path: '/vip' },
            ...(profile.role === 'admin' ? [{ label: t('admin'), icon: 'shield' as const, path: '/admin' }] : []),
          ].map((item) => (
            <button
              key={item.path}
              onClick={() => {
                setOpen(false);
                go(item.path);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm text-cream transition hover:bg-white/5"
            >
              <Icon name={item.icon} size={15} className="text-muted" /> {item.label}
            </button>
          ))}
          <button
            onClick={() => { setOpen(false); setThemeOpen(true); }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm text-cream transition hover:bg-white/5"
          >
            <Icon name="palette" size={15} className="text-muted" /> {tr('Appearance', 'Apparence', 'المظهر')}
            <span className="ms-auto h-3.5 w-3.5 rounded-full border border-white/30" style={{ background: `linear-gradient(120deg, ${GAME_THEMES.find((th) => th.id === settings.theme)?.from ?? '#E54858'}, ${GAME_THEMES.find((th) => th.id === settings.theme)?.to ?? '#7A1020'})` }} />
          </button>
          <div className="my-1 border-t border-line/60" />
          <button
            onClick={() => updateSettings({ sound: !settings.sound })}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm text-cream transition hover:bg-white/5"
          >
            <Icon name={settings.sound ? 'volume' : 'volumeOff'} size={15} className="text-muted" /> {settings.sound ? tr('Sound on', 'Son activé', 'الصوت يعمل') : tr('Sound off', 'Son coupé', 'الصوت متوقف')}
          </button>
          <button
            onClick={() => {
              setOpen(false);
              if (cloudUser || isGuest) signOut();
              else go('/settings');
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm text-cream transition hover:bg-white/5"
          >
            <Icon name={cloudUser || isGuest ? 'logout' : 'user'} size={15} className="text-muted" /> {cloudUser || isGuest ? tr('Log out', 'Se déconnecter', 'تسجيل الخروج') : tr('Sign in or create account', 'Se connecter ou créer un compte', 'تسجيل الدخول أو إنشاء حساب')}
          </button>
        </div>
      )}

      <Modal open={themeOpen} onClose={() => setThemeOpen(false)} title={tr('Appearance', 'Apparence', 'المظهر')}>
        <p className="mb-4 text-sm leading-relaxed text-muted">
          {tr('Restyle the whole game. Premium themes are for VIP players.', 'Redessinez tout le jeu. Les thèmes premium sont réservés aux VIP.', 'غيّر شكل اللعبة بالكامل. الثيمات المميزة للاعبي VIP.')}
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {GAME_THEMES.map((theme) => {
            const locked = Boolean(theme.vip && !(profile.isVip && systemSettings.vipEnabled));
            return (
              <button
                key={theme.id}
                onClick={() => {
                  if (locked) {
                    toast(tr('This theme is a VIP theme. Get VIP to unlock the full redesign.', 'Ce thème est un thème VIP. Obtenez le VIP pour débloquer le redesign complet.', 'هذا الثيم من ثيمات VIP. اشترك في VIP لفتح التصميم الكامل.'), 'error');
                    setThemeOpen(false);
                    go('/vip');
                    return;
                  }
                  updateSettings({ theme: theme.id });
                }}
                className={`rounded-xl border p-3 text-start transition ${settings.theme === theme.id ? 'border-accent/70 bg-accent/8' : 'border-line bg-ink-2/40 hover:border-accent/30'} ${locked ? 'cursor-not-allowed opacity-55' : ''}`}
              >
                <span className="mb-2 block h-9 w-full rounded-lg" style={{ background: `linear-gradient(120deg, ${theme.from}, ${theme.to})` }} />
                <span className="flex items-center justify-between text-xs font-semibold text-cream">
                  <span className="inline-flex items-center gap-1.5">
                    {theme.name}
                    {theme.vip && <Icon name="crown" size={11} className="text-gold" />}
                    {locked && <Icon name="lock" size={11} className="text-muted" />}
                  </span>
                  {settings.theme === theme.id && <Icon name="check" size={13} className="text-accent" />}
                </span>
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}

/** Volume button: opens a small popover with the master slider and toggles. */
export function VolumeButton() {
  const { settings, updateSettings, tr } = useApp();
  const [open, setOpen] = useState(false);
  const volume = settings.volume ?? 80;
  const muted = !settings.sound || volume <= 0;
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={tr('Volume', 'Volume', 'الصوت')}
        aria-expanded={open}
        className="focus-ring grid h-10 w-10 place-items-center rounded-xl border border-line/80 bg-ink-2/50 text-muted transition hover:border-accent/40 hover:text-cream"
      >
        <Icon name={muted ? 'volumeOff' : 'volume'} size={17} />
      </button>
      {open && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label={tr('Close', 'Fermer', 'إغلاق')} onClick={() => setOpen(false)} />
          <div className="absolute end-0 top-12 z-50 w-64 animate-pop rounded-2xl border border-line bg-ink-2 p-4 shadow-card">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cream">{tr('Volume', 'Volume', 'الصوت')}</span>
              <span className="text-xs tabular-nums text-muted">{volume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              aria-label={tr('Volume level', 'Niveau de volume', 'مستوى الصوت')}
              onChange={(event) => updateSettings({ volume: Number(event.target.value) })}
              onPointerUp={() => { if (volume > 0) playSound('correct', settings.sound, settings.soundVolumes); }}
              className="mt-2 h-1.5 w-full cursor-pointer accent-[#E54858]"
            />
            <div className="mt-1 flex justify-between text-[9px] text-muted"><span>0%</span><span>50%</span><span>100%</span></div>
            <div className="mt-3 space-y-1 border-t border-line/60 pt-3">
              <button type="button" onClick={() => updateSettings({ sound: !settings.sound })} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-cream transition hover:bg-white/5">
                <span className="inline-flex items-center gap-2"><Icon name={settings.sound ? 'volume' : 'volumeOff'} size={14} className="text-muted" />{tr('Sound effects', 'Effets sonores', 'المؤثرات الصوتية')}</span>
                <span className={settings.sound ? 'font-semibold text-success' : 'text-muted'}>{settings.sound ? tr('On', 'Activé', 'يعمل') : tr('Off', 'Coupé', 'متوقف')}</span>
              </button>
              <button type="button" onClick={() => updateSettings({ music: !settings.music })} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-cream transition hover:bg-white/5">
                <span className="inline-flex items-center gap-2"><Icon name="play" size={14} className="text-muted" />{tr('Background music', 'Musique de fond', 'موسيقى الخلفية')}</span>
                <span className={settings.music ? 'font-semibold text-success' : 'text-muted'}>{settings.music ? tr('On', 'Activé', 'يعمل') : tr('Off', 'Coupé', 'متوقف')}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function Header() {
  const { t, tr, go, friends, setFriendsDrawerOpen, requests, dmUnread, profile, systemSettings } = useApp();
  const onlineFriendCount = friends.filter((friend) => friend.online || friend.presence === 'in_room').length;
  const attentionCount = requests.filter((r) => r.direction === 'in').length + Object.values(dmUnread).reduce((sum, n) => sum + n, 0);
  const route = useRoute();
  const active = (path: string) => route === path || route.startsWith(path + '/');
  return (
    <header className="sticky top-0 z-30 border-b border-line/50 bg-ink/70 backdrop-blur-xl">
      <div className="container-page flex h-[72px] items-center justify-between gap-4">
        <button onClick={() => go('/home')} className="focus-ring rounded-lg" aria-label="MIMO DRAW home">
          <Logo />
        </button>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map((item) => (
            <button
              key={item.path}
              onClick={() => go(item.path)}
              className={`focus-ring rounded-lg px-3.5 py-2 text-sm font-medium transition ${active(item.path) ? 'bg-white/5 text-cream' : 'text-muted hover:text-cream'}`}
            >
              {t(item.labelKey)}
            </button>
          ))}

        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            aria-label={tr('Friends', 'Amis', 'الأصدقاء')}
            className="focus-ring relative grid h-10 w-10 place-items-center rounded-xl border border-line/80 bg-ink-2/50 text-muted transition hover:border-accent/40 hover:text-cream"
          >
            <Icon name="users" size={17} />
            {attentionCount > 0 ? (
              <span className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-black text-ink shadow-[0_0_10px_rgba(245,198,107,0.7)] animate-pulse-soft">{attentionCount > 9 ? '9+' : attentionCount}</span>
            ) : onlineFriendCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-success px-1 text-[10px] font-bold text-ink">{onlineFriendCount}</span>
            )}
          </button>
          {systemSettings.vipEnabled && (
            <button
              type="button"
              onClick={() => go('/vip')}
              aria-label={profile.isVip ? 'VIP' : tr('Get VIP', 'Obtenir VIP', 'احصل على VIP')}
              title={profile.isVip ? 'VIP' : tr('Get VIP', 'Obtenir VIP', 'احصل على VIP')}
              className={`focus-ring inline-flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition ${profile.isVip ? 'border-gold bg-gold text-ink shadow-[0_0_16px_rgba(245,198,107,0.45)]' : 'border-gold/50 bg-gold/[0.08] text-gold hover:bg-gold/20'}`}
            >
              <Icon name="crown" size={16} />
              <span className="hidden sm:inline">{profile.isVip ? 'VIP' : tr('Get VIP', 'Obtenir VIP', 'احصل على VIP')}</span>
            </button>
          )}
          <LangMenu />
          <VolumeButton />
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}

export function FloatingFriendsButton() {
  const { friends, requests, dmUnread, setFriendsDrawerOpen, systemSettings, tr } = useApp();
  const attentionCount = requests.filter((r) => r.direction === 'in').length + Object.values(dmUnread).reduce((sum, n) => sum + n, 0);
  const onlineCount = friends.filter((friend) => friend.online || friend.presence === 'in_room').length;
  return (
    <button
      type="button"
      onClick={() => setFriendsDrawerOpen(true)}
      aria-label={tr('Friends', 'Amis', 'الأصدقاء')}
      title={tr('Friends', 'Amis', 'الأصدقاء')}
      className="fixed end-3 top-[38%] z-40 grid h-12 w-12 place-items-center rounded-full border border-gold/50 bg-ink-2/90 text-gold shadow-[0_10px_30px_rgba(0,0,0,0.55)] backdrop-blur-lg transition hover:bg-gold/20 focus-ring lg:hidden"
    >
      <Icon name="users" size={20} />
      {attentionCount > 0 ? (
        <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-black text-ink shadow-[0_0_10px_rgba(245,198,107,0.7)]">{attentionCount > 9 ? '9+' : attentionCount}</span>
      ) : onlineCount > 0 ? (
        <span className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center rounded-full bg-success px-1 text-[10px] font-bold text-ink">{onlineCount}</span>
      ) : null}
      {systemSettings.vipEnabled && <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-gold/30 animate-pulse-soft" />}
    </button>
  );
}

export function MobileNav() {
  const { t, go, requests, dmUnread } = useApp();
  const attentionCount = requests.filter((r) => r.direction === 'in').length + Object.values(dmUnread).reduce((sum, n) => sum + n, 0);
  const route = useRoute();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Mobile">
      <div className="mx-auto flex max-w-md items-stretch justify-between px-2">
        {MOBILE_NAV.map((item) => {
          const active = route === item.path || route.startsWith(item.path + '/');
          return (
            <button
              key={item.path}
              onClick={() => go(item.path)}
              className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] font-medium transition ${active ? 'text-accent' : 'text-muted'}`}
            >
              <span className={`relative grid h-7 w-10 place-items-center rounded-lg ${active ? 'bg-accent/12' : ''}`}>
                <Icon name={item.icon} size={18} />
                {item.key === 'friends' && attentionCount > 0 && (
                  <span className="absolute -top-1 -end-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-gold px-0.5 text-[9px] font-black text-ink shadow-[0_0_8px_rgba(245,198,107,0.8)]">{attentionCount > 9 ? '9+' : attentionCount}</span>
                )}
              </span>
              {t(item.key)}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function Footer() {
  const { go, tr } = useApp();
  const columns: { title: string; links: { label: string; action?: () => void }[] }[] = [
    {
      title: tr('Support', 'Aide', 'الدعم'),
      links: [
        { label: tr('Help centre', 'Centre d’aide', 'مركز المساعدة'), action: () => go('/support') },
        { label: tr('Privacy', 'Confidentialité', 'الخصوصية'), action: () => go('/legal') },
        { label: tr('Terms', 'Conditions', 'الشروط'), action: () => go('/legal') },
      ],
    },
  ];
  return (
    <footer className="mt-20 border-t border-line/50 bg-ink-2/40 pb-16 lg:pb-0">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
            {tr('Draw together, guess faster. A multilingual drawing party built for curious minds.', 'Dessinez ensemble, devinez plus vite. Une fête du dessin multilingue.', 'ارسم مع الجميع، خمّن أسرع. حفلة رسم متعددة اللغات.')}
          </p>
          <div className="mt-4 flex gap-2">
            {(['en', 'fr', 'ar'] as UiLanguage[]).map((code) => (
              <span key={code} className="rounded-md border border-line px-2 py-1 text-[10px] uppercase tracking-wider text-muted">{code}</span>
            ))}
          </div>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-cream">{column.title}</h3>
            <ul className="space-y-2">
              {column.links.map((link) => (
                <li key={link.label}>
                  <button onClick={link.action} className="text-sm text-muted transition hover:text-accent">{link.label}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line/50">
        <div className="container-page flex flex-wrap items-center justify-between gap-3 py-5 text-[11px] text-muted">
          <span>© {new Date().getFullYear()} MIMO DRAW. Original artwork, made for players.</span>
          <span>{tr('Made with ink, pixels and a little chaos.', 'Fait avec de l’encre, des pixels et un peu de chaos.', 'صُنع بالحبر والبكسلات وقليل من الفوضى.')}</span>
        </div>
      </div>
    </footer>
  );
}

export function PageShell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`container-page pb-28 pt-8 lg:pb-16 ${className}`}>{children}</main>;
}

export function PageHeader({ kicker, title, subtitle, action, back = true }: { kicker?: string; title: ReactNode; subtitle?: ReactNode; action?: ReactNode; back?: boolean }) {
  const { t } = useApp();
  return (
    <div className="mb-8">
      {back && (
        <button
          type="button"
          onClick={() => goBack('/lobby')}
          className="focus-ring mb-4 inline-flex items-center gap-2 rounded-xl border border-line/70 bg-card/50 px-3 py-2 text-xs font-semibold text-muted transition hover:border-accent/40 hover:text-cream"
        >
          <Icon name="arrowLeft" size={14} />
          <span>{t('back')}</span>
        </button>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {kicker && <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.24em] text-accent">{kicker}</p>}
          <h1 className="font-display text-3xl font-bold text-cream sm:text-4xl">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

export function LevelStrip() {
  const { profile } = useApp();
  return (
    <div className="flex items-center gap-2">
      <LevelBadge level={profile.level} />
      <span className="text-[11px] text-muted">@{profile.username}</span>
    </div>
  );
}

export function PlayNowCta() {
  const { go, t } = useApp();
  return (
    <Button size="lg" icon="play" onClick={() => go('/lobby')}>
      {t('playNow')}
    </Button>
  );
}
