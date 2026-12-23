import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Chip, ConnectionBadge, EmptyState, Icon, LevelBadge, Progress } from '../components/ui';
import { RoomDoodle } from '../components/Art';
import { DEMO_ROOMS, LADDER, type DemoRoom } from '../data/demo';
import { CATEGORY_META } from '../game/words';
import { config, isRealtimeConfigured, isSupabaseConfigured } from '../config';
import { fetchLeaderboard } from '../lib/supabase';
import { setAmbient, stopAmbient } from '../lib/audio';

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
}

const LANG_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'en', label: 'English' },
  { id: 'fr', label: 'Français' },
  { id: 'ar', label: 'العربية' },
  { id: 'ary', label: 'Darija' },
];

const THEME_FILTERS = ['all', 'animals', 'food', 'culture', 'places', 'sports', 'objects', 'nature'];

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
  };
}

export function Lobby() {
  const { profile, friends, settings, t, tr, go, setPendingRoom, rememberRoom, recentRoomCodes, toast, sendRoomInvite } = useApp();
  // A quiet ambient pad while browsing the lobby, gone when the page closes.
  useEffect(() => {
    setAmbient(settings.sound && settings.music, settings.soundVolumes);
    return () => stopAmbient();
  }, [settings.sound, settings.music, settings.soundVolumes]);
  const [langFilter, setLangFilter] = useState('all');
  const [themeFilter, setThemeFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const [liveRooms, setLiveRooms] = useState<DemoRoom[] | null>(null);
  const [lobbyLive, setLobbyLive] = useState(false);
  const roomsSignature = useRef('');
  const applyRooms = (incoming: LiveRoom[]) => {
    const filtered = incoming.filter((room) => room.players > 0);
    const signature = JSON.stringify(filtered);
    if (signature === roomsSignature.current) return;
    roomsSignature.current = signature;
    setLiveRooms(filtered.map(toDemoRoom));
  };
  const [topPlayers, setTopPlayers] = useState(() => (isSupabaseConfigured ? [] : LADDER.slice(0, 3)));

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

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void fetchLeaderboard('weekly', 3).then((rows) => {
      if (cancelled || !rows) return;
      setTopPlayers(
        rows.map((row) => ({
          id: row.user_id,
          username: row.profiles?.username ?? 'player',
          displayName: row.profiles?.display_name ?? 'Player',
          avatar: row.profiles?.avatar_seed ?? 'fox',
          country: row.profiles?.country ?? row.country ?? '',
          level: row.profiles?.level ?? 1,
          xp: row.profiles?.xp ?? 0,
          wins: row.wins,
          points: row.points,
          trend: (row.previous_rank ?? row.rank ?? 0) - (row.rank ?? 0),
        })),
      );
    });
    return () => {
      cancelled = true;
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

  const openRoom = (room: DemoRoom) => {
    setPendingRoom({
      name: room.name,
      roundSeconds: room.roundSeconds,
      language: room.language,
      categories: room.tags,
      isPublic: !room.private,
      maxPlayers: room.maxPlayers,
      pointsGoal: room.pointsGoal,
      code: room.code,
    });
    rememberRoom(room.code);
    go(`/room/${room.code}`);
  };

  const quickPlay = () => {
    setPendingRoom({
      name: 'Quick play',
      roundSeconds: 80,
      language: 'en',
      categories: [],
      isPublic: false,
      maxPlayers: 20,
      pointsGoal: 300,
      code: 'QUICK1',
      autoStart: true,
    });
    go('/room/QUICK1');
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
    });
    rememberRoom(clean);
    go(`/room/${clean}`);
  };

  const onlineFriends = friends.filter((friend) => friend.online);

  return (
    <PageShell>
      <PageHeader
        kicker={tr('The lobby', 'Le hall', 'الردهة')}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {tr('Ready to doodle', 'Prêt à gribouiller', 'مستعد للرسم')}, {profile.displayName.split(' ')[0]}?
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

            <button onClick={() => go('/create')} className="group rounded-2xl border border-line bg-card/80 p-4 text-start transition hover:border-accent/50 hover:bg-card-2">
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
                  onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 6))}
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
                  <Chip key={filter.id} active={langFilter === filter.id} onClick={() => setLangFilter(filter.id)}>{filter.label}</Chip>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-[10px] uppercase tracking-wider text-muted">{tr('Theme', 'Thème', 'الثيم')}</span>
                {THEME_FILTERS.map((theme) => (
                  <Chip key={theme} active={themeFilter === theme} onClick={() => setThemeFilter(theme)} className="capitalize">
                    {theme === 'all' ? t('all') : CATEGORY_META[theme as keyof typeof CATEGORY_META]?.en ?? theme}
                  </Chip>
                ))}
              </div>
            </div>

            {rooms.length === 0 ? (
              <EmptyState
                icon="search"
                title={tr('No rooms match those filters', 'Aucun salon ne correspond', 'لا توجد غرف مطابقة')}
                text={tr('Try another language or theme, or open your own room.', 'Essayez une autre langue ou ouvrez votre salon.', 'جرّب لغة أو ثيمًا آخر، أو افتح غرفتك.')}
                action={<Button size="sm" icon="plus" onClick={() => go('/create')}>{t('createRoom')}</Button>}
              />
            ) : (
              <div className="grid gap-3 p-4 sm:grid-cols-2">
                {rooms.map((room, index) => (
                  <article key={room.code} className="group rounded-xl border border-line/70 bg-ink-2/40 p-3 transition hover:border-accent/40 hover:bg-ink-2/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-card">
                          <RoomDoodle variant={index} className="h-6 w-7" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-cream">{room.name}</h3>
                          <div className="flex items-center gap-1 text-[10px] text-muted">
                            <Avatar seed={room.hostAvatar} size={12} /> {room.host} · <span className="font-mono">{room.code}</span>
                          </div>
                        </div>
                      </div>
                      <Badge tone="accent">{room.language.toUpperCase()}</Badge>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <Chip className="px-2 py-1 text-[10px]"><span className="h-1 w-1 rounded-full bg-success animate-pulse-soft" /> <Icon name="users" size={10} /> {room.players}/{room.maxPlayers}</Chip>
                      <Chip className="px-2 py-1 text-[10px]"><Icon name="trophy" size={10} /> {room.pointsGoal > 0 ? `${room.pointsGoal} pts` : '∞'}</Chip>
                      <Chip className="px-2 py-1 text-[10px]"><Icon name="clock" size={10} /> {room.roundSeconds}s</Chip>
                      <div className="flex-1" />
                      <Button size="sm" variant="secondary" className="h-7 px-2.5 text-[11px]" onClick={() => openRoom(room)}>
                        {t('join')}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* sidebar */}
        <aside className="min-w-0 space-y-4">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">{tr('Friends online', 'Amis en ligne', 'الأصدقاء المتصلون')}</h2>
              <span className="inline-flex items-center gap-1 text-[10px] text-success"><span className="h-1.5 w-1.5 rounded-full bg-success" />{onlineFriends.length}</span>
            </div>
            <div className="mt-3 space-y-2">
              {onlineFriends.slice(0, 4).map((friend) => (
                <div key={friend.id} className="flex items-center gap-2.5">
                  <div className="relative">
                    <Avatar seed={friend.avatar} name={friend.displayName} size={32} />
                    <span className="absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-success" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-cream">{friend.displayName}</div>
                    <div className="truncate text-[10px] text-muted">{friend.status}</div>
                  </div>
                  <button
                    onClick={() => {
                      if (recentRoomCodes.length === 0) {
                        toast(tr('Open a room first, then invite friends.', 'Ouvrez un salon avant d’inviter.', 'افتح غرفة أولاً ثم ادعُ أصدقاءك.'), 'error');
                        return;
                      }
                      sendRoomInvite(friend, recentRoomCodes[0]);
                    }}
                    className="rounded-lg border border-line px-2 py-1 text-[10px] text-muted transition hover:border-accent/50 hover:text-cream"
                  >
                    {tr('Invite', 'Inviter', 'دعوة')}
                  </button>
                </div>
              ))}
              {onlineFriends.length === 0 && <p className="text-xs text-muted">{tr('No friends online right now.', 'Aucun ami en ligne.', 'لا يوجد أصدقاء متصلون الآن.')}</p>}
            </div>
            <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => go('/friends')}>{t('friends')} <Icon name="arrowRight" size={13} className="rtl:rotate-180" /></Button>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">{tr('Your progress', 'Progression', 'تقدمك')}</h2>
              <Badge tone="gold">{profile.level}</Badge>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Avatar seed={profile.avatar} name={profile.displayName} size={46} frame={profile.avatarFrame} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{profile.displayName}</div>
                <div className="text-[10px] text-muted">{profile.matches} {t('matches')} · {profile.wins} {t('wins')}</div>
              </div>
            </div>
            <Progress className="mt-3" value={profile.xp % 500} max={500} />
            <div className="mt-1.5 flex justify-between text-[10px] text-muted"><span>{profile.xp % 500}/500 XP</span><span>{profile.points.toLocaleString()} pts</span></div>
          </Card>

          <Card className="p-4">
            <h2 className="font-display text-sm font-bold">{tr('Recent rooms', 'Salons récents', 'غرف حديثة')}</h2>
            <div className="mt-2 space-y-1">
              {recentRoomCodes.slice(0, 4).map((recentCode) => (
                <button
                  key={recentCode}
                  onClick={() => {
                    setPendingRoom({ name: `Room ${recentCode}`, roundSeconds: 80, language: 'en', categories: [], isPublic: true, maxPlayers: 20, pointsGoal: 300, code: recentCode });
                    go(`/room/${recentCode}`);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-start transition hover:bg-white/5"
                >
                  <span className="font-mono text-xs tracking-widest text-muted">{recentCode}</span>
                  <Icon name="arrowRight" size={13} className="text-muted rtl:rotate-180" />
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">{tr('Top this week', 'Top de la semaine', 'الأفضل هذا الأسبوع')}</h2>
              {!isSupabaseConfigured && <span className="rounded bg-white/5 px-1.5 py-0.5 text-[8px] uppercase tracking-wider text-muted">{tr('preview', 'aperçu', 'معاينة')}</span>}
            </div>
            <div className="mt-2 space-y-2">
              {topPlayers.map((player, index) => (
                <div key={player.id} className="flex items-center gap-2">
                  <span className={`w-3 text-[10px] font-bold ${index === 0 ? 'text-gold' : 'text-muted'}`}>{index + 1}</span>
                  <Avatar seed={player.avatar} size={24} />
                  <span className="min-w-0 flex-1 truncate text-xs text-cream">{player.displayName}</span>
                  <span className="font-display text-[10px] font-bold text-muted">{player.points.toLocaleString()}</span>
                </div>
              ))}
              {topPlayers.length === 0 && <p className="text-xs text-muted">{tr('No ranked players yet.', 'Aucun joueur classé.', 'لا لاعبين مصنفين بعد.')}</p>}
            </div>
            <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => go('/rankings')}>{t('rankings')}</Button>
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
    </PageShell>
  );
}
