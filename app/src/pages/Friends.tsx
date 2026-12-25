import { useEffect, useState } from 'react';
import { dedupeFriends, useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, ConnectionBadge, EmptyState, Icon, LevelBadge, Modal } from '../components/ui';
import { LADDER } from '../data/demo';
import { isSupabaseConfigured } from '../config';
import { searchCloudProfiles, type CloudPublicProfile } from '../lib/supabase';

interface SearchPlayer {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  level: number;
  country: string;
}

export function Friends() {
  const { friends, requests, roomInvites, roomInvitesError, joinInvite, dismissInvite, sendRoomInvite, profile, sendFriendRequest, acceptRequest, rejectRequest, removeFriend, toast, go, tr, recentRoomCodes, cloudUser } = useApp();
  const [tab, setTab] = useState<'friends' | 'requests'>('friends');
  const [search, setSearch] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const [cloudResults, setCloudResults] = useState<CloudPublicProfile[] | null>(null);
  const [searching, setSearching] = useState(false);

  const incoming = requests.filter((request) => request.direction === 'in');
  const outgoing = requests.filter((request) => request.direction === 'out');
  const uniqueFriends = dedupeFriends(friends);
  const visibleFriends = uniqueFriends.filter((friend) => (!onlineOnly || friend.online));

  useEffect(() => {
    const term = search.trim();
    if (!isSupabaseConfigured || term.length < 2) {
      setCloudResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchCloudProfiles(term).then((rows) => {
        if (cancelled) return;
        setCloudResults(rows);
        setSearching(false);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  const results: SearchPlayer[] = search.trim()
    ? isSupabaseConfigured
      ? (cloudResults ?? [])
          .filter((player) => player.username !== profile.username)
          .map((player) => ({
            id: player.id,
            username: player.username,
            displayName: player.display_name,
            avatar: player.avatar_seed,
            level: player.level,
            country: player.country ?? '',
          }))
      : LADDER.filter((player) =>
          player.username !== profile.username &&
          (player.username.toLowerCase().includes(search.toLowerCase()) || player.displayName.toLowerCase().includes(search.toLowerCase())),
        ).slice(0, 5)
    : [];

  const invite = (friend: (typeof friends)[number]) => {
    if (recentRoomCodes.length === 0) {
      toast('Open a room first, then invite friends', 'error');
      return;
    }
    sendRoomInvite(friend, recentRoomCodes[0]);
  };
  const inviteByUsername = (username: string) => {
    const friend = friends.find((item) => item.username === username);
    if (friend) invite(friend);
    else toast('That player is not in your friends list yet.', 'error');
  };

  return (
    <PageShell className="max-w-6xl">
      <PageHeader
        kicker={tr('Your circle', 'Votre cercle', 'دائرتك')}
        title={tr('Friends', 'Amis', 'الأصدقاء')}
        subtitle={tr('Good games are better with someone to blame for the impossible words.', 'Les bons jeux sont meilleurs avec quelqu’un à blâmer pour les mots impossibles.', 'الألعاب الجيدة أفضل مع صديق تلومه على الكلمات المستحيلة.')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ConnectionBadge status={cloudUser ? 'live' : 'practice'} />
            <Badge tone="success"><span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse-soft" /> {uniqueFriends.filter((f) => f.online).length} {tr('online', 'en ligne', 'متصل')}</Badge>
          </div>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="relative">
          <Icon name="search" size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={tr('Search players by name or username…', 'Cherchez un joueur…', 'ابحث عن لاعب بالاسم…')}
            className="h-11 w-full rounded-xl border border-line bg-ink-2/70 ps-10 pe-3.5 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
            aria-label="Search players"
          />
        </div>
        <Button variant="secondary" icon="users" onClick={() => go('/lobby')}>{tr('Find players in rooms', 'Trouver dans les salons', 'ابحث في الغرف')}</Button>
      </div>

      {search.trim() && (
        <Card className="mb-5 overflow-hidden">
          <div className="border-b border-line/60 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">{tr('Search results', 'Résultats', 'نتائج البحث')}</div>
          {results.length === 0 ? (
            <div className="px-4 py-6 text-sm text-muted">
              {searching
                ? tr('Searching players…', 'Recherche de joueurs…', 'جارٍ البحث عن لاعبين…')
                : isSupabaseConfigured
                  ? tr('No public player found with that name.', 'Aucun joueur public trouvé.', 'لا لاعب عام بهذا الاسم.')
                  : tr('No player found with that name.', 'Aucun joueur trouvé.', 'لا يوجد لاعب بهذا الاسم.')}
            </div>
          ) : (
            <div className="divide-y divide-line/40">
              {results.map((player) => {
                const isFriend = uniqueFriends.some((friend) => friend.username === player.username);
                const incoming = requests.find((request) => request.username === player.username && request.direction === 'in');
                const isPending = requests.some((request) => request.username === player.username);
                return (
                  <div key={player.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar seed={player.avatar} name={player.displayName} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5"><span className="truncate text-xs font-semibold">{player.displayName}</span><LevelBadge level={player.level} size="sm" /></div>
                      <div className="text-[10px] text-muted">@{player.username} · {player.country}</div>
                    </div>
                    {isFriend ? (
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="secondary" icon="play" onClick={() => inviteByUsername(player.username)}>Invite</Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${player.displayName} from friends`}
                          onClick={() => {
                            const friend = friends.find((item) => item.username === player.username);
                            if (friend) setRemoveTarget({ id: friend.id, name: friend.displayName });
                          }}
                        >
                          <Icon name="trash" size={14} />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant={isPending && !incoming ? 'ghost' : 'primary'}
                        icon={incoming ? 'check' : isPending ? 'clock' : 'plus'}
                        disabled={isPending && !incoming}
                        onClick={() => (incoming ? acceptRequest(incoming.id) : sendFriendRequest(player.username))}
                      >
                        {incoming ? 'Accept' : isPending ? 'Pending' : 'Add'}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {roomInvitesError && roomInvites.length === 0 && (
        <Card className="mb-5 flex items-start gap-2 border-gold/30 bg-gold/5 px-4 py-3 text-[11px] leading-relaxed text-gold">
          <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
          {tr(
            'Room invitations are waiting for a database update. Invites start working once the room_invites table is applied.',
            'Les invitations attendent une mise à jour de la base. Elles fonctionneront dès que la table room_invites sera appliquée.',
            'دعوات الغرف تنتظر تحديث قاعدة البيانات. ستعمل بعد إضافة جدول room_invites.',
          )}
        </Card>
      )}

      {roomInvites.length > 0 && (
        <Card className="mb-5 overflow-hidden border-accent/30">
          <div className="flex items-center justify-between border-b border-line/60 bg-accent/5 px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-accent"><Icon name="play" size={11} /> {tr('Room invitations', 'Invitations de salon', 'دعوات الغرف')}</span>
            <Badge tone="accent">{roomInvites.length}</Badge>
          </div>
          <div className="divide-y divide-line/40">
            {roomInvites.map((roomInvite) => (
              <div key={roomInvite.id} className="animate-message-in flex items-center gap-3 px-4 py-3">
                <Avatar seed={roomInvite.senderAvatar} name={roomInvite.senderName} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-cream">
                    {roomInvite.senderName} {tr('invited you', 'vous a invité', 'دعاك')}
                  </div>
                  <div className="truncate text-[10px] text-muted">{roomInvite.roomName} · <span className="font-mono tracking-wider">{roomInvite.roomCode}</span></div>
                </div>
                <Button size="sm" icon="play" onClick={() => joinInvite(roomInvite)}>{tr('Join', 'Rejoindre', 'انضم')}</Button>
                <button onClick={() => dismissInvite(roomInvite.id)} className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-cream" aria-label="Dismiss invitation">
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button onClick={() => setTab('friends')} className={`inline-flex items-center gap-1.5 rounded-pill border px-3.5 py-2 text-xs font-semibold transition ${tab === 'friends' ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted'}`}>
            <Icon name="users" size={13} /> {tr('Friends', 'Amis', 'الأصدقاء')} <span className="text-muted">{friends.length}</span>
          </button>
          <button onClick={() => setTab('requests')} className={`inline-flex items-center gap-1.5 rounded-pill border px-3.5 py-2 text-xs font-semibold transition ${tab === 'requests' ? 'border-accent/60 bg-accent/15 text-cream' : 'border-line bg-card/50 text-muted'}`}>
            <Icon name="mail" size={13} /> {tr('Requests', 'Demandes', 'الطلبات')} {incoming.length > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] text-white">{incoming.length}</span>}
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
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleFriends.map((friend) => (
            <Card key={friend.id} className="group animate-message-in p-4 transition hover:border-accent/40">
              <div className="flex items-start gap-3">
                <div className="relative">
                  <Avatar seed={friend.avatar} imageUrl={friend.avatarUrl} name={friend.displayName} size={56} frame={friend.online ? 'crimson' : 'none'} />
                  <span className={`absolute -bottom-0.5 -end-0.5 h-3.5 w-3.5 rounded-full border-2 border-card ${friend.online ? 'bg-success' : 'bg-muted/50'}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5"><span className="truncate text-sm font-semibold text-cream">{friend.displayName}</span><LevelBadge level={friend.level} size="sm" /></div>
                  <div className="text-[11px] text-muted">@{friend.username}</div>
                  <div className={`mt-1.5 flex items-center gap-1.5 text-[11px] ${friend.online ? 'text-success' : 'text-muted'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${friend.online ? 'bg-success' : 'bg-muted'}`} />
                    <span>{friend.online ? friend.status : tr('Offline', 'Hors ligne', 'غير متصل')}</span>
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Button size="sm" variant="secondary" icon="play" onClick={() => invite(friend)}>{tr('Invite', 'Inviter', 'دعوة')}</Button>
                <Button size="sm" variant="secondary" icon="chat" onClick={() => { go('/profile/' + friend.username); }}>{tr('Message', 'Message', 'رسالة')}</Button>
                <Button size="sm" variant="ghost" icon="trash" onClick={() => setRemoveTarget({ id: friend.id, name: friend.displayName })}>{tr('Remove', 'Retirer', 'إزالة')}</Button>
              </div>
            </Card>
          ))}
          {visibleFriends.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3">
              <Card><EmptyState icon="users" title={tr('No friends to show', 'Aucun ami à afficher', 'لا أصدقاء للعرض')} text={tr('Search for players above or meet people in a room.', 'Cherchez des joueurs ci-dessus ou rencontrez du monde en salon.', 'ابحث عن لاعبين أعلاه أو قابل أشخاصًا في غرفة.')} action={<Button size="sm" icon="search" onClick={() => go('/lobby')}>Browse rooms</Button>} /></Card>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('Incoming', 'Reçues', 'الواردة')}</h2>
              <Badge tone="accent">{incoming.length}</Badge>
            </div>
            <div className="divide-y divide-line/40">
              {incoming.map((request) => (
                <div key={request.id} className="animate-message-in flex items-center gap-2.5 p-3">
                  <Avatar seed={request.avatar} name={request.displayName} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><span className="truncate text-xs font-semibold">{request.displayName}</span><LevelBadge level={request.level} size="sm" /></div>
                    <div className="text-[10px] text-muted">@{request.username} · {request.sentAt}</div>
                  </div>
                  <button onClick={() => acceptRequest(request.id)} className="grid h-8 w-8 place-items-center rounded-lg bg-success/15 text-success transition hover:bg-success/25" aria-label="Accept"><Icon name="check" size={15} /></button>
                  <button onClick={() => rejectRequest(request.id)} className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-muted transition hover:bg-danger/15 hover:text-danger" aria-label="Reject"><Icon name="x" size={15} /></button>
                </div>
              ))}
              {incoming.length === 0 && <p className="p-6 text-center text-xs text-muted">{tr('No incoming requests.', 'Aucune demande reçue.', 'لا طلبات واردة.')}</p>}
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
                  <Avatar seed={request.avatar} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold">{request.displayName}</div>
                    <div className="text-[10px] text-muted">@{request.username} · waiting · {request.sentAt}</div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => rejectRequest(request.id)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button>
                </div>
              ))}
              {outgoing.length === 0 && <p className="p-6 text-center text-xs text-muted">{tr('No sent requests.', 'Aucune demande envoyée.', 'لا طلبات مرسلة.')}</p>}
            </div>
          </Card>
        </div>
      )}

      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title="Remove friend?"
        footer={<><Button variant="ghost" onClick={() => setRemoveTarget(null)}>Cancel</Button><Button variant="danger" icon="trash" onClick={() => { if (removeTarget) removeFriend(removeTarget.id); setRemoveTarget(null); }}>Remove</Button></>}
      >
        <p className="text-sm text-muted">{removeTarget?.name} will be removed from your friends. You can always send a new request later.</p>
      </Modal>
    </PageShell>
  );
}
