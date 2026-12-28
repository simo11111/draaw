import { useEffect, useMemo, useState } from 'react';
import { useApp, type Friend } from '../store';
import { Avatar, Button, Icon, LevelBadge, VipBadge } from './ui';

const PRESENCE_LABEL: Record<'online' | 'in_room' | 'offline', [string, string, string]> = {
  online: ['Online', 'En ligne', 'متصل'],
  in_room: ['In a room', 'Dans un salon', 'في غرفة'],
  offline: ['Offline', 'Hors ligne', 'غير متصل'],
};

function presenceOf(friend: Friend): 'online' | 'in_room' | 'offline' {
  return friend.presence ?? (friend.online ? 'online' : 'offline');
}

/** Vertical friends list that slides in from the side; invite right from a row. */
export function FriendsDrawer() {
  const { friends, friendsDrawerOpen, setFriendsDrawerOpen, inviteFriendNow, setDmFriend, dmUnread, go, tr, dir, systemSettings, requests, acceptRequest, rejectRequest } = useApp();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!friendsDrawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFriendsDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [friendsDrawerOpen, setFriendsDrawerOpen]);

  const sorted = useMemo(() => {
    const rank = (friend: Friend) => {
      const presence = presenceOf(friend);
      return presence === 'online' ? 0 : presence === 'in_room' ? 1 : 2;
    };
    const term = query.trim().toLowerCase();
    return friends
      .filter((friend) => !term || friend.displayName.toLowerCase().includes(term) || friend.username.toLowerCase().includes(term))
      .sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName));
  }, [friends, query]);

  const onlineCount = friends.filter((friend) => presenceOf(friend) !== 'offline').length;
  const close = () => setFriendsDrawerOpen(false);
  const hiddenClass = dir === 'rtl' ? '-translate-x-full' : 'translate-x-full';

  return (
    <div className={`fixed inset-0 z-50 ${friendsDrawerOpen ? '' : 'pointer-events-none'}`} aria-hidden={!friendsDrawerOpen}>
      <div
        className={`absolute inset-0 bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 ${friendsDrawerOpen ? 'opacity-100' : 'opacity-0'}`}
        onClick={close}
      />
      <aside
        className={`absolute inset-y-0 end-0 flex w-full max-w-sm flex-col border-s border-line bg-ink-2 shadow-[0_0_80px_rgba(0,0,0,0.6)] transition-transform duration-300 ${friendsDrawerOpen ? 'translate-x-0' : hiddenClass}`}
        role="dialog"
        aria-modal="true"
        aria-label={tr('Friends', 'Amis', 'الأصدقاء')}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line/60 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-cream">{tr('Friends', 'Amis', 'الأصدقاء')}</h2>
            <span className="inline-flex items-center gap-1.5 rounded-pill bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-success">
              <span className="h-1.5 w-1.5 rounded-full bg-success" />
              {onlineCount}
            </span>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={tr('Close', 'Fermer', 'إغلاق')}
            className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-card text-muted transition hover:border-accent/40 hover:text-cream"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="border-b border-line/60 px-4 py-3">
          <div className="relative">
            <Icon name="search" size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr('Search friends…', 'Chercher un ami…', 'ابحث عن صديق…')}
              className="h-10 w-full rounded-xl border border-line bg-ink px-3 ps-9 text-sm text-cream placeholder:text-muted/60 focus:border-accent/60 focus:outline-none"
              aria-label={tr('Search friends', 'Chercher un ami', 'بحث عن صديق')}
            />
          </div>
        </div>

        {requests.filter((r) => r.direction === 'in').length > 0 && (
          <div className="border-b border-line/60 px-4 py-3">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-gold">
              <Icon name="bell" size={12} />
              {tr('Friend requests', 'Demandes d’ami', 'طلبات الصداقة')}
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-black text-ink">{requests.filter((r) => r.direction === 'in').length}</span>
            </div>
            <ul className="space-y-1">
              {requests.filter((r) => r.direction === 'in').map((req) => (
                <li key={req.id} className="flex items-center gap-2.5 rounded-xl border border-gold/25 bg-gold/[0.07] px-2 py-1.5">
                  <button type="button" className="shrink-0 rounded-full focus-ring" onClick={() => { close(); go('/profile/' + req.username); }} aria-label={tr(`View ${req.displayName}'s profile`, `Voir le profil de ${req.displayName}`, `عرض ملف ${req.displayName}`)}>
                    <Avatar seed={req.avatar} bg={req.avatarColor} imageUrl={(req as any).avatarUrl} config={(req as any).avatarConfig} name={req.displayName} size={36} vip={Boolean(req.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(req as any).vipFrame} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`truncate text-sm font-semibold ${req.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}><bdi>{req.displayName}</bdi></span>
                      {req.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                    </div>
                    <div className="truncate text-[11px] text-muted" dir="ltr">@{req.username}</div>
                  </div>
                  <Button size="sm" icon="check" className="shrink-0 px-2" aria-label={tr('Accept', 'Accepter', 'قبول')} onClick={() => acceptRequest(req.id)} />
                  <Button size="sm" variant="ghost" icon="x" className="shrink-0 px-2" aria-label={tr('Decline', 'Refuser', 'رفض')} onClick={() => rejectRequest(req.id)} />
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {sorted.length === 0 ? (
            <div className="px-2 py-10 text-center">
              <p className="text-sm font-semibold text-cream">
                {friends.length === 0
                  ? tr('No friends yet', 'Pas encore d’amis', 'لا أصدقاء بعد')
                  : tr('No one matches your search', 'Aucun résultat', 'لا نتائج مطابقة')}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                {tr('Search players by username to add your first friend.', 'Cherchez des joueurs par pseudo pour ajouter votre premier ami.', 'ابحث عن لاعبين باسم المستخدم لإضافة أول صديق.')}
              </p>
              <Button size="sm" className="mt-4" icon="users" onClick={() => { close(); go('/friends'); }}>
                {tr('Find friends', 'Trouver des amis', 'ابحث عن أصدقاء')}
              </Button>
            </div>
          ) : (
            <ul className="space-y-1">
              {sorted.map((friend) => {
                const presence = presenceOf(friend);
                const statusLabel = tr(...PRESENCE_LABEL[presence]);
                const dotClass = presence === 'in_room' ? 'bg-gold' : presence === 'online' ? 'bg-success' : 'bg-muted/50';
                const inRoom = presence === 'in_room';
                const offline = presence === 'offline';
                return (
                  <li key={friend.id} className={`flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-white/[0.04] ${friend.isVip && systemSettings.vipEnabled && systemSettings.vipBannerEnabled ? 'vip-row' : ''}`}>
                    <button
                      type="button"
                      className="relative shrink-0 focus-ring rounded-full"
                      onClick={() => { close(); go('/profile/' + friend.username); }}
                      aria-label={tr(`View ${friend.displayName}'s profile`, `Voir le profil de ${friend.displayName}`, `عرض ملف ${friend.displayName}`)}
                    >
                      <Avatar seed={friend.avatar} bg={friend.avatarColor} imageUrl={friend.avatarUrl} config={(friend as any).avatarConfig} name={friend.displayName} size={44} frame={inRoom ? 'crimson' : 'none'} vip={Boolean(friend.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(friend as any).vipFrame} admin={(friend as any).role === 'admin'} />
                      <span className={`absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-ink-2 ${dotClass}`} />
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
                      <div className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${inRoom ? 'text-gold' : presence === 'online' ? 'text-success' : 'text-muted'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                        <span className="truncate">
                          {statusLabel}
                          {inRoom && friend.roomCode ? <span className="font-mono"> · {friend.roomCode}</span> : null}
                        </span>
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" icon="chat" className="shrink-0 px-2" aria-label={tr('Message', 'Message', 'رسالة')} title={tr('Message', 'Message', 'رسالة')} onClick={() => { close(); setDmFriend(friend); }} />
                    <Button
                      size="sm"
                      variant={inRoom || offline ? 'ghost' : 'secondary'}
                      icon="send"
                      disabled={inRoom || offline}
                      title={inRoom ? tr('Already in a room', 'Déjà dans un salon', 'موجود في غرفة') : offline ? tr('Offline', 'Hors ligne', 'غير متصل') : undefined}
                      onClick={() => inviteFriendNow(friend)}
                      className="shrink-0"
                    >
                      {inRoom ? tr('In room', 'En salon', 'في غرفة') : tr('Invite', 'Inviter', 'دعوة')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-line/60 px-4 py-3">
          <Button variant="ghost" size="sm" className="w-full" icon="users" onClick={() => { close(); go('/friends'); }}>
            {tr('All friends', 'Tous les amis', 'كل الأصدقاء')}
          </Button>
        </div>
      </aside>
    </div>
  );
}
