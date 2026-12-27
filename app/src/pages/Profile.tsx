import { useEffect, useRef, useState } from 'react';
import { levelProgress, rankForLevel, useApp, type PlayerProfile } from '../store';
import { PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Chip, Icon, LevelBadge, Modal, Progress, RankEmblem, Segmented, Select, Input, VipBadge } from '../components/ui';
import { AvatarBuilder, normalizeAvatarConfig } from '../components/AvatarBuilder';
import { uploadAvatar } from '../lib/supabase';
import { ACHIEVEMENTS, LADDER, achievementText } from '../data/demo';
import { flagEmoji, prettyDate } from '../lib/format';
import { countryOptions, normalizeCountryCode } from '../lib/countries';
import { CATEGORY_META } from '../game/words';
import type { WordCategory } from '../game/types';
import { isSupabaseConfigured } from '../config';
import { deleteDrawing, getProfileLikeInfo, listDrawings, toggleProfileLike, type SavedDrawing } from '../lib/social';
import { fetchProfileByUsername, type CloudProfile } from '../lib/supabase';

import { useRoute } from '../router';
const FRAMES: PlayerProfile['avatarFrame'][] = ['none', 'bronze', 'silver', 'gold', 'crimson'];

function playerFromCloud(base: PlayerProfile, cloud: CloudProfile): PlayerProfile {
  return {
    ...base,
    id: cloud.id,
    username: cloud.username,
    displayName: cloud.display_name,
    avatar: cloud.avatar_seed || base.avatar,
    avatarUrl: cloud.avatar_url ?? undefined,
    // Never inherit the viewer's character: use theirs, or no config at all.
    avatarConfig: cloud.avatar_config ? normalizeAvatarConfig(cloud.avatar_config) : undefined,
    avatarColor: cloud.avatar_color ?? undefined,
    avatarFrame: FRAMES.includes(cloud.avatar_frame as PlayerProfile['avatarFrame'])
      ? (cloud.avatar_frame as PlayerProfile['avatarFrame'])
      : base.avatarFrame,
    country: cloud.country ?? '',
    bio: cloud.bio ?? '',
    // VIP is a property of the profile being viewed, never inherited from the viewer.
    isVip: Boolean(cloud.is_vip && (!cloud.vip_until || Date.parse(cloud.vip_until) > Date.now())),
    vipUntil: cloud.vip_until ?? null,
    vipBanner: cloud.vip_banner || 'royal',
    vipFrame: (cloud as any).vip_frame || 'ring',
    vipRoomTheme: cloud.vip_room_theme || 'royal',
    joinedAt: cloud.created_at ? cloud.created_at.slice(0, 10) : base.joinedAt,
    level: cloud.level,
    xp: cloud.xp,
    points: cloud.points,
    matches: cloud.player_statistics?.matches ?? 0,
    wins: cloud.player_statistics?.wins ?? 0,
    bestScore: cloud.player_statistics?.best_score ?? 0,
    streak: cloud.player_statistics?.current_streak ?? 0,
    bestStreak: cloud.player_statistics?.best_streak ?? 0,
    achievements: cloud.player_achievements?.map((row) => row.achievement_id) ?? [],
    privacy: ['public', 'friends', 'private'].includes(cloud.privacy) ? (cloud.privacy as PlayerProfile['privacy']) : 'public',
    role: cloud.role === 'admin' ? 'admin' : 'player',
    favoriteCategories: [],
  };
}

export function Profile({ username }: { username?: string }) {
  const { profile, updateProfile, changeUsername, tr, toast, go, history, friends, requests, lang, sendFriendRequest, sendFriendRequestToId, acceptRequest, rejectRequest, removeFriend, blockUser, setDmFriend, systemSettings } = useApp();
  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState(profile);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cloud, setCloud] = useState<CloudProfile | null>(null);
  const [cloudState, setCloudState] = useState<'idle' | 'loading' | 'found' | 'missing'>('idle');

  const [likeCount, setLikeCount] = useState<number>(0);
  const [likedByMe, setLikedByMe] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const route = useRoute();
  const editFromRoute = useRef<string | null>(null);
  const editingViaMenu = /[?&]edit=1(?:&|$)/.test(route);

  const requested = username && username !== profile.username ? username : null;

  // "Edit profile" in the account menu opens this page with ?edit=1.
  useEffect(() => {
    if (!editingViaMenu || editFromRoute.current === route) return;
    editFromRoute.current = route;
    setDraft(profile);
    setEditOpen(true);
  }, [route, editingViaMenu, profile]);

  const closeEdit = () => {
    setEditOpen(false);
    if (editingViaMenu) go('/profile');
  };

  useEffect(() => {
    if (!requested || !isSupabaseConfigured) {
      setCloud(null);
      setCloudState('idle');
      return;
    }
    let cancelled = false;
    setCloudState('loading');
    const fetchOnce = () =>
      fetchProfileByUsername(requested).then((row) => {
        if (cancelled) return;
        if (row) {
          setCloud(row);
          setCloudState('found');
        } else {
          setCloud(null);
          setCloudState('missing');
        }
      });
    void fetchOnce();
    // Silent refresh so photo/character/stats changes appear without a reload.
    const timer = window.setInterval(() => {
      void fetchOnce();
    }, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [requested]);

  const isMe = !requested;

  const subjectId = isMe ? profile.id : (cloud?.id ?? null);
  useEffect(() => {
    if (!subjectId) { setLikeCount(0); setLikedByMe(false); return; }
    let cancelled = false;
    void getProfileLikeInfo(subjectId).then((res) => {
      if (cancelled || !res.data) return;
      setLikeCount(res.data.likes ?? 0);
      setLikedByMe(Boolean(res.data.likedByMe));
    });
    return () => { cancelled = true; };
  }, [subjectId]);

  const toggleLike = async () => {
    if (!subjectId || isMe || likeBusy) return;
    setLikeBusy(true);
    const prevLiked = likedByMe;
    const prevCount = likeCount;
    setLikedByMe(!prevLiked);
    setLikeCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    const res = await toggleProfileLike(subjectId);
    setLikeBusy(false);
    if (!res.data) {
      setLikedByMe(prevLiked);
      setLikeCount(prevCount);
      toast(tr('Could not update like.', 'Impossible de mettre à jour le like.', 'تعذر تحديث الإعجاب.'), 'error');
      return;
    }
    setLikedByMe(Boolean(res.data.liked));
    setLikeCount(res.data.likes ?? 0);
  };

  // Saved drawings (up to 3).
  const [drawings, setDrawings] = useState<SavedDrawing[]>([]);
  const [viewDrawing, setViewDrawing] = useState<SavedDrawing | null>(null);
  useEffect(() => {
    if (!subjectId) { setDrawings([]); return; }
    let cancelled = false;
    listDrawings(subjectId).then((result) => {
      if (cancelled || result.error) return;
      setDrawings(result.data ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  const removeDrawing = async (id: string) => {
    const result = await deleteDrawing(id);
    if (result.error) {
      toast(result.error.message, 'error');
      return;
    }
    setDrawings((prev) => prev.filter((drawing) => drawing.id !== id));
    toast(tr('Drawing deleted.', 'Dessin supprimé.', 'تم حذف الرسم'), 'success');
  };
  const demoPlayer = requested && !isSupabaseConfigured ? LADDER.find((p) => p.username === requested) : undefined;

  const subject: PlayerProfile | null = isMe
    ? profile
    : cloud
      ? playerFromCloud(profile, cloud)
      : demoPlayer
        ? {
            ...profile,
            id: demoPlayer.id,
            username: demoPlayer.username,
            displayName: demoPlayer.displayName,
            avatar: demoPlayer.avatar,
            avatarUrl: undefined,
            avatarConfig: undefined,
            avatarColor: undefined,
            country: demoPlayer.country,
            isVip: false,
            vipUntil: null,
            vipBanner: 'royal',
            vipRoomTheme: 'royal',
            level: demoPlayer.level,
            xp: demoPlayer.xp,
            points: demoPlayer.points,
            wins: demoPlayer.wins,
            matches: Math.round(demoPlayer.wins * 1.9),
            bestScore: 520,
            streak: 4,
            bestStreak: 12,
            bio: 'Competitive doodler. Mostly here for the impossible words.',
            achievements: ACHIEVEMENTS.filter((a) => demoPlayer.level > 10 || a.rarity === 'common').slice(0, 6).map((a) => a.id),
            privacy: 'public',
            role: 'player',
          }
        : null;

  if (!subject) {
    return (
      <PageShell className="max-w-3xl">
        <Card className="p-8 text-center">
          <Icon name={cloudState === 'loading' ? 'refresh' : 'user'} size={30} className={`mx-auto ${cloudState === 'loading' ? 'animate-spin text-accent' : 'text-muted/60'}`} />
          <h1 className="mt-3 font-display text-xl font-bold">
            {cloudState === 'loading' ? tr('Loading profile…', 'Chargement du profil…', 'جارٍ تحميل الملف…') : tr('Profile not found', 'Profil introuvable', 'الملف غير موجود')}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {cloudState === 'loading'
              ? tr('Fetching this player from the server.', 'Récupération du joueur depuis le serveur.', 'جارٍ جلب اللاعب من الخادم.')
              : tr('There is no public player with that username.', 'Aucun joueur public avec ce nom.', 'لا يوجد لاعب عام بهذا الاسم.')}
          </p>
          <Button className="mt-4" variant="secondary" icon="users" onClick={() => go('/friends')}>{tr('Find players', 'Trouver des joueurs', 'ابحث عن لاعبين')}</Button>
        </Card>
      </PageShell>
    );
  }

  const subjectHistory = isMe ? history : [];

  const rank = rankForLevel(subject.level);
  const progress = levelProgress(subject.xp, systemSettings.xpBase, systemSettings.xpExponent);
  const winRate = subject.matches ? Math.round((subject.wins / subject.matches) * 100) : 0;

  const relation = (() => {
    if (isMe) return { kind: 'self' as const };
    const sid = (subject as any).id as string | undefined;
    const uname = subject.username?.toLowerCase();
    const friend = friends.find((f) => (sid && (f.userId === sid || f.id === sid)) || (uname && f.username?.toLowerCase() === uname));
    if (friend) return { kind: 'friend' as const, friend };
    const outgoing = requests.find((r) => r.direction === 'out' && ((sid && r.userId === sid) || (uname && r.username?.toLowerCase() === uname)));
    if (outgoing) return { kind: 'outgoing' as const, request: outgoing };
    const incoming = requests.find((r) => r.direction === 'in' && ((sid && r.userId === sid) || (uname && r.username?.toLowerCase() === uname)));
    if (incoming) return { kind: 'incoming' as const, request: incoming };
    return { kind: 'none' as const };
  })();

  const shareProfile = async () => {
    const url = `${window.location.origin}${window.location.pathname}#/profile/${subject.username}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${subject.displayName} on MIMO DRAW`, url });
        return;
      } catch {
        /* cancelled */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Profile link copied', 'success');
    } catch {
      toast(url);
    }
  };

  const saveProfile = async () => {
    // The database only accepts an uppercase ISO-3166 alpha-2 code, so an
    // invalid or empty value is caught here with a readable message.
    const country = normalizeCountryCode(draft.country);
    if (draft.country.trim() && !country) {
      toast(tr('Pick a valid country from the list (for example MA, FR or US).', 'Choisissez un pays valide dans la liste (par exemple MA, FR ou US).', 'اختر بلداً صالحاً من القائمة (مثال: MA أو FR أو US).'), 'error');
      return;
    }
    const desiredUsername = draft.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (desiredUsername && desiredUsername !== profile.username) {
      const error = await changeUsername(desiredUsername);
      if (error) {
        toast(error, 'error');
        return;
      }
    }
    updateProfile({
      displayName: draft.displayName.trim() || profile.displayName,
      bio: draft.bio.slice(0, 180),
      country: country ?? '',
      avatar: draft.avatar,
      avatarUrl: draft.avatarUrl ?? null,
      avatarConfig: draft.avatarConfig,
      avatarColor: draft.avatarColor ?? 'auto',
      avatarFrame: draft.avatarFrame,
      privacy: draft.privacy,
    });
    closeEdit();
    toast(tr('Profile updated', 'Profil mis à jour', 'تم تحديث الملف'), 'success');
  };

  return (
    <PageShell className="max-w-6xl">
      {/* banner */}
      <Card className="overflow-hidden">
        <div className="relative h-36 overflow-hidden border-b border-line bg-[radial-gradient(120%_160%_at_15%_0%,rgba(163,22,45,0.5),rgba(25,13,18,0.35))] sm:h-48">
          <div className="absolute inset-0 dotted-grid opacity-25" />
          <svg className="absolute end-4 top-3 h-28 w-40 text-accent/25 sm:h-40 sm:w-60" viewBox="0 0 200 120" fill="none" aria-hidden="true">
            <path d="M8 104c30-52 68-78 100-60 24 14 30 42 50 54" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="150" cy="30" r="16" stroke="currentColor" strokeWidth="2" />
            <path d="m28 22 10 18 18 3-13 13 3 19-18-9-17 9 3-19L1 43l18-3z" stroke="currentColor" strokeWidth="1.5" />
            <path d="M120 106c8-16 18-22 30-14M160 92c6-10 14-12 22-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <div className="absolute start-5 top-4 flex items-center gap-2">
            <Badge tone="accent"><Icon name="sparkles" size={10} /> {rank.name} {tr('rank', 'rang', 'رتبة')}</Badge>
            {subject.privacy !== 'public' && <Badge tone="neutral"><Icon name="lock" size={10} /> {subject.privacy === 'friends' ? tr('Friends', 'Amis', 'الأصدقاء') : tr('Private', 'Privé', 'خاص')}</Badge>}
          </div>
          <div className="absolute end-4 top-4 flex gap-2">
            {isMe && <Button size="sm" variant="secondary" icon="edit" onClick={() => { setDraft(profile); setEditOpen(true); }}>{tr('Edit', 'Modifier', 'تعديل')}</Button>}
            {isMe && <Button size="sm" variant="ghost" icon="settings" onClick={() => go('/settings')}>{tr('Settings', 'Parametres', 'Settings')}</Button>}
            {!isMe && subjectId && (
              <Button size="sm" variant={likedByMe ? 'primary' : 'secondary'} icon="heart" disabled={likeBusy} onClick={() => void toggleLike()}>
                {likedByMe ? tr('Liked', 'Aimé', 'أعجبني') : tr('Like', "J'aime", 'إعجاب')} {likeCount > 0 ? likeCount : ''}
              </Button>
            )}
            {isMe && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card/80 px-2.5 py-1.5 text-xs font-semibold text-cream">
                <Icon name="heart" size={13} className="text-accent" /> {likeCount}
              </span>
            )}
            <Button size="sm" variant="secondary" icon="share" onClick={shareProfile}>{tr('Share', 'Partager', 'مشاركة')}</Button>
          </div>
        </div>

        <div className="relative px-5 pb-5">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4 sm:-mt-14">
            <div className="flex items-end gap-4">
              <div className="rounded-full bg-card p-1">
                <Avatar seed={subject.avatar} imageUrl={subject.avatarUrl} bg={subject.avatarColor} config={subject.avatarConfig} name={subject.displayName} size={92} frame={subject.avatarFrame} vip={Boolean(subject.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={subject.vipFrame} />
              </div>
              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className={`font-display text-2xl font-extrabold sm:text-3xl ${subject.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}>{subject.displayName}</h1>
                  {subject.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
                  <LevelBadge level={subject.level} />
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>@{subject.username}</span>
                  <span className="text-line">•</span>
                  <span>{flagEmoji(subject.country)} {subject.country}</span>
                  <span className="text-line">•</span>
                  <span>{tr('Joined', 'Inscrit le', 'انضم في')} {prettyDate(subject.joinedAt)}</span>
                  <span className="text-line">•</span>
                  <span className="inline-flex items-center gap-1"><Icon name="heart" size={12} className="text-accent" /> {likeCount} {tr('likes', "j'aime", 'إعجاب')}</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-1">
              {!isMe && relation.kind === 'none' && (
                <Button size="sm" icon="plus" onClick={() => {
                  const sid = (subject as any).id as string | undefined;
                  if (sid) sendFriendRequestToId(sid);
                  else sendFriendRequest(subject.username);
                }}>{tr('Add friend', 'Ajouter', 'إضافة صديق')}</Button>
              )}
              {!isMe && relation.kind === 'outgoing' && (
                <>
                  <Button size="sm" variant="secondary" icon="check" disabled>{tr('Request sent', 'Demande envoyée', 'تم إرسال الطلب')} ✓</Button>
                  <Button size="sm" variant="ghost" onClick={() => rejectRequest(relation.request.id)}>{tr('Cancel request', 'Annuler la demande', 'إلغاء الطلب')}</Button>
                </>
              )}
              {!isMe && relation.kind === 'incoming' && (
                <>
                  <Button size="sm" icon="check" onClick={() => acceptRequest(relation.request.id)}>{tr('Accept', 'Accepter', 'قبول')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => rejectRequest(relation.request.id)}>{tr('Decline', 'Refuser', 'رفض')}</Button>
                </>
              )}
              {!isMe && relation.kind === 'friend' && (
                <>
                  <Button size="sm" variant="secondary" icon="check" disabled>{tr('Friends', 'Amis', 'أصدقاء')}</Button>
                  <Button size="sm" variant="ghost" icon="chat" onClick={() => setDmFriend(relation.friend)}>{tr('Message', 'Message', 'رسالة')}</Button>
                  <Button size="sm" variant="ghost" icon="x" onClick={() => removeFriend(relation.friend.id)}>{tr('Remove', 'Retirer', 'إزالة')}</Button>
                  <Button size="sm" variant="ghost" icon="ban" onClick={() => { const uid = relation.friend.userId ?? relation.friend.id; blockUser(uid); toast(tr('Player blocked.', 'Joueur bloqué.', 'تم حظر اللاعب.'), 'success'); }}>{tr('Block', 'Bloquer', 'حظر')}</Button>
                </>
              )}
            </div>
          </div>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">{subject.bio || tr('No bio yet.', 'Pas encore de bio.', 'لا توجد نبذة بعد.')}</p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {subject.favoriteCategories.map((category) => (
              <Chip key={category} icon="heart">{CATEGORY_META[category as WordCategory] ? (lang === 'fr' ? CATEGORY_META[category as WordCategory].fr : lang === 'ar' ? CATEGORY_META[category as WordCategory].ar : CATEGORY_META[category as WordCategory].en) : category}</Chip>
            ))}
          </div>
        </div>
      </Card>

      {/* stats */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: tr('Matches', 'Parties', 'مباريات'), value: subject.matches, icon: 'play' as const },
          { label: tr('Wins', 'Victoires', 'انتصارات'), value: subject.wins, icon: 'trophy' as const },
          { label: tr('Win rate', 'Taux de victoire', 'نسبة الفوز'), value: `${winRate}%`, icon: 'star' as const },
          { label: tr('Points', 'Points', 'النقاط'), value: subject.points.toLocaleString(), icon: 'sparkles' as const },
          { label: tr('Best score', 'Meilleur score', 'أفضل نتيجة'), value: subject.bestScore, icon: 'medal' as const },
          { label: tr('Streak', 'Série', 'السلسلة'), value: `${subject.streak} / ${subject.bestStreak}`, icon: 'crown' as const },
          { label: tr('Likes', "J'aime", '\u0627\u0644\u0625\u0639\u062c\u0627\u0628\u0627\u062a'), value: likeCount, icon: 'heart' as const },
        ].map((stat) => (
          <Card key={stat.label} className="p-3.5">
            <Icon name={stat.icon} size={15} className="text-accent" />
            <div className="mt-2 font-display text-lg font-bold leading-none text-cream">{stat.value}</div>
            <div className="mt-1 text-[10px] uppercase tracking-wider text-muted">{stat.label}</div>
          </Card>
        ))}
      </div>

      {/* saved drawings */}
      {(drawings.length > 0 || isMe) && (
        <Card className="mt-4 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">{tr('Saved drawings', 'Dessins enregistr\u00e9s', '\u0627\u0644\u0631\u0633\u0648\u0645\u0627\u062a \u0627\u0644\u0645\u062d\u0641\u0648\u0638\u0629')}</h2>
            <Badge>{drawings.length}/3</Badge>
          </div>
          {drawings.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{isMe ? tr('No saved drawings yet. While drawing, press "Save drawing" to keep up to 3 here.', 'Aucun dessin enregistr\u00e9. En dessinant, appuie sur \u00ab Enregistrer le dessin \u00bb pour en garder jusqu\u2019\u00e0 3 ici.', '\u0644\u0627 \u062a\u0648\u062c\u062f \u0631\u0633\u0648\u0645\u0627\u062a \u0645\u062d\u0641\u0648\u0638\u0629 \u0628\u0639\u062f. \u0623\u062b\u0646\u0627\u0621 \u0627\u0644\u0631\u0633\u0645 \u0627\u0636\u063a\u0637 "\u062d\u0641\u0638 \u0627\u0644\u0631\u0633\u0645\u0629" \u0644\u0644\u0627\u062d\u062a\u0641\u0627\u0638 \u062d\u062a\u0649 3 \u0647\u0646\u0627.') : tr('No saved drawings yet.', 'Aucun dessin enregistr\u00e9.', '\u0644\u0627 \u062a\u0648\u062c\u062f \u0631\u0633\u0648\u0645\u0627\u062a \u0645\u062d\u0641\u0648\u0638\u0629 \u0628\u0639\u062f.')}</p>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {drawings.map((drawing) => (
                <div key={drawing.id} className="group relative overflow-hidden rounded-xl border border-line bg-white">
                  <button type="button" onClick={() => setViewDrawing(drawing)} className="block w-full">
                    <img src={drawing.dataUrl} alt={tr('Saved drawing', 'Dessin enregistr\u00e9', '\u0631\u0633\u0645\u0629 \u0645\u062d\u0641\u0648\u0638\u0629')} className="aspect-[4/3] w-full object-contain bg-[#fbf7f2] transition group-hover:scale-[1.02]" />
                  </button>
                  {isMe && (
                    <button type="button" onClick={() => void removeDrawing(drawing.id)} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink/70 text-muted transition hover:text-cream" aria-label={tr('Delete drawing', 'Supprimer le dessin', '\u062d\u0630\u0641 \u0627\u0644\u0631\u0633\u0645\u0629')}>
                      <Icon name="trash" size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {viewDrawing && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-black/70 p-4" onClick={() => setViewDrawing(null)}>
          <div className="relative w-full max-w-3xl rounded-2xl border border-line bg-card p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 px-2 pb-2">
              <div className="text-xs text-muted">{new Date(viewDrawing.savedAt).toLocaleString()}</div>
              <button type="button" onClick={() => setViewDrawing(null)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted hover:text-cream"><Icon name="x" size={16} /></button>
            </div>
            <img src={viewDrawing.dataUrl} alt={tr('Saved drawing', 'Dessin enregistr\u00e9', '\u0631\u0633\u0645\u0629 \u0645\u062d\u0641\u0648\u0638\u0629')} className="max-h-[75vh] w-full rounded-xl bg-[#fbf7f2] object-contain" />
          </div>
        </div>
      )}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">{tr('Level & rank', 'Niveau et rang', 'المستوى والرتبة')}</h2>
              <RankEmblem tier={rank} size={38} />
            </div>
            <div className="mt-3 flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-xl border border-line bg-ink-2 font-display text-lg font-extrabold text-cream">{subject.level}</div>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between text-[10px] text-muted"><span>{rank.name}</span><span>{progress.into}/500 XP</span></div>
                <Progress className="mt-1.5" value={progress.into} max={500} />
              </div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-muted">Earn XP with every match, correct guess and drawing. The next rank unlocks at level {rank.id === 'bronze' ? 5 : rank.id === 'silver' ? 10 : rank.id === 'gold' ? 15 : rank.id === 'platinum' ? 20 : rank.id === 'diamond' ? 30 : 50}.</p>
          </Card>

          {/* achievements */}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-base font-bold"><Icon name="medal" size={16} className="text-gold" /> {tr('Achievements', 'Succès', 'الإنجازات')}</h2>
              <Button size="sm" variant="ghost" iconRight="arrowRight" onClick={() => go('/achievements')}>{tr('All', 'Tout', 'الكل')}</Button>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-6">
              {ACHIEVEMENTS.slice(0, 12).map((achievement) => {
                const unlocked = subject.achievements.includes(achievement.id);
                return (
                  <div key={achievement.id} className="flex flex-col items-center gap-1.5 text-center" title={achievementText(achievement, lang).title}>
                    <span
                      className="grid h-14 w-14 place-items-center rounded-full border"
                      style={{
                        borderColor: unlocked ? achievement.color : '#40202B',
                        background: unlocked ? `radial-gradient(circle at 30% 25%, ${achievement.color}44, #211219 72%)` : '#170c11',
                      }}
                    >
                      <Icon name={unlocked ? achievement.icon : 'lock'} size={20} className={unlocked ? 'text-cream' : 'text-muted/60'} />
                    </span>
                    <span className="line-clamp-1 text-[9px] text-muted">{achievementText(achievement, lang).title}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* match history */}
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/70 px-5 py-4">
              <h2 className="flex items-center gap-2 font-display text-base font-bold"><Icon name="list" size={16} className="text-accent" /> {tr('Recent matches', 'Parties récentes', 'المباريات الأخيرة')}</h2>
              <Badge>{subjectHistory.length}</Badge>
            </div>
            {subjectHistory.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted">{isMe ? tr('No matches yet - play a round!', 'Aucune partie - jouez une manche !', 'لا مباريات بعد - العب جولة!') : tr('This player’s match history is private.', 'L’historique de ce joueur est privé.', 'سجل مباريات هذا اللاعب خاص.')}</div>
            ) : (
              <div className="divide-y divide-line/50">
                {subjectHistory.slice(0, 6).map((match) => (
                  <div key={match.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${match.won ? 'border-gold/40 bg-gold/10 text-gold' : 'border-line bg-card text-muted'}`}>
                      <Icon name={match.won ? 'trophy' : 'pencil'} size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-cream">{match.room}</span>
                        <Badge tone={match.mode === 'practice' ? 'neutral' : 'accent'}>{match.mode}</Badge>
                      </div>
                      <div className="text-[10px] text-muted">{prettyDate(match.date, lang)} · {match.players > 0 ? `${match.players} players · ` : ''}{match.turns} turns</div>
                    </div>
                    <div className="text-end">
                      <div className={`font-display text-xs font-bold ${match.place === 1 ? 'text-gold' : 'text-cream'}`}>#{match.place}</div>
                      <div className="text-[10px] text-muted">{match.points} pts</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="space-y-4">

          {isMe && (
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold">{tr('Friends', 'Amis', 'الأصدقاء')}</h2>
                <Button size="sm" variant="ghost" onClick={() => go('/friends')}>Manage</Button>
              </div>
              <div className="mt-3 space-y-2">
                {friends.slice(0, 5).map((friend) => (
                  <div key={friend.id} className="flex items-center gap-2.5">
                    <div className="relative">
                      <Avatar seed={friend.avatar} imageUrl={(friend as any).avatarUrl} config={(friend as any).avatarConfig} size={28} />
                      <span className={`absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 border-card ${friend.online ? 'bg-success' : 'bg-muted/50'}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs text-cream">{friend.displayName}</div>
                      <div className="truncate text-[9px] text-muted">{friend.online ? friend.status : 'offline'}</div>
                    </div>
                    <LevelBadge level={friend.level} size="sm" />
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="font-display text-sm font-bold">{tr('Privacy', 'Confidentialité', 'الخصوصية')}</h2>
            <div className="mt-2 flex items-center gap-2 text-xs text-muted">
              <Icon name={subject.privacy === 'public' ? 'globe' : subject.privacy === 'friends' ? 'users' : 'lock'} size={14} />
              {subject.privacy === 'public' ? 'Public profile' : subject.privacy === 'friends' ? 'Friends can see this profile' : 'Private profile'}
            </div>
            <Button size="sm" variant="secondary" className="mt-3 w-full" icon="settings" onClick={() => go('/settings')}>{tr('Privacy settings', 'Réglages de confidentialité', 'إعدادات الخصوصية')}</Button>
          </Card>
        </aside>
      </div>

      <Modal
        open={editOpen}
        onClose={closeEdit}
        title={tr('Edit your profile', 'Modifier votre profil', 'تعديل ملفك')}
        size="lg"
        footer={<><Button variant="ghost" onClick={closeEdit}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button><Button icon="check" onClick={() => void saveProfile()}>{tr('Save profile', 'Enregistrer', 'حفظ الملف')}</Button></>}
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={tr('Display name', 'Nom affiché', 'الاسم الظاهر')} value={draft.displayName} maxLength={28} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} />
            <Input label={tr('Username', "Nom d'utilisateur", 'اسم المستخدم')} value={draft.username} maxLength={16} onChange={(e) => setDraft({ ...draft, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} hint={tr('3-16 characters: lowercase letters, numbers and underscore. Must be unique.', '3 à 16 caractères : minuscules, chiffres et _.', 'من 3 إلى 16: أحرف صغيرة وأرقام و _.')} />
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Bio', 'Bio', 'النبذة')}</span>
            <textarea
              value={draft.bio}
              onChange={(e) => setDraft({ ...draft, bio: e.target.value.slice(0, 180) })}
              rows={3}
              className="w-full resize-none rounded-xl border border-line bg-ink-2/70 px-3.5 py-2.5 text-sm text-cream focus:border-accent/60 focus:outline-none"
            />
            <span className="mt-1 block text-end text-[10px] text-muted">{draft.bio.length}/180</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label={tr('Country', 'Pays', 'البلد')} value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })}>
              <option value="">{tr('Not set', 'Non défini', 'غير محدد')}</option>
              {countryOptions(lang).map(({ code, name }) => <option key={code} value={code}>{flagEmoji(code)} {name}</option>)}
            </Select>
            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Privacy', 'Confidentialité', 'الخصوصية')}</span>
              <Segmented value={draft.privacy} onChange={(privacy) => setDraft({ ...draft, privacy })} options={[{ value: 'public', label: tr('Public', 'Public', 'عام') }, { value: 'friends', label: tr('Friends', 'Amis', 'الأصدقاء') }, { value: 'private', label: tr('Private', 'Privé', 'خاص') }]} />
            </div>
          </div>
          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Profile photo', 'Photo de profil', 'صورة الملف')}</span>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line/60 bg-ink-2/40 p-3">
              <Avatar seed={draft.avatar} imageUrl={draft.avatarUrl} bg={draft.avatarColor} config={draft.avatarConfig} name={draft.displayName} size={64} frame={draft.avatarFrame} />
              <div className="flex flex-wrap gap-2">
                <label className={`cursor-pointer rounded-lg border border-line bg-ink-2 px-3 py-2 text-[11px] text-cream transition hover:border-accent/50 ${photoBusy ? 'opacity-60 pointer-events-none' : ''}`}>
                  {photoBusy ? tr('Uploading…', 'Envoi…', 'جارٍ الرفع…') : tr('Upload photo', 'Téléverser une photo', 'رفع صورة')}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={photoBusy} onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPhotoBusy(true);
                    try {
                      const bmp = await createImageBitmap(file);
                      const scale = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
                      const canvas = document.createElement('canvas');
                      canvas.width = Math.max(1, Math.round(bmp.width * scale));
                      canvas.height = Math.max(1, Math.round(bmp.height * scale));
                      const ctx = canvas.getContext('2d');
                      if (!ctx) throw new Error('no ctx');
                      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
                      const blob: Blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.86));
                      const resized = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
                      const result = await uploadAvatar(resized);
                      if (result.error || !result.url) {
                        toast(result.error ?? tr('Upload failed.', 'Échec de l’envoi.', 'فشل الرفع.'), 'error');
                      } else {
                        setDraft((d) => ({ ...d, avatarUrl: result.url ?? undefined }));
                        toast(tr('Photo updated. Save profile to keep it.', 'Photo mise à jour. Enregistrez le profil.', 'تم تحديث الصورة. احفظ الملف للاحتفاظ بها.'), 'success');
                      }
                    } catch {
                      toast(tr('Could not process this image.', 'Impossible de traiter cette image.', 'تعذر معالجة هذه الصورة.'), 'error');
                    } finally {
                      setPhotoBusy(false);
                      e.target.value = '';
                    }
                  }} />
                </label>
                {draft.avatarUrl && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft((d) => ({ ...d, avatarUrl: undefined })); toast(tr('Photo removed. Save profile to apply.', 'Photo supprimée. Enregistrez pour appliquer.', 'تمت إزالة الصورة. احفظ للتطبيق.'), 'info'); }}>
                    {tr('Remove photo', 'Supprimer la photo', 'إزالة الصورة')}
                  </Button>
                )}
              </div>
            </div>
            <p className="mt-1.5 text-[10px] text-muted">{tr('A real photo is shown first. Without a photo, your character avatar is used.', 'Une vraie photo est affichée en premier. Sans photo, votre personnage est utilisé.', 'تُعرض الصورة الحقيقية أولاً. بدون صورة يتم استخدام شخصيتك.')}</p>
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Character avatar', 'Personnage', 'الشخصية')}</span>
            <div className="rounded-xl border border-line/60 bg-ink-2/40 p-4">
              <AvatarBuilder
                value={normalizeAvatarConfig(draft.avatarConfig ?? { color: draft.avatarColor ?? '#7A1020', eyes: 'happy', mouth: 'smile', accessory: 'none' })}
                onChange={(avatarConfig) => setDraft((d) => ({ ...d, avatarConfig, avatarColor: avatarConfig.color, avatar: avatarConfig.eyes }))}
                labels={{ color: tr('Color', 'Couleur', 'اللون'), eyes: tr('Eyes', 'Yeux', 'العيون'), mouth: tr('Mouth', 'Bouche', 'الفم'), accessory: tr('Accessory', 'Accessoire', 'إكسسوار'), random: tr('Randomize', 'Aléatoire', 'عشوائي') }}
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Avatar frame', "Cadre d'avatar", 'إطار الصورة')}</span>
            <div className="flex flex-wrap gap-3">
              {FRAMES.map((frame) => (
                <button key={frame} onClick={() => setDraft({ ...draft, avatarFrame: frame })} className={`rounded-full p-0.5 transition ${draft.avatarFrame === frame ? 'ring-2 ring-accent' : ''}`} aria-label={`Frame ${frame}`}>
                  <Avatar seed={draft.avatar} imageUrl={draft.avatarUrl} bg={draft.avatarColor} config={draft.avatarConfig} size={40} frame={frame} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
