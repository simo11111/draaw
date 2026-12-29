import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { useRoomSession, type SessionStatus } from '../game/useRoomSession';
import { DrawingCanvas, type StrokeStart } from '../components/DrawingCanvas';
import { AchievementCelebration, Avatar, Badge, Button, Card, Chip, ConnectionBadge, EmptyState, Icon, IconButton, Logo, Modal, RankEmblem, Select, VipBadge, AdminBadge, type AchievementCelebrationData } from '../components/ui';
import { ACHIEVEMENTS, achievementText } from '../data/demo';
import { RoomDoodle, LoadingMark } from '../components/Art';
import { goBack, navigate, replaceNavigate, useRoute } from '../router';
import { VolumeButton } from '../components/Layout';
import { RANK_TIERS } from '../store';
import { CATEGORY_META, LANGUAGE_LABELS } from '../game/words';
import type { ChatMessage, Language, PlayerView, RoomSettings, RoomView, WordCategory } from '../game/types';
import { submitReport, supabase } from '../lib/supabase';
import { listDrawings, saveDrawing } from '../lib/social';
import { playSound, playVipJoinSound } from '../lib/audio';

// MD-13: memoised so unrelated room re-renders (timer, chat) do not
// re-render the canvas when strokes/props are unchanged.
const MemoDrawingCanvas = memo(DrawingCanvas);

/** True at the lg breakpoint where the desktop side panels are shown. */
function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

const COLORS = [
  '#000000', '#211219', '#404040', '#808080', '#C0C0C0', '#FFFFFF',
  '#7A1020', '#A3162D', '#E54858', '#FF6B6B', '#FF9A76', '#FFB347',
  '#F5C66B', '#FFE066', '#B8E986', '#4FD1A1', '#2BB673', '#0E8A6A',
  '#8FC9FF', '#4A90D9', '#2B5FD9', '#8B5CF6', '#B366FF', '#F0A6FF',
  '#FF66C4', '#A0522D', '#D2A679', '#FFD1DC',
];
const ROOM_THEME_BG: Record<string, string> = {
  royal: 'linear-gradient(135deg,#2a1a05,#7c4a12 60%,#5c0a17)',
  neon: 'linear-gradient(135deg,#062a30,#0e7490 60%,#a21caf)',
  fire: 'linear-gradient(135deg,#431407,#9a3412 55%,#7f1d1d)',
  ocean: 'linear-gradient(135deg,#082f49,#0369a1 55%,#134e4a)',
  galaxy: 'linear-gradient(135deg,#2e1065,#6d28d9 55%,#831843)',
  candy: 'linear-gradient(135deg,#831843,#db2777 55%,#d97706)',
  forest: 'linear-gradient(135deg,#052e16,#166534 55%,#134e4a)',
  ice: 'linear-gradient(135deg,#164e63,#67e8f9 55%,#e0f2fe)',
  aurora: 'linear-gradient(135deg,#052e2b,#0f766e 45%,#6d28d9 80%,#db2777)',
  midnight: 'linear-gradient(135deg,#020617,#1e3a8a 55%,#312e81)',
  sakura: 'linear-gradient(135deg,#831843,#ec4899 45%,#f9a8d4 80%,#fbcfe8)',
};
const ROOM_THEME_TINT: Record<string, string> = {
  royal: '#f7ead2', neon: '#dff6fb', fire: '#fde8e0', ocean: '#e0f2fe', galaxy: '#ede9fe', candy: '#fce7f3', forest: '#dcfce7', ice: '#ecfeff', aurora: '#ccfbf1', midnight: '#e0e7ff', sakura: '#ffe4e6',
};
const BRUSHES = [4, 10, 20, 34];
const DEFAULT_COLOR = COLORS[1];
const DEFAULT_WIDTH = BRUSHES[1];
type DrawTool = 'pen' | 'eraser' | 'fill';

function roomInvite(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/room/${code}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ pieces

function PlayerRow({ player, drawerId, hostId, guessed, onOpenActions, compact = false }: {
  player: PlayerView;
  drawerId: string | null;
  hostId: string;
  guessed: boolean;
  onOpenActions?: () => void;
  compact?: boolean;
}) {
  const { tr, systemSettings } = useApp();
  const isDrawer = player.id === drawerId;
  return (
    <button
      type="button"
      onClick={onOpenActions}
      disabled={!onOpenActions}
      className={`group animate-message-in flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-start transition enabled:hover:bg-white/[0.06] disabled:cursor-default ${!player.connected ? 'opacity-45' : ''}`}
      aria-label={onOpenActions ? tr(`Player actions for ${player.name}`, `Actions pour ${player.name}`, `إجراءات اللاعب ${player.name}`) : undefined}
    >
      <div className="relative shrink-0">
        <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} name={player.name} size={compact ? 26 : 32} frame={isDrawer ? 'crimson' : 'none'} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(player as any).vipFrame} admin={Boolean((player as any).isAdmin)} />
        <span className={`absolute -top-0.5 -start-0.5 h-2.5 w-2.5 rounded-full border-2 border-card ${player.connected ? 'bg-success' : 'bg-muted/50'}`} title={player.connected ? tr('Online', 'En ligne', 'متصل') : tr('Offline', 'Hors ligne', 'غير متصل')} />
        {isDrawer && <span className="absolute -bottom-1 -end-1 grid h-4 w-4 place-items-center rounded-full border border-card bg-accent text-white animate-pulse-soft"><Icon name="pencil" size={9} /></span>}
        {guessed && !isDrawer && <span className="absolute -bottom-1 -end-1 grid h-4 w-4 place-items-center rounded-full border border-card bg-success text-ink"><Icon name="check" size={9} /></span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className={`truncate text-xs font-semibold ${player.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}><bdi>{player.name}</bdi></span>
          {player.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
          {(player as any).isAdmin && <AdminBadge />}
          {player.id === hostId && <Icon name="crown" size={11} className="shrink-0 text-gold" />}
          {player.isBot && <span className="rounded bg-white/5 px-1 text-[8px] uppercase tracking-wider text-muted">{tr('Bot', 'Bot', 'بوت')}</span>}
          {player.id === hostId && <span className="sr-only">{tr('host', 'hôte', 'المضيف')}</span>}
        </div>
        {!compact && <div className="text-[10px] text-muted">{isDrawer ? tr('Drawing now', 'En train de dessiner', 'يرسم الآن') : guessed ? tr('Guessed it', 'A trouvé', 'خمّن الكلمة') : player.connected ? tr('Ready', 'Prêt', 'جاهز') : tr('Disconnected', 'Déconnecté', 'غير متصل')}</div>}
      </div>
      <span key={player.score} className="animate-score-pop font-display text-xs font-bold text-cream">{player.score}</span>
      {onOpenActions && <Icon name="chevronRight" size={12} className="shrink-0 text-muted/50 transition group-hover:text-cream rtl:rotate-180" />}
    </button>
  );
}

function hashToColor(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = input.charCodeAt(i) + ((hash << 5) - hash);
    hash = hash & hash;
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 70%, 55%)`;
}

function MessageLine({ message, players }: { message: ChatMessage; players: PlayerView[] }) {
  const { systemSettings } = useApp();
  if (message.kind === 'reaction') return null;
  if (message.kind === 'join') return <div className="animate-message-in py-1 text-center text-[10px] font-medium text-success/90">{message.text}</div>;
  if (message.kind === 'leave') return <div className="animate-message-in py-1 text-center text-[10px] text-muted/70">{message.text}</div>;
  if (message.kind === 'system') return <div className="animate-message-in py-1 text-center text-[10px] text-muted/80">{message.text}</div>;
  if (message.kind === 'correct') {
    return (
      <div className="animate-message-in flex items-center gap-1.5 py-0.5 text-[11px] font-semibold text-success">
        <Icon name="check" size={11} /> {message.text}
      </div>
    );
  }
  if (message.kind === 'close') {
    return (
      <div className="animate-message-in flex items-center gap-1.5 py-0.5 text-[11px] font-medium text-gold">
        <Icon name="sparkles" size={11} /> {message.text}
      </div>
    );
  }
  const nameColor = message.color ?? hashToColor(message.name ?? 'player');
  const source = players.find((p) => p.id === message.playerId);
  const avatarSeed = message.avatar ?? source?.avatar;
  const avatarUrl = (message as any).avatarUrl ?? (source as any)?.avatarUrl;
  const avatarConfig = (message as any).avatarConfig ?? (source as any)?.avatarConfig;
  const vip = Boolean(source?.isVip && systemSettings.vipEnabled);
  return (
    <div className={`animate-message-in flex items-start gap-2 text-[11px] leading-relaxed ${vip ? 'vip-chat-row -mx-1.5 rounded-lg border border-gold/30 bg-gold/[0.08] px-1.5 py-1 shadow-[0_0_12px_rgba(245,198,107,0.12)]' : 'py-1'}`}>
      {avatarSeed && (
        <Avatar seed={avatarSeed} imageUrl={avatarUrl} config={avatarConfig} name={message.name ?? 'Player'} size={18} className="shrink-0" vip={vip} vipFrame={source?.vipFrame} admin={Boolean(source?.isAdmin)} />
      )}
      {vip && <Icon name="crown" size={11} className="mt-0.5 shrink-0 text-gold" />}
      {source?.isAdmin && <AdminBadge />}
      <bdi className={`shrink-0 font-semibold ${vip ? 'vip-name' : ''}`} style={vip ? undefined : { color: nameColor }}>{message.name}</bdi>
      <bdi className="min-w-0 break-words text-cream/85">{message.text}</bdi>
    </div>
  );
}

function ChatPanel({ room, myId, onGuess, onChat }: {
  room: RoomView;
  myId: string;
  onGuess: (text: string) => void;
  onChat: (text: string) => void;
}) {
  const { tr, systemSettings } = useApp();
  const [text, setText] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const me = room.players.find((player) => player.id === myId);
  const isDrawer = room.drawerId === myId;
  const guessed = me?.guessed ?? false;
  const drawing = room.phase === 'drawing';
  const canGuess = drawing && !isDrawer && !guessed;

  useEffect(() => {
    const list = listRef.current;
    if (list && stickToBottomRef.current) list.scrollTop = list.scrollHeight;
  }, [room.messages.length]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    stickToBottomRef.current = true;
    if (canGuess) onGuess(clean);
    else onChat(clean);
    setText('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-line/60 px-3 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon name="chat" size={12} /> {tr('chat', 'chat', 'الدردشة')}</span>
        {isDrawer && drawing && (
          <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-ink-2/70 px-1.5 py-0.5 text-[9px] text-muted"><Icon name="pencil" size={9} className="text-accent" /> {tr('drawer chat', 'chat du dessinateur', 'دردشة الرسام')}</span>
        )}
      </div>
      <div
        ref={listRef}
        onScroll={() => {
          const list = listRef.current;
          if (list) stickToBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-1.5 overscroll-contain overflow-y-auto px-3 py-2" role="log" aria-live="polite" aria-label="Chat messages"
      >
        {room.messages.length === 0 && <p className="py-6 text-center text-[11px] text-muted">{drawing ? (isDrawer ? tr('Chat with your guessers while you draw.', 'Discutez avec les joueurs pendant que vous dessinez.', 'تحدث مع اللاعبين أثناء الرسم.') : tr('Be the first to guess!', 'Soyez le premier à deviner !', 'كن أول من يخمن!')) : tr('Say hi to the room.', 'Dites bonjour au salon.', 'قل مرحباً للغرفة.')}</p>}
        {room.messages.slice(-60).map((message) => (
          <MessageLine key={message.id} message={message} players={room.players} />
        ))}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={submit} className="flex items-center gap-1.5 border-t border-line/60 p-2">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={systemSettings.maxChatLength}
          placeholder={canGuess ? tr('Type your guess...', 'Tapez votre réponse...', 'اكتب تخمينك...') : isDrawer ? tr('Chat with players...', 'Discutez avec les joueurs...', 'تحدث مع اللاعبين...') : tr('Say something...', 'Dites quelque chose...', 'قل شيئاً...')}
          className={`h-11 min-w-0 flex-1 rounded-lg border bg-ink-2 px-3 text-base text-cream placeholder:text-muted/50 focus:outline-none ${canGuess ? 'border-accent/40 focus:border-accent' : 'border-line focus:border-accent/50'}`}
          aria-label={canGuess ? tr('Your guess', 'Votre réponse', 'تخمينك') : isDrawer ? tr('Drawer chat message', 'Message du dessinateur', 'رسالة الرسام') : tr('Chat message', 'Message', 'رسالة دردشة')}
          disabled={room.phase === 'gameEnd'}
        />
        <button type="submit" className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg transition ${canGuess ? 'bg-accent text-white hover:brightness-110' : 'border border-line bg-card text-muted hover:text-cream'}`} aria-label={tr('Send', 'Envoyer', 'إرسال')}>
          <Icon name={canGuess ? 'check' : 'send'} size={15} />
        </button>
      </form>
    </div>
  );
}

function PlayersPanel({ room, myId, onOpenActions }: { room: RoomView; myId: string; onOpenActions: (player: PlayerView) => void }) {
  const { tr } = useApp();
  const sorted = room.phase === 'lobby' ? room.players : room.ranking;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-line/60 px-3 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon name="users" size={12} /> {tr('Players', 'Joueurs', 'اللاعبون')}</span>
        <span className="rounded-pill bg-white/5 px-1.5 py-0.5 text-[9px] text-muted">{room.players.length}/{room.settings.maxPlayers}</span>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {sorted.map((player) => (
          <PlayerRow
            key={player.id}
            player={player}
            drawerId={room.drawerId}
            hostId={room.hostId}
            guessed={player.guessed}
            onOpenActions={player.id === myId ? undefined : () => onOpenActions(player)}
          />
        ))}
      </div>
      <div className="border-t border-line/60 p-2 text-[9px] leading-relaxed text-muted">
        {room.settings.pointsGoal > 0 ? tr(`First to ${room.settings.pointsGoal} points wins`, `Premier à ${room.settings.pointsGoal} points gagne`, `أول من يصل إلى ${room.settings.pointsGoal} نقطة يفوز`) : room.drawerId ? tr('Endless match', 'Partie sans fin', 'مباراة بلا نهاية') : tr('Waiting in the lobby', 'En attente dans le salon', 'في انتظار اللاعبين في الغرفة')}
      </div>
    </div>
  );
}

function TimerBubble({ timeLeft, total }: { timeLeft: number; total: number }) {
  const danger = timeLeft <= 15;
  return (
    <div role="timer" aria-label={`${timeLeft} seconds left`} className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${danger ? 'border-danger/50 bg-danger/10 text-danger' : 'border-line bg-ink-2/70 text-cream'}`}>
      <Icon name="clock" size={14} className={danger ? 'animate-pulse' : 'text-muted'} />
      <span className="font-display text-sm font-bold tabular-nums">{Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, '0')}</span>
      <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-white/10 sm:block">
        <span className={`block h-full rounded-full transition-[width] duration-500 ${danger ? 'bg-danger' : 'bg-accent'}`} style={{ width: `${Math.max(0, (timeLeft / Math.max(1, total)) * 100)}%` }} />
      </span>
    </div>
  );
}

function WordDisplay({ room, isDrawer }: { room: RoomView; isDrawer: boolean }) {
  const { tr } = useApp();
  if (room.phase === 'drawing' || room.phase === 'roundEnd') {
    return (
      <div className="min-w-0 text-center">
        <div className="text-[9px] uppercase tracking-[0.2em] text-muted">{isDrawer ? tr('Your word', 'Votre mot', 'كلمتك') : tr('Guess this', 'Devinez', 'خمّن')}</div>
        <div className={`mt-0.5 truncate font-display text-sm font-bold tracking-[0.12em] ${isDrawer ? 'text-gold' : 'text-cream'}`}>
          {isDrawer ? room.word ?? room.lastRound?.word : room.hint || '＿ ＿ ＿'}
        </div>
      </div>
    );
  }
  return (
    <div className="text-center">
      <div className="text-[9px] uppercase tracking-[0.2em] text-muted">{tr('Word', 'Mot', 'الكلمة')}</div>
      <div className="mt-0.5 font-display text-sm font-bold tracking-widest text-muted">＿ ＿ ＿</div>
    </div>
  );
}

// ------------------------------------------------------------------ lobby

function RoomLobby({ room, session, onOpenPlayer }: { room: RoomView; session: ReturnType<typeof useRoomSession>; onOpenPlayer: (player: PlayerView) => void }) {
  const { profile, toast, tr, lang, friends, setFriendsDrawerOpen } = useApp();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seconds, setSeconds] = useState(room.settings.roundSeconds);
  const [goal, setGoal] = useState(room.settings.pointsGoal);
  const [language, setLanguage] = useState<Language>(room.settings.language);
  const [categories, setCategories] = useState<WordCategory[]>(room.settings.categories);
  const [maxPlayers, setMaxPlayers] = useState(room.settings.maxPlayers);
  const [password, setPassword] = useState('');
  const [removePassword, setRemovePassword] = useState(false);
  // Used to confirm that the server really applied a save before saying so.
  const savedFrom = useRef<string | null>(null);
  const savedVersion = useRef<number | null>(null);
  const lastPatch = useRef<Partial<RoomSettings> | null>(null);
  const saveRetried = useRef(false);
  const latestVersion = useRef(room.version);
  latestVersion.current = room.version;
  const saveTimer = useRef<number | null>(null);
  const connectedCount = room.players.filter((player) => player.connected).length;
  const onlineFriendCount = friends.filter((friend) => friend.online || friend.presence === 'in_room').length;
  const invite = roomInvite(room.code);

  // The room snapshot is the single source of truth: whenever the engine
  // settings change (this host or another tab), the form follows.
  useEffect(() => {
    // Never overwrite what the host is typing while the form is open.
    if (settingsOpen) return;
    setSeconds(room.settings.roundSeconds);
    setGoal(room.settings.pointsGoal);
    setLanguage(room.settings.language);
    setCategories(room.settings.categories);
    setMaxPlayers(room.settings.maxPlayers);
    setPassword('');
    setRemovePassword(false);
  }, [room.settings, settingsOpen]);

  // Confirm a save once the server acks with a newer snapshot (the version
  // bumps on every applied change, even when values clamp to the same JSON).
  useEffect(() => {
    if (!savedFrom.current && savedVersion.current === null) return;
    const now = JSON.stringify([room.settings, room.hasPassword]);
    const changed = savedFrom.current !== null && now !== savedFrom.current;
    const acked = savedVersion.current !== null && room.version !== savedVersion.current;
    const patch = lastPatch.current;
    const desiredMet =
      patch !== null &&
      room.settings.roundSeconds === (patch.roundSeconds ?? room.settings.roundSeconds) &&
      room.settings.pointsGoal === (patch.pointsGoal ?? room.settings.pointsGoal) &&
      room.settings.language === (patch.language ?? room.settings.language) &&
      room.settings.maxPlayers === (patch.maxPlayers ?? room.settings.maxPlayers) &&
      JSON.stringify(room.settings.categories) === JSON.stringify(patch.categories ?? room.settings.categories) &&
      (patch.password === undefined ? true : patch.password === '' ? !room.hasPassword : room.hasPassword);
    if (!changed && !acked && !desiredMet) return;
    savedFrom.current = null;
    savedVersion.current = null;
    saveRetried.current = false;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = null;
    toast(tr('Room settings updated', 'Paramètres du salon mis à jour', 'تم تحديث إعدادات الغرفة'), 'success');
  }, [room.settings, room.hasPassword, room.version, toast]);

  useEffect(() => () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
  }, []);

  const copyRoomCode = async () => {
    if (room && await copyText(room.code)) toast(tr('Room code copied', 'Code du salon copié', 'تم نسخ رمز الغرفة'), 'success');
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'MIMO DRAW room', text: `Join my room ${room.code}`, url: invite });
        return;
      } catch {
        /* cancelled */
      }
    }
    if (await copyText(invite)) toast(tr('Invite link copied', 'Lien d’invitation copié', 'تم نسخ رابط الدعوة'), 'success');
    else toast(invite);
  };

  const saveSettings = () => {
    const patch: Partial<RoomSettings> = { roundSeconds: seconds, pointsGoal: goal, language, categories, maxPlayers };
    if (password.trim()) patch.password = password.trim();
    else if (removePassword) patch.password = '';
    const unchanged =
      seconds === room.settings.roundSeconds &&
      goal === room.settings.pointsGoal &&
      language === room.settings.language &&
      maxPlayers === room.settings.maxPlayers &&
      JSON.stringify(categories) === JSON.stringify(room.settings.categories) &&
      patch.password === undefined;
    setSettingsOpen(false);
    if (unchanged) {
      toast(tr('No changes to save', 'Aucun changement à enregistrer', 'لا تغييرات للحفظ'), 'success');
      return;
    }
    // Say "updated" only after the authoritative snapshot changed.
    savedFrom.current = JSON.stringify([room.settings, room.hasPassword]);
    savedVersion.current = room.version;
    lastPatch.current = patch;
    saveRetried.current = false;
    session.updateRoomSettings(patch);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    const armTimer = () => {
      saveTimer.current = window.setTimeout(() => {
        if (!savedFrom.current && savedVersion.current === null) return;
        if (!saveRetried.current && lastPatch.current) {
          // First send may have been lost in a socket reconnect: retry once.
          saveRetried.current = true;
          savedVersion.current = latestVersion.current;
          session.updateRoomSettings(lastPatch.current);
          armTimer();
          return;
        }
        savedFrom.current = null;
        savedVersion.current = null;
        toast(tr('The room settings did not change - check the limits.', 'Les paramètres n’ont pas changé - vérifiez les limites.', 'لم تتغير إعدادات الغرفة — تحقق من الحدود المسموحة.'), 'error');
      }, 4000);
    };
    armTimer();
  };

  const toggleCategory = (category: WordCategory) => {
    setCategories((prev) => (prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]));
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold sm:text-3xl">{room.settings.name}</h1>
            <Badge tone={room.settings.isPublic ? 'accent' : 'neutral'}>{room.settings.isPublic ? tr('Public', 'Public', 'عامة') : tr('Private', 'Privé', 'خاصة')}</Badge>
            {room.hasPassword && <Badge tone="neutral"><Icon name="lock" size={9} /> {tr('Locked', 'Verrouillé', 'مقفلة')}</Badge>}
          </div>
          <p className="mt-1 text-xs text-muted">{tr(`Hosted by ${room.players.find((p) => p.id === room.hostId)?.name ?? 'someone'}`, `Hébergé par ${room.players.find((p) => p.id === room.hostId)?.name ?? 'quelqu’un'}`, `المضيف ${room.players.find((p) => p.id === room.hostId)?.name ?? 'شخص ما'}`)} · {room.settings.pointsGoal ? tr(`first to ${room.settings.pointsGoal} pts`, `premier à ${room.settings.pointsGoal} pts`, `الهدف ${room.settings.pointsGoal} نقطة`) : tr('endless', 'sans fin', 'بلا نهاية')} · {tr(`${room.settings.roundSeconds}s turns`, `tours de ${room.settings.roundSeconds}s`, `الجولة ${room.settings.roundSeconds} ثانية`)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon="users" onClick={() => setFriendsDrawerOpen(true)}>{tr('Friends', 'Amis', 'الأصدقاء')}{onlineFriendCount > 0 ? ` (${onlineFriendCount})` : ''}</Button>
          <Button variant="secondary" size="sm" icon="share" onClick={share}>{tr('Invite', 'Inviter', 'دعوة')}</Button>
          {session.isHost && <Button variant="secondary" size="sm" icon="settings" onClick={() => setSettingsOpen(true)}>{tr('Settings', 'Paramètres', 'الإعدادات')}</Button>}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[1.25fr_1fr]">
        <Card className="overflow-hidden">
          <div className="relative flex h-36 items-center justify-between overflow-hidden border-b border-line bg-[radial-gradient(130%_130%_at_0%_0%,rgba(163,22,45,0.45),rgba(25,13,18,0.3))] px-6" style={ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] ? { backgroundImage: ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] } : undefined}>
            {(room.settings.roomTheme === 'aurora' || room.settings.roomTheme === 'midnight' || room.settings.roomTheme === 'galaxy' || room.settings.roomTheme === 'sakura') && <div className="room-theme-drift" aria-hidden="true" />}
            <div className="relative z-10">
              <div className="text-[10px] uppercase tracking-[0.24em] text-muted">{tr('Room code', 'Code du salon', 'رمز الغرفة')}</div>
              <div className="mt-1 flex items-center gap-2"><span className="font-mono text-3xl font-bold tracking-[0.32em] text-cream">{room.code}</span><button type="button" onClick={() => void copyRoomCode()} className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-ink-2 text-muted hover:border-accent/50 hover:text-cream" aria-label={tr('Copy room code', 'Copier le code', 'نسخ رمز الغرفة')} title={tr('Copy room code', 'Copier le code', 'نسخ رمز الغرفة')}><Icon name="copy" size={15} /></button></div>
              <button onClick={share} className="mt-2 inline-flex items-center gap-1 text-[11px] text-accent hover:underline"><Icon name="link" size={11} /> {tr('Copy invite link', 'Copier le lien d’invitation', 'نسخ رابط الدعوة')}</button>
            </div>
            <RoomDoodle variant={room.code.charCodeAt(0) % 4} className="relative z-10 h-24 w-28 opacity-90" />
            <div className="absolute -end-10 -top-10 h-40 w-40 rounded-full bg-accent/15 blur-2xl" />
          </div>
          <div className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('In the room', 'Dans le salon', 'في الغرفة')}</h2>
              <span className="text-[10px] text-muted">{room.players.length}/{room.settings.maxPlayers}</span>
            </div>
            <div className="space-y-1">
              {room.players.map((player) => (
                <PlayerRow key={player.id} player={player} drawerId={room.drawerId} hostId={room.hostId} guessed={player.guessed} onOpenActions={player.id === session.myId ? undefined : () => onOpenPlayer(player)} />
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2.5 text-[11px] text-muted">
              <Icon name="users" size={13} /> {tr('Invite friends with the code or link - they appear here instantly.', 'Invitez des amis avec le code ou le lien - ils apparaîtront ici instantanément.', 'ادعُ أصدقاءك بالرمز أو الرابط — سيظهرون هنا فوراً.')}
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              {session.isHost ? (
                <Button className="w-full" size="lg" icon="play" onClick={session.start} disabled={connectedCount < 2}>
                  {tr('Start drawing', 'Commencer à dessiner', 'ابدأ الرسم')}
                </Button>
              ) : (
                <Button className="w-full" size="lg" variant="secondary" disabled icon="clock">
                  {tr('Waiting for the host', 'En attente de l’hôte', 'في انتظار المضيف')}
                </Button>
              )}
            </div>
            {connectedCount < 2 && <p className="mt-2 text-center text-[10px] text-muted">{tr('At least 2 players are needed to start.', 'Il faut au moins 2 joueurs pour commencer.', 'يلزم لاعبان متصلان على الأقل للبدء.')}</p>}
            
            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              {[
                [tr('Turn time', 'Durée du tour', 'مدة الجولة'), `${room.settings.roundSeconds}s`],
                [tr('Language', 'Langue', 'اللغة'), LANGUAGE_LABELS[room.settings.language].native],
                [tr('Goal', 'Objectif', 'الهدف'), room.settings.pointsGoal ? `${room.settings.pointsGoal} pts` : tr('Endless', 'Sans fin', 'بلا نهاية')],
                [tr('Players', 'Joueurs', 'اللاعبون'), `${room.players.length}/${room.settings.maxPlayers}`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-ink-2/50 px-2.5 py-2">
                  <div className="text-[9px] uppercase tracking-wider text-muted">{label}</div>
                  <div className="mt-0.5 font-semibold text-cream">{value}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="flex h-64 flex-col overflow-hidden md:h-80">
            <ChatPanel room={room} myId={session.myId} onGuess={session.guess} onChat={session.chat} />
          </Card>


          {session.isHost && room.kickedPlayers && room.kickedPlayers.length > 0 && (
            <Card className="p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted"><Icon name="x" size={13} /> {tr('Removed players', 'Joueurs retirés', 'لاعبون محذوفون')}</h3>
              <p className="mt-1 text-[10px] text-muted">{tr('They cannot rejoin this room unless you allow them back.', 'Ils ne peuvent pas rejoindre ce salon sans votre autorisation.', 'لا يمكنهم إعادة الانضمام إلى هذه الغرفة إلا إذا سمحت لهم بالعودة.')}</p>
              <div className="mt-2 space-y-1">
                {room.kickedPlayers.map((player) => (
                  <div key={player.id} className="flex items-center gap-2 rounded-lg px-1 py-1">
                    <span className="min-w-0 flex-1 truncate text-[11px] text-cream">{player.name}</span>
                    <Button size="sm" variant="secondary" className="h-7 px-2 text-[10px]" icon="undo" onClick={() => session.unkick(player.id)}>
                      {tr('Allow back', 'Autoriser le retour', 'السماح بالعودة')}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={tr('Room settings', 'Paramètres du salon', 'إعدادات الغرفة')}
        footer={<><Button variant="ghost" onClick={() => setSettingsOpen(false)}>{tr('Cancel', 'Annuler', 'إلغاء')}</Button><Button icon="check" onClick={saveSettings}>{tr('Save settings', 'Enregistrer', 'حفظ الإعدادات')}</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={tr('Turn time', 'Durée du tour', 'مدة الجولة')} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
            {[30, 45, 60, 80, 90, 120, 180].map((n) => <option key={n} value={n}>{n}s</option>)}
          </Select>
          <Select label={tr('Points to win', 'Points pour gagner', 'النقاط للفوز')} value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
            <option value={0}>{tr('Endless', 'Sans fin', 'بلا نهاية')}</option>
            {[200, 300, 500, 800, 1200, 1500, 2000, 3000, 4000, 5000, 6000, 7000].map((n) => <option key={n} value={n}>{n} pts</option>)}
          </Select>
          <Select label={tr(`Maximum players (${room.players.length} in the room)`, `Joueurs maximum (${room.players.length} dans le salon)`, `الحد الأقصى للاعبين (${room.players.length} في الغرفة)`)} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
            {[2, 4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50].filter((n, i, all) => all.indexOf(n) === i && n >= room.players.length).map((n) => <option key={n} value={n}>{n} players</option>)}
          </Select>
          <Select label={tr('Language', 'Langue', 'اللغة')} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
            {(Object.keys(LANGUAGE_LABELS) as Language[]).map((id) => <option key={id} value={id}>{LANGUAGE_LABELS[id].native} - {LANGUAGE_LABELS[id].name}</option>)}
          </Select>
          <div className="sm:col-span-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Room password', 'Mot de passe du salon', 'كلمة سر الغرفة')}</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                maxLength={40}
                placeholder={room.hasPassword ? tr('A password is set - type a new one', 'Un mot de passe est défini - tapez-en un nouveau', 'توجد كلمة سر — اكتب واحدة جديدة') : tr('No password (open room)', 'Aucun mot de passe (ouvert)', 'بلا كلمة سر (مفتوحة)')}
                className="h-10 w-full rounded-xl border border-line bg-ink-2 px-3 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
              />
            </label>
            {room.hasPassword && (
              <label className="mt-2 flex items-center gap-2 text-[11px] text-muted">
                <input type="checkbox" checked={removePassword} onChange={(event) => setRemovePassword(event.target.checked)} />
                {tr('Remove the current password', 'Supprimer le mot de passe actuel', 'إزالة كلمة السر الحالية')}
              </label>
            )}
          </div>
          <div className="sm:col-span-2">
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{tr('Word categories', 'Catégories de mots', 'فئات الكلمات')}</div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATEGORY_META) as WordCategory[]).filter((c) => c !== 'custom').map((category) => (
                <Chip key={category} active={categories.includes(category)} onClick={() => toggleCategory(category)}>{CATEGORY_META[category].icon} {lang === 'fr' ? CATEGORY_META[category].fr : lang === 'ar' ? CATEGORY_META[category].ar : CATEGORY_META[category].en}</Chip>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <div className="mt-4 flex items-center justify-center gap-2 text-[10px] text-muted">
        <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} size={14} /> <span>{tr('You are', 'Vous êtes', 'أنت')} <bdi className="font-medium text-cream/80">{profile.displayName}</bdi> · {room.hostId === session.myId ? tr('host', 'hôte', 'المضيف') : tr('guest', 'invité', 'ضيف')}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ game

const FINISHED_ROOM_PREFIX = 'mimo-draw:finished:';

function markRoomFinished(code: string): void {
  try { sessionStorage.setItem(FINISHED_ROOM_PREFIX + code.toUpperCase(), '1'); } catch { /* storage unavailable */ }
}

function roomWasFinished(code: string): boolean {
  try { return sessionStorage.getItem(FINISHED_ROOM_PREFIX + code.toUpperCase()) === '1'; } catch { return false; }
}

function clearRoomFinished(code: string): void {
  try { sessionStorage.removeItem(FINISHED_ROOM_PREFIX + code.toUpperCase()); } catch { /* storage unavailable */ }
}

function DrawToolbar({ tool, setTool, color, setColor, width, setWidth, onUndo, onClear, onSkip }: {
  tool: DrawTool;
  setTool: (tool: DrawTool) => void;
  color: string;
  setColor: (color: string) => void;
  width: number;
  setWidth: (width: number) => void;
  onUndo: () => void;
  onClear: () => void;
  onSkip: () => void;
}) {
  const toolClass = (active: boolean) =>
    `grid h-10 w-10 place-items-center rounded-lg border transition ${active ? 'border-accent/60 bg-accent/20 text-accent shadow-[inset_0_0_0_1px_rgba(229,72,88,0.25)]' : 'border-transparent text-muted hover:bg-white/5 hover:text-cream'}`;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line/60 bg-card/60 px-2 py-2 sm:px-2.5">
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
        {COLORS.map((swatch) => (
          <button
            key={swatch}
            onClick={() => setColor(swatch)}
            className="grid h-10 w-10 place-items-center rounded-full transition hover:scale-105"
            aria-label={`Colour ${swatch}`}
            aria-pressed={tool === 'pen' && color === swatch}
          >
            <span className={`block h-6 w-6 rounded-full border sm:h-7 sm:w-7 ${tool === 'pen' && color === swatch ? 'border-cream ring-2 ring-accent/50' : 'border-white/20'}`} style={{ background: swatch }} />
          </button>
        ))}
        <label
          className="relative grid h-10 w-10 cursor-pointer place-items-center overflow-hidden rounded-full border border-white/20"
          style={{ background: color }}
          aria-label="Custom colour"
          title="Custom colour"
        >
          <input
            type="color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
      <div className="mx-1 h-6 w-px bg-line" />
      <div className="flex items-center gap-1">
        {BRUSHES.map((size) => (
          <button key={size} onClick={() => setWidth(size)} className={`grid h-10 w-10 place-items-center rounded-lg border transition ${width === size ? 'border-accent/50 bg-accent/15' : 'border-transparent hover:bg-white/5'}`} aria-label={`Brush ${size}`} aria-pressed={width === size}>
            <span className="rounded-full bg-cream" style={{ width: Math.max(3, size / 2.4), height: Math.max(3, size / 2.4) }} />
          </button>
        ))}
      </div>
      <div className="mx-1 hidden h-6 w-px bg-line sm:block" />
      <div className="ms-auto flex items-center gap-1">
        <button onClick={() => setTool('pen')} className={toolClass(tool === 'pen')} aria-label="Pen" aria-pressed={tool === 'pen'} title="Pen"><Icon name="pencil" size={15} /></button>
        <button onClick={() => setTool('fill')} className={toolClass(tool === 'fill')} aria-label="Fill bucket" aria-pressed={tool === 'fill'} title="Fill bucket"><Icon name="bucket" size={15} /></button>
        <button onClick={() => setTool('eraser')} className={toolClass(tool === 'eraser')} aria-label="Eraser" aria-pressed={tool === 'eraser'} title="Eraser"><Icon name="eraser" size={15} /></button>
        <button onClick={onUndo} className="grid h-10 w-10 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-cream" aria-label="Undo"><Icon name="undo" size={15} /></button>
        <button onClick={onClear} className="grid h-10 w-10 place-items-center rounded-lg text-muted transition hover:bg-danger/10 hover:text-danger" aria-label="Clear canvas"><Icon name="trash" size={15} /></button>
        <button onClick={onSkip} className="ms-1 inline-flex h-10 items-center gap-1 rounded-lg border border-line bg-ink-2/70 px-2.5 text-[10px] font-semibold text-muted transition hover:border-danger/40 hover:text-danger" aria-label="Skip this turn" title="Skip this turn">
          <Icon name="door" size={12} /> Skip
        </button>
      </div>
    </div>
  );
}

function Podium({ room }: { room: RoomView }) {
  const { systemSettings } = useApp();
  const top = room.ranking.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean);
  const heights = ['h-20', 'h-28', 'h-16'];
  const medals = [RANK_TIERS[1], RANK_TIERS[2], RANK_TIERS[0]];
  return (
    <div className="flex items-end justify-center gap-3 sm:gap-5">
      {order.map((player, index) => {
        const place = top.findIndex((p) => p.id === player.id) + 1;
        const medal = medals[place - 1] ?? RANK_TIERS[0];
        return (
          <div key={player.id} className="flex w-24 flex-col items-center sm:w-28">
            <div className="relative mb-1">
              <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} size={place === 1 ? 64 : 48} frame={place === 1 ? 'gold' : place === 2 ? 'silver' : 'bronze'} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(player as any).vipFrame} admin={Boolean((player as any).isAdmin)} />
              <span className="absolute -bottom-1 start-1/2 -translate-x-1/2 rounded-full border border-ink px-1.5 py-0.5 text-[9px] font-bold" style={{ background: medal.color, color: '#1a0d12' }}>{place}</span>
            </div>
            <div className={`max-w-full truncate text-xs font-semibold ${player.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}>{player.name}</div>
            <div className="text-[10px] text-muted">{player.score} pts</div>
            <div className={`mt-1.5 flex w-full items-start justify-center rounded-t-lg border border-b-0 pt-2 ${heights[index]} ${place === 1 ? 'border-gold/40 bg-gold/10' : 'border-line bg-card/60'}`}>
              <RankEmblem tier={medal} size={place === 1 ? 30 : 24} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Center-screen celebrations for THIS player's own match achievements. */
function MyCelebration({ room, session }: { room: RoomView; session: ReturnType<typeof useRoomSession> }) {
  const { settings, lang } = useApp();
  const shownFor = useRef('');
  const [celebrated, setCelebrated] = useState(false);
  const [index, setIndex] = useState(0);
  const mine = room.players.find((p) => p.id === session.myId);
  const ids = (room.matchAchievements ?? {})[session.myId] ?? [];
  const items = ids.map((id) => ({ playerName: mine?.name ?? '', id }));
  const matchKey = `${room.code}:${room.turnsPlayed}`;
  useEffect(() => {
    if (shownFor.current !== matchKey) {
      shownFor.current = matchKey;
      setIndex(0);
      try {
        const seenKey = `mimo-celebrated:${matchKey}`;
        if (sessionStorage.getItem(seenKey)) setCelebrated(true);
        else sessionStorage.setItem(seenKey, '1');
      } catch { /* storage unavailable */ }
    }
  }, [matchKey]);
  const current = items[index];
  useEffect(() => {
    if (!current) return;
    playSound('achievement', settings.sound, settings.soundVolumes);
  }, [current, settings.sound, settings.soundVolumes]);
  if (!current || celebrated) return null;
  const def = ACHIEVEMENTS.find((a) => a.id === current.id);
  if (!def) return null;
  const text = achievementText(def, lang);
  const data: AchievementCelebrationData = {
    id: def.id,
    title: text.title,
    desc: text.desc,
    icon: def.icon as AchievementCelebrationData['icon'],
    color: def.color,
    xp: def.xp,
  };
  return <AchievementCelebration achievement={data} onClose={() => setIndex((i) => i + 1)} />;
}

/** Final standings of the last finished match for a room code, read from
 *  the database — shown when the live room is already gone (Recent rooms). */
function PastResults({ code }: { code: string }) {
  const { tr, lang } = useApp();
  const [rows, setRows] = useState<Array<{
    place: number;
    score: number;
    username: string;
    displayName: string;
    avatar: string;
    avatarUrl?: string | null;
    avatarConfig?: PlayerView['avatarConfig'];
    isVip: boolean;
    vipFrame?: string;
  }> | null>(null);
  const [meta, setMeta] = useState<{ name?: string; at?: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from('matches')
        .select('settings,finished_at,match_players(score,place,profiles(username,display_name,avatar_seed,avatar_url,avatar_config,is_vip,vip_frame))')
        .eq('room_code', code.toUpperCase())
        .eq('status', 'finished')
        .order('finished_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled || !data) return;
      const raw = ((data as { match_players?: unknown[] }).match_players ?? []) as Array<{
        score: number; place: number;
        profiles?: { username?: string; display_name?: string; avatar_seed?: string; avatar_url?: string | null; avatar_config?: PlayerView['avatarConfig']; is_vip?: boolean | null; vip_frame?: string | null } | null;
      }>;
      const sorted = raw
        .slice()
        .sort((a, b) => a.place - b.place)
        .map((row) => ({
          place: row.place,
          score: row.score,
          username: row.profiles?.username ?? 'player',
          displayName: row.profiles?.display_name ?? row.profiles?.username ?? 'Player',
          avatar: row.profiles?.avatar_seed || 'fox',
          avatarUrl: row.profiles?.avatar_url ?? undefined,
          avatarConfig: row.profiles?.avatar_config ?? undefined,
          isVip: Boolean(row.profiles?.is_vip),
          vipFrame: row.profiles?.vip_frame || 'ring',
        }));
      if (sorted.length) {
        setRows(sorted);
        const settings = (data as { settings?: { name?: string } }).settings;
        setMeta({ name: settings?.name, at: (data as { finished_at?: string }).finished_at });
      }
    })();
    return () => { cancelled = true; };
  }, [code]);

  useEffect(() => { setLoaded(true); }, [rows]);
  if (!rows) {
    return loaded ? (
      <p className="mt-4 text-center text-sm text-muted">
        {tr('This room has ended. No recorded results were saved for it.', 'Ce salon est terminé. Aucun résultat enregistré pour ce salon.', 'انتهت هذه الغرفة. لم تُحفظ نتائج لها.')}
      </p>
    ) : null;
  }
  const medal = (place: number) => (place === 1 ? '#F5C66B' : place === 2 ? '#C7C9D1' : place === 3 ? '#b87b52' : '#40202B');
  return (
    <Card className="mt-4 p-4 text-start">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted">
          <Icon name="trophy" size={13} className="text-gold" />
          {tr('Final results', 'Résultats finaux', 'النتائج النهائية')}
        </h2>
        {meta?.at && <span className="text-[10px] text-muted">{new Date(meta.at).toLocaleDateString(lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr-FR' : 'en-US')}</span>}
      </div>
      {meta?.name && <div className="mt-1 truncate text-sm font-semibold text-cream">{meta.name} <span className="font-mono text-[10px] text-muted" dir="ltr">{code.toUpperCase()}</span></div>}
      <div className="mt-3 space-y-1.5">
        {rows.map((row) => (
          <div key={`${row.place}-${row.username}`} className="flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-2.5 py-1.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-black" style={{ background: medal(row.place), color: '#1a0d12' }}>{row.place}</span>
            <Avatar seed={row.avatar} imageUrl={row.avatarUrl} config={row.avatarConfig} name={row.displayName} size={30} vip={row.isVip} vipFrame={row.vipFrame} />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-cream"><bdi>{row.displayName}</bdi> <span className="font-normal text-muted" dir="ltr">@{row.username}</span></span>
            <span className="font-display text-xs font-bold text-cream">{row.score} pts</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function GameEnd({ room, session }: { room: RoomView; session: ReturnType<typeof useRoomSession> }) {
  const { profile, go, cloudUser, tr, forgetRoom, pendingRoom, systemSettings } = useApp();
  const place = room.ranking.findIndex((p) => p.id === session.myId) + 1;
  const me = room.players.find((p) => p.id === session.myId);
  const serverSaved = session.mode === 'online' && Boolean(cloudUser);

  const leaveToLobby = useCallback(() => {
    markRoomFinished(room.code);
    session.leave();
    forgetRoom();
    replaceNavigate('/lobby');
  }, [forgetRoom, room.code, session.leave]);

  const viewingResults = Boolean(pendingRoom?.viewResults && (pendingRoom.code ?? '').toUpperCase() === room.code.toUpperCase());
  useEffect(() => {
    if (viewingResults) return;
    const t = window.setTimeout(leaveToLobby, 15000);
    return () => window.clearTimeout(t);
  }, [leaveToLobby, viewingResults]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-8">
      <div className="text-center">
        <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-pill border border-gold/30 bg-gold/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-gold"><Icon name="trophy" size={12} /> {tr('Match complete', 'Match terminé', 'انتهت المباراة')}</div>
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{place === 1 ? tr('You took the crown!', 'Vous avez gagné !', 'فزت بالتاج!') : tr(`You placed #${place}`, `Vous êtes #${place}`, `احتللت المرتبة #${place}`)}</h1>
        <p className="mt-1 text-sm text-muted">
          {me?.score ?? 0} {tr('points', 'points', 'نقطة')} · {serverSaved ? tr('verified and saved by the game server', 'vérifié et enregistré par le serveur', 'تم التحقق والحفظ من الخادم') : tr('saved in this browser', 'enregistré dans ce navigateur', 'محفوظ في هذا المتصفح')} · +{45 + Math.round((me?.score ?? 0) / 4)} XP
        </p>
      </div>

      <Card className="mt-6 overflow-hidden p-5">
        <Podium room={room} />
        <div className="mt-5 space-y-1">
          {room.ranking.map((player, index) => (
            <div key={player.id} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 ${player.id === session.myId ? 'bg-accent/8' : ''}`}>
              <span className={`w-5 text-center font-display text-xs font-bold ${index === 0 ? 'text-gold' : 'text-muted'}`}>{index + 1}</span>
              <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} size={26} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(player as any).vipFrame} admin={Boolean((player as any).isAdmin)} />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-cream">{player.name} {player.id === session.myId && <span className="text-accent">({tr('you', 'vous', 'أنت')})</span>} {player.isBot && <span className="text-[9px] text-muted">{tr('bot', 'bot', 'بوت')}</span>}</span>
              <span className="font-display text-xs font-bold">{player.score}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {session.isHost ? (
            <Button icon="refresh" onClick={session.playAgain}>{tr('Play again', 'Rejouer', 'العب مرة أخرى')}</Button>
          ) : (
            <Button variant="secondary" disabled icon="clock">{tr('Waiting for host', 'En attente de l’hôte', 'في انتظار المضيف')}</Button>
          )}
          <Button variant="secondary" icon="door" onClick={leaveToLobby}>{tr('Back to lobby', 'Retour au salon', 'عودة إلى اللوبي')}</Button>
          <Button variant="ghost" icon="user" onClick={() => go('/profile')}>{tr('View profile', 'Voir le profil', 'عرض الملف')}</Button>
        </div>
        <p className="mt-3 text-center text-[10px] text-muted">{cloudUser ? tr(`Signed in as ${profile.displayName} · results are verified by the server`, `Connecté en tant que ${profile.displayName} · résultats vérifiés par le serveur`, `مسجل باسم ${profile.displayName} · النتائج موثقة من الخادم`) : tr('Guest session · results stay in this browser', 'Session invité · résultats conservés dans ce navigateur', 'جلسة ضيف · النتائج محفوظة في هذا المتصفح')}</p>
      </Card>
      <MyCelebration room={room} session={session} />
    </div>
  );
}

// ------------------------------------------------------------------ page

export function GameRoom({ code }: { code: string }) {
  const route = useRoute();
  const wantsResults = /[?&]results=1(?:&|$)/.test(route);
  const { toast, go, settings, friends, sendFriendRequestToId, removeFriend, profile, cloudUser, tr, rememberRoom, setDmFriend, systemSettings, forgetRoom, pendingRoom, removeRecentRoom } = useApp();
  const session = useRoomSession(code, { enabled: !wantsResults });
  const { room } = session;
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [mobileTab, setMobileTab] = useState<'chat' | 'players'>('chat');
  const isDesktop = useIsDesktop();
  const [focusMode, setFocusMode] = useState(false);
  const [focusToolsOpen, setFocusToolsOpen] = useState(false);
  const focusWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) {
        setFocusMode(false);
        try { (screen.orientation as any)?.unlock?.(); } catch {}
      }
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  const toggleFocus = async () => {
    if (focusMode) {
      try { await (screen.orientation as any)?.unlock?.(); } catch {}
      try { if (document.fullscreenElement) await document.exitFullscreen(); } catch {}
      setFocusMode(false);
      return;
    }
    setFocusMode(true);
    setTimeout(async () => {
      const el = focusWrapRef.current;
      try { if (el && !document.fullscreenElement) await el.requestFullscreen(); } catch {}
      try { await (screen.orientation as any)?.lock?.('landscape'); } catch {}
    }, 60);
  };
  const [joinPassword, setJoinPassword] = useState('');
  const [actionTarget, setActionTarget] = useState<PlayerView | null>(null);
  const [reportTarget, setReportTarget] = useState<PlayerView | null>(null);
  const [reportReason, setReportReason] = useState('Harassment in chat');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  // The drawing canvas wrap (used to capture the canvas as a PNG data URL).
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  // How many drawings the current profile already saved (max 3, enforced server-side).
  const [savedDrawingCount, setSavedDrawingCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    listDrawings().then((result) => {
      if (cancelled || result.error) return;
      setSavedDrawingCount(result.data?.length ?? 0);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveCanvasDrawing = async () => {
    const canvas = canvasWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const result = await saveDrawing(dataUrl);
    if (result.error) {
      toast(result.error.message, 'error');
      return;
    }
    setSavedDrawingCount((n) => n + 1);
    toast(tr('Drawing saved.', 'Dessin enregistr\u00e9.', '\u062a\u0645 \u062d\u0641\u0638 \u0627\u0644\u0631\u0633\u0645\u0629.'), 'success');
  };

  const isDrawer = room?.drawerId === session.myId;

  useEffect(() => {
    if (!focusMode) return;
    if (!isDrawer || room?.phase !== 'drawing') {
      try { (screen.orientation as any)?.unlock?.(); } catch {}
      try { if (document.fullscreenElement) void document.exitFullscreen(); } catch {}
      setFocusMode(false);
    }
  }, [focusMode, isDrawer, room?.phase]);
  const roomTheme = room?.settings.roomTheme ?? 'crimson';
  const [vipBannerShow, setVipBannerShow] = useState<{ name: string; style: string; avatar?: string; avatarUrl?: string; avatarConfig?: PlayerView['avatarConfig']; vipFrame?: string } | null>(null);
  useEffect(() => {
    if (!vipBannerShow) return;
    const timer = window.setTimeout(() => setVipBannerShow(null), 3500);
    return () => window.clearTimeout(timer);
  }, [vipBannerShow]);

  // Visual entry trigger from player-list diffs: catches VIP joins whose
  // chat event scrolled past the message loop (or arrived via snapshot
  // only), which is why the effect sometimes never showed on phones.
  const knownPlayersRef = useRef<Set<string> | null>(null);
  const bannerTimesRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    if (!room) return;
    const previous = knownPlayersRef.current;
    if (previous) {
      for (const player of room.players) {
        if (player.id === session.myId || previous.has(player.id)) continue;
        if (player.isVip && systemSettings.vipEnabled) {
          const last = bannerTimesRef.current.get(player.id) ?? 0;
          if (Date.now() - last > 4000) {
            bannerTimesRef.current.set(player.id, Date.now());
            setVipBannerShow({ name: player.name, style: player.vipBanner ?? 'royal', avatar: player.avatar, avatarUrl: player.avatarUrl, avatarConfig: player.avatarConfig, vipFrame: player.vipFrame });
            if (systemSettings.vipJoinSoundEnabled) playVipJoinSound(player.vipEntrySound, settings.sound, settings.soundVolumes);
          }
        }
      }
    }
    knownPlayersRef.current = new Set(room.players.map((p) => p.id));
  }, [room?.players, session.myId, systemSettings.vipEnabled]);
  const vipEntryFxEl = vipBannerShow && systemSettings.vipEntryFxEnabled ? (
    <div className="pointer-events-none fixed inset-0 z-[64] overflow-hidden" aria-hidden="true">
      <div className="vip-entry-sweep" />
      <div className="vip-entry-ring" />
      {Array.from({ length: 16 }, (_, i) => {
        const colors = ['#f5c66b', '#e54858', '#f0a6ff', '#8fc9ff', '#7dffb2'];
        return (
          <span
            key={i}
            className="vip-entry-spark"
            style={{
              left: `${(i * 61 + 7) % 97}%`,
              width: 4 + (i % 3) * 2,
              height: 4 + (i % 3) * 2,
              backgroundColor: colors[i % colors.length],
              color: colors[i % colors.length],
              animationDelay: `${(i % 6) * 0.32}s`,
              animationDuration: `${2.4 + (i % 5) * 0.5}s`,
            }}
          />
        );
      })}
    </div>
  ) : null;

  const vipBannerEl = vipBannerShow ? (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-[65] flex justify-center px-4">
      <button
        type="button"
        onClick={() => setVipBannerShow(null)}
        className="vip-banner pointer-events-auto flex items-center gap-2.5 px-5 py-3"
        data-style={vipBannerShow.style}
        aria-label={tr('VIP joined', 'VIP entré', 'انضم VIP')}
      >
        {vipBannerShow.avatar && (
          <Avatar seed={vipBannerShow.avatar} imageUrl={vipBannerShow.avatarUrl} config={vipBannerShow.avatarConfig} name={vipBannerShow.name} size={34} vip vipFrame={vipBannerShow.vipFrame} />
        )}
        <Icon name="crown" size={18} />
        <span className="text-sm font-bold"><bdi>{vipBannerShow.name}</bdi> {tr('joined the room', 'a rejoint le salon', 'انضم إلى الغرفة')}</span>
        <VipBadge />
      </button>
    </div>
  ) : null;

  // Only remember rooms the server actually confirmed (welcome received),
  // so mistyped codes never pollute the recent-rooms list.
  useEffect(() => {
    if (room) rememberRoom(code);
  }, [room?.code, code, rememberRoom]);

  /** Explicit Leave: permanently remove this player from the room, then go. */
  const handleLeave = useCallback(() => {
    if (room?.phase === 'gameEnd') markRoomFinished(code);
    else removeRecentRoom(code);
    session.leave();
    forgetRoom();
    replaceNavigate('/lobby');
  }, [code, room?.phase, session.leave, forgetRoom, removeRecentRoom]);

  // Match-end handling: quick-play matches never show the results screen
  // (everyone leaves straight to the lobby), and a room whose results were
  // already dismissed this session never resurrects them on re-entry.
  const matchEndExitRef = useRef(false);
  useEffect(() => {
    if (!room) return;
    if (room.phase !== 'gameEnd') {
      clearRoomFinished(code);
      matchEndExitRef.current = false;
      return;
    }
    const isQuick = Boolean(pendingRoom?.quick && (pendingRoom.code ?? '').toUpperCase() === code.toUpperCase());
    const isViewing = Boolean(pendingRoom?.viewResults && (pendingRoom.code ?? '').toUpperCase() === code.toUpperCase());
    if ((isQuick || roomWasFinished(code)) && !isViewing && !matchEndExitRef.current) {
      matchEndExitRef.current = true;
      handleLeave();
    }
  }, [room, code, pendingRoom, handleLeave]);

  // A new turn always begins with the default pen and colour: a drawer must
  // never inherit the previous drawer's last tool.
  useEffect(() => {
    setTool('pen');
    setColor(DEFAULT_COLOR);
    setWidth(DEFAULT_WIDTH);
  }, [room?.drawerId, room?.turnsPlayed]);

  // ------------------------------------------------------------ sound effects
  const volumes = settings.soundVolumes;
  const lastMessageRef = useRef<string | null>(null);
  useEffect(() => {
    const messages = room?.messages;
    if (!messages?.length) return;
    const lastKnown = lastMessageRef.current;
    if (lastKnown === null) {
      lastMessageRef.current = messages[messages.length - 1].id;
      return;
    }
    const index = messages.findIndex((message) => message.id === lastKnown);
    const fresh = index === -1 ? messages.slice(-1) : messages.slice(index + 1);
    if (!fresh.length) return;
    lastMessageRef.current = fresh[fresh.length - 1].id;
    const me = room?.players.find((player) => player.id === session.myId);
    const isDrawerNow = room?.drawerId === session.myId;
    for (const message of fresh.slice(-4)) {
      if (message.kind === 'join') {
        const joiner = room?.players.find((p) => p.id === message.playerId);
        const vipJoiner = Boolean(message.vip && systemSettings.vipEnabled);
        const alreadyAnnounced = Boolean(message.playerId && Date.now() - (bannerTimesRef.current.get(message.playerId) ?? 0) < 1500);
        if (!alreadyAnnounced && vipJoiner && systemSettings.vipJoinSoundEnabled) {
          if (message.playerId) bannerTimesRef.current.set(message.playerId, Date.now());
          playVipJoinSound((message as any).vipEntrySound ?? joiner?.vipEntrySound, settings.sound, volumes);
        } else if (!alreadyAnnounced) {
          playSound('join', settings.sound, volumes);
        }
        if (!message.text.startsWith(profile.displayName)) toast(message.text, 'info');
        if (!alreadyAnnounced && vipJoiner && systemSettings.vipBannerEnabled && message.playerId !== session.myId) {
          if (message.playerId) bannerTimesRef.current.set(message.playerId, Date.now());
          setVipBannerShow({ name: joiner?.name ?? message.name ?? '', style: message.vipBanner ?? joiner?.vipBanner ?? 'royal', avatar: joiner?.avatar, avatarUrl: joiner?.avatarUrl, avatarConfig: joiner?.avatarConfig, vipFrame: joiner?.vipFrame });
        }
      } else if (message.kind === 'leave') {
        playSound('leave', settings.sound, volumes);
        if (!message.text.startsWith(profile.displayName)) toast(message.text, 'info');
      }
      else if (message.kind === 'correct') playSound('correct', settings.sound, volumes);
      else if (message.kind === 'close') playSound('close', settings.sound, volumes);
      else if (message.kind === 'chat') {
        const mine = message.playerId === session.myId;
        const myWrongGuess = mine && room?.phase === 'drawing' && !isDrawerNow && !me?.guessed;
        if (myWrongGuess) playSound('wrong', settings.sound, volumes);
        else if (!mine) playSound('chat', settings.sound, volumes);
      }
    }
  }, [room?.messages, room?.phase, room?.drawerId, room?.players, session.myId, settings.sound, volumes]);

  const lastPhaseRef = useRef<string | null>(null);
  const lastDrawerRef = useRef<string | null>(null);
  useEffect(() => {
    const phaseNow = room?.phase;
    if (!phaseNow) return;
    const previous = lastPhaseRef.current;
    lastPhaseRef.current = phaseNow;
    if (previous && previous !== phaseNow) {
      if (phaseNow === 'drawing') playSound('roundStart', settings.sound, volumes);
      else if (phaseNow === 'roundEnd') playSound('roundEnd', settings.sound, volumes);
      else if (phaseNow === 'gameEnd') {
        const place = (room?.ranking.findIndex((player) => player.id === session.myId) ?? -1) + 1;
        playSound(place === 1 ? 'gameWin' : 'gameLose', settings.sound, volumes);
      }
    }
    const drawerNow = room?.drawerId ?? null;
    if (lastDrawerRef.current && drawerNow && drawerNow !== lastDrawerRef.current && phaseNow !== 'lobby') {
      playSound('turnChange', settings.sound, volumes);
    }
    lastDrawerRef.current = drawerNow;
  }, [room?.phase, room?.drawerId, room?.ranking, session.myId, settings.sound, volumes]);

  const timeLeft = room?.timeLeft ?? 0;
  const phase = room?.phase;
  const lastTickRef = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== 'drawing') {
      lastTickRef.current = null;
      return;
    }
    if (timeLeft > 0 && timeLeft <= 10 && lastTickRef.current !== timeLeft) {
      lastTickRef.current = timeLeft;
      playSound('tick', settings.sound, volumes);
    }
  }, [timeLeft, phase, settings.sound, volumes]);

  const invite = room ? roomInvite(room.code) : '';
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'MIMO DRAW room', text: `Join my room ${room?.code}`, url: invite });
        return;
      } catch {
        /* cancelled */
      }
    }
    if (await copyText(invite)) toast('Invite link copied', 'success');
  };

  const beginStroke = session.beginStroke;
  const handleBegin = useCallback((stroke: StrokeStart) => {
    if (stroke.tool === 'fill') playSound('fill', settings.sound, volumes);
    beginStroke(stroke);
  }, [beginStroke, settings.sound, volumes]);

  const submitPlayerReport = async () => {
    if (!reportTarget) return;
    setReportBusy(true);
    const result = await submitReport({
      reportedUserId: reportTarget.id.startsWith('u_') ? reportTarget.id.slice(2) : null,
      roomCode: room?.code,
      reason: reportReason,
      details: `Player ${reportTarget.name}${reportTarget.id.startsWith('u_') ? '' : ' (guest)'}${reportDetails.trim() ? ` - ${reportDetails.trim()}` : ''}`,
    });
    setReportBusy(false);
    if (result.error) {
      toast(result.error, 'error');
      return;
    }
    toast(tr('Report sent to the moderators', 'Signalement envoyé aux modérateurs', 'تم إرسال البلاغ إلى المشرفين'), 'success');
    setReportTarget(null);
    setReportDetails('');
  };

  // A signed-in player is "u_<profile id>"; a guest player keeps their real
  // social profile UUID as the room player id.
  const socialUserId = (player: PlayerView): string | null => {
    if (player.isBot) return null;
    if (player.id.startsWith('u_')) return player.id.slice(2);
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(player.id) ? player.id : null;
  };
  const friendFor = (player: PlayerView) => {
    const userId = socialUserId(player);
    return friends.find((friend) =>
      friend.userId
        ? friend.userId === userId || friend.userId === player.id
        : friend.displayName === player.name,
    );
  };
  const friend = actionTarget ? friendFor(actionTarget) : undefined;
  const isSelfPlayer = (player: PlayerView) =>
    player.id === session.myId ||
    player.id === profile.id ||
    (cloudUser ? player.id === `u_${cloudUser.id}` : false) ||
    player.name === profile.displayName;
  const canAddFriend = (player: PlayerView) => Boolean(socialUserId(player)) && !isSelfPlayer(player);
  const addFriend = (player: PlayerView) => {
    const userId = socialUserId(player);
    if (!userId) {
      toast('Guest players cannot receive friend requests.', 'error');
      return;
    }
    sendFriendRequestToId(userId);
    setActionTarget(null);
  };

  const actionModal = (
    <Modal
      open={Boolean(actionTarget)}
      onClose={() => setActionTarget(null)}
      title={actionTarget ? tr(`Player actions: ${actionTarget.name}`, `Actions du joueur : ${actionTarget.name}`, `إجراءات اللاعب: ${actionTarget.name}`) : tr('Player actions', 'Actions du joueur', 'إجراءات اللاعب')}
      footer={<Button variant="ghost" onClick={() => setActionTarget(null)}>{tr('Close', 'Fermer', 'إغلاق')}</Button>}
    >
      {actionTarget && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/50 p-3">
            <Avatar seed={actionTarget.avatar} imageUrl={(actionTarget as any).avatarUrl} config={(actionTarget as any).avatarConfig} name={actionTarget.name} size={44} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-cream">{actionTarget.name}</div>
              <div className="text-[10px] text-muted">
                {actionTarget.isBot ? tr('MIMO bot', 'Bot MIMO', 'بوت MIMO') : actionTarget.id === room?.hostId ? tr('Room host', 'Hôte du salon', 'مضيف الغرفة') : actionTarget.connected ? tr('Online player', 'Joueur en ligne', 'لاعب متصل') : tr('Disconnected', 'Déconnecté', 'غير متصل')}
              </div>
            </div>
          </div>
          {friend ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" icon="chat" onClick={() => { setDmFriend(friend); setActionTarget(null); }}>{tr('Message', 'Message', 'رسالة')}</Button>
              <Button variant="ghost" icon="trash" onClick={() => { removeFriend(friend.id); setActionTarget(null); }}>{tr('Remove friend', 'Retirer l’ami', 'إزالة الصديق')}</Button>
            </div>
          ) : (
            <Button
              className="w-full"
              variant="secondary"
              icon="plus"
              disabled={!canAddFriend(actionTarget)}
              onClick={() => addFriend(actionTarget)}
            >
              {tr('Add friend', 'Ajouter un ami', 'إضافة صديق')}
            </Button>
          )}
          <Button className="w-full" variant="secondary" icon="flag" disabled={actionTarget.isBot} onClick={() => { setReportTarget(actionTarget); setActionTarget(null); }}>
            {tr('Report player', 'Signaler le joueur', 'الإبلاغ عن اللاعب')}
          </Button>
          {session.isHost && actionTarget.id !== session.myId && (
            <Button className="w-full" variant="danger" icon="x" onClick={() => { session.kick(actionTarget.id); setActionTarget(null); }}>
              {tr('Kick from room', 'Retirer du salon', 'طرد من الغرفة')}
            </Button>
          )}
        </div>
      )}
    </Modal>
  );

  if (wantsResults) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pb-24 pt-10">
        <button
          type="button"
          onClick={() => goBack('/lobby')}
          className="focus-ring mb-4 inline-flex items-center gap-2 rounded-xl border border-line/70 bg-card/50 px-3 py-2 text-xs font-semibold text-muted transition hover:border-accent/40 hover:text-cream"
        >
          <Icon name="arrowLeft" size={14} className="rtl:rotate-180" /> {tr('Back', 'Retour', 'رجوع')}
        </button>
        <div className="text-center">
          <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-pill border border-gold/30 bg-gold/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-gold"><Icon name="trophy" size={12} /> {tr('Match complete', 'Match terminé', 'انتهت المباراة')}</div>
          <h1 className="font-display text-2xl font-extrabold text-cream">{tr('Final results', 'Résultats finaux', 'النتائج النهائية')}</h1>
        </div>
        <PastResults code={code} />
        <div className="mt-5 text-center">
          <Button variant="secondary" icon="door" onClick={() => replaceNavigate('/lobby')}>{tr('Back to lobby', 'Retour au salon', 'عودة إلى اللوبي')}</Button>
        </div>
      </div>
    );
  }

  if (!room) {
    const joinError = session.joinError;
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="w-full max-w-md text-center">
          {joinError ? (
            <>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-line bg-card text-accent">
                <Icon name={joinError.code === 'bad_password' ? 'lock' : joinError.code === 'room_full' ? 'users' : joinError.code === 'kicked' ? 'x' : 'alert'} size={24} />
              </div>
              <h1 className="mt-3 font-display text-xl font-bold">
                {joinError.code === 'room_not_found'
                  ? tr('Room not found', 'Salon introuvable', 'الغرفة غير موجودة')
                  : joinError.code === 'bad_password'
                  ? tr('This room is locked', 'Ce salon est verrouillé', 'هذه الغرفة مقفلة')
                  : joinError.code === 'room_full'
                    ? tr('This room is full', 'Ce salon est complet', 'هذه الغرفة ممتلئة')
                    : joinError.code === 'already_connected'
                      ? tr('Already open in another tab', 'Déjà ouvert dans un autre onglet', 'مفتوح في تبويب آخر')
                      : joinError.code === 'kicked'
                        ? tr('You were removed from this room', 'Vous avez été retiré de ce salon', 'تمت إزالتك من هذه الغرفة')
                        : tr('Could not join the room', 'Impossible de rejoindre le salon', 'تعذر الانضمام إلى الغرفة')}
              </h1>
              {joinError.code !== 'kicked' && (
                <p className="mt-1 text-sm text-muted">
                  {joinError.code === 'room_not_found'
                    ? tr('That room code does not exist. Check the code and try again.', 'Ce code de salon n’existe pas. Vérifiez le code et réessayez.', 'رمز الغرفة غير موجود. تحقق من الرمز وحاول مرة أخرى.')
                    : joinError.code === 'bad_password'
                      ? tr('That room password is not right.', 'Ce mot de passe est incorrect.', 'كلمة سر الغرفة غير صحيحة.')
                      : joinError.code === 'room_full'
                        ? tr('This room is full. Try another room.', 'Ce salon est complet. Essayez-en un autre.', 'هذه الغرفة ممتلئة. جرّب غرفة أخرى.')
                        : joinError.code === 'bad_identity'
                          ? tr('Choose a name and try again.', 'Choisissez un nom et réessayez.', 'اختر اسماً وحاول مرة أخرى.')
                          : joinError.message}
                </p>
              )}
              {joinError.code === 'kicked' && (
                <p className="mt-1 text-sm text-muted">{tr('The host removed you. Ask them to allow you back from the room lobby, or join another room.', 'L’hôte vous a retiré. Demandez-lui de vous réadmettre depuis le salon, ou rejoignez-en un autre.', 'أزالك المضيف. اطلب منه السماح لك بالعودة من الغرفة، أو انضم إلى غرفة أخرى.')}</p>
              )}
              {joinError.code === 'bad_password' && (
                <form
                  className="mx-auto mt-4 flex max-w-xs items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (joinPassword.trim()) session.retryJoin(joinPassword.trim());
                  }}
                >
                  <input
                    type="password"
                    value={joinPassword}
                    onChange={(event) => setJoinPassword(event.target.value)}
                    placeholder={tr('Room password', 'Mot de passe du salon', 'كلمة سر الغرفة')}
                    autoFocus
                    className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-ink-2 px-3 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
                  />
                  <Button type="submit" icon="door" disabled={!joinPassword.trim()}>{tr('Enter', 'Entrer', 'دخول')}</Button>
                </form>
              )}
              {joinError.code === 'room_not_found' && <PastResults code={code} />}
              {joinError.code === 'already_connected' && (
                <p className="mt-2 text-[11px] text-muted">{tr('Close the other tab or window, then try again. Reconnecting with the same saved session is automatic.', 'Fermez l’autre onglet ou fenêtre, puis réessayez. La reconnexion avec la même session est automatique.', 'أغلق التبويب أو النافذة الأخرى ثم حاول مرة أخرى. إعادة الاتصال بنفس الجلسة تلقائية.')}</p>
              )}
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                
                <Button variant="ghost" onClick={() => go('/lobby')}>{tr('Back to lobby', 'Retour au salon', 'عودة إلى اللوبي')}</Button>
              </div>
            </>
          ) : session.status === 'open' || session.status === 'connecting' || session.status === 'reconnecting' ? (
            <>
              <LoadingMark label={tr('Connecting to the room', 'Connexion au salon', 'جارٍ الاتصال بالغرفة')} />
              <p className="mt-2 max-w-sm text-xs text-muted">{tr('Connecting to the live room. Please wait while the server confirms your player session.', 'Connexion à la salle en direct. Veuillez patienter pendant que le serveur confirme votre session.', 'جارٍ الاتصال بالغرفة المباشرة. انتظر قليلاً بينما يؤكد الخادم جلستك.')}</p>
            </>
          ) : (
            <>
              <EmptyState icon="alert" title={tr('Room unavailable', 'Salon indisponible', 'الغرفة غير متاحة')} text={tr('The live server could not confirm this room. Check your connection, practise with bots, or return to the lobby.', 'Le serveur n’a pas pu confirmer ce salon. Vérifiez votre connexion, entraînez-vous avec des bots ou retournez au salon.', 'تعذر على الخادم تأكيد هذه الغرفة. تحقق من اتصالك، تدرّب مع البوتات، أو عد إلى اللوبي.')} />
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" icon="pencil" onClick={session.switchToPractice}>{tr('Practice with bots', 'S’entraîner avec des bots', 'التدرّب مع البوتات')}</Button>
                <Button variant="ghost" onClick={() => go('/lobby')}>{tr('Back to lobby', 'Retour au salon', 'عودة إلى اللوبي')}</Button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (room.phase === 'gameEnd') return <GameEnd room={room} session={session} />;

  if (room.phase === 'lobby') {
    return (
      <div
        className="relative min-h-screen"
        style={ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] ? { backgroundImage: ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] } : undefined}
      >
        {(['aurora', 'midnight', 'galaxy', 'sakura'] as const).includes(room.settings.roomTheme as never) && (
          <div className="room-theme-drift room-theme-drift-fixed opacity-70" aria-hidden="true" />
        )}
        <RoomTopBar room={room} onShare={share} status={session.status} onLeave={handleLeave} />
        {vipEntryFxEl}
        {vipBannerEl}
        <RoomLobby room={room} session={session} onOpenPlayer={setActionTarget} />
        {actionModal}
      </div>
    );
  }

  const playersPanel = <PlayersPanel room={room} myId={session.myId} onOpenActions={setActionTarget} />;
  const chatPanel = <ChatPanel room={room} myId={session.myId} onGuess={session.guess} onChat={session.chat} />;
  const gameContainerClass = 'mx-auto grid w-full max-w-[1280px] flex-1 gap-3 px-2.5 pb-20 pt-3 sm:px-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-6';

  return (
    <div
      className="flex min-h-[100dvh] flex-col pb-[env(safe-area-inset-bottom)] lg:h-[100dvh] lg:overflow-hidden"
      style={ROOM_THEME_BG[roomTheme] ? { backgroundImage: ROOM_THEME_BG[roomTheme] } : undefined}
    >
      {(['aurora', 'midnight', 'galaxy', 'sakura'] as const).includes(roomTheme as never) && (
        <div className="room-theme-drift room-theme-drift-fixed opacity-70" aria-hidden="true" />
      )}
      <RoomTopBar room={room} onShare={share} status={session.status} onLeave={handleLeave} />
        {vipEntryFxEl}
        {vipBannerEl}

      <div className={gameContainerClass}>
        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto">
          <div className="rounded-2xl border border-line bg-card/70 p-2.5 sm:p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="rounded-pill border border-line bg-ink-2/70 px-2 py-1 text-[10px] font-semibold text-muted">
                  {room.settings.pointsGoal > 0 ? tr(`First to ${room.settings.pointsGoal}`, `Premier à ${room.settings.pointsGoal}`, `الهدف ${room.settings.pointsGoal}`) : tr('Endless', 'Sans fin', 'بلا نهاية')}
                </span>
                <span className="inline-flex items-center gap-1 rounded-pill border border-accent/30 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent">
                  <Icon name="pencil" size={10} /> {room.players.find((p) => p.id === room.drawerId)?.name ?? '…'}
                </span>
              </div>
              {isDrawer && room.phase === 'drawing' && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon="download"
                  disabled={savedDrawingCount >= (profile.isVip && systemSettings.vipEnabled ? systemSettings.vipSavedDrawingsMax : systemSettings.savedDrawingsMax)}
                  onClick={() => void saveCanvasDrawing()}
                >
                  {tr('Save', 'Enregistrer', 'حفظ')}
                </Button>
              )}
              <WordDisplay room={room} isDrawer={isDrawer} />
              <TimerBubble timeLeft={room.timeLeft} total={room.settings.roundSeconds} />
            </div>

            <div className="canvas-paper relative aspect-[4/3] w-full overflow-hidden rounded-xl ring-1 ring-black/10" ref={canvasWrapRef} style={ROOM_THEME_TINT[roomTheme] ? { backgroundColor: ROOM_THEME_TINT[roomTheme] } : undefined}>
              {isDrawer && room.phase === 'drawing' && (
                <button
                  type="button"
                  onClick={() => void toggleFocus()}
                  className={"absolute bottom-2 end-2 z-20 inline-flex aspect-square h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#40202B]/20 bg-white/85 text-[#40202B] shadow-sm backdrop-blur transition hover:bg-white " + (focusMode ? "" : "sm:hidden")}
                  aria-label={tr('Expand drawing', 'Agrandir le dessin', '\u062a\u0643\u0628\u064a\u0631 \u0627\u0644\u0631\u0633\u0645')}
                  title={tr('Expand drawing', 'Agrandir le dessin', '\u062a\u0643\u0628\u064a\u0631 \u0627\u0644\u0631\u0633\u0645')}
                >
                  <Icon name={focusMode ? 'minimize' : 'maximize'} size={19} />
                </button>
              )}
              {!focusMode && (room.phase === 'drawing' || room.phase === 'roundEnd') ? (
                <MemoDrawingCanvas
                  strokes={session.strokes}
                  canDraw={isDrawer && room.phase === 'drawing'}
                  tool={tool}
                  color={color}
                  width={width}
                  onBegin={handleBegin}
                  onPoints={session.addPoints}
                  onEnd={session.endStroke}
                />
              ) : (
                <div className="grid h-full place-items-center p-6 text-center">
                  <div>
                    <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl border border-[#40202B]/20 bg-white/60 text-[#A3162D]"><Icon name="pencil" size={24} /></div>
                    <div className="font-display text-lg font-bold text-[#211219]">{tr(`${room.players.find((p) => p.id === room.drawerId)?.name ?? 'Someone'} is choosing a word`, `${room.players.find((p) => p.id === room.drawerId)?.name ?? 'Quelqu’un'} choisit un mot`, `${room.players.find((p) => p.id === room.drawerId)?.name ?? 'شخص ما'} يختار كلمة`)}</div>
                    <div className="mt-1 text-xs text-[#211219]/50">{tr(`Drawing starts in ${room.timeLeft}s…`, `Le dessin commence dans ${room.timeLeft}s…`, `يبدأ الرسم خلال ${room.timeLeft} ثوانٍ…`)}</div>
                    <div className="mt-3 flex justify-center gap-1">
                      {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#A3162D]/60" style={{ animationDelay: `${i * 120}ms` }} />)}
                    </div>
                  </div>
                </div>
              )}

              {isDrawer && room.phase === 'choosing' && room.wordChoices && (
                <div className="absolute inset-0 grid place-items-center bg-ink/55 p-4 backdrop-blur-[2px]">
                  <div className="w-full max-w-md rounded-2xl border border-line bg-ink-2/95 p-4 shadow-2xl">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-cream">{tr('Choose your word', 'Choisis ton mot', 'اختر كلمتك')}</h3>
                      <span className="flex items-center gap-1 text-[10px] text-muted"><Icon name="clock" size={11} /> {room.timeLeft}s</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted">{tr('Pick something you can sketch before the timer ends.', 'Choisis quelque chose de facile à dessiner avant la fin du temps.', 'اختر شيئاً يمكنك رسمه قبل انتهاء الوقت.')}</p>
                    <div className="mt-3 space-y-2">
                      {room.wordChoices.map((word, index) => (
                        <button
                          key={word}
                          onClick={() => session.chooseWord(word)}
                          className="group flex w-full items-center justify-between rounded-xl border border-line bg-card/80 px-3.5 py-2.5 text-start transition hover:border-accent/60 hover:bg-accent/10"
                        >
                          <span className="flex items-center gap-2">
                            <span className="grid h-6 w-6 place-items-center rounded-md bg-accent/12 font-display text-[10px] font-bold text-accent">{index + 1}</span>
                            <span className="text-sm font-semibold text-cream">{word}</span>
                          </span>
                          <Icon name="arrowRight" size={14} className="text-muted transition group-hover:text-accent rtl:rotate-180" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {room.phase === 'roundEnd' && room.lastRound && (
                <div className="absolute inset-0 grid place-items-center bg-ink/50 p-4 backdrop-blur-[1px]">
                  <div className="animate-pop w-full max-w-xs rounded-2xl border border-line bg-ink-2/95 p-4 text-center shadow-2xl">
                    {room.lastRound.word ? (
                      <>
                        <div className="text-[10px] uppercase tracking-[0.2em] text-muted">the word was</div>
                        <div className="mt-1 font-display text-2xl font-extrabold text-cream">{room.lastRound.word}</div>
                      </>
                    ) : (
                      <div className="mt-1 font-display text-xl font-extrabold text-cream">Nobody guessed it</div>
                    )}
                    <div className="mt-3 space-y-1">
                      {room.lastRound.guesses.map((guess) => (
                        <div key={guess.playerId} className="flex items-center justify-between text-[11px]">
                          <span className="text-cream">{guess.name}</span>
                          <span className="font-bold text-success">+{guess.points}</span>
                        </div>
                      ))}
                    </div>
                    {room.lastRound.reason === 'skipped' ? (
                      <div className="mt-3 border-t border-line/60 pt-2 text-[11px] text-muted">The drawer skipped this turn.</div>
                    ) : room.lastRound.drawerPoints > 0 ? (
                      <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-2 text-[11px]">
                        <span className="text-muted">Drawer bonus</span>
                        <span className="font-bold text-gold">+{room.lastRound.drawerPoints}</span>
                      </div>
                    ) : null}
                    <div className="mt-2 text-[10px] text-muted">Next turn in {room.timeLeft}s…</div>
                  </div>
                </div>
              )}
            </div>

            {isDrawer && room.phase === 'drawing' && (
              <DrawToolbar
                tool={tool}
                setTool={setTool}
                color={color}
                setColor={setColor}
                width={width}
                setWidth={setWidth}
                onUndo={() => { playSound('undo', settings.sound, volumes); session.undo(); }}
                onClear={() => { playSound('clear', settings.sound, volumes); session.clear(); }}
                onSkip={session.skipTurn}
              />
            )}
            {!isDrawer && room.phase === 'drawing' && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                <span className="inline-flex items-center gap-1"><Icon name="eye" size={11} /> Watch the lines - then type your guess.</span>
                <span className="inline-flex items-center gap-1"><Icon name="clock" size={11} /> The first correct guess scores most.</span>
              </div>
            )}
          </div>

          {/* mobile panels */}
          {!focusMode && !isDesktop && (
          <div>
            <Card className="flex h-[300px] flex-col overflow-hidden">
              <div className="flex border-b border-line/60">
                {(['chat', 'players'] as const).map((tab) => (
                  <button key={tab} onClick={() => setMobileTab(tab)} className={`flex-1 px-3 py-2 text-[11px] font-semibold capitalize transition ${mobileTab === tab ? 'border-b-2 border-accent text-cream' : 'text-muted'}`}>
                    {tab} {tab === 'players' && `(${room.players.length})`}
                  </button>
                ))}
              </div>
              {mobileTab === 'chat' ? chatPanel : playersPanel}
            </Card>
          </div>
          )}
        </div>

        {isDesktop && (
        <aside className="flex min-h-0 flex-col gap-3">
          <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <ChatPanel room={room} myId={session.myId} onGuess={session.guess} onChat={session.chat} />
          </Card>
          <Card className="flex max-h-[42vh] min-h-0 flex-col overflow-hidden">
            {playersPanel}
          </Card>
        </aside>
        )}
      </div>




      {focusMode && (
        <div ref={focusWrapRef} className="fixed inset-0 z-[90] bg-[#f7f3ef]">
          {vipEntryFxEl}
          {vipBannerEl}
          <div className="relative flex h-full w-full items-center justify-center">
            <div className="canvas-paper relative aspect-[4/3] overflow-hidden" style={{ width: 'min(100vw, calc(100dvh * 4 / 3))', ...(ROOM_THEME_TINT[roomTheme] ? { backgroundColor: ROOM_THEME_TINT[roomTheme] } : {}) }}>
              <MemoDrawingCanvas
                strokes={session.strokes}
                canDraw={isDrawer && room.phase === 'drawing'}
                tool={tool}
                color={color}
                width={width}
                onBegin={handleBegin}
                onPoints={session.addPoints}
                onEnd={session.endStroke}
              />
            </div>

            {/* exit */}
            <button type="button" onClick={() => void toggleFocus()} className="absolute top-2 end-2 z-30 grid h-10 w-10 aspect-square shrink-0 place-items-center rounded-xl border border-[#7A1020] bg-[#A3162D] text-white shadow-md transition hover:bg-[#8f1226]" aria-label={tr('Exit', 'Fermer', '\u0625\u063a\u0644\u0627\u0642')}>
              <Icon name="x" size={16} />
            </button>

            {/* tools toggle */}
            {isDrawer && room.phase === 'drawing' && (
              <button
                type="button"
                onClick={() => setFocusToolsOpen((v) => !v)}
                className={focusToolsOpen
                  ? 'absolute start-2 top-2 z-30 grid h-10 w-10 aspect-square shrink-0 place-items-center rounded-xl border border-[#7A1020] bg-[#A3162D] text-white shadow-md transition hover:bg-[#8f1226]'
                  : 'absolute start-2 top-2 z-30 inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#40202B]/20 bg-white/90 px-2.5 text-[#40202B] shadow-sm backdrop-blur transition hover:bg-white'}
                aria-label={tr('Tools', 'Outils', '\u0627\u0644\u0623\u062f\u0648\u0627\u062a')}
                title={tool === 'eraser' ? tr('Eraser', 'Gomme', 'الممحاة') : tool === 'fill' ? tr('Fill bucket', 'Seau de remplissage', 'دلو التعبئة') : `${tr('Pen', 'Stylo', 'القلم')} ${color}`}
              >
                {focusToolsOpen ? (
                  <Icon name="x" size={17} />
                ) : (
                  <>
                    <span
                      className="rounded-full border border-black/20 shrink-0"
                      style={{
                        width: Math.max(7, Math.min(18, width)),
                        height: Math.max(7, Math.min(18, width)),
                        backgroundColor: tool === 'eraser' ? '#ffffff' : color,
                        boxShadow: tool === 'fill' ? `0 0 0 2px #fff, 0 0 0 3.5px ${color}` : undefined,
                      }}
                    />
                    <Icon name="pencil" size={15} />
                  </>
                )}
              </button>
            )}

            {/* compact side tools */}
            {isDrawer && room.phase === 'drawing' && focusToolsOpen && (
              <div className="absolute start-2 top-14 z-30 w-[336px] max-w-[calc(100vw-16px)] rounded-2xl border border-[#40202B]/15 bg-white/95 p-2.5 shadow-xl backdrop-blur">
                <div className="mb-2 flex items-center gap-2 rounded-xl bg-[#40202B]/5 px-2 py-1.5">
                  <span
                    className="shrink-0 rounded-full border border-black/20"
                    style={{
                      width: Math.max(8, Math.min(22, width)),
                      height: Math.max(8, Math.min(22, width)),
                      backgroundColor: tool === 'eraser' ? '#ffffff' : color,
                      boxShadow: tool === 'fill' ? `0 0 0 2px #fff, 0 0 0 3.5px ${color}` : 'inset 0 0 0 1px rgba(64,32,43,0.18)',
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-[#40202B]">
                    {tool === 'eraser'
                      ? tr('Eraser', 'Gomme', 'الممحاة')
                      : tool === 'fill'
                        ? tr('Fill', 'Remplissage', 'التعبئة')
                        : tr('Pen', 'Stylo', 'القلم')}
                    <span className="ms-1 font-normal text-[#40202B]/60">{width}px</span>
                  </span>
                  <span className="font-mono text-[10px] uppercase text-[#40202B]/60">{color}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {([
                    ['pen', 'pencil', tr('Pen', 'Stylo', 'القلم')],
                    ['fill', 'bucket', tr('Fill bucket', 'Seau de remplissage', 'دلو التعبئة')],
                    ['eraser', 'eraser', tr('Eraser', 'Gomme', 'الممحاة')],
                  ] as const).map(([id, icon, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTool(id)}
                      title={label}
                      aria-label={label}
                      aria-pressed={tool === id}
                      className={`grid h-10 w-10 place-items-center rounded-lg border transition ${tool === id ? 'border-[#A3162D] bg-[#A3162D] text-white shadow-sm' : 'border-[#40202B]/15 bg-white text-[#40202B] hover:border-[#A3162D]/50'}`}
                    >
                      <Icon name={icon} size={16} />
                    </button>
                  ))}
                  <button type="button" onClick={() => { playSound('undo', settings.sound, volumes); session.undo(); }} title={tr('Undo', 'Annuler', 'تراجع')} aria-label={tr('Undo', 'Annuler', 'تراجع')} className="grid h-10 w-10 place-items-center rounded-lg border border-[#40202B]/15 bg-white text-[#40202B] transition hover:border-[#A3162D]/50"><Icon name="undo" size={16} /></button>
                  <button type="button" onClick={() => { playSound('clear', settings.sound, volumes); session.clear(); }} title={tr('Clear', 'Effacer', 'مسح')} aria-label={tr('Clear', 'Effacer', 'مسح')} className="grid h-10 w-10 place-items-center rounded-lg border border-[#40202B]/15 bg-white text-[#40202B] transition hover:border-red-400 hover:text-red-600"><Icon name="trash" size={16} /></button>
                </div>
                <div className="mt-2.5 grid grid-cols-7 gap-1.5">
                  {COLORS.map((c) => {
                    const selected = color === c && tool !== 'eraser';
                    const rgb = /^#?([0-9a-f]{6})$/i.exec(c);
                    const lum = rgb ? (0.299 * parseInt(rgb[1].slice(0, 2), 16) + 0.587 * parseInt(rgb[1].slice(2, 4), 16) + 0.114 * parseInt(rgb[1].slice(4, 6), 16)) / 255 : 0;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen'); }}
                        className={`relative grid h-10 w-10 place-items-center rounded-full transition ${selected ? 'z-10 scale-105' : 'hover:scale-105'}`}
                        aria-label={`Colour ${c}`}
                        aria-pressed={selected}
                      >
                        <span className="block h-6 w-6 rounded-full" style={{ backgroundColor: c, boxShadow: selected ? '0 0 0 2px #ffffff, 0 0 0 4.5px #A3162D, 0 2px 6px rgba(64,32,43,0.35)' : 'inset 0 0 0 1.5px rgba(64,32,43,0.28), 0 1px 2px rgba(64,32,43,0.18)' }} />
                        {selected && (
                          <span className="absolute inset-0 grid place-items-center">
                            <Icon name="check" size={13} className={lum > 0.62 ? 'text-[#40202B]' : 'text-white'} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <label
                    className="relative grid h-10 w-10 cursor-pointer place-items-center overflow-hidden rounded-full"
                    style={{ background: 'conic-gradient(#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)', boxShadow: 'inset 0 0 0 1.5px rgba(64,32,43,0.28)' }}
                    title={tr('Custom colour', 'Couleur personnalisée', 'لون مخصص')}
                    aria-label={tr('Custom colour', 'Couleur personnalisée', 'لون مخصص')}
                  >
                    <input
                      type="color"
                      value={color}
                      onChange={(event) => { setColor(event.target.value); if (tool === 'eraser') setTool('pen'); }}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
                <div className="mt-2.5 flex items-center gap-1.5">
                  {BRUSHES.map((s) => (
                    <button key={s} type="button" onClick={() => setWidth(s)} aria-label={`size ${s}`} aria-pressed={width === s} className={`grid h-10 flex-1 place-items-center rounded-lg border transition ${width === s ? 'border-[#A3162D] bg-[#A3162D]/10 ring-1 ring-[#A3162D]/40' : 'border-[#40202B]/15 bg-white hover:border-[#A3162D]/40'}`}>
                      <span className="rounded-full border border-black/15" style={{ width: Math.max(3, s / 1.6), height: Math.max(3, s / 1.6), backgroundColor: tool === 'eraser' ? '#ffffff' : color }} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* transparent chat overlay (no send) */}
            <div className="pointer-events-none absolute inset-y-0 end-0 z-10 flex w-[min(220px,38%)] flex-col justify-end p-2">
              <div className="space-y-0.5 overflow-hidden px-1">
                {room.messages.filter((m) => m.kind !== 'system').slice(-10).map((message) => {
                  const sender = message.playerId ? room.players.find((p) => p.id === message.playerId) : undefined;
                  const nameColor = sender?.isVip && systemSettings.vipEnabled ? '#f5c66b' : (message.color ?? hashToColor(message.name ?? 'player'));
                  return (
                    <div key={message.id} className="text-[10px] leading-snug text-white/75" style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95), 0 0 8px rgba(0,0,0,0.8)' }}>
                      <span className="font-bold" style={{ color: nameColor }}>{message.name ? `${message.name}: ` : ''}</span>
                      <span>{message.text}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {actionModal}

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title={`Report ${reportTarget?.name ?? 'player'}`}
        footer={<><Button variant="ghost" onClick={() => setReportTarget(null)}>Cancel</Button><Button variant="danger" icon="flag" disabled={reportBusy} onClick={() => void submitPlayerReport()}>{reportBusy ? 'Sending…' : 'Send report'}</Button></>}
      >
        <div className="space-y-3">
          <p className="text-xs text-muted">Moderators review reports with the room code and your account. False reports can be moderated too.</p>
          <Select label="Reason" value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
            {['Harassment in chat', 'Inappropriate drawing', 'Spamming', 'Cheating or leaking answers', 'Offensive username', 'Other'].map((reason) => <option key={reason} value={reason}>{reason}</option>)}
          </Select>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Details (optional)</span>
            <textarea
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value.slice(0, 500))}
              rows={3}
              className="w-full resize-none rounded-xl border border-line bg-ink-2/70 px-3.5 py-2.5 text-sm text-cream focus:border-accent/60 focus:outline-none"
              placeholder="What happened?"
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}

function RoomTopBar({ room, onShare, status, onLeave }: { room: RoomView; onShare: () => void; status: SessionStatus; onLeave: () => void }) {
  const { tr, toast, setFriendsDrawerOpen, friends } = useApp();
  const onlineFriendCount = friends.filter((friend) => friend.online || friend.presence === 'in_room').length;
  const connection =
    status === 'open' ? 'live' : status === 'local' ? 'practice' : status === 'connecting' || status === 'reconnecting' ? 'reconnecting' : 'offline';
  const copyCode = async () => {
    if (await copyText(room.code)) toast(tr('Room code copied', 'Code du salon copié', 'تم نسخ رمز الغرفة'), 'success');
    else toast(tr('Could not copy the code', 'Impossible de copier le code', 'تعذر نسخ الرمز'), 'error');
  };
  return (
    <header
      className="sticky top-0 z-20 border-b border-line/60 bg-ink/80 backdrop-blur-xl"
      style={ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] ? { backgroundImage: ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] } : undefined}
    >
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button onClick={() => navigate('/home')} aria-label="MIMO DRAW home" className="shrink-0"><Logo compact size={30} /></button>
          <div className="h-6 w-px bg-line" />
          <div className="min-w-0">
            <div className="hidden truncate text-xs font-semibold text-cream sm:block">{room.settings.name}</div>
            <div className="flex items-center gap-1 text-[9px] text-muted">
              <button onClick={copyCode} className="font-mono tracking-widest transition hover:text-cream" title={tr('Copy room code', 'Copier le code', 'نسخ الرمز')} aria-label={tr('Copy room code', 'Copier le code', 'نسخ الرمز')}>{room.code} ⧉</button>
              <span className="hidden sm:inline">·</span>
              <span className="hidden items-center gap-0.5 sm:inline-flex"><Icon name="users" size={8} /> {room.players.length}</span>
              <ConnectionBadge status={connection} className="ms-1" />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            aria-label={tr('Friends', 'Amis', 'الأصدقاء')}
            className="focus-ring relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-ink-2 text-muted transition hover:border-accent/40 hover:text-cream"
          >
            <Icon name="users" size={17} />
            {onlineFriendCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-success px-1 text-[10px] font-bold text-ink">{onlineFriendCount}</span>
            )}
          </button>
          <VolumeButton />
          <IconButton name="link" label={tr('Copy invite link', 'Copier le lien d’invitation', 'نسخ رابط الدعوة')} onClick={onShare} />
          <div className="hidden sm:block">
            <Button variant="secondary" size="sm" icon="door" onClick={onLeave}>{tr('Leave room', 'Quitter', 'مغادرة')}</Button>
          </div>
          <div className="sm:hidden">
            <IconButton name="door" label={tr('Leave room', 'Quitter le salon', 'مغادرة الغرفة')} onClick={onLeave} />
          </div>
        </div>
      </div>
    </header>
  );
}
