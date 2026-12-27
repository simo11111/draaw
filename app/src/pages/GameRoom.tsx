import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { useRoomSession, type SessionStatus } from '../game/useRoomSession';
import { DrawingCanvas, type StrokeStart } from '../components/DrawingCanvas';
import { AchievementCelebration, Avatar, Badge, Button, Card, Chip, ConnectionBadge, EmptyState, Icon, IconButton, Logo, Modal, RankEmblem, Select, VipBadge, type AchievementCelebrationData } from '../components/ui';
import { ACHIEVEMENTS, achievementText } from '../data/demo';
import { RoomDoodle, LoadingMark } from '../components/Art';
import { navigate, replaceNavigate } from '../router';
import { VolumeButton } from '../components/Layout';
import { RANK_TIERS } from '../store';
import { CATEGORY_META, LANGUAGE_LABELS } from '../game/words';
import type { ChatMessage, Language, PlayerView, RoomSettings, RoomView, WordCategory } from '../game/types';
import { submitReport } from '../lib/supabase';
import { playSound } from '../lib/audio';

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
};
const ROOM_THEME_TINT: Record<string, string> = {
  royal: '#f7ead2', neon: '#dff6fb', fire: '#fde8e0', ocean: '#e0f2fe', galaxy: '#ede9fe', candy: '#fce7f3',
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
      aria-label={onOpenActions ? tr(`Player actions for ${player.name}`, `Actions pour ${player.name}`, `Ø¥Ø¬Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ù„Ø§Ø¹Ø¨ ${player.name}`) : undefined}
    >
      <div className="relative shrink-0">
        <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} name={player.name} size={compact ? 26 : 32} frame={isDrawer ? 'crimson' : 'none'} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} />
        <span className={`absolute -top-0.5 -start-0.5 h-2.5 w-2.5 rounded-full border-2 border-card ${player.connected ? 'bg-success' : 'bg-muted/50'}`} title={player.connected ? tr('Online', 'En ligne', 'Ù…ØªØµÙ„') : tr('Offline', 'Hors ligne', 'ØºÙŠØ± Ù…ØªØµÙ„')} />
        {isDrawer && <span className="absolute -bottom-1 -end-1 grid h-4 w-4 place-items-center rounded-full border border-card bg-accent text-white animate-pulse-soft"><Icon name="pencil" size={9} /></span>}
        {guessed && !isDrawer && <span className="absolute -bottom-1 -end-1 grid h-4 w-4 place-items-center rounded-full border border-card bg-success text-ink"><Icon name="check" size={9} /></span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className={`truncate text-xs font-semibold ${player.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name' : 'text-cream'}`}><bdi>{player.name}</bdi></span>
          {player.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
          {player.id === hostId && <Icon name="crown" size={11} className="shrink-0 text-gold" />}
          {player.isBot && <span className="rounded bg-white/5 px-1 text-[8px] uppercase tracking-wider text-muted">{tr('Bot', 'Bot', 'Ø¨ÙˆØª')}</span>}
          {player.id === hostId && <span className="sr-only">{tr('host', 'hÃ´te', 'Ø§Ù„Ù…Ø¶ÙŠÙ')}</span>}
        </div>
        {!compact && <div className="text-[10px] text-muted">{isDrawer ? tr('Drawing now', 'En train de dessiner', 'ÙŠØ±Ø³Ù… Ø§Ù„Ø¢Ù†') : guessed ? tr('Guessed it', 'A trouvÃ©', 'Ø®Ù…Ù‘Ù† Ø§Ù„ÙƒÙ„Ù…Ø©') : player.connected ? tr('Ready', 'PrÃªt', 'Ø¬Ø§Ù‡Ø²') : tr('Disconnected', 'DÃ©connectÃ©', 'ØºÙŠØ± Ù…ØªØµÙ„')}</div>}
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
    <div className="animate-message-in flex items-start gap-1.5 py-0.5 text-[11px] leading-relaxed">
      {avatarSeed && (
        <Avatar seed={avatarSeed} imageUrl={avatarUrl} config={avatarConfig} name={message.name ?? 'Player'} size={18} className="shrink-0" vip={vip} />
      )}
      {vip && <Icon name="crown" size={11} className="mt-0.5 shrink-0 text-gold" />}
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
  const { tr } = useApp();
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
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon name="chat" size={12} /> {tr('chat', 'chat', 'Ø§Ù„Ø¯Ø±Ø¯Ø´Ø©')}</span>
        {isDrawer && drawing && (
          <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-ink-2/70 px-1.5 py-0.5 text-[9px] text-muted"><Icon name="pencil" size={9} className="text-accent" /> {tr('drawer chat', 'chat du dessinateur', 'Ø¯Ø±Ø¯Ø´Ø© Ø§Ù„Ø±Ø³Ø§Ù…')}</span>
        )}
      </div>
      <div
        ref={listRef}
        onScroll={() => {
          const list = listRef.current;
          if (list) stickToBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-0.5 overscroll-contain overflow-y-auto px-3 py-2"
      >
        {room.messages.length === 0 && <p className="py-6 text-center text-[11px] text-muted">{drawing ? (isDrawer ? tr('Chat with your guessers while you draw.', 'Discutez avec les joueurs pendant que vous dessinez.', 'ØªØ­Ø¯Ø« Ù…Ø¹ Ø§Ù„Ù„Ø§Ø¹Ø¨ÙŠÙ† Ø£Ø«Ù†Ø§Ø¡ Ø§Ù„Ø±Ø³Ù….') : tr('Be the first to guess!', 'Soyez le premier Ã  deviner !', 'ÙƒÙ† Ø£ÙˆÙ„ Ù…Ù† ÙŠØ®Ù…Ù†!')) : tr('Say hi to the room.', 'Dites bonjour au salon.', 'Ù‚Ù„ Ù…Ø±Ø­Ø¨Ø§Ù‹ Ù„Ù„ØºØ±ÙØ©.')}</p>}
        {room.messages.slice(-60).map((message) => (
          <MessageLine key={message.id} message={message} players={room.players} />
        ))}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={submit} className="flex items-center gap-1.5 border-t border-line/60 p-2">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={140}
          placeholder={canGuess ? tr('Type your guess...', 'Tapez votre rÃ©ponse...', 'Ø§ÙƒØªØ¨ ØªØ®Ù…ÙŠÙ†Ùƒ...') : isDrawer ? tr('Chat with players...', 'Discutez avec les joueurs...', 'ØªØ­Ø¯Ø« Ù…Ø¹ Ø§Ù„Ù„Ø§Ø¹Ø¨ÙŠÙ†...') : tr('Say something...', 'Dites quelque chose...', 'Ù‚Ù„ Ø´ÙŠØ¦Ø§Ù‹...')}
          className={`h-9 min-w-0 flex-1 rounded-lg border bg-ink-2 px-3 text-xs text-cream placeholder:text-muted/50 focus:outline-none ${canGuess ? 'border-accent/40 focus:border-accent' : 'border-line focus:border-accent/50'}`}
          aria-label={canGuess ? tr('Your guess', 'Votre rÃ©ponse', 'ØªØ®Ù…ÙŠÙ†Ùƒ') : isDrawer ? tr('Drawer chat message', 'Message du dessinateur', 'Ø±Ø³Ø§Ù„Ø© Ø§Ù„Ø±Ø³Ø§Ù…') : tr('Chat message', 'Message', 'Ø±Ø³Ø§Ù„Ø© Ø¯Ø±Ø¯Ø´Ø©')}
          disabled={room.phase === 'gameEnd'}
        />
        <button type="submit" className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${canGuess ? 'bg-accent text-white hover:brightness-110' : 'border border-line bg-card text-muted hover:text-cream'}`} aria-label={tr('Send', 'Envoyer', 'Ø¥Ø±Ø³Ø§Ù„')}>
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
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon name="users" size={12} /> {tr('Players', 'Joueurs', 'Ø§Ù„Ù„Ø§Ø¹Ø¨ÙˆÙ†')}</span>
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
        {room.settings.pointsGoal > 0 ? tr(`First to ${room.settings.pointsGoal} points wins`, `Premier Ã  ${room.settings.pointsGoal} points gagne`, `Ø£ÙˆÙ„ Ù…Ù† ÙŠØµÙ„ Ø¥Ù„Ù‰ ${room.settings.pointsGoal} Ù†Ù‚Ø·Ø© ÙŠÙÙˆØ²`) : room.drawerId ? tr('Endless match', 'Partie sans fin', 'Ù…Ø¨Ø§Ø±Ø§Ø© Ø¨Ù„Ø§ Ù†Ù‡Ø§ÙŠØ©') : tr('Waiting in the lobby', 'En attente dans le salon', 'ÙÙŠ Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ù„Ø§Ø¹Ø¨ÙŠÙ† ÙÙŠ Ø§Ù„ØºØ±ÙØ©')}
      </div>
    </div>
  );
}

function TimerBubble({ timeLeft, total }: { timeLeft: number; total: number }) {
  const danger = timeLeft <= 15;
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${danger ? 'border-danger/50 bg-danger/10 text-danger' : 'border-line bg-ink-2/70 text-cream'}`}>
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
        <div className="text-[9px] uppercase tracking-[0.2em] text-muted">{isDrawer ? tr('Your word', 'Votre mot', 'ÙƒÙ„Ù…ØªÙƒ') : tr('Guess this', 'Devinez', 'Ø®Ù…Ù‘Ù†')}</div>
        <div className={`mt-0.5 truncate font-display text-sm font-bold tracking-[0.12em] ${isDrawer ? 'text-gold' : 'text-cream'}`}>
          {isDrawer ? room.word ?? room.lastRound?.word : room.hint || 'ï¼¿ ï¼¿ ï¼¿'}
        </div>
      </div>
    );
  }
  return (
    <div className="text-center">
      <div className="text-[9px] uppercase tracking-[0.2em] text-muted">{tr('Word', 'Mot', 'Ø§Ù„ÙƒÙ„Ù…Ø©')}</div>
      <div className="mt-0.5 font-display text-sm font-bold tracking-widest text-muted">ï¼¿ ï¼¿ ï¼¿</div>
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
    toast(tr('Room settings updated', 'ParamÃ¨tres du salon mis Ã  jour', 'ØªÙ… ØªØ­Ø¯ÙŠØ« Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„ØºØ±ÙØ©'), 'success');
  }, [room.settings, room.hasPassword, room.version, toast]);

  useEffect(() => () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
  }, []);

  const copyRoomCode = async () => {
    if (room && await copyText(room.code)) toast(tr('Room code copied', 'Code du salon copiÃ©', 'ØªÙ… Ù†Ø³Ø® Ø±Ù…Ø² Ø§Ù„ØºØ±ÙØ©'), 'success');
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
    if (await copyText(invite)) toast(tr('Invite link copied', 'Lien dâ€™invitation copiÃ©', 'ØªÙ… Ù†Ø³Ø® Ø±Ø§Ø¨Ø· Ø§Ù„Ø¯Ø¹ÙˆØ©'), 'success');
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
      toast(tr('No changes to save', 'Aucun changement Ã  enregistrer', 'Ù„Ø§ ØªØºÙŠÙŠØ±Ø§Øª Ù„Ù„Ø­ÙØ¸'), 'success');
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
        toast(tr('The room settings did not change - check the limits.', 'Les paramÃ¨tres nâ€™ont pas changÃ© - vÃ©rifiez les limites.', 'Ù„Ù… ØªØªØºÙŠØ± Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„ØºØ±ÙØ© â€” ØªØ­Ù‚Ù‚ Ù…Ù† Ø§Ù„Ø­Ø¯ÙˆØ¯ Ø§Ù„Ù…Ø³Ù…ÙˆØ­Ø©.'), 'error');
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
            <Badge tone={room.settings.isPublic ? 'accent' : 'neutral'}>{room.settings.isPublic ? tr('Public', 'Public', 'Ø¹Ø§Ù…Ø©') : tr('Private', 'PrivÃ©', 'Ø®Ø§ØµØ©')}</Badge>
            {room.hasPassword && <Badge tone="neutral"><Icon name="lock" size={9} /> {tr('Locked', 'VerrouillÃ©', 'Ù…Ù‚ÙÙ„Ø©')}</Badge>}
          </div>
          <p className="mt-1 text-xs text-muted">{tr(`Hosted by ${room.players.find((p) => p.id === room.hostId)?.name ?? 'someone'}`, `HÃ©bergÃ© par ${room.players.find((p) => p.id === room.hostId)?.name ?? 'quelquâ€™un'}`, `Ø§Ù„Ù…Ø¶ÙŠÙ ${room.players.find((p) => p.id === room.hostId)?.name ?? 'Ø´Ø®Øµ Ù…Ø§'}`)} Â· {room.settings.pointsGoal ? tr(`first to ${room.settings.pointsGoal} pts`, `premier Ã  ${room.settings.pointsGoal} pts`, `Ø§Ù„Ù‡Ø¯Ù ${room.settings.pointsGoal} Ù†Ù‚Ø·Ø©`) : tr('endless', 'sans fin', 'Ø¨Ù„Ø§ Ù†Ù‡Ø§ÙŠØ©')} Â· {tr(`${room.settings.roundSeconds}s turns`, `tours de ${room.settings.roundSeconds}s`, `Ø§Ù„Ø¬ÙˆÙ„Ø© ${room.settings.roundSeconds} Ø«Ø§Ù†ÙŠØ©`)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon="users" onClick={() => setFriendsDrawerOpen(true)}>{tr('Friends', 'Amis', 'Ø§Ù„Ø£ØµØ¯Ù‚Ø§Ø¡')}{onlineFriendCount > 0 ? ` (${onlineFriendCount})` : ''}</Button>
          <Button variant="secondary" size="sm" icon="share" onClick={share}>{tr('Invite', 'Inviter', 'Ø¯Ø¹ÙˆØ©')}</Button>
          {session.isHost && <Button variant="secondary" size="sm" icon="settings" onClick={() => setSettingsOpen(true)}>{tr('Settings', 'ParamÃ¨tres', 'Ø§Ù„Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª')}</Button>}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[1.25fr_1fr]">
        <Card className="overflow-hidden">
          <div className="relative flex h-36 items-center justify-between overflow-hidden border-b border-line bg-[radial-gradient(130%_130%_at_0%_0%,rgba(163,22,45,0.45),rgba(25,13,18,0.3))] px-6" style={ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] ? { backgroundImage: ROOM_THEME_BG[room.settings.roomTheme ?? 'crimson'] } : undefined}>
            <div className="relative z-10">
              <div className="text-[10px] uppercase tracking-[0.24em] text-muted">{tr('Room code', 'Code du salon', 'Ø±Ù…Ø² Ø§Ù„ØºØ±ÙØ©')}</div>
              <div className="mt-1 flex items-center gap-2"><span className="font-mono text-3xl font-bold tracking-[0.32em] text-cream">{room.code}</span><button type="button" onClick={() => void copyRoomCode()} className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-ink-2 text-muted hover:border-accent/50 hover:text-cream" aria-label={tr('Copy room code', 'Copier le code', 'Ù†Ø³Ø® Ø±Ù…Ø² Ø§Ù„ØºØ±ÙØ©')} title={tr('Copy room code', 'Copier le code', 'Ù†Ø³Ø® Ø±Ù…Ø² Ø§Ù„ØºØ±ÙØ©')}><Icon name="copy" size={15} /></button></div>
              <button onClick={share} className="mt-2 inline-flex items-center gap-1 text-[11px] text-accent hover:underline"><Icon name="link" size={11} /> {tr('Copy invite link', 'Copier le lien dâ€™invitation', 'Ù†Ø³Ø® Ø±Ø§Ø¨Ø· Ø§Ù„Ø¯Ø¹ÙˆØ©')}</button>
            </div>
            <RoomDoodle variant={room.code.charCodeAt(0) % 4} className="relative z-10 h-24 w-28 opacity-90" />
            <div className="absolute -end-10 -top-10 h-40 w-40 rounded-full bg-accent/15 blur-2xl" />
          </div>
          <div className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{tr('In the room', 'Dans le salon', 'ÙÙŠ Ø§Ù„ØºØ±ÙØ©')}</h2>
              <span className="text-[10px] text-muted">{room.players.length}/{room.settings.maxPlayers}</span>
            </div>
            <div className="space-y-1">
              {room.players.map((player) => (
                <PlayerRow key={player.id} player={player} drawerId={room.drawerId} hostId={room.hostId} guessed={player.guessed} onOpenActions={player.id === session.myId ? undefined : () => onOpenPlayer(player)} />
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2.5 text-[11px] text-muted">
              <Icon name="users" size={13} /> {tr('Invite friends with the code or link - they appear here instantly.', 'Invitez des amis avec le code ou le lien - ils apparaÃ®tront ici instantanÃ©ment.', 'Ø§Ø¯Ø¹Ù Ø£ØµØ¯Ù‚Ø§Ø¡Ùƒ Ø¨Ø§Ù„Ø±Ù…Ø² Ø£Ùˆ Ø§Ù„Ø±Ø§Ø¨Ø· â€” Ø³ÙŠØ¸Ù‡Ø±ÙˆÙ† Ù‡Ù†Ø§ ÙÙˆØ±Ø§Ù‹.')}
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              {session.isHost ? (
                <Button className="w-full" size="lg" icon="play" onClick={session.start} disabled={connectedCount < 2}>
                  {tr('Start drawing', 'Commencer Ã  dessiner', 'Ø§Ø¨Ø¯Ø£ Ø§Ù„Ø±Ø³Ù…')}
                </Button>
              ) : (
                <Button className="w-full" size="lg" variant="secondary" disabled icon="clock">
                  {tr('Waiting for the host', 'En attente de lâ€™hÃ´te', 'ÙÙŠ Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ù…Ø¶ÙŠÙ')}
                </Button>
              )}
            </div>
            {connectedCount < 2 && <p className="mt-2 text-center text-[10px] text-muted">{tr('At least 2 players are needed to start.', 'Il faut au moins 2 joueurs pour commencer.', 'ÙŠÙ„Ø²Ù… Ù„Ø§Ø¹Ø¨Ø§Ù† Ù…ØªØµÙ„Ø§Ù† Ø¹Ù„Ù‰ Ø§Ù„Ø£Ù‚Ù„ Ù„Ù„Ø¨Ø¯Ø¡.')}</p>}
            
            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              {[
                [tr('Turn time', 'DurÃ©e du tour', 'Ù…Ø¯Ø© Ø§Ù„Ø¬ÙˆÙ„Ø©'), `${room.settings.roundSeconds}s`],
                [tr('Language', 'Langue', 'Ø§Ù„Ù„ØºØ©'), LANGUAGE_LABELS[room.settings.language].native],
                [tr('Goal', 'Objectif', 'Ø§Ù„Ù‡Ø¯Ù'), room.settings.pointsGoal ? `${room.settings.pointsGoal} pts` : tr('Endless', 'Sans fin', 'Ø¨Ù„Ø§ Ù†Ù‡Ø§ÙŠØ©')],
                [tr('Players', 'Joueurs', 'Ø§Ù„Ù„Ø§Ø¹Ø¨ÙˆÙ†'), `${room.players.length}/${room.settings.maxPlayers}`],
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
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted"><Icon name="x" size={13} /> {tr('Removed players', 'Joueurs retirÃ©s', 'Ù„Ø§Ø¹Ø¨ÙˆÙ† Ù…Ø­Ø°ÙˆÙÙˆÙ†')}</h3>
              <p className="mt-1 text-[10px] text-muted">{tr('They cannot rejoin this room unless you allow them back.', 'Ils ne peuvent pas rejoindre ce salon sans votre autorisation.', 'Ù„Ø§ ÙŠÙ…ÙƒÙ†Ù‡Ù… Ø¥Ø¹Ø§Ø¯Ø© Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ø¥Ù„Ù‰ Ù‡Ø°Ù‡ Ø§Ù„ØºØ±ÙØ© Ø¥Ù„Ø§ Ø¥Ø°Ø§ Ø³Ù…Ø­Øª Ù„Ù‡Ù… Ø¨Ø§Ù„Ø¹ÙˆØ¯Ø©.')}</p>
              <div className="mt-2 space-y-1">
                {room.kickedPlayers.map((player) => (
                  <div key={player.id} className="flex items-center gap-2 rounded-lg px-1 py-1">
                    <span className="min-w-0 flex-1 truncate text-[11px] text-cream">{player.name}</span>
                    <Button size="sm" variant="secondary" className="h-7 px-2 text-[10px]" icon="undo" onClick={() => session.unkick(player.id)}>
                      {tr('Allow back', 'Autoriser le retour', 'Ø§Ù„Ø³Ù…Ø§Ø­ Ø¨Ø§Ù„Ø¹ÙˆØ¯Ø©')}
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
        title={tr('Room settings', 'ParamÃ¨tres du salon', 'Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª Ø§Ù„ØºØ±ÙØ©')}
        footer={<><Button variant="ghost" onClick={() => setSettingsOpen(false)}>{tr('Cancel', 'Annuler', 'Ø¥Ù„ØºØ§Ø¡')}</Button><Button icon="check" onClick={saveSettings}>{tr('Save settings', 'Enregistrer', 'Ø­ÙØ¸ Ø§Ù„Ø¥Ø¹Ø¯Ø§Ø¯Ø§Øª')}</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label={tr('Turn time', 'DurÃ©e du tour', 'Ù…Ø¯Ø© Ø§Ù„Ø¬ÙˆÙ„Ø©')} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
            {[30, 45, 60, 80, 90, 120, 180].map((n) => <option key={n} value={n}>{n}s</option>)}
          </Select>
          <Select label={tr('Points to win', 'Points pour gagner', 'Ø§Ù„Ù†Ù‚Ø§Ø· Ù„Ù„ÙÙˆØ²')} value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
            <option value={0}>{tr('Endless', 'Sans fin', 'Ø¨Ù„Ø§ Ù†Ù‡Ø§ÙŠØ©')}</option>
            {[200, 300, 500, 800, 1200, 1500, 2000, 3000, 4000, 5000, 6000, 7000].map((n) => <option key={n} value={n}>{n} pts</option>)}
          </Select>
          <Select label={tr(`Maximum players (${room.players.length} in the room)`, `Joueurs maximum (${room.players.length} dans le salon)`, `Ø§Ù„Ø­Ø¯ Ø§Ù„Ø£Ù‚ØµÙ‰ Ù„Ù„Ø§Ø¹Ø¨ÙŠÙ† (${room.players.length} ÙÙŠ Ø§Ù„ØºØ±ÙØ©)`)} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
            {[2, 4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50].filter((n, i, all) => all.indexOf(n) === i && n >= room.players.length).map((n) => <option key={n} value={n}>{n} players</option>)}
          </Select>
          <Select label={tr('Language', 'Langue', 'Ø§Ù„Ù„ØºØ©')} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
            {(Object.keys(LANGUAGE_LABELS) as Language[]).map((id) => <option key={id} value={id}>{LANGUAGE_LABELS[id].native} - {LANGUAGE_LABELS[id].name}</option>)}
          </Select>
          <div className="sm:col-span-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Room password', 'Mot de passe du salon', 'ÙƒÙ„Ù…Ø© Ø³Ø± Ø§Ù„ØºØ±ÙØ©')}</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                maxLength={40}
                placeholder={room.hasPassword ? tr('A password is set - type a new one', 'Un mot de passe est dÃ©fini - tapez-en un nouveau', 'ØªÙˆØ¬Ø¯ ÙƒÙ„Ù…Ø© Ø³Ø± â€” Ø§ÙƒØªØ¨ ÙˆØ§Ø­Ø¯Ø© Ø¬Ø¯ÙŠØ¯Ø©') : tr('No password (open room)', 'Aucun mot de passe (ouvert)', 'Ø¨Ù„Ø§ ÙƒÙ„Ù…Ø© Ø³Ø± (Ù…ÙØªÙˆØ­Ø©)')}
                className="h-10 w-full rounded-xl border border-line bg-ink-2 px-3 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
              />
            </label>
            {room.hasPassword && (
              <label className="mt-2 flex items-center gap-2 text-[11px] text-muted">
                <input type="checkbox" checked={removePassword} onChange={(event) => setRemovePassword(event.target.checked)} />
                {tr('Remove the current password', 'Supprimer le mot de passe actuel', 'Ø¥Ø²Ø§Ù„Ø© ÙƒÙ„Ù…Ø© Ø§Ù„Ø³Ø± Ø§Ù„Ø­Ø§Ù„ÙŠØ©')}
              </label>
            )}
          </div>
          <div className="sm:col-span-2">
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{tr('Word categories', 'CatÃ©gories de mots', 'ÙØ¦Ø§Øª Ø§Ù„ÙƒÙ„Ù…Ø§Øª')}</div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATEGORY_META) as WordCategory[]).filter((c) => c !== 'custom').map((category) => (
                <Chip key={category} active={categories.includes(category)} onClick={() => toggleCategory(category)}>{CATEGORY_META[category].icon} {lang === 'fr' ? CATEGORY_META[category].fr : lang === 'ar' ? CATEGORY_META[category].ar : CATEGORY_META[category].en}</Chip>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      <div className="mt-4 flex items-center justify-center gap-2 text-[10px] text-muted">
        <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} size={14} /> <span>{tr('You are', 'Vous Ãªtes', 'Ø£Ù†Øª')} <bdi className="font-medium text-cream/80">{profile.displayName}</bdi> Â· {room.hostId === session.myId ? tr('host', 'hÃ´te', 'Ø§Ù„Ù…Ø¶ÙŠÙ') : tr('guest', 'invitÃ©', 'Ø¶ÙŠÙ')}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ game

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
    `grid h-8 w-8 place-items-center rounded-lg border transition ${active ? 'border-accent/60 bg-accent/20 text-accent shadow-[inset_0_0_0_1px_rgba(229,72,88,0.25)]' : 'border-transparent text-muted hover:bg-white/5 hover:text-cream'}`;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line/60 bg-card/60 px-2 py-2 sm:px-2.5">
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
        {COLORS.map((swatch) => (
          <button
            key={swatch}
            onClick={() => setColor(swatch)}
            className={`h-6 w-6 rounded-full border transition hover:scale-110 sm:h-7 sm:w-7 ${tool === 'pen' && color === swatch ? 'border-cream ring-2 ring-accent/50' : 'border-white/20'}`}
            style={{ background: swatch }}
            aria-label={`Colour ${swatch}`}
          />
        ))}
        <label
          className="relative grid h-6 w-6 cursor-pointer place-items-center overflow-hidden rounded-full border border-white/20 sm:h-7 sm:w-7"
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
          <button key={size} onClick={() => setWidth(size)} className={`grid h-7 w-7 place-items-center rounded-lg border transition ${width === size ? 'border-accent/50 bg-accent/15' : 'border-transparent hover:bg-white/5'}`} aria-label={`Brush ${size}`}>
            <span className="rounded-full bg-cream" style={{ width: Math.max(3, size / 2.4), height: Math.max(3, size / 2.4) }} />
          </button>
        ))}
      </div>
      <div className="mx-1 hidden h-6 w-px bg-line sm:block" />
      <div className="ms-auto flex items-center gap-1">
        <button onClick={() => setTool('pen')} className={toolClass(tool === 'pen')} aria-label="Pen" aria-pressed={tool === 'pen'} title="Pen"><Icon name="pencil" size={15} /></button>
        <button onClick={() => setTool('fill')} className={toolClass(tool === 'fill')} aria-label="Fill bucket" aria-pressed={tool === 'fill'} title="Fill bucket"><Icon name="bucket" size={15} /></button>
        <button onClick={() => setTool('eraser')} className={toolClass(tool === 'eraser')} aria-label="Eraser" aria-pressed={tool === 'eraser'} title="Eraser"><Icon name="eraser" size={15} /></button>
        <button onClick={onUndo} className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-white/5 hover:text-cream" aria-label="Undo"><Icon name="undo" size={15} /></button>
        <button onClick={onClear} className="grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-danger/10 hover:text-danger" aria-label="Clear canvas"><Icon name="trash" size={15} /></button>
        <button onClick={onSkip} className="ms-1 inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-ink-2/70 px-2.5 text-[10px] font-semibold text-muted transition hover:border-danger/40 hover:text-danger" aria-label="Skip this turn" title="Skip this turn">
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
              <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} size={place === 1 ? 64 : 48} frame={place === 1 ? 'gold' : place === 2 ? 'silver' : 'bronze'} vip={Boolean(player.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} />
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

/** Center-screen celebrations for OTHER players' match achievements. */
function OthersCelebration({ room, session }: { room: RoomView; session: ReturnType<typeof useRoomSession> }) {
  const { settings, lang } = useApp();
  const shownFor = useRef('');
  const [index, setIndex] = useState(0);
  const queue = room.matchAchievements ?? {};
  const items: { playerName: string; id: string }[] = [];
  for (const player of room.players) {
    if (player.id === session.myId) continue;
    for (const id of queue[player.id] ?? []) items.push({ playerName: player.name, id });
  }
  const matchKey = `${room.code}:${room.turnsPlayed}`;
  useEffect(() => {
    if (shownFor.current !== matchKey) {
      shownFor.current = matchKey;
      setIndex(0);
    }
  }, [matchKey]);
  const current = items[index];
  useEffect(() => {
    if (!current) return;
    playSound('achievement', settings.sound, settings.soundVolumes);
    const timer = window.setTimeout(() => setIndex((i) => i + 1), 3200);
    return () => window.clearTimeout(timer);
  }, [current, settings.sound, settings.soundVolumes]);
  if (!current) return null;
  const def = ACHIEVEMENTS.find((a) => a.id === current.id);
  if (!def) return null;
  const text = achievementText(def, lang);
  const data: AchievementCelebrationData = {
    id: def.id,
    title: `${current.playerName}: ${text.title}`,
    desc: text.desc,
    icon: def.icon as AchievementCelebrationData['icon'],
    color: def.color,
    xp: def.xp,
  };
  return <AchievementCelebration achievement={data} onClose={() => setIndex((i) => i + 1)} />;
}

function GameEnd({ room, session }: { room: RoomView; session: ReturnType<typeof useRoomSession> }) {
  const { profile, go, cloudUser, tr, forgetRoom } = useApp();
  const place = room.ranking.findIndex((p) => p.id === session.myId) + 1;
  const me = room.players.find((p) => p.id === session.myId);
  const serverSaved = session.mode === 'online' && Boolean(cloudUser);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-8">
      <div className="text-center">
        <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-pill border border-gold/30 bg-gold/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-gold"><Icon name="trophy" size={12} /> {tr('Match complete', 'Match terminÃ©', 'Ø§Ù†ØªÙ‡Øª Ø§Ù„Ù…Ø¨Ø§Ø±Ø§Ø©')}</div>
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{place === 1 ? tr('You took the crown!', 'Vous avez gagnÃ© !', 'ÙØ²Øª Ø¨Ø§Ù„ØªØ§Ø¬!') : tr(`You placed #${place}`, `Vous Ãªtes #${place}`, `Ø§Ø­ØªÙ„Ù„Øª Ø§Ù„Ù…Ø±ØªØ¨Ø© #${place}`)}</h1>
        <p className="mt-1 text-sm text-muted">
          {me?.score ?? 0} {tr('points', 'points', 'Ù†Ù‚Ø·Ø©')} Â· {serverSaved ? tr('verified and saved by the game server', 'vÃ©rifiÃ© et enregistrÃ© par le serveur', 'ØªÙ… Ø§Ù„ØªØ­Ù‚Ù‚ ÙˆØ§Ù„Ø­ÙØ¸ Ù…Ù† Ø§Ù„Ø®Ø§Ø¯Ù…') : tr('saved in this browser', 'enregistrÃ© dans ce navigateur', 'Ù…Ø­ÙÙˆØ¸ ÙÙŠ Ù‡Ø°Ø§ Ø§Ù„Ù…ØªØµÙØ­')} Â· +{45 + Math.round((me?.score ?? 0) / 4)} XP
        </p>
      </div>

      <Card className="mt-6 overflow-hidden p-5">
        <Podium room={room} />
        <div className="mt-5 space-y-1">
          {room.ranking.map((player, index) => (
            <div key={player.id} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 ${player.id === session.myId ? 'bg-accent/8' : ''}`}>
              <span className={`w-5 text-center font-display text-xs font-bold ${index === 0 ? 'text-gold' : 'text-muted'}`}>{index + 1}</span>
              <Avatar seed={player.avatar} imageUrl={(player as any).avatarUrl} config={(player as any).avatarConfig} size={26} />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-cream">{player.name} {player.id === session.myId && <span className="text-accent">({tr('you', 'vous', 'Ø£Ù†Øª')})</span>} {player.isBot && <span className="text-[9px] text-muted">{tr('bot', 'bot', 'Ø¨ÙˆØª')}</span>}</span>
              <span className="font-display text-xs font-bold">{player.score}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {session.isHost ? (
            <Button icon="refresh" onClick={session.playAgain}>{tr('Play again', 'Rejouer', 'Ø§Ù„Ø¹Ø¨ Ù…Ø±Ø© Ø£Ø®Ø±Ù‰')}</Button>
          ) : (
            <Button variant="secondary" disabled icon="clock">{tr('Waiting for host', 'En attente de lâ€™hÃ´te', 'ÙÙŠ Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ù…Ø¶ÙŠÙ')}</Button>
          )}
          <Button variant="secondary" icon="door" onClick={() => { forgetRoom(); replaceNavigate('/lobby'); }}>{tr('Back to lobby', 'Retour au salon', 'Ø¹ÙˆØ¯Ø© Ø¥Ù„Ù‰ Ø§Ù„Ù„ÙˆØ¨ÙŠ')}</Button>
          <Button variant="ghost" icon="user" onClick={() => go('/profile')}>{tr('View profile', 'Voir le profil', 'Ø¹Ø±Ø¶ Ø§Ù„Ù…Ù„Ù')}</Button>
        </div>
        <p className="mt-3 text-center text-[10px] text-muted">{cloudUser ? tr(`Signed in as ${profile.displayName} Â· results are verified by the server`, `ConnectÃ© en tant que ${profile.displayName} Â· rÃ©sultats vÃ©rifiÃ©s par le serveur`, `Ù…Ø³Ø¬Ù„ Ø¨Ø§Ø³Ù… ${profile.displayName} Â· Ø§Ù„Ù†ØªØ§Ø¦Ø¬ Ù…ÙˆØ«Ù‚Ø© Ù…Ù† Ø§Ù„Ø®Ø§Ø¯Ù…`) : tr('Guest session Â· results stay in this browser', 'Session invitÃ© Â· rÃ©sultats conservÃ©s dans ce navigateur', 'Ø¬Ù„Ø³Ø© Ø¶ÙŠÙ Â· Ø§Ù„Ù†ØªØ§Ø¦Ø¬ Ù…Ø­ÙÙˆØ¸Ø© ÙÙŠ Ù‡Ø°Ø§ Ø§Ù„Ù…ØªØµÙØ­')}</p>
      </Card>
      <OthersCelebration room={room} session={session} />
    </div>
  );
}

// ------------------------------------------------------------------ page

export function GameRoom({ code }: { code: string }) {
  const { toast, go, settings, friends, sendFriendRequestToId, removeFriend, profile, cloudUser, tr, rememberRoom, setDmFriend, systemSettings } = useApp();
  const session = useRoomSession(code);
  const { room } = session;
  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [mobileTab, setMobileTab] = useState<'chat' | 'players'>('chat');
  const [joinPassword, setJoinPassword] = useState('');
  const [actionTarget, setActionTarget] = useState<PlayerView | null>(null);
  const [reportTarget, setReportTarget] = useState<PlayerView | null>(null);
  const [reportReason, setReportReason] = useState('Harassment in chat');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const isDrawer = room?.drawerId === session.myId;
  const roomTheme = room?.settings.roomTheme ?? 'crimson';
  const [vipBannerShow, setVipBannerShow] = useState<{ name: string; style: string } | null>(null);
  useEffect(() => {
    if (!vipBannerShow) return;
    const timer = window.setTimeout(() => setVipBannerShow(null), 3500);
    return () => window.clearTimeout(timer);
  }, [vipBannerShow]);
  const vipBannerEl = vipBannerShow ? (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-[65] flex justify-center px-4">
      <button
        type="button"
        onClick={() => setVipBannerShow(null)}
        className="vip-banner pointer-events-auto flex items-center gap-2.5 px-5 py-3"
        data-style={vipBannerShow.style}
        aria-label={tr('VIP joined', 'VIP entrÃ©', 'Ø§Ù†Ø¶Ù… VIP')}
      >
        <Icon name="crown" size={18} />
        <span className="text-sm font-bold"><bdi>{vipBannerShow.name}</bdi> {tr('joined the room', 'a rejoint le salon', 'Ø§Ù†Ø¶Ù… Ø¥Ù„Ù‰ Ø§Ù„ØºØ±ÙØ©')}</span>
        <VipBadge />
      </button>
    </div>
  ) : null;

  // Only remember rooms the server actually confirmed (welcome received),
  // so mistyped codes never pollute the recent-rooms list.
  useEffect(() => {
    if (room) rememberRoom(code);
  }, [room?.code, code, rememberRoom]);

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
        playSound(vipJoiner && systemSettings.vipJoinSoundEnabled ? 'vipJoin' : 'join', settings.sound, volumes);
        if (!message.text.startsWith(profile.displayName)) toast(message.text, 'info');
        if (vipJoiner && systemSettings.vipBannerEnabled && message.playerId !== session.myId) {
          setVipBannerShow({ name: joiner?.name ?? message.name ?? '', style: message.vipBanner ?? joiner?.vipBanner ?? 'royal' });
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

  const handleBegin = (stroke: StrokeStart) => {
    if (stroke.tool === 'fill') playSound('fill', settings.sound, volumes);
    session.beginStroke(stroke);
  };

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
    toast(tr('Report sent to the moderators', 'Signalement envoyÃ© aux modÃ©rateurs', 'ØªÙ… Ø¥Ø±Ø³Ø§Ù„ Ø§Ù„Ø¨Ù„Ø§Øº Ø¥Ù„Ù‰ Ø§Ù„Ù…Ø´Ø±ÙÙŠÙ†'), 'success');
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
      title={actionTarget ? tr(`Player actions: ${actionTarget.name}`, `Actions du joueur : ${actionTarget.name}`, `Ø¥Ø¬Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ù„Ø§Ø¹Ø¨: ${actionTarget.name}`) : tr('Player actions', 'Actions du joueur', 'Ø¥Ø¬Ø±Ø§Ø¡Ø§Øª Ø§Ù„Ù„Ø§Ø¹Ø¨')}
      footer={<Button variant="ghost" onClick={() => setActionTarget(null)}>{tr('Close', 'Fermer', 'Ø¥ØºÙ„Ø§Ù‚')}</Button>}
    >
      {actionTarget && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 rounded-xl border border-line bg-ink-2/50 p-3">
            <Avatar seed={actionTarget.avatar} imageUrl={(actionTarget as any).avatarUrl} config={(actionTarget as any).avatarConfig} name={actionTarget.name} size={44} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-cream">{actionTarget.name}</div>
              <div className="text-[10px] text-muted">
                {actionTarget.isBot ? tr('MIMO bot', 'Bot MIMO', 'Ø¨ÙˆØª MIMO') : actionTarget.id === room?.hostId ? tr('Room host', 'HÃ´te du salon', 'Ù…Ø¶ÙŠÙ Ø§Ù„ØºØ±ÙØ©') : actionTarget.connected ? tr('Online player', 'Joueur en ligne', 'Ù„Ø§Ø¹Ø¨ Ù…ØªØµÙ„') : tr('Disconnected', 'DÃ©connectÃ©', 'ØºÙŠØ± Ù…ØªØµÙ„')}
              </div>
            </div>
          </div>
          {friend ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" icon="chat" onClick={() => { setDmFriend(friend); setActionTarget(null); }}>{tr('Message', 'Message', 'Ø±Ø³Ø§Ù„Ø©')}</Button>
              <Button variant="ghost" icon="trash" onClick={() => { removeFriend(friend.id); setActionTarget(null); }}>{tr('Remove friend', 'Retirer lâ€™ami', 'Ø¥Ø²Ø§Ù„Ø© Ø§Ù„ØµØ¯ÙŠÙ‚')}</Button>
            </div>
          ) : (
            <Button
              className="w-full"
              variant="secondary"
              icon="plus"
              disabled={!canAddFriend(actionTarget)}
              onClick={() => addFriend(actionTarget)}
            >
              {tr('Add friend', 'Ajouter un ami', 'Ø¥Ø¶Ø§ÙØ© ØµØ¯ÙŠÙ‚')}
            </Button>
          )}
          <Button className="w-full" variant="secondary" icon="flag" disabled={actionTarget.isBot} onClick={() => { setReportTarget(actionTarget); setActionTarget(null); }}>
            {tr('Report player', 'Signaler le joueur', 'Ø§Ù„Ø¥Ø¨Ù„Ø§Øº Ø¹Ù† Ø§Ù„Ù„Ø§Ø¹Ø¨')}
          </Button>
          {session.isHost && actionTarget.id !== session.myId && (
            <Button className="w-full" variant="danger" icon="x" onClick={() => { session.kick(actionTarget.id); setActionTarget(null); }}>
              {tr('Kick from room', 'Retirer du salon', 'Ø·Ø±Ø¯ Ù…Ù† Ø§Ù„ØºØ±ÙØ©')}
            </Button>
          )}
        </div>
      )}
    </Modal>
  );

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
                  ? tr('Room not found', 'Salon introuvable', 'Ø§Ù„ØºØ±ÙØ© ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯Ø©')
                  : joinError.code === 'bad_password'
                  ? tr('This room is locked', 'Ce salon est verrouillÃ©', 'Ù‡Ø°Ù‡ Ø§Ù„ØºØ±ÙØ© Ù…Ù‚ÙÙ„Ø©')
                  : joinError.code === 'room_full'
                    ? tr('This room is full', 'Ce salon est complet', 'Ù‡Ø°Ù‡ Ø§Ù„ØºØ±ÙØ© Ù…Ù…ØªÙ„Ø¦Ø©')
                    : joinError.code === 'already_connected'
                      ? tr('Already open in another tab', 'DÃ©jÃ  ouvert dans un autre onglet', 'Ù…ÙØªÙˆØ­ ÙÙŠ ØªØ¨ÙˆÙŠØ¨ Ø¢Ø®Ø±')
                      : joinError.code === 'kicked'
                        ? tr('You were removed from this room', 'Vous avez Ã©tÃ© retirÃ© de ce salon', 'ØªÙ…Øª Ø¥Ø²Ø§Ù„ØªÙƒ Ù…Ù† Ù‡Ø°Ù‡ Ø§Ù„ØºØ±ÙØ©')
                        : tr('Could not join the room', 'Impossible de rejoindre le salon', 'ØªØ¹Ø°Ø± Ø§Ù„Ø§Ù†Ø¶Ù…Ø§Ù… Ø¥Ù„Ù‰ Ø§Ù„ØºØ±ÙØ©')}
              </h1>
              {joinError.code !== 'kicked' && (
                <p className="mt-1 text-sm text-muted">
                  {joinError.code === 'room_not_found'
                    ? tr('That room code does not exist. Check the code and try again.', 'Ce code de salon nâ€™existe pas. VÃ©rifiez le code et rÃ©essayez.', 'Ø±Ù…Ø² Ø§Ù„ØºØ±ÙØ© ØºÙŠØ± Ù…ÙˆØ¬ÙˆØ¯. ØªØ­Ù‚Ù‚ Ù…Ù† Ø§Ù„Ø±Ù…Ø² ÙˆØ­Ø§ÙˆÙ„ Ù…Ø±Ø© Ø£Ø®Ø±Ù‰.')
                    : joinError.code === 'bad_password'
                      ? tr('That room password is not right.', 'Ce mot de passe est incorrect.', 'ÙƒÙ„Ù…Ø© Ø³Ø± Ø§Ù„ØºØ±ÙØ© ØºÙŠØ± ØµØ­ÙŠØ­Ø©.')
                      : joinError.code === 'room_full'
                        ? tr('This room is full. Try another room.', 'Ce salon est complet. Essayez-en un autre.', 'Ù‡Ø°Ù‡ Ø§Ù„ØºØ±ÙØ© Ù…Ù…ØªÙ„Ø¦Ø©. Ø¬Ø±Ù‘Ø¨ ØºØ±ÙØ© Ø£Ø®Ø±Ù‰.')
                        : joinError.code === 'bad_identity'
                          ? tr('Choose a name and try again.', 'Choisissez un nom et rÃ©essayez.', 'Ø§Ø®ØªØ± Ø§Ø³Ù…Ø§Ù‹ ÙˆØ­Ø§ÙˆÙ„ Ù…Ø±Ø© Ø£Ø®Ø±Ù‰.')
                          : joinError.message}
                </p>
              )}
              {joinError.code === 'kicked' && (
                <p className="mt-1 text-sm text-muted">{tr('The host removed you. Ask them to allow you back from the room lobby, or join another room.', 'Lâ€™hÃ´te vous a retirÃ©. Demandez-lui de vous rÃ©admettre depuis le salon, ou rejoignez-en un autre.', 'Ø£Ø²Ø§Ù„Ùƒ Ø§Ù„Ù…Ø¶ÙŠÙ. Ø§Ø·Ù„Ø¨ Ù…Ù†Ù‡ Ø§Ù„Ø³Ù…Ø§Ø­ Ù„Ùƒ Ø¨Ø§Ù„Ø¹ÙˆØ¯Ø© Ù…Ù† Ø§Ù„ØºØ±ÙØ©ØŒ Ø£Ùˆ Ø§Ù†Ø¶Ù… Ø¥Ù„Ù‰ ØºØ±ÙØ© Ø£Ø®Ø±Ù‰.')}</p>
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
                    placeholder={tr('Room password', 'Mot de passe du salon', 'ÙƒÙ„Ù…Ø© Ø³Ø± Ø§Ù„ØºØ±ÙØ©')}
                    autoFocus
                    className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-ink-2 px-3 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
                  />
                  <Button type="submit" icon="door" disabled={!joinPassword.trim()}>{tr('Enter', 'Entrer', 'Ø¯Ø®ÙˆÙ„')}</Button>
                </form>
              )}
              {joinError.code === 'already_connected' && (
                <p className="mt-2 text-[11px] text-muted">{tr('Close the other tab or window, then try again. Reconnecting with the same saved session is automatic.', 'Fermez lâ€™autre onglet ou fenÃªtre, puis rÃ©essayez. La reconnexion avec la mÃªme session est automatique.', 'Ø£ØºÙ„Ù‚ Ø§Ù„ØªØ¨ÙˆÙŠØ¨ Ø£Ùˆ Ø§Ù„Ù†Ø§ÙØ°Ø© Ø§Ù„Ø£Ø®Ø±Ù‰ Ø«Ù… Ø­Ø§ÙˆÙ„ Ù…Ø±Ø© Ø£Ø®Ø±Ù‰. Ø¥Ø¹Ø§Ø¯Ø© Ø§Ù„Ø§ØªØµØ§Ù„ Ø¨Ù†ÙØ³ Ø§Ù„Ø¬Ù„Ø³Ø© ØªÙ„Ù‚Ø§Ø¦ÙŠØ©.')}</p>
              )}
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                
                <Button variant="ghost" onClick={() => go('/lobby')}>{tr('Back to lobby', 'Retour au salon', 'Ø¹ÙˆØ¯Ø© Ø¥Ù„Ù‰ Ø§Ù„Ù„ÙˆØ¨ÙŠ')}</Button>
              </div>
            </>
          ) : session.status === 'open' || session.status === 'connecting' || session.status === 'reconnecting' ? (
            <>
              <LoadingMark label={tr('Connecting to the room', 'Connexion au salon', 'Ø¬Ø§Ø±Ù Ø§Ù„Ø§ØªØµØ§Ù„ Ø¨Ø§Ù„ØºØ±ÙØ©')} />
              <p className="mt-2 max-w-sm text-xs text-muted">{tr('Connecting to the live room. Please wait while the server confirms your player session.', 'Connexion Ã  la salle en direct. Veuillez patienter pendant que le serveur confirme votre session.', 'Ø¬Ø§Ø±Ù Ø§Ù„Ø§ØªØµØ§Ù„ Ø¨Ø§Ù„ØºØ±ÙØ© Ø§Ù„Ù…Ø¨Ø§Ø´Ø±Ø©. Ø§Ù†ØªØ¸Ø± Ù‚Ù„ÙŠÙ„Ø§Ù‹ Ø¨ÙŠÙ†Ù…Ø§ ÙŠØ¤ÙƒØ¯ Ø§Ù„Ø®Ø§Ø¯Ù… Ø¬Ù„Ø³ØªÙƒ.')}</p>
            </>
          ) : (
            <>
              <EmptyState icon="alert" title={tr('Room unavailable', 'Salon indisponible', 'Ø§Ù„ØºØ±ÙØ© ØºÙŠØ± Ù…ØªØ§Ø­Ø©')} text={tr('The live server could not confirm this room. Check your connection, practise with bots, or return to the lobby.', 'Le serveur nâ€™a pas pu confirmer ce salon. VÃ©rifiez votre connexion, entraÃ®nez-vous avec des bots ou retournez au salon.', 'ØªØ¹Ø°Ø± Ø¹Ù„Ù‰ Ø§Ù„Ø®Ø§Ø¯Ù… ØªØ£ÙƒÙŠØ¯ Ù‡Ø°Ù‡ Ø§Ù„ØºØ±ÙØ©. ØªØ­Ù‚Ù‚ Ù…Ù† Ø§ØªØµØ§Ù„ÙƒØŒ ØªØ¯Ø±Ù‘Ø¨ Ù…Ø¹ Ø§Ù„Ø¨ÙˆØªØ§ØªØŒ Ø£Ùˆ Ø¹Ø¯ Ø¥Ù„Ù‰ Ø§Ù„Ù„ÙˆØ¨ÙŠ.')} />
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" icon="pencil" onClick={session.switchToPractice}>{tr('Practice with bots', 'Sâ€™entraÃ®ner avec des bots', 'Ø§Ù„ØªØ¯Ø±Ù‘Ø¨ Ù…Ø¹ Ø§Ù„Ø¨ÙˆØªØ§Øª')}</Button>
                <Button variant="ghost" onClick={() => go('/lobby')}>{tr('Back to lobby', 'Retour au salon', 'Ø¹ÙˆØ¯Ø© Ø¥Ù„Ù‰ Ø§Ù„Ù„ÙˆØ¨ÙŠ')}</Button>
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
      <div>
        <RoomTopBar room={room} onShare={share} status={session.status} />
        {vipBannerEl}
        <RoomLobby room={room} session={session} onOpenPlayer={setActionTarget} />
        {actionModal}
      </div>
    );
  }

  const playersPanel = <PlayersPanel room={room} myId={session.myId} onOpenActions={setActionTarget} />;
  const chatPanel = <ChatPanel room={room} myId={session.myId} onGuess={session.guess} onChat={session.chat} />;

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      <RoomTopBar room={room} onShare={share} status={session.status} />
        {vipBannerEl}

      <div className="mx-auto grid w-full max-w-[1280px] flex-1 gap-3 px-2.5 pb-20 pt-3 sm:px-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-6">
        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto">
          <div className="rounded-2xl border border-line bg-card/70 p-2.5 sm:p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="rounded-pill border border-line bg-ink-2/70 px-2 py-1 text-[10px] font-semibold text-muted">
                  {room.settings.pointsGoal > 0 ? tr(`First to ${room.settings.pointsGoal}`, `Premier Ã  ${room.settings.pointsGoal}`, `Ø§Ù„Ù‡Ø¯Ù ${room.settings.pointsGoal}`) : tr('Endless', 'Sans fin', 'Ø¨Ù„Ø§ Ù†Ù‡Ø§ÙŠØ©')}
                </span>
                <span className="inline-flex items-center gap-1 rounded-pill border border-accent/30 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent">
                  <Icon name="pencil" size={10} /> {room.players.find((p) => p.id === room.drawerId)?.name ?? 'â€¦'}
                </span>
              </div>
              <WordDisplay room={room} isDrawer={isDrawer} />
              <TimerBubble timeLeft={room.timeLeft} total={room.settings.roundSeconds} />
            </div>

            <div className="canvas-paper relative aspect-[4/3] w-full overflow-hidden rounded-xl ring-1 ring-black/10 sm:aspect-[16/10]" style={ROOM_THEME_TINT[roomTheme] ? { backgroundColor: ROOM_THEME_TINT[roomTheme] } : undefined}>
              {(room.phase === 'drawing' || room.phase === 'roundEnd') ? (
                <DrawingCanvas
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
                    <div className="font-display text-lg font-bold text-[#211219]">{tr(`${room.players.find((p) => p.id === room.drawerId)?.name ?? 'Someone'} is choosing a word`, `${room.players.find((p) => p.id === room.drawerId)?.name ?? 'Quelquâ€™un'} choisit un mot`, `${room.players.find((p) => p.id === room.drawerId)?.name ?? 'Ø´Ø®Øµ Ù…Ø§'} ÙŠØ®ØªØ§Ø± ÙƒÙ„Ù…Ø©`)}</div>
                    <div className="mt-1 text-xs text-[#211219]/50">{tr(`Drawing starts in ${room.timeLeft}sâ€¦`, `Le dessin commence dans ${room.timeLeft}sâ€¦`, `ÙŠØ¨Ø¯Ø£ Ø§Ù„Ø±Ø³Ù… Ø®Ù„Ø§Ù„ ${room.timeLeft} Ø«ÙˆØ§Ù†Ùâ€¦`)}</div>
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
                      <h3 className="font-display text-sm font-bold text-cream">{tr('Choose your word', 'Choisis ton mot', 'Ø§Ø®ØªØ± ÙƒÙ„Ù…ØªÙƒ')}</h3>
                      <span className="flex items-center gap-1 text-[10px] text-muted"><Icon name="clock" size={11} /> {room.timeLeft}s</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted">{tr('Pick something you can sketch before the timer ends.', 'Choisis quelque chose de facile Ã  dessiner avant la fin du temps.', 'Ø§Ø®ØªØ± Ø´ÙŠØ¦Ø§Ù‹ ÙŠÙ…ÙƒÙ†Ùƒ Ø±Ø³Ù…Ù‡ Ù‚Ø¨Ù„ Ø§Ù†ØªÙ‡Ø§Ø¡ Ø§Ù„ÙˆÙ‚Øª.')}</p>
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
                    <div className="mt-2 text-[10px] text-muted">Next turn in {room.timeLeft}sâ€¦</div>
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
          <div className="lg:hidden">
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
        </div>

        <aside className="hidden min-h-0 flex-col gap-3 lg:flex">
          <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <ChatPanel room={room} myId={session.myId} onGuess={session.guess} onChat={session.chat} />
          </Card>
          <Card className="flex max-h-[42vh] min-h-0 flex-col overflow-hidden">
            {playersPanel}
          </Card>
        </aside>
      </div>

      {actionModal}

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title={`Report ${reportTarget?.name ?? 'player'}`}
        footer={<><Button variant="ghost" onClick={() => setReportTarget(null)}>Cancel</Button><Button variant="danger" icon="flag" disabled={reportBusy} onClick={() => void submitPlayerReport()}>{reportBusy ? 'Sendingâ€¦' : 'Send report'}</Button></>}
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

function RoomTopBar({ room, onShare, status }: { room: RoomView; onShare: () => void; status: SessionStatus }) {
  const { tr, toast, setFriendsDrawerOpen, friends, forgetRoom } = useApp();
  const onlineFriendCount = friends.filter((friend) => friend.online || friend.presence === 'in_room').length;
  const connection =
    status === 'open' ? 'live' : status === 'local' ? 'practice' : status === 'connecting' || status === 'reconnecting' ? 'reconnecting' : 'offline';
  const copyCode = async () => {
    if (await copyText(room.code)) toast(tr('Room code copied', 'Code du salon copiÃ©', 'ØªÙ… Ù†Ø³Ø® Ø±Ù…Ø² Ø§Ù„ØºØ±ÙØ©'), 'success');
    else toast(tr('Could not copy the code', 'Impossible de copier le code', 'ØªØ¹Ø°Ø± Ù†Ø³Ø® Ø§Ù„Ø±Ù…Ø²'), 'error');
  };
  return (
    <header className="sticky top-0 z-20 border-b border-line/60 bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button onClick={() => navigate('/home')} aria-label="MIMO DRAW home" className="shrink-0"><Logo compact size={30} /></button>
          <div className="h-6 w-px bg-line" />
          <div className="min-w-0">
            <div className="hidden truncate text-xs font-semibold text-cream sm:block">{room.settings.name}</div>
            <div className="flex items-center gap-1 text-[9px] text-muted">
              <button onClick={copyCode} className="font-mono tracking-widest transition hover:text-cream" title={tr('Copy room code', 'Copier le code', 'Ù†Ø³Ø® Ø§Ù„Ø±Ù…Ø²')} aria-label={tr('Copy room code', 'Copier le code', 'Ù†Ø³Ø® Ø§Ù„Ø±Ù…Ø²')}>{room.code} â§‰</button>
              <span className="hidden sm:inline">Â·</span>
              <span className="hidden items-center gap-0.5 sm:inline-flex"><Icon name="users" size={8} /> {room.players.length}</span>
              <ConnectionBadge status={connection} className="ms-1" />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFriendsDrawerOpen(true)}
            aria-label={tr('Friends', 'Amis', 'Ø§Ù„Ø£ØµØ¯Ù‚Ø§Ø¡')}
            className="focus-ring relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-ink-2 text-muted transition hover:border-accent/40 hover:text-cream"
          >
            <Icon name="users" size={17} />
            {onlineFriendCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-success px-1 text-[10px] font-bold text-ink">{onlineFriendCount}</span>
            )}
          </button>
          <VolumeButton />
          <IconButton name="link" label={tr('Copy invite link', 'Copier le lien dâ€™invitation', 'Ù†Ø³Ø® Ø±Ø§Ø¨Ø· Ø§Ù„Ø¯Ø¹ÙˆØ©')} onClick={onShare} />
          <div className="hidden sm:block">
            <Button variant="secondary" size="sm" icon="door" onClick={() => { forgetRoom(); replaceNavigate('/lobby'); }}>{tr('Leave room', 'Quitter', 'Ù…ØºØ§Ø¯Ø±Ø©')}</Button>
          </div>
          <div className="sm:hidden">
            <IconButton name="door" label={tr('Leave room', 'Quitter le salon', 'Ù…ØºØ§Ø¯Ø±Ø© Ø§Ù„ØºØ±ÙØ©')} onClick={() => { forgetRoom(); replaceNavigate('/lobby'); }} />
          </div>
        </div>
      </div>
    </header>
  );
}
