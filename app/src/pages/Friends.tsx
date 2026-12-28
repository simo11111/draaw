import { useEffect, useMemo, useState } from 'react';
import { dedupeFriends, socialErrorText, useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, ConnectionBadge, EmptyState, Icon, LevelBadge, Modal, VipBadge, AdminBadge } from '../components/ui';
import { searchSocialPlayers, socialEnabled, type SocialProfile } from '../lib/social';

const PRESENCE_LABEL: Record<'online' | 'in_room' | 'offline', [string, string, string]> = {
  online: ['Online', 'En ligne', 'متصل'],
  in_room: ['In a room', 'Dans un salon', 'في غرفة'],
  offline: ['Offline', 'Hors ligne', 'غير متصل'],
};

export function Friends() {
  const {
    friends,
    requests,
    roomInvites,
    blocked,
    socialError,
    socialLoading,
    socialReady,
    refreshSocial,
    joinInvite,
    dismissInvite,
    setDmFriend,
    dmUnread,
    systemSettings,
    profile,
    sendFriendRequestToId,
    acceptRequest,
    rejectRequest,
    removeFriend,
    blockUser,
    unblockUser,
    go,
    tr,
    lang,
    cloudUser,
    isGuest,
  } = useApp();
  const [tab, setTab] = useState<'friends' | 'requests' | 'blocked'>('friends');
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<SocialProfile[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const [blockTarget, setBlockTarget] = useState<{ userId: string; name: string; username: string } | null>(null);

  const uniqueFriends = useMemo(() => dedupeFriends(friends), [friends]);
  const incoming = requests.filter((request) => request.direction === 'in');
  const outgoing = requests.filter((request) => request.direction === 'out');
  const visibleFriends = uniqueFriends.filter((friend) => !onlineOnly || friend.online);
  const onlineCount = uniqueFriends.filter((friend) => friend.online).length;

  // Debounced live search (2+ characters) against the Worker social index.
  useEffect(() => {
    const term = search.trim();
    if (term.length < 2) {
      setResults(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    if (!socialEnabled()) {
      setResults(null);
      setSearching(false);
      setSearchError(socialErrorText({ code: 'unconfigured', message: '' }, lang));
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      void searchSocialPlayers(term).then(({ players, error }) => {
        if (cancelled) return;
        setSearching(false);
        if (error) {
          setSearchError(socialErrorText(error, lang));
          setResults(null);
          return;
        }
        setResults(
          (players ?? []).filter(
            (player) =>
              player.id !== profile.id &&
              player.username.toLowerCase() !== profile.username.toLowerCase() &&
              !blocked.some((item) => item.userId === player.id),
          ),
        );
      });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, profile.id, profile.username, blocked, lang]);

  const friendFor = (player: { id: string; username: string }) =>
    uniqueFriends.find((friend) => friend.userId === player.id) ??
    uniqueFriends.find((friend) => friend.username.toLowerCase() === player.username.toLowerCase());

  const errorBanner = socialError ? (
    <Card className="mb-5 flex flex-wrap items-start gap-2 border-danger/30 bg-danger/5 px-4 py-3 text-[11px] leading-relaxed text-danger">
      <span role="alert" className="flex min-w-0 flex-1 items-start gap-2">
        <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">{socialErrorText(socialError, lang)}</span>
      </span>
      <Button size="sm" variant="secondary" icon="refresh" onClick={refreshSocial}>
        {tr('Retry', 'Réessayer', 'إعادة المحاولة')}
      </Button>
    </Card>
  ) : null;

  const readOnlyHint = !socialReady ? (
    <Card className="mb-5 flex items-start gap-2 border-gold/30 bg-gold/5 px-4 py-3 text-[11px] leading-relaxed text-gold">
      <Icon name="refresh" size={13} className="mt-0.5 shrink-0 animate-spin" />
      {tr(
        'Connecting your live social profile… Friends and presence appear as soon as the connection is ready.',
        'Connexion de votre profil social en direct… Amis et présence s’afficheront dès que la connexion sera prête.',
        'جارٍ ربط ملفك الاجتماعي المباشر… ستظهر الأصدقاء وحالة الاتصال بمجرد جاهزية الاتصال.',
      )}
    </Card>
  ) : null;

  return (
    <PageShell className="max-w-6xl">
      <PageHeader
        kicker={tr('Your circle', 'Votre cercle', 'دائرتك')}
        title={tr('Friends', 'Amis', 'الأصدقاء')}
        subtitle={tr(
          'Good games are better with someone to blame for the impossible words.',
          'Les bons jeux sont meilleurs avec quelqu’un à blâmer pour les mots impossibles.',
          'الألعاب الجيدة أفضل مع صديق تلومه على الكلمات المستحيلة.',
        )}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ConnectionBadge status={cloudUser ? 'live' : isGuest && socialReady ? 'live' : 'practice'} />
            <Badge tone="success">
              <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse-soft" /> {onlineCount} {tr('online', 'en ligne', 'متصل')}
            </Badge>
          </div>
        }
      />

      {errorBanner}
      {readOnlyHint}

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="relative">
          <Icon name="search" size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={tr('Search players by name or username…', 'Cherchez un joueur par nom ou pseudo…', 'ابحث عن لاعب بالاسم أو اسم المستخدم…')}
            className="h-11 w-full rounded-xl border border-line bg-ink-2/70 ps-10 pe-3.5 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
            aria-label={tr('Search players', 'Rechercher des joueurs', 'ابحث عن لاعبين')}
            maxLength={40}
          />
          {searching && <Icon name="refresh" size={15} className="absolute end-3.5 top-1/2 -translate-y-1/2 animate-spin text-muted" />}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRequestsOpen(true)}
            aria-label={tr('Friend requests', 'Demandes d’ami', 'طلبات الصداقة')}
            title={tr('Friend requests', 'Demandes d’ami', 'طلبات الصداقة')}
            className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-gold/50 bg-gold/[0.08] text-gold transition hover:bg-gold/20 focus-ring"
          >
            <Icon name="bell" size={18} />
            {incoming.length > 0 && (
              <span className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-black text-ink shadow-[0_0_10px_rgba(245,198,107,0.7)]">{incoming.length > 9 ? '9+' : incoming.length}</span>
            )}
          </button>
          <Button variant="secondary" icon="users" onClick={() => go('/lobby')}>
            {tr('Find players in rooms', 'Trouver dans les salons', 'ابحث في الغرف')}
          </Button>
        </div>
      </div>

      {search.trim().length > 0 && (
        <Card className="mb-5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/60 px-4 py-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
              {tr('Search results', 'Résultats', 'نتائج البحث')}
            </span>
            {results && <Badge tone="neutral">{results.length}</Badge>}
          </div>
          {search.trim().length < 2 ? (
            <div className="px-4 py-5 text-xs text-muted">
              {tr('Type at least 2 characters to search.', 'Saisissez au moins 2 caractères pour rechercher.', 'اكتب حرفين على الأقل للبحث.')}
            </div>
          ) : searching ? (
            <div className="flex items-center gap-2.5 px-4 py-5 text-xs text-muted" role="status">
              <Icon name="refresh" size={14} className="animate-spin" />
              {tr('Searching players…', 'Recherche de joueurs…', 'جارٍ البحث عن لاعبين…')}
            </div>
          ) : searchError ? (
            <div className="flex items-start gap-2 px-4 py-5 text-xs text-danger" role="alert">
              <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {searchError}
            </div>
          ) : results && results.length === 0 ? (
            <div className="flex items-center gap-2 px-4 py-5 text-xs text-muted">
              <Icon name="user" size={14} /> {tr('No player found with that name.', 'Aucun joueur trouvé avec ce nom.', 'لا يوجد لاعب بهذا الاسم.')}
            </div>
          ) : results ? (
            <div className="divide-y divide-line/40">
              {results.map((player) => {
                const friend = friendFor(player);
                const incoming = requests.find((request) => request.direction === 'in' && (request.userId === player.id || request.username.toLowerCase() === player.username.toLowerCase()));
                const outgoingRequest = requests.find((request) => request.direction === 'out' && (request.userId === player.id || request.username.toLowerCase() === player.username.toLowerCase()));
                const isBlocked = blocked.some((item) => item.userId === player.id);
                return (
                  <div key={player.id} className={`animate-message-in flex flex-wrap items-center gap-3 px-4 py-2.5 ${player.isVip && systemSettings.vipEnabled && systemSettings.vipBannerEnabled ? 'vip-row' : ''}`}>
                    <button
                      type="button"
                      className="shrink-0 rounded-full transition hover:scale-105 focus-ring"
                      onClick={() => go(`/profile/${player.username}`)}
                      aria-label={tr(`View ${player.displayName}'s profile`, `Voir le profil de ${player.displayName}`, `عرض ملف ${player.displayName}`)}
                      title={tr('View profile', 'Voir le profil', 'عرض الملف')}
                    >
                      <Avatar seed={player.avatar} imageUrl={player.avatarUrl} bg={player.avatarColor} config={player.avatarConfig} name={player.displayName} size={34} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(player as any).vipFrame} admin={(player as any).role === 'admin'} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => go(`/profile/${player.username}`)}
                          className="min-w-0 truncate text-left text-xs font-semibold transition hover:underline focus-ring rounded"
                          aria-label={tr(`View ${player.displayName}'s profile`, `Voir le profil de ${player.displayName}`, `عرض ملف ${player.displayName}`)}
                        >
                          <span className={player.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}>{player.displayName}</span>
                        </button>
                        {player.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                        <LevelBadge level={player.level} size="sm" />
                      </div>
                      <div className="truncate text-[10px] text-muted">
                        @{player.username}
                        {player.country ? ` · ${player.country}` : ''}
                      </div>
                    </div>
                    {isBlocked ? (
                      <Badge tone="danger">{tr('Blocked', 'Bloqué', 'محظور')}</Badge>
                    ) : friend ? (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <Button size="sm" variant="ghost" icon="trash" onClick={() => setRemoveTarget({ id: friend.id, name: friend.displayName })}>
                          {tr('Remove', 'Retirer', 'إزالة')}
                        </Button>
                      </div>
                    ) : incoming ? (
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" icon="check" onClick={() => acceptRequest(incoming.id)}>
                          {tr('Accept', 'Accepter', 'قبول')}
                        </Button>
                        <Button size="sm" variant="ghost" icon="x" onClick={() => rejectRequest(incoming.id)}>
                          {tr('Decline', 'Refuser', 'رفض')}
                        </Button>
                      </div>
                    ) : outgoingRequest ? (
                      <div className="flex items-center gap-1.5">
                        <Badge tone="neutral">
                          <Icon name="clock" size={11} /> {tr('Pending', 'En attente', 'قيد الانتظار')}
                        </Badge>
                        <Button size="sm" variant="ghost" onClick={() => rejectRequest(outgoingRequest.id)}>
                          {tr('Cancel', 'Annuler', 'إلغاء')}
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          icon="plus"
                          disabled={!socialReady}
                          onClick={() => sendFriendRequestToId(player.id)}
                        >
                          {tr('Add friend', 'Ajouter', 'إضافة صديق')}
                        </Button>
                        <button
                          type="button"
                          onClick={() => setBlockTarget({ userId: player.id, name: player.displayName, username: player.username })}
                          className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-danger/15 hover:text-danger"
                          aria-label={tr(`Block ${player.displayName}`, `Bloquer ${player.displayName}`, `حظر ${player.displayName}`)}
                          title={tr('Block player', 'Bloquer le joueur', 'حظر اللاعب')}
                        >
                          <Icon name="ban" size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </Card>
      )}

      {roomInvites.length > 0 && (
        <Card className="mb-5 overflow-hidden border-accent/30">
          <div className="flex items-center justify-between border-b border-line/60 bg-accent/5 px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-accent">
              <Icon name="play" size={11} /> {tr('Room invitations', 'Invitations de salon', 'دعوات الغرف')}
            </span>
            <Badge tone="accent">{roomInvites.length}</Badge>
          </div>
          <div className="divide-y divide-line/40">
            {roomInvites.map((roomInvite) => (
              <div key={roomInvite.id} className={`animate-message-in flex flex-wrap items-center gap-3 px-4 py-3 ${roomInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipInviteSpecialEnabled ? 'vip-banner' : ''}`} {...(roomInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipInviteSpecialEnabled ? { 'data-style': roomInvite.senderVipBanner || 'royal' } : {})}>
                <Avatar seed={roomInvite.senderAvatar} imageUrl={(roomInvite as any).senderAvatarUrl} bg={roomInvite.senderAvatarColor} config={(roomInvite as any).senderAvatarConfig} name={roomInvite.senderName} size={36} vip={Boolean(roomInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(roomInvite as any).senderVipFrame} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-cream">
                    <span className={roomInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : ''}><bdi>{roomInvite.senderName}</bdi></span>
                    {roomInvite.senderVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                    <span>{tr('invited you', 'vous a invité', 'دعاك')}</span>
                  </div>
                  <div className="truncate text-[10px] text-muted">
                    {roomInvite.roomName} · <span className="font-mono tracking-wider">{roomInvite.roomCode}</span>
                    {roomInvite.expiresAt && (
                      <>
                        {' · '}
                        {tr('expires', 'expire', 'تنتهي')} {new Date(roomInvite.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </>
                    )}
                  </div>
                </div>
                <Button size="sm" icon="play" onClick={() => joinInvite(roomInvite)}>
                  {tr('Join', 'Rejoindre', 'انضم')}
                </Button>
                <button
                  onClick={() => dismissInvite(roomInvite.id)}
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-cream"
                  aria-label={tr('Dismiss invitation', 'Ignorer l’invitation', 'تجاهل الدعوة')}
                  title={tr('Dismiss', 'Ignorer', 'تجاهل')}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setTab('friends')}
            className={`inline-flex items-center gap-1.5 rounded-pill border px-3.5 py-2 text-xs font-semibold transition ${tab === 'friends' ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted'}`}
          >
            <Icon name="users" size={13} /> {tr('Friends', 'Amis', 'الأصدقاء')} <span className="text-muted">{uniqueFriends.length}</span>
          </button>
          <button
            onClick={() => setTab('requests')}
            className={`inline-flex items-center gap-1.5 rounded-pill border px-3.5 py-2 text-xs font-semibold transition ${tab === 'requests' ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted'}`}
          >
            <Icon name="mail" size={13} /> {tr('Requests', 'Demandes', 'الطلبات')}
            {incoming.length > 0 && (
              <span className="grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] text-white">{incoming.length}</span>
            )}
          </button>
          <button
            onClick={() => setTab('blocked')}
            className={`inline-flex items-center gap-1.5 rounded-pill border px-3.5 py-2 text-xs font-semibold transition ${tab === 'blocked' ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted'}`}
          >
            <Icon name="ban" size={13} /> {tr('Blocked', 'Bloqués', 'المحظورون')} <span className="text-muted">{blocked.length}</span>
          </button>
        </div>
        {tab === 'friends' && (
          <label className="flex items-center gap-2 text-[11px] text-muted">
            <input type="checkbox" checked={onlineOnly} onChange={(event) => setOnlineOnly(event.target.checked)} className="h-3.5 w-3.5 accent-[#E54858]" />
            {tr('Online only', 'En ligne seulement', 'المتصلون فقط')}
          </label>
        )}
      </div>

      {tab === 'friends' ? (
        socialLoading && uniqueFriends.length === 0 ? (
          <div className="mx-auto w-full max-w-3xl space-y-2" aria-busy="true" aria-label={tr('Loading friends', 'Chargement des amis', 'جارٍ تحميل الأصدقاء')}>
            {[0, 1, 2].map((key) => (
              <Card key={key} className="animate-pulse-soft p-4">
                <div className="flex items-start gap-3">
                  <div className="h-14 w-14 rounded-full bg-white/5" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-3 w-2/3 rounded bg-white/5" />
                    <div className="h-2.5 w-1/2 rounded bg-white/5" />
                    <div className="h-2.5 w-1/3 rounded bg-white/5" />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-2">
            {visibleFriends.map((friend) => {
              const presence = friend.presence ?? (friend.online ? 'online' : 'offline');
              const statusLabel = tr(...PRESENCE_LABEL[presence]);
              const dotClass =
                presence === 'in_room' ? 'bg-gold shadow-[0_0_0_3px_rgba(245,198,107,0.18)]' : presence === 'online' ? 'bg-success' : 'bg-muted/50';
              const textClass = presence === 'in_room' ? 'text-gold' : presence === 'online' ? 'text-success' : 'text-muted';
              const inRoom = presence === 'in_room';
              return (
                <Card key={friend.id} className={`group animate-message-in p-3 transition hover:border-accent/40 ${friend.isVip && systemSettings.vipEnabled && systemSettings.vipBannerEnabled ? 'vip-row' : ''}`}>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      className="relative shrink-0 focus-ring rounded-full"
                      onClick={() => go('/profile/' + friend.username)}
                      aria-label={tr(`View ${friend.displayName}'s profile`, `Voir le profil de ${friend.displayName}`, `عرض ملف ${friend.displayName}`)}
                    >
                      <Avatar seed={friend.avatar} bg={friend.avatarColor} imageUrl={friend.avatarUrl} config={(friend as any).avatarConfig} name={friend.displayName} size={48} frame={inRoom ? 'crimson' : 'none'} vip={Boolean(friend.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(friend as any).vipFrame} admin={(friend as any).role === 'admin'} />
                      <span className={`absolute -bottom-0.5 -end-0.5 h-3.5 w-3.5 rounded-full border-2 border-card ${dotClass}`} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className={`truncate text-sm font-semibold ${friend.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}><bdi>{friend.displayName}</bdi></span>
                        {friend.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                        <LevelBadge level={friend.level} size="sm" />
                        {friend.userId && dmUnread[friend.userId] ? (
                          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{dmUnread[friend.userId]}</span>
                        ) : null}
                      </div>
                      <div className="truncate text-[11px] text-muted">@{friend.username}</div>
                      <div className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${textClass}`} title={statusLabel}>
                        <span className={`h-1.5 w-1.5 rounded-full ${presence === 'offline' ? 'bg-muted' : inRoom ? 'bg-gold' : 'bg-success'}`} />
                        <span className="truncate">
                          {statusLabel}
                          {inRoom && friend.roomCode ? <span className="font-mono"> · {friend.roomCode}</span> : null}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button size="sm" variant="ghost" icon="chat" aria-label={tr('Message', 'Message', 'رسالة')} title={tr('Message', 'Message', 'رسالة')} className="px-2" onClick={() => setDmFriend(friend)} />
                      <button
                        type="button"
                        onClick={() => setRemoveTarget({ id: friend.id, name: friend.displayName })}
                        className="grid h-8 w-8 place-items-center rounded-lg text-muted/70 transition hover:bg-white/5 hover:text-cream"
                        aria-label={tr(`Remove ${friend.displayName}`, `Retirer ${friend.displayName}`, `إزالة ${friend.displayName}`)}
                        title={tr('Remove friend', 'Retirer l’ami', 'إزالة الصديق')}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setBlockTarget({ userId: friend.userId ?? friend.id, name: friend.displayName, username: friend.username })}
                        className="grid h-8 w-8 place-items-center rounded-lg text-muted/70 transition hover:bg-danger/15 hover:text-danger"
                        aria-label={tr(`Block ${friend.displayName}`, `Bloquer ${friend.displayName}`, `حظر ${friend.displayName}`)}
                        title={tr('Block player', 'Bloquer le joueur', 'حظر اللاعب')}
                      >
                        <Icon name="ban" size={14} />
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}
            {visibleFriends.length === 0 && !socialLoading && (
              <div className="sm:col-span-2 xl:col-span-3">
                <Card>
                  <EmptyState
                    icon={onlineOnly && uniqueFriends.length > 0 ? 'wifi' : 'users'}
                    title={onlineOnly && uniqueFriends.length > 0 ? tr('No friends online right now', 'Aucun ami en ligne pour le moment', 'لا أصدقاء متصلون الآن') : tr('No friends yet', 'Pas encore d’amis', 'لا أصدقاء بعد')}
                    text={
                      onlineOnly && uniqueFriends.length > 0
                        ? tr('Uncheck “Online only” to see everyone.', 'Décochez « En ligne seulement » pour voir tout le monde.', 'أزل تحديد «المتصلون فقط» لرؤية الجميع.')
                        : socialReady
                          ? tr('Search for players above by username, or meet people in a room.', 'Cherchez des joueurs ci-dessus par pseudo, ou rencontrez du monde en salon.', 'ابحث عن لاعبين أعلاه باسم المستخدم، أو قابل أشخاصًا في غرفة.')
                          : tr('Friends will load once your profile is connected.', 'Les amis se chargeront dès que votre profil sera connecté.', 'سيتم تحميل الأصدقاء بمجرد ربط ملفك.')
                    }
                    action={
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button size="sm" icon="users" onClick={() => go('/lobby')}>
                          {tr('Browse rooms', 'Parcourir les salons', 'تصفح الغرف')}
                        </Button>
                        {!socialReady && (
                          <Button size="sm" variant="secondary" icon="refresh" onClick={refreshSocial}>
                            {tr('Retry', 'Réessayer', 'إعادة المحاولة')}
                          </Button>
                        )}
                      </div>
                    }
                  />
                </Card>
              </div>
            )}
          </div>
        )
      ) : tab === 'requests' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Incoming', 'Reçues', 'الواردة')}</h2>
              <Badge tone="accent">{incoming.length}</Badge>
            </div>
            <div className="divide-y divide-line/40">
              {incoming.map((request) => (
                <div key={request.id} className={`animate-message-in flex items-center gap-2.5 p-3 ${request.isVip && systemSettings.vipEnabled && systemSettings.vipBannerEnabled ? 'vip-row' : ''}`}>
                  <Avatar seed={request.avatar} bg={request.avatarColor} imageUrl={(request as any).avatarUrl} config={(request as any).avatarConfig} name={request.displayName} size={36} vip={Boolean(request.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`truncate text-xs font-semibold ${request.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}>{request.displayName}</span>
                      {request.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                      <LevelBadge level={request.level} size="sm" />
                    </div>
                    <div className="truncate text-[10px] text-muted">@{request.username} · {request.sentAt}</div>
                  </div>
                  <button
                    onClick={() => acceptRequest(request.id)}
                    disabled={!socialReady}
                    className="grid h-8 w-8 place-items-center rounded-lg bg-success/15 text-success transition hover:bg-success/25 disabled:opacity-40"
                    aria-label={tr('Accept friend request', 'Accepter la demande', 'قبول طلب الصداقة')}
                    title={tr('Accept', 'Accepter', 'قبول')}
                  >
                    <Icon name="check" size={15} />
                  </button>
                  <button
                    onClick={() => rejectRequest(request.id)}
                    disabled={!socialReady}
                    className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-muted transition hover:bg-danger/15 hover:text-danger disabled:opacity-40"
                    aria-label={tr('Decline friend request', 'Refuser la demande', 'رفض طلب الصداقة')}
                    title={tr('Decline', 'Refuser', 'رفض')}
                  >
                    <Icon name="x" size={15} />
                  </button>
                </div>
              ))}
              {incoming.length === 0 && (
                <p className="p-6 text-center text-xs text-muted">{tr('No incoming requests.', 'Aucune demande reçue.', 'لا طلبات واردة.')}</p>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Sent', 'Envoyées', 'المرسلة')}</h2>
              <Badge>{outgoing.length}</Badge>
            </div>
            <div className="divide-y divide-line/40">
              {outgoing.map((request) => (
                <div key={request.id} className="flex items-center gap-2.5 p-3">
                  <Avatar seed={request.avatar} bg={request.avatarColor} imageUrl={(request as any).avatarUrl} config={(request as any).avatarConfig} name={request.displayName} size={36} vip={Boolean(request.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} />
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-xs font-semibold ${request.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}>{request.displayName}</div>
                    <div className="truncate text-[10px] text-muted">@{request.username} · {tr('waiting', 'en attente', 'قيد الانتظار')} · {request.sentAt}</div>
                  </div>
                  <Button size="sm" variant="ghost" disabled={!socialReady} onClick={() => rejectRequest(request.id)}>
                    {tr('Cancel', 'Annuler', 'إلغاء')}
                  </Button>
                </div>
              ))}
              {outgoing.length === 0 && (
                <p className="p-6 text-center text-xs text-muted">{tr('No sent requests.', 'Aucune demande envoyée.', 'لا طلبات مرسلة.')}</p>
              )}
            </div>
          </Card>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Blocked players', 'Joueurs bloqués', 'اللاعبون المحظورون')}</h2>
              <p className="mt-0.5 text-[10px] text-muted/80">
                {tr('Blocked players cannot find you or send requests.', 'Les joueurs bloqués ne peuvent plus vous trouver ni vous envoyer de demandes.', 'لا يمكن للاعبين المحظورين العثور عليك أو إرسال طلبات.')}
              </p>
            </div>
            <Badge tone="danger">{blocked.length}</Badge>
          </div>
          <div className="divide-y divide-line/40">
            {blocked.map((item) => (
              <div key={item.userId} className={`flex items-center gap-2.5 p-3 ${item.isVip && systemSettings.vipEnabled && systemSettings.vipBannerEnabled ? 'vip-row' : ''}`}>
                <Avatar seed={item.avatar} bg={item.avatarColor} imageUrl={(item as any).avatarUrl} config={(item as any).avatarConfig} name={item.displayName} size={36} vip={Boolean(item.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} />
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-xs font-semibold ${item.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : ''}`}>{item.displayName}</div>
                  {item.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                  <div className="truncate text-[10px] text-muted">@{item.username}</div>
                </div>
                <Button size="sm" variant="secondary" icon="check" disabled={!socialReady} onClick={() => unblockUser(item.userId)}>
                  {tr('Unblock', 'Débloquer', 'إلغاء الحظر')}
                </Button>
              </div>
            ))}
            {blocked.length === 0 && (
              <p className="p-6 text-center text-xs text-muted">{tr('You have not blocked anyone.', 'Vous n’avez bloqué personne.', 'لم تحظر أي شخص.')}</p>
            )}
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title={tr('Remove friend?', 'Retirer cet ami ?', 'إزالة هذا الصديق؟')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoveTarget(null)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button>
            <Button
              variant="danger"
              icon="trash"
              onClick={() => {
                if (removeTarget) removeFriend(removeTarget.id);
                setRemoveTarget(null);
              }}
            >
              {tr('Remove', 'Retirer', 'إزالة')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {tr(
            `${removeTarget?.name ?? 'This player'} will be removed from your friends. You can always send a new request later.`,
            `${removeTarget?.name ?? 'Ce joueur'} sera retiré de vos amis. Vous pourrez toujours renvoyer une demande plus tard.`,
            `ستتم إزالة ${removeTarget?.name ?? 'هذا اللاعب'} من أصدقائك. يمكنك دائمًا إرسال طلب جديد لاحقًا.`,
          )}
        </p>
      </Modal>

      <Modal
        open={Boolean(blockTarget)}
        onClose={() => setBlockTarget(null)}
        title={tr('Block player?', 'Bloquer ce joueur ?', 'حظر هذا اللاعب؟')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBlockTarget(null)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button>
            <Button
              variant="danger"
              icon="ban"
              disabled={!socialReady}
              onClick={() => {
                if (blockTarget) blockUser(blockTarget.userId);
                setBlockTarget(null);
              }}
            >
              {tr('Block', 'Bloquer', 'حظر')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {tr(
            `${blockTarget?.name ?? 'This player'} (@${blockTarget?.username ?? ''}) will be removed from your friends and can no longer find you or send requests. You can unblock them later.`,
            `${blockTarget?.name ?? 'Ce joueur'} (@${blockTarget?.username ?? ''}) sera retiré de vos amis et ne pourra plus vous trouver ni vous envoyer de demandes. Vous pourrez le débloquer plus tard.`,
            `ستتم إزالة ${blockTarget?.name ?? 'هذا اللاعب'} (@${blockTarget?.username ?? ''}) من أصدقائك ولن يتمكن من العثور عليك أو إرسال طلبات. يمكنك إلغاء الحظر لاحقًا.`,
          )}
        </p>
      </Modal>
          <Modal
        open={requestsOpen}
        onClose={() => setRequestsOpen(false)}
        title={tr('Friend requests', 'Demandes d’ami', 'طلبات الصداقة')}
      >
        <div className="space-y-4">
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{tr('Incoming', 'Reçues', 'الواردة')} ({incoming.length})</h3>
            {incoming.length === 0 ? (
              <p className="py-2 text-sm text-muted">{tr('No incoming requests.', 'Aucune demande reçue.', 'لا طلبات واردة.')}</p>
            ) : (
              <ul className="space-y-2">
                {incoming.map((request) => (
                  <li key={request.id} className={`flex items-center gap-2.5 rounded-xl border border-line/60 p-2.5 ${request.isVip && systemSettings.vipEnabled && systemSettings.vipBannerEnabled ? 'vip-row' : ''}`}>
                    <button type="button" className="shrink-0 rounded-full focus-ring" onClick={() => { setRequestsOpen(false); go(`/profile/${request.username}`); }} aria-label={tr(`View ${request.displayName}'s profile`, `Voir le profil de ${request.displayName}`, `عرض ملف ${request.displayName}`)}>
                      <Avatar seed={request.avatar} bg={request.avatarColor} imageUrl={(request as any).avatarUrl} config={(request as any).avatarConfig} name={request.displayName} size={38} vip={Boolean(request.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(request as any).vipFrame} admin={(request as any).role === 'admin'} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className={`truncate text-sm font-semibold ${request.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}>{request.displayName}</span>
                        {request.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                        {(request as any).role === 'admin' && <AdminBadge />}
                      </div>
                      <div className="truncate text-[11px] text-muted" dir="ltr">@{request.username} · {request.sentAt}</div>
                    </div>
                    <Button size="sm" icon="check" className="shrink-0 px-2" disabled={!socialReady} onClick={() => acceptRequest(request.id)} aria-label={tr('Accept', 'Accepter', 'قبول')} />
                    <Button size="sm" variant="ghost" icon="x" className="shrink-0 px-2" disabled={!socialReady} onClick={() => rejectRequest(request.id)} aria-label={tr('Decline', 'Refuser', 'رفض')} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">{tr('Sent', 'Envoyées', 'المرسلة')} ({outgoing.length})</h3>
            {outgoing.length === 0 ? (
              <p className="py-2 text-sm text-muted">{tr('No sent requests.', 'Aucune demande envoyée.', 'لا طلبات مرسلة.')}</p>
            ) : (
              <ul className="space-y-2">
                {outgoing.map((request) => (
                  <li key={request.id} className="flex items-center gap-2.5 rounded-xl border border-line/60 p-2.5">
                    <Avatar seed={request.avatar} bg={request.avatarColor} imageUrl={(request as any).avatarUrl} config={(request as any).avatarConfig} name={request.displayName} size={38} vip={Boolean(request.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(request as any).vipFrame} admin={(request as any).role === 'admin'} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-cream">{request.displayName}</div>
                      <div className="truncate text-[11px] text-muted" dir="ltr">@{request.username} · {tr('waiting', 'en attente', 'قيد الانتظار')}</div>
                    </div>
                    <Button size="sm" variant="ghost" disabled={!socialReady} onClick={() => rejectRequest(request.id)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Modal>
</PageShell>
  );
}
