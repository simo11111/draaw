import { useEffect, useMemo, useState } from 'react';
import { rankForLevel, useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Chip, Icon, LevelBadge, RankEmblem, Select, VipBadge, AdminBadge } from '../components/ui';
import type { LadderPlayer } from '../data/demo';
import { flagEmoji } from '../lib/format';
import { isSupabaseConfigured } from '../config';
import { fetchLeaderboard, type LadderRow } from '../lib/supabase';

type Scope = 'global' | 'weekly' | 'monthly' | 'friends' | 'country' | 'season';

const SCOPES: { id: Scope; label: string; icon: 'globe' | 'refresh' | 'clock' | 'users' | 'flag' | 'sparkles' }[] = [
  { id: 'global', label: 'Global', icon: 'globe' },
  { id: 'weekly', label: 'Weekly', icon: 'refresh' },
  { id: 'monthly', label: 'Monthly', icon: 'clock' },
  { id: 'friends', label: 'Friends', icon: 'users' },
  { id: 'country', label: 'Country', icon: 'flag' },
  { id: 'season', label: 'Season', icon: 'sparkles' },
];

export function Rankings() {
  const { profile, friends, requests, blocked, tr, go, sendFriendRequest, acceptRequest, systemSettings } = useApp();
  const [scope, setScope] = useState<Scope>('global');
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState(profile.country);
  const [liveRows, setLiveRows] = useState<LadderRow[] | null>(null);
  const [liveState, setLiveState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const you: LadderPlayer = {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    avatar: profile.avatar,
    avatarUrl: profile.avatarUrl,
    avatarConfig: profile.avatarConfig,
    isVip: profile.isVip,
    vipFrame: (profile as any).vipFrame,
    role: profile.role,
    country: profile.country,
    level: profile.level,
    xp: profile.xp,
    wins: profile.wins,
    points: profile.points,
    trend: 3,
  };

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLiveRows(null);
      setLiveState('idle');
      return;
    }
    let cancelled = false;
    setLiveState('loading');
    const period = scope === 'friends' ? 'global' : scope === 'country' ? 'global' : scope;
    const options =
      scope === 'friends'
        ? { userIds: [profile.id, ...friends.map((friend) => friend.userId).filter((id): id is string => Boolean(id))] }
        : scope === 'country'
          ? { country }
          : {};
    void fetchLeaderboard(period, 50, options).then((rows) => {
      if (cancelled) return;
      setLiveRows(rows);
      setLiveState(rows ? 'ready' : 'error');
    });
    // Silent refresh so scores and friends state stay current without a reload.
    const timer = window.setInterval(() => {
      void fetchLeaderboard(period, 50, options).then((rows) => {
        if (!cancelled && rows) setLiveRows(rows);
      });
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [scope, country, profile.id, friends]);

  const liveList: LadderPlayer[] = useMemo(
    () =>
      (liveRows ?? [])
        .filter((row) => !row.profiles?.status || row.profiles.status === 'active')
        .map((row) => ({
        id: row.user_id,
        username: row.profiles?.username ?? 'player',
        displayName: row.profiles?.display_name ?? 'Player',
        avatar: row.profiles?.avatar_seed || 'fox',
        avatarUrl: row.profiles?.avatar_url ?? undefined,
        avatarConfig: row.profiles?.avatar_config ?? undefined,
        isVip: Boolean(row.profiles?.is_vip && (!row.profiles?.vip_until || Date.parse(row.profiles.vip_until) > Date.now())),
        vipFrame: row.profiles?.vip_frame || 'ring',
        role: row.profiles?.role ?? 'player',
        country: row.profiles?.country ?? row.country ?? '',
        level: row.profiles?.level ?? 1,
        xp: row.profiles?.xp ?? 0,
        wins: row.wins,
        points: row.points,
        trend: (row.previous_rank ?? row.rank ?? 0) - (row.rank ?? 0),
      })),
    [liveRows],
  );

  const list = useMemo(() => {
    if (isSupabaseConfigured) return liveList;
    // Never present seeded/demo accounts as real competitors on the live board.
    let base = [you];
    if (scope === 'friends') {
      const names = new Set([...friends.map((f) => f.username), profile.username]);
      base = base.filter((player) => names.has(player.username));
    }
    if (scope === 'country') base = base.filter((player) => player.country === country);
    switch (scope) {
      case 'weekly':
        return base.sort((a, b) => b.trend - a.trend || b.points - a.points);
      case 'monthly':
        return base.sort((a, b) => b.wins - a.wins || b.points - a.points);
      case 'season':
        return base.sort((a, b) => b.xp - a.xp);
      case 'friends':
        return base.sort((a, b) => b.points - a.points);
      case 'country':
        return base.sort((a, b) => b.points - a.points);
      default:
        return base.sort((a, b) => b.points - a.points);
    }
  }, [scope, country, friends, profile.username, you, liveList]);

  const searched = query
    ? list.filter((player) => player.displayName.toLowerCase().includes(query.toLowerCase()) || player.username.toLowerCase().includes(query.toLowerCase()))
    : list;
  const top = list.slice(0, 3);
  const myPosition = list.findIndex((player) => player.id === profile.id) + 1;

  const podiumOrder = [top[1], top[0], top[2]].filter(Boolean);

  return (
    <PageShell className="max-w-6xl">
      <PageHeader
        kicker={tr('Season 4 · Crimson Tide', 'Saison 4 · Marée écarlate', 'الموسم 4 · المد القرمزي')}
        title={tr('The rankings', 'Le classement', 'الترتيب')}
        subtitle={tr('Every guess, every line, every win. See where you stand against the world.', 'Chaque réponse, chaque trait, chaque victoire. Voyez votre place face au monde.', 'كل تخمين، كل خط، كل فوز. اعرف موقعك أمام العالم.')}
        action={<div className="flex flex-wrap items-center gap-2"><Badge tone="gold"><Icon name="clock" size={10} /> {tr('Season 4', 'Saison 4', 'الموسم 4')}</Badge><Chip icon="users">{friends.filter((friend) => friend.online).length} {tr('friends online', 'amis en ligne', 'أصدقاء متصلون')}</Chip></div>}
      />

      <div className="no-scrollbar mb-5 flex gap-1.5 overflow-x-auto">
        {SCOPES.map((item) => (
          <button
            key={item.id}
            onClick={() => setScope(item.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-pill border px-3.5 py-2 text-xs font-semibold transition ${scope === item.id ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted hover:text-cream'}`}
          >
            <Icon name={item.icon} size={13} />
            {item.label}
          </button>
        ))}
      </div>

      {/* podium */}
      {top.length === 3 && (
        <Card className="relative mb-5 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_100%_at_50%_0%,rgba(163,22,45,0.22),transparent_70%)]" />
          <div className="relative grid grid-cols-3 items-end gap-2 px-3 pb-0 pt-8 sm:gap-4 sm:px-8">
            {podiumOrder.map((player, index) => {
              const place = top.findIndex((p) => p.id === player.id) + 1;
              const heights = ['h-16', 'h-24', 'h-12'];
              const rank = rankForLevel(player.level);
                return (
                <button type="button" key={player.id} onClick={() => go(`/profile/${player.username}`)} className="flex flex-col items-center rounded-2xl p-1 transition hover:bg-white/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
                  {place === 1 && <Icon name="crown" size={22} className="mb-1 text-gold" />}
                  <div className="relative mb-1.5">
                    <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} name={player.displayName} size={place === 1 ? 64 : 48} frame={place === 1 ? 'gold' : place === 2 ? 'silver' : 'bronze'} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(player as any).vipFrame} admin={(player as any).role === 'admin'} />
                    <span className={`absolute -bottom-1 start-1/2 grid h-5 w-5 -translate-x-1/2 place-items-center rounded-full border-2 border-card font-display text-[9px] font-extrabold ${place === 1 ? 'bg-gold text-[#2b1a05]' : place === 2 ? 'bg-[#c7c9d1] text-[#2a2b31]' : 'bg-[#b87b52] text-[#2a1608]'}`}>{place}</span>
                  </div>
                  <div className="max-w-full truncate text-center text-xs font-bold text-cream sm:text-sm">{player.displayName}</div>
                  <div className="mb-1 text-[10px] text-muted">{player.points.toLocaleString()} pts</div>
                  <div className={`relative flex w-full items-start justify-center rounded-t-xl border border-b-0 pt-2 ${heights[index]} ${place === 1 ? 'border-gold/40 bg-gradient-to-b from-gold/15 to-transparent' : 'border-line bg-gradient-to-b from-accent/10 to-transparent'}`}>
                    <RankEmblem tier={rank} size={place === 1 ? 36 : 28} />
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* filters */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Icon name="search" size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr('Find a player…', 'Chercher un joueur…', 'ابحث عن لاعب…')}
              className="h-9 w-52 rounded-xl border border-line bg-ink-2/70 ps-8 pe-3 text-xs text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
              aria-label="Search players"
            />
          </div>
          {(scope === 'country' || scope === 'global') && (
            <div className="w-36">
              <Select value={country} onChange={(event) => { setCountry(event.target.value); setScope('country'); }} aria-label="Country">
                {['MA', 'FR', 'AE', 'TN', 'JP', 'BR', 'NG', 'DK'].map((code) => <option key={code} value={code}>{flagEmoji(code)} {code}</option>)}
              </Select>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted">
          {myPosition > 0 ? <span>{tr(`You are #${myPosition} in this board`, `Vous êtes #${myPosition} dans ce classement`, `أنت في المرتبة #${myPosition} في هذا الترتيب`)}</span> : <span>{tr('You are not ranked here yet', 'Vous n’êtes pas encore classé ici', 'لست مصنفاً هنا بعد')}</span>}
        </div>
      </div>

      {/* table */}
      <Card className="overflow-hidden">
        <div className="hidden items-center gap-3 border-b border-line/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted sm:grid sm:grid-cols-[2rem_minmax(0,1fr)_5rem_6rem_4.5rem_6rem_3rem_7.5rem]">
          <span className="text-center">#</span>
          <span>{tr('Player', 'Joueur', 'اللاعب')}</span>
          <span className="text-center">{tr('Level', 'Niveau', 'المستوى')}</span>
          <span className="text-end">XP</span>
          <span className="text-end">{tr('Wins', 'Victoires', 'انتصارات')}</span>
          <span className="text-end">{tr('Points', 'Points', 'النقاط')}</span>
          <span className="text-end">+/-</span>
          <span />
        </div>
        <div className="divide-y divide-line/40">
          {searched.map((player) => {
            const place = list.findIndex((p) => p.id === player.id) + 1;
            const isYou = player.id === profile.id;
            const friend = friends.find((f) => f.userId === player.id || f.id === player.id || f.username.toLowerCase() === player.username.toLowerCase());
            const incoming = requests.find((r) => r.direction === 'in' && (r.userId === player.id || r.username.toLowerCase() === player.username.toLowerCase()));
            const outgoing = requests.find((r) => r.direction === 'out' && (r.userId === player.id || r.username.toLowerCase() === player.username.toLowerCase()));
            const blockedPlayer = blocked.some((b) => b.userId === player.id || b.username.toLowerCase() === player.username.toLowerCase());
            return (
              <div key={player.id} className={`grid grid-cols-[2rem_minmax(0,1fr)_5.5rem_7.5rem] items-center gap-3 px-3 py-2.5 transition hover:bg-white/[0.025] sm:grid-cols-[2rem_minmax(0,1fr)_5rem_6rem_4.5rem_6rem_3rem_7.5rem] sm:px-4 ${isYou ? 'bg-accent/[0.06]' : ''}`}>
                <span className={`text-center font-display text-sm font-bold ${place === 1 ? 'text-gold' : place <= 3 ? 'text-cream' : 'text-muted'}`}>{place}</span>
                <button type="button" onClick={() => go(`/profile/${player.username}`)} className="flex min-w-0 items-center gap-2.5 text-start sm:gap-3">
                  <div className="relative shrink-0">
                    <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} name={player.displayName} size={32} frame={isYou ? profile.avatarFrame : 'none'} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(player as any).vipFrame} admin={(player as any).role === 'admin'} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`truncate text-xs font-semibold ${player.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}>{player.displayName}</span>
                      {(player as any).role === 'admin' && <AdminBadge />}
                {player.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                      {isYou && <Badge tone="accent">{tr('You', 'Vous', 'أنت')}</Badge>}
                      <span className="sm:hidden"><LevelBadge level={player.level} size="sm" /></span>
                    </div>
                    <div className="truncate text-[10px] text-muted" dir="ltr">@{player.username} · {flagEmoji(player.country)} {player.country}</div>
                  </div>
                </button>
                <div className="hidden items-center justify-center sm:flex">
                  <LevelBadge level={player.level} size="sm" />
                </div>
                <span className="hidden text-end text-[11px] text-muted sm:block">{player.xp.toLocaleString()}</span>
                <span className="hidden text-end text-[11px] text-cream sm:block">{player.wins}</span>
                <span className="flex flex-col items-end leading-tight">
                  <span className="font-display text-xs font-bold tabular-nums text-cream">{player.points.toLocaleString()}</span>
                  <span className="text-[8px] font-semibold uppercase tracking-wider text-muted">pts</span>
                </span>
                <span className={`hidden text-end text-[10px] font-semibold sm:block ${player.trend > 0 ? 'text-success' : player.trend < 0 ? 'text-danger' : 'text-muted'}`}>
                  {player.trend > 0 ? `+${player.trend}` : player.trend < 0 ? `-${Math.abs(player.trend)}` : '·'}
                </span>
                <div className="justify-self-end">
                {isYou ? (
                  <span className="block w-10" />
                ) : blockedPlayer ? (
                  <Badge tone="danger">{tr('Blocked', 'Bloqué', 'محظور')}</Badge>
                ) : friend ? (
                  <Button size="sm" variant="secondary" icon="check" disabled className="!h-8 !px-2.5 !text-[10px]">
                    <span className="hidden sm:inline">{tr('Friends', 'Amis', 'أصدقاء')}</span>
                  </Button>
                ) : incoming ? (
                  <Button size="sm" icon="check" onClick={() => acceptRequest(incoming.id)} className="!h-8 !px-2.5 !text-[10px]">
                    <span className="hidden sm:inline">{tr('Accept', 'Accepter', 'قبول')}</span>
                  </Button>
                ) : outgoing ? (
                  <Button size="sm" variant="ghost" icon="clock" disabled className="!h-8 !px-2.5 !text-[10px]">
                    <span className="hidden sm:inline">{tr('Pending', 'En attente', 'قيد الانتظار')}</span>
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" icon="plus" onClick={() => sendFriendRequest(player.username)} className="!h-8 !px-2.5 !text-[10px]">
                    <span className="hidden sm:inline">{tr('Add', 'Ajouter', 'إضافة')}</span>
                  </Button>
                )}
                </div>
              </div>
            );
          })}
        </div>
        {searched.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <Icon name={liveState === 'loading' ? 'refresh' : 'search'} size={26} className={liveState === 'loading' ? 'animate-spin text-accent' : 'text-muted/50'} />
            <p className="text-sm text-muted">
              {query
                ? tr('No player matches that search.', 'Aucun joueur ne correspond.', 'لا لاعب يطابق البحث.')
                : liveState === 'loading'
                  ? tr('Loading the live leaderboard…', 'Chargement du classement…', 'جارٍ تحميل الترتيب…')
                  : liveState === 'error'
                    ? tr('The leaderboard could not be loaded. Check your connection and try again.', 'Le classement n’a pas pu être chargé. Vérifiez votre connexion.', 'تعذر تحميل الترتيب. تحقق من اتصالك وحاول مجددًا.')
                    : isSupabaseConfigured
                      ? tr('No ranked players yet. Finish a match to appear here.', 'Aucun joueur classé. Terminez une partie pour apparaître.', 'لا لاعبين مصنفين بعد. أكمل مباراة لتظهر هنا.')
                      : tr('No players on this board yet.', 'Aucun joueur sur ce tableau.', 'لا لاعبين في هذا الجدول بعد.')}
            </p>
            {query && <Button size="sm" variant="secondary" onClick={() => setQuery('')}>{tr('Clear search', 'Effacer', 'مسح البحث')}</Button>}
          </div>
        )}
      </Card>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-line/60 bg-card/40 px-4 py-3 text-[11px] leading-relaxed text-muted">
        <Icon name="database" size={13} className="mt-0.5 shrink-0 text-accent" />
        {isSupabaseConfigured
          ? liveState === 'loading'
            ? tr('Loading live rankings…', 'Chargement du classement…', 'جارٍ تحميل الترتيب…')
            : liveState === 'error'
              ? tr('The live leaderboard is unavailable right now. Nothing is invented to fill the gap.', 'Le classement en direct est indisponible. Rien n’est inventé pour combler le vide.', 'الترتيب المباشر غير متاح الآن. لا يتم اختراع بيانات لملء الفراغ.')
              : tr('Live rankings: computed by the server from validated match results.', 'Classement en direct : calculé par le serveur à partir des résultats validés.', 'ترتيب مباشر: يحسبه الخادم من نتائج المباريات الموثقة.')
          : tr(
              'Demo leaderboard: sample players are shown until Supabase is connected. Real rankings are computed from server-validated match results.',
              'Classement démo : des joueurs d’exemple sont affichés jusqu’à la connexion de Supabase. Les vrais classements viennent des résultats validés par le serveur.',
              'ترتيب تجريبي: يظهر لاعبون نموذجيون حتى ربط Supabase. الترتيب الحقيقي يُحسب من نتائج المباريات التي يتحقق منها الخادم.',
            )}
      </div>
    </PageShell>
  );
}
