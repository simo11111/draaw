import { useCallback, useEffect, useRef, useState } from 'react';
import { socialErrorText, useApp } from '../store';
import { fetchDmConversation, sendDirectMessage, type DmMessage } from '../lib/social';
import { Avatar, Button, Icon, VipBadge } from './ui';

/** Private conversation with one friend: poll while open, send inline. */
export function DmPanel() {
  const { dmFriend, setDmFriend, dmUnread, setDmUnread, profile, tr, lang, toast, systemSettings } = useApp();
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const friendId = dmFriend?.userId ?? dmFriend?.id ?? null;

  const load = useCallback(async () => {
    if (!friendId) return;
    const { messages: rows, error } = await fetchDmConversation(friendId);
    if (error) {
      toast(socialErrorText(error, lang), 'error');
      return;
    }
    setMessages(rows ?? []);
    // Conversation fetch marks mail read server-side; clear the local badge.
    if (dmUnread[friendId]) {
      const next = { ...dmUnread };
      delete next[friendId];
      setDmUnread(next);
    }
  }, [friendId, lang, dmUnread, setDmUnread, toast]);

  useEffect(() => {
    if (!dmFriend || !friendId) return;
    setLoading(true);
    setMessages([]);
    void load().finally(() => setLoading(false));
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [dmFriend, friendId, load]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, dmFriend]);

  if (!dmFriend || !friendId) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    const { message, error } = await sendDirectMessage(friendId, text.slice(0, 500));
    setBusy(false);
    if (error) {
      toast(socialErrorText(error, lang), 'error');
      return;
    }
    setDraft('');
    if (message) setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    void load();
  };

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50" onClick={() => setDmFriend(null)} />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={tr(`Chat with ${dmFriend.displayName}`, `Discussion avec ${dmFriend.displayName}`, `محادثة مع ${dmFriend.displayName}`)}
        className="absolute bottom-3 end-3 flex h-[min(72vh,560px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-2xl border border-line bg-ink-2 shadow-[0_24px_80px_rgba(0,0,0,0.65)] animate-slide-up"
      >
        <header className="flex items-center gap-3 border-b border-line/60 px-4 py-3">
          <Avatar seed={dmFriend.avatar} bg={dmFriend.avatarColor} imageUrl={dmFriend.avatarUrl} config={(dmFriend as any).avatarConfig} name={dmFriend.displayName} size={36} vip={Boolean(dmFriend.isVip && systemSettings.vipEnabled && systemSettings.vipFrameEnabled)} vipFrame={(dmFriend as any).vipFrame} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 truncate text-sm font-bold text-cream">
              <bdi className={dmFriend.isVip && systemSettings.vipEnabled && systemSettings.vipNameEnabled ? 'vip-name truncate' : 'truncate'}>{dmFriend.displayName}</bdi>
              {dmFriend.isVip && systemSettings.vipEnabled && systemSettings.vipBadgeEnabled && <VipBadge />}
            </div>
            <div className="truncate text-[11px] text-muted">@{dmFriend.username}</div>
          </div>
          <button
            type="button"
            onClick={() => setDmFriend(null)}
            aria-label={tr('Close', 'Fermer', 'إغلاق')}
            className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-card text-muted transition hover:border-accent/40 hover:text-cream"
          >
            <Icon name="x" size={16} />
          </button>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3.5 py-3">
          {loading ? (
            <p className="py-8 text-center text-xs text-muted">{tr('Loading messages…', 'Chargement des messages…', 'جارٍ تحميل الرسائل…')}</p>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-xs leading-relaxed text-muted">
              {tr('No messages yet. Say hello!', 'Pas encore de messages. Dites bonjour !', 'لا رسائل بعد. قل مرحباً!')}
            </p>
          ) : (
            messages.map((message) => {
              const mine = message.senderId === profile.id;
              return (
                <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[78%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${mine ? 'rounded-es-md bg-accent text-white' : 'rounded-ss-md bg-white/[0.07] text-cream'}`}
                  >
                    <p className="whitespace-pre-wrap break-words">{message.body}</p>
                    <p className={`mt-1 flex items-center gap-1 text-[9px] ${mine ? 'text-white/70' : 'text-muted'}`}>
                      {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      {mine && message.readAt ? <Icon name="check" size={10} /> : null}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={submit} className="flex items-center gap-2 border-t border-line/60 px-3 py-3">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={500}
            autoFocus
            placeholder={tr('Write a message…', 'Écrivez un message…', 'اكتب رسالة…')}
            aria-label={tr('Message', 'Message', 'رسالة')}
            className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 text-sm text-cream placeholder:text-muted/60 focus:border-accent/60 focus:outline-none"
          />
          <Button type="submit" size="sm" icon="send" disabled={!draft.trim() || busy} className="h-10 shrink-0 px-3">
            {tr('Send', 'Envoyer', 'إرسال')}
          </Button>
        </form>
      </section>
    </div>
  );
}
