import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store';
import { CreateRoom } from './CreateRoom';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Chip, ConnectionBadge, EmptyState, Icon, LevelBadge, Modal, Select } from '../components/ui';
import { RoomDoodle } from '../components/Art';
import { DEMO_ROOMS, type DemoRoom } from '../data/demo';
import { CATEGORY_META } from '../game/words';
import { config, isRealtimeConfigured } from '../config';

interface LiveRoom {
  code: string;
  name: string;
  host: string;
  hostAvatar: string;
  language: DemoRoom['language'];
  players: number;
  maxPlayers: number;
  pointsGoal: number;
  roundSeconds: number;
  tags: string[];
  hasPassword: boolean;
  phase?: string;
}

const LANG_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'en', label: 'English' },
  { id: 'fr', label: 'Français' },
  { id: 'ar', label: 'العربية' },
  { id: 'ary', label: 'Darija' },
];

const THEME_FILTERS = ['all', 'animals', 'food', 'culture', 'places', 'sports', 'objects', 'nature'];

const LOBBY_GRADS = [
  'linear-gradient(135deg,#7c4a12,#b45309 45%,#5C0A17)',
  'linear-gradient(135deg,#0e7490,#155e75 45%,#581c87)',
  'linear-gradient(135deg,#9a3412,#7f1d1d 55%,#831843)',
  'linear-gradient(135deg,#0369a1,#134e4a 60%,#14532d)',
  'linear-gradient(135deg,#6d28d9,#312e81 55%,#831843)',
  'linear-gradient(135deg,#b45309,#be185d 55%,#7c2d12)',
  'linear-gradient(135deg,#15803d,#134e4a 60%,#1e3a8a)',
  'linear-gradient(135deg,#155e75,#0369a1 55%,#701a75)',
];

function categoryLabel(id: string, lang: string): string {
  const meta = CATEGORY_META[id as keyof typeof CATEGORY_META];
  if (!meta) return id;
  return lang === 'fr' ? meta.fr : lang === 'ar' || lang === 'ary' ? meta.ar : meta.en;
}

function toDemoRoom(room: LiveRoom): DemoRoom {
  return {
    code: room.code,
    name: room.name,
    host: room.host,
    hostAvatar: room.hostAvatar,
    language: room.language,
    players: room.players,
    maxPlayers: room.maxPlayers,
    pointsGoal: room.pointsGoal,
    roundSeconds: room.roundSeconds,
    tags: room.tags ?? [],
    private: room.hasPassword,
    phase: room.phase,
  };
}

export function Lobby() {
  const { profile, t, tr, go, setPendingRoom, rememberRoom, recentRoomCodes, toast, lang, systemSettings } = useApp();
  const createMode = window.location.hash.includes('create=1') || window.location.hash.includes('?create');
  const [langFilter, setLangFilter] = useState('all');
  const [themeFilter, setThemeFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const [liveRooms, setLiveRooms] = useState<DemoRoom[] | null>(null);
  const [lobbyLive, setLobbyLive] = useState(false);
  const roomsSignature = useRef('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickLang, setQuickLang] = useState<string>(lang || 'en');
  const applyRooms = (incoming: LiveRoom[]) => {
    const filtered = incoming.filter((room) => room.players > 0 && room.phase !== 'gameEnd');
    const signature = JSON.stringify(filtered);
    if (signature === roomsSignature.current) return;
    roomsSignature.current = signature;
    setLiveRooms(filtered.map(toDemoRoom));
  };

  // The room directory is pushed over a WebSocket, so a room that closes
  // disappears from every browser immediately instead of after a poll.
  const lobbyLiveRef = useRef(false);
  useEffect(() => {
    const base = config.websocketUrl?.replace(/\/+$/, '');
    if (!base) return;
    let closed = false;
    let socket: WebSocket | null = null;
    let retry: number | null = null;
    const ping = window.setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send('ping');
    }, 25_000);
    const connect = () => {
      if (closed) return;
      try {
        socket = new WebSocket(`${base}/lobby/ws`);
      } catch {
        return;
      }
      socket.onopen = () => {
        lobbyLiveRef.current = true;
        setLobbyLive(true);
      };
      socket.onmessage = (event) => {
        try {
          const body = JSON.parse(String(event.data)) as { t?: string; rooms?: LiveRoom[] };
          if (body.t === 'rooms' && Array.isArray(body.rooms)) {
            applyRooms(body.rooms);
          }
        } catch {
          /* ignore malformed frames */
        }
      };
      socket.onclose = () => {
        lobbyLiveRef.current = false;
        setLobbyLive(false);
        if (!closed) retry = window.setTimeout(connect, 3000);
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => {
      closed = true;
      lobbyLiveRef.current = false;
      window.clearInterval(ping);
      if (retry) window.clearTimeout(retry);
      socket?.close();
    };
  }, []);

  // Polling stays as a fallback for deployments without a WebSocket URL.
  // One second keeps counts fresh; unchanged data never touches state.
  useEffect(() => {
    const base = config.apiBaseUrl?.replace(/\/+$/, '');
    if (!base) return;
    let cancelled = false;
    const load = async () => {
      if (lobbyLiveRef.current) return;
      try {
        const response = await fetch(`${base}/lobby/rooms`, { headers: { accept: 'application/json' } });
        if (!response.ok) return;
        const body = (await response.json()) as { rooms?: LiveRoom[] };
        if (!cancelled && Array.isArray(body.rooms)) {
          applyRooms(body.rooms);
        }
      } catch {
        /* keep the demo rooms until the server answers */
      }
    };
    void load();
    const timer = window.setInterval(load, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const sourceRooms = liveRooms ?? (isRealtimeConfigured ? [] : DEMO_ROOMS);

  const rooms = useMemo(
    () =>
      sourceRooms.filter((room) => {
        if (langFilter !== 'all' && room.language !== langFilter) return false;
        if (themeFilter !== 'all' && !room.tags.includes(themeFilter)) return false;
        if (query && !room.name.toLowerCase().includes(query.toLowerCase()) && !room.code.toLowerCase().includes(query.toLowerCase())) return false;
        return true;
      }),
    [sourceRooms, langFilter, themeFilter, query],
  );

  const openRoom = (room: DemoRoom, quick = false) => {
    setPendingRoom({
      quick,
      name: room.name,
      roundSeconds: room.roundSeconds,
      language: room.language,
      categories: room.tags,
      isPublic: !room.private,
      maxPlayers: room.maxPlayers,
      pointsGoal: room.pointsGoal,
      code: room.code,
      intent: 'join',
    });
    rememberRoom(room.code);
    go(`/room/${room.code}`);
  };

  const quickPlay = () => {
    setQuickLang(lang || 'en');
    setQuickOpen(true);
  };
  const confirmQuickPlay = () => {
    const chosen = (quickLang || lang || 'en') as 'en' | 'fr' | 'ar' | 'ary';
    const open = sourceRooms.find((r) => !r.private && r.language === chosen && r.players < r.maxPlayers && (!r.phase || r.phase === 'lobby'));
    if (open) {
      setQuickOpen(false);
      openRoom(open, true);
      return;
    }
    const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    setPendingRoom({
      name: tr('Quick play', 'Partie rapide', 'لعب سريع'),
      roundSeconds: systemSettings.defaultRoundSeconds,
      language: chosen,
      categories: [],
      isPublic: true,
      maxPlayers: systemSettings.defaultMaxPlayers,
      pointsGoal: systemSettings.defaultPointsGoal,
      code,
      intent: 'create',
      quick: true,
    });
    setQuickOpen(false);
    rememberRoom(code);
    go(`/room/${code}`);
  };

  const joinCode = () => {
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length < 4) {
      toast(tr('Enter at least 4 characters.', 'Entrez au moins 4 caractères.', 'أدخل 4 أحرف على الأقل.'), 'error');
      return;
    }
    setPendingRoom({
      name: `Room ${clean}`,
      roundSeconds: 80,
      language: 'en',
      categories: [],
      isPublic: true,
      maxPlayers: 20,
      pointsGoal: 300,
      code: clean,
      intent: 'join',
    });
    go(`/room/${clean}`);
  };

  if (createMode) {
    return <CreateRoom />;
  }

  return (
    <PageShell>
      <PageHeader
        kicker={tr('The lobby', 'Le hall', 'الردهة')}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {tr('Ready to doodle,', 'Prêt à gribouiller,', 'مستعد للرسم،')} <bdi>{profile.displayName.split(' ')[0]}</bdi>{lang === 'ar' ? '؟' : '?'}
            <LevelBadge level={profile.level} />
          </span>
        }
        subtitle={tr('Pick a room, invite your people, and turn a blank canvas into chaos.', 'Choisissez un salon, invitez vos amis et transformez une toile blanche en chaos.', 'اختر غرفة، ادعُ أصدقاءك، وحوّل اللوحة البيضاء إلى فوضى.')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ConnectionBadge status={lobbyLive ? 'live' : isRealtimeConfigured ? 'reconnecting' : 'practice'} />
            {liveRooms && (
              <Badge tone="accent">
                <Icon name="users" size={10} /> {rooms.reduce((sum, room) => sum + room.players, 0)} {tr('players in rooms', 'joueurs en salle', 'لاعب في الغرف')}
              </Badge>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_330px]">
        <div className="min-w-0 space-y-5">
          {/* quick actions */}
          <div className="grid gap-3 sm:grid-cols-3">
            <button onClick={quickPlay} className="group relative overflow-hidden rounded-2xl border border-accent/40 bg-[linear-gradient(140deg,#A3162D,#5C0A17)] p-4 text-start shadow-[0_18px_40px_-20px_rgba(229,72,88,0.8)] transition hover:brightness-110">
              <span className="absolute -end-5 -top-5 h-20 w-20 rounded-full bg-white/10 blur-xl" />
              <span className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-white"><Icon name="play" size={17} /></span>
                <Icon name="arrowRight" size={16} className="text-white/70 transition group-hover:translate-x-0.5 rtl:rotate-180" />
              </span>
              <span className="mt-3 block font-display text-sm font-bold text-white">{t('quickPlay')}</span>
              <span className="mt-0.5 block text-[11px] text-white/65">{tr('Jump into a game', 'Lancez-vous', 'ابدأ اللعب فورًا')}</span>
            </button>

            <button onClick={() => { window.location.hash = '/lobby?create=1'; }} className="group rounded-2xl border border-line bg-card/80 p-4 text-start transition hover:border-accent/50 hover:bg-card-2">
              <span className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name="plus" size={18} /></span>
                <Icon name="arrowRight" size={16} className="text-muted transition group-hover:translate-x-0.5 rtl:rotate-180" />
              </span>
              <span className="mt-3 block font-display text-sm font-bold text-cream">{t('createRoom')}</span>
              <span className="mt-0.5 block text-[11px] text-muted">{tr('Set your own rules', 'Vos propres règles', 'حدد قواعدك')}</span>
            </button>

            <div className="rounded-2xl border border-line bg-card/80 p-4">
              <span className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold/12 text-gold"><Icon name="link" size={17} /></span>
                <Icon name="key" size={16} className="text-muted" />
              </span>
              <div className="mt-3 flex items-center gap-1.5">
                <input
                  value={code}
                  onChange={(event) => { const raw = event.target.value.toUpperCase(); const marker = '#/ROOM/'; const at = raw.indexOf(marker); const segment = at >= 0 ? raw.slice(at + marker.length) : raw; setCode(segment.replace(/[^A-Z0-9]/g, '').slice(0, 6)); }}
                  onKeyDown={(event) => event.key === 'Enter' && joinCode()}
                  placeholder={tr('Room code', 'Code du salon', 'رمز الغرفة')}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-ink-2 px-2 font-mono text-xs uppercase tracking-widest text-cream placeholder:font-body placeholder:tracking-normal placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
                  aria-label="Room code"
                />
                <Button size="sm" onClick={joinCode} className="h-8 px-2.5" aria-label="Join room"><Icon name="arrowRight" size={15} className="rtl:rotate-180" /></Button>
              </div>
              <span className="mt-1.5 block text-[11px] text-muted">{t('joinRoom')}</span>
            </div>
          </div>

          {/* room browser */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 p-4">
              <div>
                <h2 className="font-display text-base font-bold">{tr('Public rooms', 'Salons publics', 'الغرف العامة')}</h2>
                <p className="mt-0.5 text-[11px] text-muted">
                  {liveRooms
                    ? tr('Live rooms on your server - pick one and jump in.', 'Salons en direct sur votre serveur - choisissez-en un.', 'غرف مباشرة على خادمك - اختر واحدة وانطلق.')
                    : tr('Themed previews - every card opens a playable room.', 'Aperçus thématiques - chaque carte ouvre un salon jouable.', 'معاينات بثيمات - كل بطاقة تفتح غرفة قابلة للعب.')}
                </p>
              </div>
              <div className="relative">
                <Icon name="search" size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={tr('Search rooms…', 'Chercher…', 'ابحث…')}
                  className="h-9 w-48 rounded-xl border border-line bg-ink-2/70 ps-8 pe-3 text-xs text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
                  aria-label="Search rooms"
                />
              </div>
            </div>

            <div className="space-y-2 border-b border-line/70 px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-[10px] uppercase tracking-wider text-muted">{t('language')}</span>
                {LANG_FILTERS.map((filter) => (
                  <Chip key={filter.id} active={langFilter === filter.id} onClick={() => setLangFilter(filter.id)}>{filter.id === 'all' ? t('all') : filter.label}</Chip>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-[10px] uppercase tracking-wider text-muted">{tr('Theme', 'Thème', 'الثيم')}</span>
                {THEME_FILTERS.map((theme) => (
                  <Chip key={theme} active={themeFilter === theme} onClick={() => setThemeFilter(theme)} className="capitalize">
                    {theme === 'all' ? t('all') : categoryLabel(theme, lang)}
                  </Chip>
                ))}
              </div>
            </div>

            {rooms.length === 0 ? (
              <EmptyState
                icon="search"
                title={tr('No rooms match those filters', 'Aucun salon ne correspond', 'لا توجد غرف مطابقة')}
                text={tr('Try another language or theme, or open your own room.', 'Essayez une autre langue ou ouvrez votre salon.', 'جرّب لغة أو ثيمًا آخر، أو افتح غرفتك.')}
                action={<Button size="sm" icon="plus" onClick={() => { window.location.hash = '/lobby?create=1'; }}>{t('createRoom')}</Button>}
              />
            ) : (
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                {rooms.map((room, index) => {
                  const grad = LOBBY_GRADS[room.code.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % LOBBY_GRADS.length];
                  const fill = Math.min(100, Math.round((room.players / Math.max(1, room.maxPlayers)) * 100));
                  const phase = room.phase ?? 'lobby';
                  const phaseBadge = phase === 'drawing'
                    ? { label: tr('In game', 'En partie', 'جارية'), cls: 'bg-accent text-white' }
                    : phase === 'choosing'
                      ? { label: tr('Choosing word', 'Choix du mot', 'اختيار كلمة'), cls: 'bg-gold text-ink' }
                      : phase === 'roundEnd'
                        ? { label: tr('Round end', 'Fin de manche', 'نهاية الجولة'), cls: 'bg-white/85 text-ink' }
                        : { label: tr('Open', 'Ouvert', 'مفتوحة'), cls: 'bg-success text-ink' };
                  return (
                    <article key={room.code} className="group relative overflow-hidden rounded-2xl border border-line/70 bg-ink-2/50 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-[0_18px_40px_-18px_rgba(229,72,88,0.45)]">
                      <div className="relative h-24 overflow-hidden" style={{ background: grad }}>
                        <RoomDoodle variant={index % 4} className="absolute end-3 top-1/2 h-16 w-20 -translate-y-1/2 opacity-80 transition duration-300 group-hover:scale-110" />
                        <div className="absolute start-3 top-3 flex flex-wrap items-center gap-1.5">
                          <Badge tone="accent">{room.language.toUpperCase()}</Badge>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold ${phaseBadge.cls}`}>
                            <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse-soft" />{phaseBadge.label}
                          </span>
                          {room.private && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur">
                              <Icon name="lock" size={10} />{tr('Private', 'Privé', 'خاص')}
                            </span>
                          )}
                        </div>
                        <div className="absolute bottom-2.5 start-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 py-0.5 pe-2.5 ps-1 text-[10px] font-medium text-white backdrop-blur">
                          <Avatar seed={room.hostAvatar} size={18} />
                          <span className="max-w-[110px] truncate"><bdi>{room.host}</bdi></span>
                          <span className="text-white/60">·</span>
                          <span className="font-mono" dir="ltr">{room.code}</span>
                        </div>
                      </div>
                      <div className="p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="min-w-0 truncate text-sm font-bold text-cream">{room.name}</h3>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-muted">
                            <Icon name="users" size={11} /> {room.players}/{room.maxPlayers}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={fill} aria-valuemin={0} aria-valuemax={100} aria-label={tr('Players', 'Joueurs', 'اللاعبون')}>
                          <div className="h-full rounded-full bg-gradient-to-r from-success via-gold to-accent transition-all duration-500" style={{ width: `${fill}%` }} />
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <Chip className="px-2 py-1 text-[10px]"><Icon name="trophy" size={10} /> {room.pointsGoal > 0 ? `${room.pointsGoal} pts` : '∞'}</Chip>
                          <Chip className="px-2 py-1 text-[10px]"><Icon name="clock" size={10} /> {room.roundSeconds}s</Chip>
                          {(room.tags ?? []).slice(0, 2).map((tag) => (
                            <Chip key={tag} className="px-2 py-1 text-[10px] capitalize">{categoryLabel(tag, lang)}</Chip>
                          ))}
                        </div>
                        <Button className="mt-3 w-full" size="sm" icon="play" onClick={() => openRoom(room)}>
                          {t('join')}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* sidebar */}
        <aside className="min-w-0 space-y-4">
          <Card className="p-4">
            <h2 className="font-display text-sm font-bold">{tr('Recent rooms', 'Salons récents', 'غرف حديثة')}</h2>
            <div className="mt-2 space-y-1">
              {recentRoomCodes.slice(0, 4).map((recentCode) => (
                <button
                  key={recentCode}
                  onClick={() => {
                    setPendingRoom({ name: `Room ${recentCode}`, roundSeconds: 80, language: 'en', categories: [], isPublic: true, maxPlayers: 20, pointsGoal: 300, code: recentCode, intent: 'join', viewResults: true });
                    go(`/room/${recentCode}?results=1`);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-start transition hover:bg-white/5"
                >
                  <span className="font-mono text-xs tracking-widest text-muted">{recentCode}</span>
                  <Icon name="arrowRight" size={13} className="text-muted rtl:rotate-180" />
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-line/60 bg-card/40 px-4 py-3 text-[11px] text-muted">
        <Icon name="sparkles" size={13} className="text-accent" />
        {liveRooms
          ? tr(
              'Live room directory connected. Room codes and settings come straight from the server.',
              'Annuaire des salons connecté. Codes et réglages viennent du serveur.',
              'دليل الغرف متصل. رموز الغرف وإعداداتها تأتي من الخادم.',
            )
          : tr(
              'Demo content: sample rooms and players are themed previews. Connect your server in Settings to list real rooms.',
              'Contenu démo : les salons et joueurs sont des aperçus thématiques. Connectez votre serveur dans Réglages pour lister de vrais salons.',
              'محتوى تجريبي: الغرف واللاعبون معاينات بثيمات. اربط خادمك من الإعدادات لعرض الغرف الحقيقية.',
            )}
      </div>
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title={tr('Quick play', 'Partie rapide', 'لعب سريع')}
        footer={<><Button variant="ghost" onClick={() => setQuickOpen(false)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button><Button icon="play" onClick={confirmQuickPlay}>{tr('Find a room', 'Trouver un salon', 'ابحث عن غرفة')}</Button></>}
      >
        <p className="text-sm text-muted">{tr('Choose the room language. We will join an open room in this language, or create one for you.', 'Choisissez la langue du salon. Nous rejoindrons un salon ouvert dans cette langue, ou nous en créerons un.', 'اختر لغة الغرفة. سننضم إلى غرفة مفتوحة بهذه اللغة، أو ننشئ واحدة لك.')}</p>
        <div className="mt-4">
          <Select label={tr('Language', 'Langue', 'اللغة')} value={quickLang} onChange={(e) => setQuickLang(e.target.value)}>
            <option value="en">English</option>
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
            <option value="ary">Darija</option>
          </Select>
        </div>
      </Modal>
    </PageShell>
  );
}
