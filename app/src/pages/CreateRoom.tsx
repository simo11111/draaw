import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { PageHeader, PageShell } from '../components/Layout';
import { Avatar, Badge, Button, Card, Icon, Input, Select, Segmented } from '../components/ui';
import { RoomDoodle } from '../components/Art';
import { makeRoomCode } from '../game/engine';
import { CATEGORY_META, LANGUAGE_LABELS, ALL_CATEGORIES } from '../game/words';
import { isRealtimeConfigured } from '../config';
import { VIP_ROOM_THEMES } from '../lib/social';
import type { Language, WordCategory } from '../game/types';

const CREATE_THEME_BG: Record<string, string> = {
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

export function CreateRoom() {
  const { profile, t, tr, go, setPendingRoom, rememberRoom, toast, systemSettings, lang, updateProfile } = useApp();
  const [name, setName] = useState(`${profile.displayName.split(' ')[0]}'s canvas`);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [maxPlayers, setMaxPlayers] = useState(systemSettings.defaultMaxPlayers);
  const [roundSeconds, setRoundSeconds] = useState(systemSettings.defaultRoundSeconds);
  const [pointsGoal, setPointsGoal] = useState(systemSettings.defaultPointsGoal);
  const [language, setLanguage] = useState<Language>(lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr' : 'en');
  const [categories, setCategories] = useState<WordCategory[]>(['animals', 'food']);
  const [customWords, setCustomWords] = useState('');
  const showRoomThemes = Boolean(profile.isVip && systemSettings.vipEnabled && systemSettings.vipRoomThemeEnabled);
  const [themesOpen, setThemesOpen] = useState(false);
  const [roomTheme, setRoomTheme] = useState<string>(() => {
    const saved = profile.vipRoomTheme ?? 'royal';
    return systemSettings.vipRoomThemesAllowed.includes(saved) ? saved : (systemSettings.vipRoomThemesAllowed[0] ?? 'royal');
  });
  const [password, setPassword] = useState('');
  const [code] = useState(() => {
    // Keep the same draft code across Back/re-enter until the room is
    // actually created — it used to regenerate on every mount.
    const DRAFT_KEY = 'mimo-draft-room-code';
    try {
      const saved = sessionStorage.getItem(DRAFT_KEY);
      if (saved && /^[A-Z0-9]{4,12}$/.test(saved)) return saved;
      const fresh = makeRoomCode();
      sessionStorage.setItem(DRAFT_KEY, fresh);
      return fresh;
    } catch {
      return makeRoomCode();
    }
  });

  const inviteUrl = useMemo(() => {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#/room/${code}`;
  }, [code]);

  const toggleCategory = (category: WordCategory) => {
    setCategories((prev) => (prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]));
  };

  const create = () => {
    if (!name.trim()) {
      toast(tr('Give your room a name.', 'Donnez un nom à votre salon.', 'أعطِ غرفتك اسمًا.'), 'error');
      return;
    }
    if (showRoomThemes) updateProfile({ vipRoomTheme: roomTheme });
    setPendingRoom({
      roomTheme: showRoomThemes ? roomTheme : undefined,
      name: name.trim(),
      roundSeconds,
      language,
      categories,
      isPublic: visibility === 'public',
      password: visibility === 'private' ? password.trim() || undefined : undefined,
      maxPlayers,
      pointsGoal,
      code,
      intent: 'create',
      customWords: customWords.split('\n').map((word) => word.trim()).filter(Boolean),
    });
    rememberRoom(code);
    try { sessionStorage.removeItem('mimo-draft-room-code'); } catch { /* ignore */ }
    go(`/room/${code}`);
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast(t('copied'), 'success');
    } catch {
      toast(inviteUrl);
    }
  };

  return (
    <PageShell>
      <PageHeader
        kicker={tr('Host a table', 'Créez votre table', 'استضف طاولة')}
        title={tr('Build your room', 'Créez votre salon', 'أنشئ غرفتك')}
        subtitle={tr('Set the pace, pick the words and decide who gets in. You can change lobby settings later.', 'Réglez le rythme, choisissez les mots et décidez qui entre. Les réglages se modifient ensuite.', 'اضبط الإيقاع، اختر الكلمات، وقرر من يدخل. يمكنك تعديل إعدادات الردهة لاحقًا.')}

      />

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/12 text-accent"><Icon name="edit" size={16} /></span>
              <h2 className="font-display text-sm font-bold uppercase tracking-wider">{tr('The basics', 'L’essentiel', 'الأساسيات')}</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input label={tr('Room name', 'Nom du salon', 'اسم الغرفة')} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Crimson Canvas" />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Visibility', 'Visibilité', 'الظهور')}</span>
                <Segmented
                  value={visibility}
                  onChange={setVisibility}
                  options={[
                    { value: 'public', label: `🌍 ${t('public')}` },
                    { value: 'private', label: `🔒 ${t('private')}` },
                  ]}
                />
              </div>
              <Select label={t('maxPlayers')} value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
                {[4, 8, 12, 20, 30, 50].map((n) => <option key={n} value={n}>{n} {t('players')}</option>)}
              </Select>
              {visibility === 'private' && (
                <div className="sm:col-span-2">
                  <Input label={`${t('password')} (${tr('optional', 'optionnel', 'اختياري')})`} value={password} maxLength={40} onChange={(e) => setPassword(e.target.value)} placeholder="••••••" type="password" hint={tr('Leave empty for an invite-only room with no password.', 'Laissez vide pour un salon sur invitation.', 'اتركه فارغًا لغرفة بالدعوة فقط.')} />
                </div>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-gold/12 text-gold"><Icon name="trophy" size={16} /></span>
              <h2 className="font-display text-sm font-bold uppercase tracking-wider">{tr('Game rules', 'Règles du jeu', 'قواعد اللعبة')}</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label={t('roundTime')} value={roundSeconds} onChange={(e) => setRoundSeconds(Number(e.target.value))}>
                {[30, 45, 60, 80, 90, 120, 180].map((n) => <option key={n} value={n}>{n}s</option>)}
              </Select>
              <Select label={t('pointsGoal')} value={pointsGoal} onChange={(e) => setPointsGoal(Number(e.target.value))}>
                <option value={0}>{tr('No limit', 'Sans limite', 'بلا حد')}</option>
                {[200, 300, 500, 800, 1200, 1500, 2000, 3000, 4000, 5000, 6000, 7000].map((n) => <option key={n} value={n}>{n} pts</option>)}
              </Select>
            </div>
            <div className="mt-4 rounded-xl border border-line/60 bg-ink-2/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
              <Icon name="lightbulb" size={13} className="me-1 inline text-gold" />
              {tr('Turns rotate automatically. The server picks the drawer, validates guesses and calculates all scores. The match ends when a player reaches the points target.', 'Les tours s’enchaînent. Le serveur choisit le dessinateur, valide les réponses et calcule les scores. La partie se termine quand un joueur atteint l’objectif de points.', 'تتناوب الأدوار تلقائيًا. الخادم يختار الرسام، يتحقق من التخمينات، ويحسب النقاط. تنتهي المباراة عندما يصل لاعب إلى هدف النقاط.')}
            </div>
          </Card>

          {showRoomThemes && (
            <Card className="p-5">
              <div className="mb-4 flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-gold/12 text-gold"><Icon name="crown" size={16} /></span>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider">{tr('Room design (VIP)', 'Design du salon (VIP)', 'تصميم الغرفة (VIP)')}</h2>
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-muted">{tr('Tap the banner to choose the full look of this room. It is saved to your profile and applied to every room you host.', 'Touchez la bannière pour choisir le look complet du salon. Il est enregistré sur votre profil.', 'اضغط على البانر لاختيار الشكل الكامل للغرفة. يُحفظ في ملفك ويُطبق على غرفك.')}</p>
              <button
                type="button"
                onClick={() => setThemesOpen((v) => !v)}
                aria-expanded={themesOpen}
                className="relative flex h-16 w-full items-center justify-between overflow-hidden rounded-2xl border border-gold/40 px-4 text-white shadow-sm transition hover:ring-2 hover:ring-gold/50"
                style={{ background: CREATE_THEME_BG[roomTheme] }}
              >
                <span className="inline-flex items-center gap-2 text-sm font-bold drop-shadow">
                  <Icon name="crown" size={15} /> <span className="capitalize">{roomTheme}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 text-[10px] font-bold backdrop-blur">
                  {tr('Choose design', 'Choisir le design', 'اختر التصميم')}
                  <Icon name="chevronDown" size={13} className={themesOpen ? 'rotate-180 transition' : 'transition'} />
                </span>
              </button>
              {themesOpen && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {VIP_ROOM_THEMES.map((style) => {
                  const allowed = systemSettings.vipRoomThemesAllowed.includes(style);
                  const selected = roomTheme === style;
                  const names: Record<string, [string, string, string]> = {
                    royal: ['Royal', 'Royal', 'ملكي'], neon: ['Neon', 'Néon', 'نيون'], fire: ['Fire', 'Feu', 'ناري'],
                    ocean: ['Ocean', 'Océan', 'محيطي'], galaxy: ['Galaxy', 'Galaxie', 'مجري'], candy: ['Candy', 'Bonbon', 'حلوى'],
                    forest: ['Forest', 'Forêt', 'غابة'], ice: ['Ice', 'Glace', 'ثلج'], aurora: ['Aurora', 'Aurore', 'شفق'], midnight: ['Midnight', 'Minuit', 'منتصف الليل'], sakura: ['Sakura', 'Sakura', 'ساكورا'],
                  };
                  return (
                    <button
                      key={style}
                      type="button"
                      disabled={!allowed}
                      onClick={() => setRoomTheme(style)}
                      className={`overflow-hidden rounded-xl text-start transition ${selected ? 'ring-2 ring-gold' : 'ring-1 ring-line hover:ring-accent/50'} ${allowed ? '' : 'cursor-not-allowed opacity-40'}`}
                    >
                      <span className="flex h-10 items-center justify-center" style={{ background: CREATE_THEME_BG[style] }}>
                        <Icon name="crown" size={13} className="text-white/90" />
                      </span>
                      <span className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold text-cream">
                        {tr(...(names[style] || [style, style, style]))}
                        {selected ? <Icon name="check" size={11} className="text-gold" /> : !allowed ? <Icon name="lock" size={10} className="text-muted" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
              )}
            </Card>
          )}

          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-success/12 text-success"><Icon name="globe" size={16} /></span>
              <h2 className="font-display text-sm font-bold uppercase tracking-wider">{tr('Words & language', 'Mots et langue', 'الكلمات واللغة')}</h2>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(LANGUAGE_LABELS) as Language[]).map((id) => {
                const info = LANGUAGE_LABELS[id];
                return (
                  <button
                    key={id}
                    onClick={() => setLanguage(id)}
                    className={`rounded-xl border p-3 text-start transition ${language === id ? 'border-accent/60 bg-accent/10' : 'border-line bg-ink-2/40 hover:border-accent/30'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-cream">{info.flag}</span>
                      {language === id && <Icon name="check" size={13} className="text-accent" />}
                    </div>
                    <div className="mt-1 text-xs font-medium text-cream">{info.native}</div>
                    <div className="text-[10px] text-muted">{info.name}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">{t('categories')}</span>
                <button onClick={() => setCategories(categories.length === ALL_CATEGORIES.length ? [] : [...ALL_CATEGORIES])} className="text-[10px] text-accent hover:underline">
                  {categories.length === ALL_CATEGORIES.length ? tr('Clear', 'Effacer', 'مسح') : t('all')}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_CATEGORIES.map((category) => {
                  const meta = CATEGORY_META[category];
                  const active = categories.includes(category);
                  return (
                    <button
                      key={category}
                      onClick={() => toggleCategory(category)}
                      className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1.5 text-xs transition ${active ? 'border-accent/50 bg-accent/12 text-cream' : 'border-line bg-card/40 text-muted hover:text-cream'}`}
                    >
                      <span aria-hidden="true">{meta.icon}</span> {meta.en}
                      {active && <Icon name="check" size={11} className="text-accent" />}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-muted">{tr('Empty selection means every category. Words are picked from the room language.', 'Aucune sélection = toutes les catégories. Les mots viennent de la langue du salon.', 'بدون اختيار = كل الفئات. تُختار الكلمات من لغة الغرفة.')}</p>
            </div>

            <div className="mt-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">{tr('Custom words', 'Mots personnalisés', 'كلمات مخصصة')} <span className="font-normal normal-case text-muted/60">({tr('optional', 'optionnel', 'اختياري')})</span></span>
                <textarea
                  value={customWords}
                  onChange={(e) => setCustomWords(e.target.value)}
                  rows={2}
                  placeholder={tr('one word per line, e.g. mint tea', 'un mot par ligne, ex. thé à la menthe', 'كلمة في كل سطر، مثل شاي بالنعناع')}
                  className="w-full resize-none rounded-xl border border-line bg-ink-2/70 px-3.5 py-2.5 text-sm text-cream placeholder:text-muted/50 focus:border-accent/60 focus:outline-none"
                />
              </label>
            </div>
          </Card>
        </div>

        {/* summary */}
        <div className="space-y-4 lg:sticky lg:top-24">
          <Card className="overflow-hidden" glow>
            <div className="relative flex h-28 items-center justify-between overflow-hidden border-b border-line bg-[radial-gradient(120%_120%_at_10%_0%,rgba(163,22,45,0.4),rgba(25,13,18,0.4))] px-5">
              <div>
                <Badge tone="accent">{language.toUpperCase()}</Badge>
                <h3 className="mt-2 max-w-[15rem] truncate font-display text-lg font-bold">{name || tr('Untitled room', 'Salon sans nom', 'غرفة بلا اسم')}</h3>
                <p className="text-[11px] text-muted">{visibility === 'public' ? t('public') : t('private')} · {maxPlayers} {t('players')}</p>
              </div>
              <RoomDoodle variant={code.charCodeAt(0) % 4} className="h-20 w-20 opacity-90" />
              <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent" />
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between rounded-xl border border-dashed border-line bg-ink-2/60 px-3.5 py-3">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.18em] text-muted">{t('roomCode')}</div>
                  <div className="font-mono text-xl font-bold tracking-[0.3em] text-cream">{code}</div>
                </div>
                <Button size="sm" variant="secondary" icon="copy" onClick={copyInvite}>{t('copy')}</Button>
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-lg bg-ink-2/40 px-3 py-2 text-[10px] leading-relaxed text-muted">
                <Icon name="link" size={12} className="mt-0.5 shrink-0" />
                <span className="break-all">{inviteUrl}</span>
              </div>
              <div className="mt-4 space-y-1.5 text-xs">
                {[
                  [t('roundTime'), `${roundSeconds}s`],
                  [t('categories'), categories.length ? categories.length.toString() : t('all')],
                  [t('pointsGoal'), pointsGoal ? `${pointsGoal} pts` : '∞'],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between">
                    <span className="text-muted">{label}</span>
                    <span className="font-semibold text-cream">{value}</span>
                  </div>
                ))}
              </div>
              <Button className="mt-4 w-full" size="lg" icon="play" onClick={create}>
                {tr('Create & enter', 'Créer et entrer', 'أنشئ وادخل')}
              </Button>
              <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-muted">
                <span className={`h-1.5 w-1.5 rounded-full ${isRealtimeConfigured ? 'bg-success' : 'bg-gold'}`} />
                {isRealtimeConfigured
                  ? tr('Live room - friends can join', 'Salon en direct - vos amis peuvent entrer', 'غرفة مباشرة - يمكن للأصدقاء الانضمام')
                  : tr('Opens a local practice room until a server is connected', 'Ouvre un salon d’entraînement local tant qu’aucun serveur n’est connecté', 'تفتح غرفة تدريب محلية حتى يتم ربط خادم')}
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted"><Icon name="users" size={14} /> {tr('Who’s coming?', 'Qui vient ?', 'من سيأتي؟')}</h3>
            <div className="mt-3 flex items-center gap-2.5">
              <Avatar seed={profile.avatar} imageUrl={profile.avatarUrl} bg={profile.avatarColor} config={profile.avatarConfig} size={32} frame={profile.avatarFrame} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">{profile.displayName} <Badge tone="gold" className="ms-1">{t('host')}</Badge></div>
                <div className="text-[10px] text-muted">@{profile.username}</div>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-line/70 px-2.5 py-2 text-[10px] text-muted">
              <Icon name="plus" size={12} /> {tr('Invite friends after you enter', 'Invitez vos amis après être entré', 'ادعُ أصدقاءك بعد الدخول')}
            </div>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
