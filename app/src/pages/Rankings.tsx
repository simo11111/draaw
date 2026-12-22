import { useMemo, useState } from 'react';
import { rankForLevel, useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Chip, Icon, LevelBadge, RankEmblem, Select } from '../components/ui';
import { LADDER, type LadderPlayer } from '../data/demo';
import { flagEmoji } from '../lib/format';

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
  const { profile, friends, tr } = useApp();
  const [scope, setScope] = useState<Scope>('global');
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState(profile.country);

  const you: LadderPlayer = {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    avatar: profile.avatar,
    country: profile.country,
    level: profile.level,
    xp: profile.xp,
    wins: profile.wins,
    points: profile.points,
    trend: 3,
  };

  const list = useMemo(() => {
    let base = [...LADDER, you];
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
  }, [scope, country, friends, profile.username, you]);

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
        action={<div className="flex flex-wrap items-center gap-2"><Badge tone="gold"><Icon name="clock" size={10} /> {tr('Season ends in 12d', 'Fin dans 12j', 'ينتهي بعد 12 يوم')}</Badge><Chip icon="users">{tr('9,431 online', '9 431 en ligne', '9,431 متصل')}</Chip></div>}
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
                <div key={player.id} className="flex flex-col items-center">
                  {place === 1 && <Icon name="crown" size={22} className="mb-1 text-gold" />}
                  <div className="relative mb-1.5">
                    <Avatar seed={player.avatar} name={player.displayName} size={place === 1 ? 64 : 48} frame={place === 1 ? 'gold' : place === 2 ? 'silver' : 'bronze'} />
                    <span className={`absolute -bottom-1 start-1/2 grid h-5 w-5 -translate-x-1/2 place-items-center rounded-full border-2 border-card font-display text-[9px] font-extrabold ${place === 1 ? 'bg-gold text-[#2b1a05]' : place === 2 ? 'bg-[#c7c9d1] text-[#2a2b31]' : 'bg-[#b87b52] text-[#2a1608]'}`}>{place}</span>
                  </div>
                  <div className="max-w-full truncate text-center text-xs font-bold text-cream sm:text-sm">{player.displayName}</div>
                  <div className="mb-1 text-[10px] text-muted">{player.points.toLocaleString()} pts</div>
                  <div className={`relative flex w-full items-start justify-center rounded-t-xl border border-b-0 pt-2 ${heights[index]} ${place === 1 ? 'border-gold/40 bg-gradient-to-b from-gold/15 to-transparent' : 'border-line bg-gradient-to-b from-accent/10 to-transparent'}`}>
                    <RankEmblem tier={rank} size={place === 1 ? 36 : 28} />
                  </div>
                </div>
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
          {myPosition > 0 ? <span>You are <span className="font-bold text-cream">#{myPosition}</span> in this board</span> : <span>You are not ranked here yet</span>}
        </div>
      </div>

      {/* table */}
      <Card className="overflow-hidden">
        <div className="hidden items-center gap-3 border-b border-line/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted sm:flex">
          <span className="w-8 text-center">#</span>
          <span className="flex-1">Player</span>
          <span className="w-16 text-center">Level</span>
          <span className="w-20 text-end">XP</span>
          <span className="w-16 text-end">Wins</span>
          <span className="w-20 text-end">Points</span>
          <span className="w-12 text-end">+/-</span>
        </div>
        <div className="divide-y divide-line/40">
          {searched.map((player) => {
            const place = list.findIndex((p) => p.id === player.id) + 1;
            const rank = rankForLevel(player.level);
            const isYou = player.id === profile.id;
            return (
              <div key={player.id} className={`flex items-center gap-2.5 px-3 py-2.5 transition hover:bg-white/[0.025] sm:gap-3 sm:px-4 ${isYou ? 'bg-accent/[0.06]' : ''}`}>
                <span className={`w-8 text-center font-display text-sm font-bold ${place === 1 ? 'text-gold' : place <= 3 ? 'text-cream' : 'text-muted'}`}>{place}</span>
                <div className="relative shrink-0">
                  <Avatar seed={player.avatar} name={player.displayName} size={32} frame={isYou ? profile.avatarFrame : 'none'} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-cream">{player.displayName}</span>
                    {isYou && <Badge tone="accent">you</Badge>}
                  </div>
                  <div className="text-[10px] text-muted">@{player.username} · {flagEmoji(player.country)} {player.country}</div>
                </div>
                <div className="hidden items-center gap-1.5 sm:flex">
                  <RankEmblem tier={rank} size={22} />
                  <LevelBadge level={player.level} size="sm" />
                </div>
                <span className="hidden w-20 text-end text-[11px] text-muted sm:block">{player.xp.toLocaleString()}</span>
                <span className="hidden w-16 text-end text-[11px] text-cream sm:block">{player.wins}</span>
                <span className="w-20 text-end font-display text-xs font-bold text-cream">{player.points.toLocaleString()}</span>
                <span className={`w-12 text-end text-[10px] font-semibold ${player.trend > 0 ? 'text-success' : player.trend < 0 ? 'text-danger' : 'text-muted'}`}>
                  {player.trend > 0 ? `▲${player.trend}` : player.trend < 0 ? `▼${Math.abs(player.trend)}` : '–'}
                </span>
                <span className="sm:hidden"><LevelBadge level={player.level} size="sm" /></span>
              </div>
            );
          })}
        </div>
        {searched.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <Icon name="search" size={26} className="text-muted/50" />
            <p className="text-sm text-muted">No players on this board yet.</p>
            <Button size="sm" variant="secondary" onClick={() => setQuery('')}>Clear search</Button>
          </div>
        )}
      </Card>

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-line/60 bg-card/40 px-4 py-3 text-[11px] leading-relaxed text-muted">
        <Icon name="database" size={13} className="mt-0.5 shrink-0 text-accent" />
        {tr(
          'Demo leaderboard: sample players are shown until Supabase is connected. Real rankings are computed from server-validated match results.',
          'Classement démo : des joueurs d’exemple sont affichés jusqu’à la connexion de Supabase. Les vrais classements viennent des résultats validés par le serveur.',
          'ترتيب تجريبي: يظهر لاعبون نموذجيون حتى ربط Supabase. الترتيب الحقيقي يُحسب من نتائج المباريات التي يتحقق منها الخادم.',
        )}
      </div>
    </PageShell>
  );
}
